"""The agents each person has connected: whether one is still valid, and the routes with which the portal shows and ends
them (oiksys.agent-connections.v1).

The connector keeps the connections and the portal decides who may see and end them. These routes are only for the
internal network; the proxy answers 404 to /internal/ on the public address.
"""
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import or_
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, select
from starlette.concurrency import run_in_threadpool

from plane_mcp import installation, permissions, tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, OAuthCode, OAuthToken
from plane_mcp.oiksys_identity import Unavailable
from plane_mcp.oiksys_permissions import _uuid

router = APIRouter()
SCHEMA = 'oiksys.agent-connections.v1'
AREAS = ('plane', 'anuncios', 'crm', 'tableros', 'context', 'mcp')
# What every company has, without any application. Through an agent, `write` in `context` asks and drafts, and changes no text.
ALONE = ('context', 'mcp')
KEPT = timedelta(days=30)  # how long an ended connection stays in the list
MAX_BODY = 1024


def offered():
    # Keep the example's other application areas. No site or switch offers direct Plane access.
    if installation.PLANE:
        return tuple(area for area in AREAS if area != 'plane')
    settings = get_settings()
    catalogue = settings.capability_tools == '1'  # the reads of the applications, whichever they are
    present = {'anuncios': bool(settings.anuncios_tool_set) or catalogue, 'crm': bool(settings.crm_providers) or catalogue,
               'tableros': catalogue, **dict.fromkeys(ALONE, True)}
    return tuple(area for area in AREAS if present.get(area))


# --- Is it still valid? -----------------------------------------------------------------------------------------------
def by_person():
    """Whether the connections belong to people of OikSys, whose generation decides if they are still valid."""
    return get_settings().principal_mode == 'person'


def same_generation(connection, person):
    return bool(connection and connection.agents_generation and person
                and connection.agents_generation == person.agents_generation)


async def holds(identity, person_id, connection_id):
    """Whether the person still has the access this connection was accepted with, asked to the portal without a cache.

    False: it is over, for good if the generation changed. None: the portal has not answered, so nobody knows.
    """
    try:
        person = await identity.current(person_id, fresh=True)
    except Unavailable:
        return None
    if person is None:
        return False  # not active now. If they come back, the generation is already another one

    def compare():
        with Session(_engine) as session:
            connection = session.get(AgentConnection, connection_id)
            if same_generation(connection, person):
                return True
            if connection is not None:
                tokens.revoke_connection_tokens(session, connection_id, 'access')
                session.commit()
            return False
    return await run_in_threadpool(compare)


async def grant_holds(form):
    """`holds` for the connection of a code or a renewal token. True for whatever is not a connection of a person: the
    exchange itself decides about it."""
    if not by_person():
        return True
    kind, value = form.get('grant_type'), None
    with Session(_engine) as session:
        if kind == 'authorization_code':
            value = session.get(OAuthCode, tokens.digest(form.get('code', '')))
        elif kind == 'refresh_token':
            value = session.get(OAuthToken, tokens.digest(form.get('refresh_token', '')))
        connection = session.get(AgentConnection, value.connection_id) if value else None
        if connection is None or connection.person_id is None or connection.revoked_at is not None:
            return True
        person_id, connection_id = connection.person_id, connection.id
    from plane_mcp.connect import portal
    async with portal() as identity:
        return await holds(identity, person_id, connection_id)


# --- For the portal ---------------------------------------------------------------------------------------------------
def answer(body, status=200):
    return JSONResponse(body, status_code=status, headers={'Cache-Control': 'no-store'})


def error(status, code):
    return answer({'error': {'code': code}}, status)


def refused(request):
    """The answer for whoever cannot ask, or None. The door closed comes first: then these routes do not exist."""
    settings = get_settings()
    if not (settings.connect_enabled and by_person() and settings.connections_token):
        return error(404, 'not_found')
    given = request.headers.getlist('authorization')
    if len(given) != 1 or not hmac.compare_digest(given[0].encode(), b'Bearer ' + settings.connections_token.encode()):
        return error(401, 'invalid_service')
    return error(400, 'invalid_request') if request.url.query else None


def seconds(moment):
    if moment is None:
        return None
    return int((moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)).timestamp())


