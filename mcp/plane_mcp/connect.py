"""The new consent; off until Plane offers issuing by service."""
import json
import re
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path
from html import escape
from urllib.parse import urlsplit
from uuid import UUID

import httpx
import jwt
from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from sqlalchemy import delete, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from plane_mcp import installation, tokens
from plane_mcp.agent_connections import ALONE, AREAS, offered
from plane_mcp.clients import LOOPBACK_HOSTS
from plane_mcp.config import get_settings
from plane_mcp.installation import PORTAL_ORIGIN
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConnectAssertion, ConnectConsent, PendingAuthorization, User
from plane_mcp.oiksys_identity import IdentityClient
from plane_mcp.oiksys_permissions import PermissionClient
from plane_mcp.oauth import _with_params
from plane_mcp.pages import BUILT, CONSENT_HEADERS, HEADERS, error_page

router = APIRouter()
TOKEN = re.compile(r'^[A-Za-z0-9_-]{43}$')


def error(status=400):
    return JSONResponse({'error': 'request_unavailable'}, status_code=status, headers=HEADERS)


def active():
    return get_settings().connect_enabled


def origin(data, generation):
    """What the portal shows of a connection, and the generation that keeps it valid (oiksys.agent-connections.v1): the
    one the portal signed when it said who they were. If the access ended since, the connection is born over."""
    host = urlsplit(data['redirect_uri']).hostname
    return {'agents_generation': generation, 'verified': data.get('verified') is True,
            'goes_to': None if host in LOOPBACK_HOSTS else host}


def still_theirs(profile, generation):
    """Whether the access of the person is the one the portal signed. If it ended, it has another generation for good."""
    return generation is not None and profile.agents_generation == generation


def state(request):
    value = request.cookies.get('__Host-mcp-connect', '')
    return value if TOKEN.fullmatch(value) else None


def assertion(value, request_id):
    if not isinstance(value, str) or len(value) > 8192:
        raise ValueError('invalid assertion')
    header = jwt.get_unverified_header(value)
    if set(header) != {'alg', 'typ', 'kid'} or header['alg'] != 'RS256' or header['typ'] != 'oiksys.mcp-connect.v1+jwt':
        raise ValueError('invalid header')
    keys = json.loads(Path(get_settings().connect_bff_keys_file).read_text())
    if not isinstance(keys, dict) or set(keys) != {'keys'} or not isinstance(keys['keys'], list) or not 1 <= len(keys['keys']) <= 2:
        raise ValueError('invalid keys')
    matched = [key for key in keys['keys'] if isinstance(key, dict) and key.get('kid') == header['kid'] and key.get('kty') == 'RSA']
    if len(matched) != 1:
        raise ValueError('invalid key')
    key = jwt.PyJWK.from_dict(matched[0], algorithm='RS256').key
    if key.key_size < 2048:
        raise ValueError('invalid key')
    claims = jwt.decode(value, key, algorithms=['RS256'], issuer=PORTAL_ORIGIN, audience='oiksys-mcp-connect',
                        options={'require': ['iss', 'aud', 'sub', 'agents_generation', 'request', 'iat', 'nbf', 'exp', 'jti']})
    if (set(claims) != {'iss', 'aud', 'sub', 'agents_generation', 'request', 'iat', 'nbf', 'exp', 'jti'}
            or claims['aud'] != 'oiksys-mcp-connect' or claims['request'] != request_id
            or not all(type(claims[k]) is int for k in ('iat', 'nbf', 'exp'))
            or claims['iat'] != claims['nbf'] or claims['exp'] - claims['iat'] > 60
            or claims['exp'] <= claims['iat']):
        raise ValueError('invalid claims')
    for name in ('sub', 'agents_generation', 'jti'):
        if not isinstance(claims[name], str) or str(UUID(claims[name])) != claims[name]:
            raise ValueError('invalid uuid')
    return claims


async def permitted(person):
    settings = get_settings()
    async with httpx.AsyncClient(base_url=settings.oiksys_bff_url,
            headers={'Authorization': 'Bearer ' + settings.oiksys_bff_token}, trust_env=False) as http:
        return await PermissionClient(http).snapshot(person)


@asynccontextmanager
async def portal():
    """Who a person is now, asked to the portal."""
    settings = get_settings()
    async with httpx.AsyncClient(base_url=settings.oiksys_bff_url,
            headers={'Authorization': 'Bearer ' + settings.oiksys_bff_token}, trust_env=False) as http:
        yield IdentityClient(http)


async def person_profile(person):
    async with portal() as identity:
        return await identity.person(person)


async def may_connect(person):
    """Who they are and whether they may connect an agent: only the team, and only with the permission to read through
    one (oiksys.permisos.v1). The answer is None if the portal does not give it."""
    profile = await person_profile(person)
    if not profile:
        return None, None
    if profile.member_type != 'team':
        return profile, False
    snapshot = await permitted(person)
    return profile, None if snapshot is None else snapshot.scopes.get('mcp', {}).get('leer') == '*'


@router.get('/oauth/connect/receive')
async def receive_page():
    if not active():
        return error(404)
    page = BUILT / 'index.html'
    if not page.is_file():
        return error(503)
    return FileResponse(page, headers=CONSENT_HEADERS)


@router.post('/oauth/connect/receive')
async def receive(request: Request):
    if not active():
        return error(404)
    request_id = state(request)
    if not request_id or request.headers.get('origin') != tokens.issuer():
        return error(403)
    try:
        raw = await request.body()
        if len(raw) > 9000:
            return error()
        body = json.loads(raw)
        if not isinstance(body, dict) or set(body) != {'assertion'}:
            return error()
        claims = assertion(body['assertion'], request_id)
    except (ValueError, TypeError, OSError, jwt.PyJWTError, RecursionError):
        return error()
    now = int(time.time())
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request_id))
        if (not pending or pending.used or pending.expires_at <= now
                or session.get(ConnectAssertion, claims['jti']) is not None
                or session.get(ConnectConsent, pending.id) is not None):
            return error()
    profile = None
    if get_settings().principal_mode == 'person':
        profile, may = await may_connect(claims['sub'])
    else:
        may = None if await permitted(claims['sub']) is None else True
    if not may:
        return error(503 if may is None else 403)
    if profile and not still_theirs(profile, claims['agents_generation']):
        return error()
    now = int(time.time())
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request_id))
        if not pending or pending.used or pending.expires_at <= now:
            return error()
        try:
            csrf = secrets.token_urlsafe(32)
            session.exec(delete(ConnectAssertion).where(ConnectAssertion.expires_at <= now))
            session.add(ConnectAssertion(jti=claims['jti'], expires_at=claims['exp']))
            session.add(ConnectConsent(request_id=pending.id, user_id=claims['sub'],
                                       agents_generation=claims['agents_generation'],
                                       csrf_hash=tokens.digest(csrf), expires_at=pending.expires_at))
            if get_settings().connect_outbox_enabled:
                from plane_mcp.consent_outbox import prepare_cancellation
                prepare_cancellation(session, request_id, claims['sub'], pending.expires_at)
            session.commit()
        except IntegrityError:
            session.rollback()
            return error()
        data = json.loads(pending.request_data)
    # The redirect was checked against the registered ones when the request was stored: the access goes there.
    return JSONResponse({'marca': installation.COMPANY, 'person': profile.display_name if profile else None,
                         'client_name': data['client_name'], 'client_host': data['client_host'], 'verified': data['verified'] is True,
                         'redirect_host': urlsplit(data['redirect_uri']).hostname,
                         'areas': list(offered()), 'csrf': csrf}, headers=HEADERS)