def shown(connection, now):
    """A connection as the portal reads it. Never a token, a code or the content of a call."""
    ended_at, ended_by = seconds(connection.revoked_at), connection.ended_by
    if ended_at is None and connection.expires_at <= now:
        ended_at, ended_by = connection.expires_at, 'expired'
    try:
        levels = json.loads(connection.levels or '{}')
    except ValueError:
        levels = {}
    return {
        'id': str(UUID(connection.id)), 'person_id': connection.person_id,
        'agents_generation': connection.agents_generation,
        'program': connection.client_name, 'verified': connection.verified is True, 'goes_to': connection.goes_to,
        'areas': {area: levels[area] if area != 'plane' and levels.get(area) in ('read', 'write') else 'none' for area in AREAS},
        'allow_delete': connection.allow_delete is True,
        'created_at': seconds(connection.created_at), 'last_used_at': seconds(connection.last_used_at),
        'ended_at': ended_at, 'ended_by': None if ended_at is None else ended_by or 'access',
    }


def listed(person_id=None):
    """The newest first. Without a token there has never been an agent: the program did not come back for it."""
    now = datetime.now(timezone.utc)
    since = now - KEPT
    query = select(AgentConnection).where(
        AgentConnection.person_id.is_not(None), AgentConnection.expires_at.is_not(None),
        AgentConnection.expires_at > int(since.timestamp()),
        or_(AgentConnection.revoked_at.is_(None), AgentConnection.revoked_at > since))
    if person_id:
        query = query.where(AgentConnection.person_id == person_id)
    with Session(_engine) as session:
        rows = session.exec(query.order_by(AgentConnection.created_at.desc(), AgentConnection.id)).all()
        connections = [shown(row, int(now.timestamp())) for row in rows]
        if person_id and get_settings().page_drafts:
            # Consent alone is insufficient. A stricter policy may have come into force since.
            for row, item in zip(rows, connections):
                if item['ended_at'] is not None:
                    continue
                levels = permissions.effective_permissions(session, person_id, row.id)
                try:
                    for area in ('context', 'mcp'):
                        permissions.check(levels, area, 'read')
                except permissions.PermissionDenied:
                    continue
                item['draft_clients'] = True
        return {'schema_version': SCHEMA, 'connections': connections}


async def read(person_id=None):
    try:
        return answer(await run_in_threadpool(listed, person_id))
    except (SQLAlchemyError, ValueError, TypeError):
        return error(503, 'unavailable')


@router.get('/internal/connections/v1/all')
async def everybody(request: Request):
    return refused(request) or await read()


@router.get('/internal/connections/v1/people/{person_id}')
async def of_one(person_id: str, request: Request):
    denied = refused(request)
    if denied:
        return denied
    person = _uuid(person_id)
    return await read(person) if person else error(400, 'invalid_request')


@router.post('/internal/connections/v1/{connection_id}/end')
async def end(connection_id: str, request: Request):
    denied = refused(request)
    if denied:
        return denied
    try:
        raw = bytearray()
        async for chunk in request.stream():
            raw += chunk
            if len(raw) > MAX_BODY:
                raise ValueError('too long')
        body = json.loads(raw)
        if not isinstance(body, dict) or set(body) != {'person_id', 'by'} or body['by'] not in ('person', 'administrator'):
            raise ValueError('invalid body')
        person, target = _uuid(body['person_id']), _uuid(connection_id)
        if not person or not target:
            raise ValueError('invalid id')
    except (ValueError, TypeError, RecursionError):
        return error(400, 'invalid_request')

    def close():
        with Session(_engine) as session:
            # Written with and without hyphens, depending on the flow that made it.
            row = session.exec(select(AgentConnection).where(AgentConnection.id.in_((target, UUID(target).hex)),
                                                             AgentConnection.person_id == person)).first()
            if row is None or row.expires_at is None:
                return None
            if row.revoked_at is None and row.expires_at > time.time():
                tokens.revoke_connection_tokens(session, row.id, body['by'])
                session.commit()
                session.refresh(row)
            return shown(row, int(time.time()))
    try:
        closed = await run_in_threadpool(close)
    except (SQLAlchemyError, ValueError, TypeError):
        return error(503, 'unavailable')
    return answer({'schema_version': SCHEMA, 'connection': closed}) if closed else error(404, 'not_found')