@router.post('/oauth/connect/consent')
async def consent(request: Request):
    if not active():
        return error(404)
    request_id = state(request)
    if not request_id or request.headers.get('origin') != tokens.issuer():
        return error(403)
    if len(await request.body()) > 8192:
        return error()
    form = await request.form()
    allowed = set(AREAS) | {'csrf', 'decision', 'allow_delete'}
    if any(k not in allowed or len(form.getlist(k)) != 1 or not isinstance(form.get(k), str) for k in form.keys()):
        return error()
    if form.get('allow_delete') not in (None, 'yes'):
        return error()
    areas = offered()
    # What this company does not have cannot be asked for: it stays as not allowed.
    if any(form.get(area, 'none') != 'none' for area in AREAS if area not in areas) or areas == ALONE and form.get('allow_delete'):
        return error()
    levels = {area: form.get(area) if area in areas else 'none' for area in AREAS}
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request_id))
        consent = session.get(ConnectConsent, tokens.digest(request_id))
        if pending and pending.used and get_settings().connect_outbox_enabled and form.get('decision') == 'allow':
            from plane_mcp import consent_flow
            try:
                redirect, oauth_state, code = consent_flow.recover(session, request_id, form.get('csrf', ''),
                    levels, form.get('allow_delete') == 'yes', int(time.time()))
                from plane_mcp.models import OAuthCode
                from plane_mcp.identity import AgentCall
                from plane_mcp.consent_binding import current as current_binding
                saved = session.get(OAuthCode, tokens.digest(code))
                call = AgentCall(saved.user_id, saved.auth_version, saved.connection_id, saved.client_id)
                session.close()  # Never hold the SQLite read session over BFF I/O.
                if not await current_binding(call):
                    return error(503)
                return _success(redirect, oauth_state, code)
            except (ValueError, TypeError, consent_flow.Unavailable):
                return error(403)
        if (not pending or pending.used or pending.expires_at <= time.time() or not consent
                or consent.expires_at <= time.time() or not secrets.compare_digest(consent.csrf_hash, tokens.digest(form.get('csrf', '')))):
            return error(403)
        if form.get('decision') == 'deny':
            data = json.loads(pending.request_data)
            claimed = session.exec(update(PendingAuthorization).where(PendingAuthorization.id == pending.id, PendingAuthorization.used.is_(False), PendingAuthorization.expires_at > int(time.time())).values(used=True))
            if claimed.rowcount != 1:
                session.rollback()
                return error()
            if get_settings().connect_outbox_enabled:
                from plane_mcp.models import ConsentDelivery
                from plane_mcp.consent_outbox import terminate
                if session.get(ConsentDelivery, pending.id):
                    terminate(session, pending.id)
                else:
                    from plane_mcp.consent_outbox import cancel_before_accept
                    cancel_before_accept(session, pending.id)
            session.delete(consent)
            session.commit()
            target = _with_params(data['redirect_uri'], error='access_denied', state=data['state'], iss=tokens.issuer())
            safe_target = escape(target, quote=True)
            response = HTMLResponse('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=' + safe_target + '"></head><body><a href="' + safe_target + '">Volver al asistente</a></body></html>', headers={**HEADERS, 'Refresh': '0;url=' + target})
            response.delete_cookie('__Host-mcp-connect', path='/', secure=tokens.issuer().startswith('https://'), httponly=True, samesite='lax')
            return response
        if (form.get('decision') != 'allow' or any(level not in ('none', 'read', 'write') for level in levels.values())
                or levels['context'] == 'write'):  # an agent only reads what is known of a client
            return error()
        person_id, generation = consent.user_id, consent.agents_generation
    profile = None
    if get_settings().principal_mode == 'person':
        profile, may = await may_connect(person_id)
        if not may:
            return error(503 if may is None else 403)
        if not still_theirs(profile, generation):
            return error_page('Tu acceso ha cambiado desde que se abrió esta página.')
    if (get_settings().connect_outbox_enabled and levels['plane'] != 'none'
            and (profile is None or profile.plane_user_id)):
        from plane_mcp import consent_flow
        try:
            redirect, oauth_state, code = await consent_flow.authorize(request_id, form.get('csrf', ''),
                levels, form.get('allow_delete') == 'yes')
            return _success(redirect, oauth_state, code)
        except Exception:
            return error(503)
    if get_settings().principal_mode != 'person':
        return error(503)
    if not profile.plane_user_id:
        levels['plane'] = 'none'
    elif levels['plane'] != 'none':
        # A linked connection with Plane access still needs cut 2's native token.
        return error(503)
    # A non-UUID namespace prevents an unlinked person from ever becoming a Plane subject.
    legacy_subject = profile.plane_user_id or 'person:' + person_id
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request_id))
        consent = session.get(ConnectConsent, tokens.digest(request_id))
        now = int(time.time())
        if (not pending or pending.used or pending.expires_at <= now or not consent
                or consent.user_id != person_id or consent.expires_at <= now
                or not secrets.compare_digest(consent.csrf_hash, tokens.digest(form.get('csrf', '')))):
            return error(403)
        data = json.loads(pending.request_data)
        claimed = session.exec(update(PendingAuthorization).where(PendingAuthorization.id == pending.id,
            PendingAuthorization.used.is_(False), PendingAuthorization.expires_at > now).values(used=True))
        if claimed.rowcount != 1:
            session.rollback()
            return error()
        user = session.get(User, legacy_subject) or User(id=legacy_subject)
        session.add(user)
        connection = AgentConnection(user_id=legacy_subject, person_id=person_id,
            plane_generation=profile.generation, client_id=data['client_id'], client_name=data['client_name'],
            levels=json.dumps(levels), allow_delete=form.get('allow_delete') == 'yes', **origin(data, consent.agents_generation))
        session.add(connection)
        session.flush()
        oauth_code = tokens.issue_code(session, user=user, connection=connection,
            redirect_uri=data['redirect_uri'], code_challenge=data['code_challenge'],
            resource=data.get('resource', tokens.resource_url()), scope=data.get('scope', tokens.SCOPE))
        if get_settings().connect_outbox_enabled:
            from plane_mcp.consent_outbox import cancel_before_accept
            cancel_before_accept(session, pending.id)
        session.delete(consent)
        session.commit()
    target = _with_params(data['redirect_uri'], code=oauth_code, state=data['state'], iss=tokens.issuer())
    safe_target = escape(target, quote=True)
    note = '' if profile.plane_user_id or not installation.PLANE else '<p>Plane no está conectado; esta conexión no incluye Plane.</p>'
    response = HTMLResponse('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=' + safe_target + '"></head><body>' + note + '<a href="' + safe_target + '">Volver al asistente</a></body></html>', headers={**HEADERS, 'Refresh': '0;url=' + target})
    response.delete_cookie('__Host-mcp-connect', path='/', secure=tokens.issuer().startswith('https://'), httponly=True, samesite='lax')

    return response


def _success(redirect, state_value, code):
    response = RedirectResponse(_with_params(redirect, code=code, state=state_value, iss=tokens.issuer()),
                                status_code=303, headers=HEADERS)
    response.delete_cookie('__Host-mcp-connect', path='/', secure=tokens.issuer().startswith('https://'),
                           httponly=True, samesite='lax')
    return response
