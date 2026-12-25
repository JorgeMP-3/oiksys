"""The connector as a subscriber of Eventos (`oiksys.eventos.v1`).

Eventos pushes each thin signed notice to `POST /internal/eventos/v1/recibir`. The connector verifies it (§8), keeps it
for 30 days and does nothing else: the agent asks for it with `list_client_changes`, which looks at the connected
person's `permisos.v1` again on each call. People are never sent webhooks (§6).

With `PLANE_MCP_EVENTOS_ENABLED` off, `main.py` does not mount the route and the tool is not registered.

`firma()` and `verificar()` are those of the Eventos module, written for a Python subscriber to copy; the shared vectors
(`tests/fixtures/eventos-vectores-firma.json`) check them.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import os
import re
import stat
import time
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from starlette.concurrency import run_in_threadpool

from plane_mcp.config import get_settings
from plane_mcp.models import EventNotice

SCHEMA = 'oiksys.eventos.v1'
PREFIX = 'whsec_'
TOLERANCE = 300  # 5 minutes (§8.2)
MAX_ENVELOPE = 16 * 1024  # §8.1
MAX_DATA = 4 * 1024
RETENTION = timedelta(days=30)  # §8.5: repeated notices are discarded for at least 30 days
WINDOW = timedelta(days=7)  # the furthest back the tool shows
BATCH_SIZE = 500  # rows each query of `changes` reads
SCAN_LIMIT = 20_000  # cap of rows walked in one call; when reached without filling the page, `next_cursor` is returned
ROUTE = '/internal/eventos/v1/recibir'

ID = re.compile(r'ev_[0-9a-hjkmnp-tv-z]{26}')
CLIENT_ID = re.compile(r'cl_[0-9a-hjkmnp-tv-z]{26}')
SHA256 = re.compile(r'[0-9a-f]{64}')
TIMESTAMP = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z')
ACTOR_TYPES = ('persona', 'servicio', 'automatizacion', 'desconocido')
CHANNELS = ('web', 'mcp', 'servicio', 'herramienta')
PLANE_GROUPS = ('backlog', 'unstarted', 'started', 'completed', 'cancelled', 'triage')

# What the person sees and under which consent: the app of permisos.v1 and the area of the agent's connection.
AREAS = {'plane': 'work', 'anuncios': 'analysis', 'crm': 'analysis'}


class InvalidSignature(ValueError):
    pass


class InvalidEnvelope(ValueError):
    pass


# Signature (Standard Webhooks, §7 and §8) -----------------------------------------------------------------------------

def key(secret: str) -> bytes:
    if not isinstance(secret, str) or not secret.startswith(PREFIX):
        raise ValueError('missing whsec_ prefix')
    try:
        value = base64.b64decode(secret[len(PREFIX):], validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError('invalid base64 secret') from exc
    if not value:
        raise ValueError('empty secret')
    return value


def sign(secret: str, message: str, timestamp: int, body: bytes) -> str:
    content = f'{message}.{timestamp}.'.encode() + body
    return 'v1,' + base64.b64encode(hmac.new(key(secret), content, hashlib.sha256).digest()).decode()


def verify(keys: list[str], headers, body: bytes, now: int) -> None:
    message = headers.get('webhook-id')
    timestamp = headers.get('webhook-timestamp')
    received = headers.get('webhook-signature')
    if not message or not timestamp or not received:
        raise InvalidSignature('missing headers')
    if not timestamp.isdigit() or len(timestamp) > 12 or abs(now - int(timestamp)) > TOLERANCE:
        raise InvalidSignature('timestamp outside tolerance')
    expected = [sign(s, message, int(timestamp), body) for s in keys]
    for entry in received.split(' '):
        if any(hmac.compare_digest(entry.encode(), e.encode()) for e in expected):
            return
    raise InvalidSignature('invalid signature')


def read_secrets(path: str) -> list[str]:
    """One or two `whsec_` (two only while rotating) from a regular, private file that is not a symlink. It is read on
    each delivery, so rotating does not need a restart."""
    info = os.lstat(path)
    if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
        raise ValueError('the secrets file must be regular and private')
    with open(path, encoding='utf-8') as f:
        keys = f.read(4096).split()
    if not 1 <= len(keys) <= 2:
        raise ValueError('expected one or two secrets')
    for s in keys:
        key(s)
    return keys


# Envelope and catalogue (§2 and §11) ----------------------------------------------------------------------------------

def _uuid(v):
    try:
        return isinstance(v, str) and str(UUID(v)) == v
    except ValueError:
        return False


def _int(v):
    return type(v) is int


def _date(v):
    try:
        return isinstance(v, str) and len(v) == 10 and date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


def _timestamp(v):
    if not isinstance(v, str) or not TIMESTAMP.fullmatch(v):
        return False
    try:
        datetime.fromisoformat(v.replace('Z', '+00:00'))
        return True
    except ValueError:
        return False


def _one_of(*values):
    return lambda v: isinstance(v, str) and v in values


def _nullable(f):
    return lambda v: v is None or f(v)


def _uuid_list(v):
    return isinstance(v, list) and len(v) <= 200 and all(_uuid(x) for x in v) and len(set(v)) == len(v)


@dataclass(frozen=True)
class EventType:
    app: str
    entity: str
    data: dict  # field -> validator; all required in v1


# The types of §11 the `mcp-cambios` subscription asks for. Not `oiksys.cliente.cambiado`: it has no app in permisos.v1
# and the contract does not show it to people.
TYPES = {
    ('plane.pieza.revision_decidida', 1): EventType('plane', 'pieza', {
        'decision': _one_of('aprobada', 'cambios_pedidos'), 'version_video': _int,
        'artefacto_sha256': lambda v: isinstance(v, str) and SHA256.fullmatch(v) is not None}),
    ('plane.pieza.estado_cambiado', 1): EventType('plane', 'pieza', {
        'estado_id': _uuid, 'grupo': _one_of(*PLANE_GROUPS), 'grupo_anterior': _nullable(_one_of(*PLANE_GROUPS))}),
    ('plane.pieza.asignada', 1): EventType('plane', 'pieza', {
        'asignados_nuevos': _uuid_list, 'asignados_retirados': _uuid_list,
        'sin_vincular': lambda v: _int(v) and v >= 0}),
    ('anuncios.anuncio.detectado', 1): EventType('anuncios', 'anuncio', {
        'creado_en_meta': _nullable(_timestamp), 'generacion_inventario': _int,
        'con_encargo': lambda v: type(v) is bool}),
    ('anuncios.metricas.publicadas', 1): EventType('anuncios', 'cuenta_publicitaria', {
        'familias': lambda v: v == ['account', 'ad', 'campaign'], 'generacion': _int,
        'desde': _date, 'hasta': _date}),
    ('crm.resultados.actualizados', 1): EventType('crm', 'fuente_crm', {
        'cambio': _uuid, 'lote': _nullable(_uuid), 'origen': _one_of('manual', 'crmnav'),
        'desde': _date, 'hasta': _date}),
}


def subscription_types() -> list[str]:
    """What goes in `tipos` of the subscription in Eventos's `suscripciones.toml`."""
    return sorted(f'{name}@{version}' for name, version in TYPES)


def _entity_id(v, issuer):
    if not isinstance(v, str) or len(v) > 200:
        return False
    prefix, _, native_id = v.partition(':')
    return prefix == issuer and re.fullmatch(r'[A-Za-z0-9_.:-]{1,180}', native_id) is not None


def parse_envelope(envelope, message: str):
    """Returns (EventType, envelope) if it is a type the connector keeps, or None if it is one it ignores (§8.8). Raises
    InvalidEnvelope without saying which value it had."""
    if not isinstance(envelope, dict) or envelope.get('schema_version') != SCHEMA:
        raise InvalidEnvelope('schema_version')
    if not isinstance(envelope.get('id'), str) or not ID.fullmatch(envelope['id']) or envelope['id'] != message:
        raise InvalidEnvelope('id')
    name, version = envelope.get('tipo'), envelope.get('version_tipo')
    if not isinstance(name, str) or not _int(version):
        raise InvalidEnvelope('tipo')
    event_type = TYPES.get((name, version))
    if event_type is None:
        return None
    issuer = envelope.get('emisor')
    if issuer != name.split('.', 1)[0]:
        raise InvalidEnvelope('emisor')
    entity = envelope.get('entidad')
    if (not isinstance(entity, dict) or entity.get('tipo') != event_type.entity
            or not _entity_id(entity.get('id'), issuer)):
        raise InvalidEnvelope('entidad')
    # `entidad.cliente` and `secuencia` are required and nullable (§2): they have to be there, even as null.
    if 'cliente' not in entity:
        raise InvalidEnvelope('entidad.cliente')
    client_id = entity['cliente']
    if client_id is not None and (not isinstance(client_id, str) or not CLIENT_ID.fullmatch(client_id)):
        raise InvalidEnvelope('entidad.cliente')
    if 'secuencia' not in envelope:
        raise InvalidEnvelope('secuencia')
    sequence = envelope['secuencia']
    if sequence is not None and (not _int(sequence) or sequence < 0):
        raise InvalidEnvelope('secuencia')
    actor = envelope.get('actor')
    if not isinstance(actor, dict) or actor.get('tipo') not in ACTOR_TYPES or actor.get('via') not in CHANNELS:
        raise InvalidEnvelope('actor')
    if not _timestamp(envelope.get('ocurrido_en')):
        raise InvalidEnvelope('ocurrido_en')
    data = envelope.get('datos')
    if not isinstance(data, dict) or len(json.dumps(data, ensure_ascii=False).encode()) > MAX_DATA:
        raise InvalidEnvelope('datos')
    # Unknown fields are ignored (§8.8); the known ones have to be valid.
    for field, valid in event_type.data.items():
        if field not in data or not valid(data[field]):
            raise InvalidEnvelope('datos')
    return event_type, envelope


def _to_datetime(value: str) -> datetime:
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def save(session: Session, event_type: EventType, envelope: dict) -> str:
    """Keep it once for each `id`. Returns `guardado`, `repetido` or `atrasado` (§8.5 and §8.6). Each save prunes what
    is past the retention."""
    if session.get(EventNotice, envelope['id']):
        return 'repetido'
    entity = envelope['entidad']
    if envelope['secuencia'] is not None:
        higher = session.exec(select(EventNotice.sequence).where(
            EventNotice.event_type == envelope['tipo'], EventNotice.entity_id == entity['id'],
            EventNotice.sequence >= envelope['secuencia'])).first()
        if higher is not None:
            return 'atrasado'
    now = datetime.now(timezone.utc)
    session.exec(delete(EventNotice).where(EventNotice.received_at < now - RETENTION))
    session.add(EventNotice(
        id=envelope['id'], event_type=envelope['tipo'], type_version=envelope['version_tipo'], app=event_type.app,
        entity_type=entity['tipo'], entity_id=entity['id'], client_id=entity['cliente'],
        sequence=envelope['secuencia'], actor_type=envelope['actor']['tipo'], actor_via=envelope['actor']['via'],
        occurred_at=_to_datetime(envelope['ocurrido_en']),
        data=json.dumps({k: envelope['datos'][k] for k in event_type.data}, separators=(',', ':'), sort_keys=True),
        received_at=now))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        return 'repetido'  # another delivery of the same id won the race
    return 'guardado'


# Route (it only exists with the flag) ---------------------------------------------------------------------------------

router = APIRouter(include_in_schema=False)


def _response(code, status):
    return JSONResponse({'estado': status}, status_code=code, headers={'Cache-Control': 'no-store'})


@router.post(ROUTE)
async def receive(request: Request):
    settings = get_settings()
    # The IP only tells Eventos's machine from the rest (the public proxy arrives with another one and gets a 404). It
    # is not authentication: everything that leaves that machine carries the same IP. What proves it is Eventos is the
    # signature, below.
    if not settings.eventos_enabled or not request.client or request.client.host not in settings.eventos_origen_set:
        return _response(404, 'not_found')
    length = request.headers.get('content-length')
    if length is not None and (not length.isdigit() or int(length) > MAX_ENVELOPE):
        return _response(413, 'demasiado_grande')
    body = b''
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_ENVELOPE:
            return _response(413, 'demasiado_grande')
    try:
        keys = read_secrets(settings.eventos_secretos_file)
    except (OSError, ValueError):
        return _response(503, 'no_disponible')  # Eventos retries; it is never accepted without verifying
    try:
        verify(keys, request.headers, body, int(time.time()))
    except InvalidSignature:
        return _response(401, 'firma')
    try:
        parsed = parse_envelope(json.loads(body), request.headers['webhook-id'])
    except (ValueError, InvalidEnvelope, RecursionError):
        return _response(400, 'invalid_request')
    if parsed is None:
        return _response(200, 'ignorado')

    def write():
        from plane_mcp.db import _engine
        with Session(_engine) as session:
            return save(session, *parsed)
    return _response(200, await run_in_threadpool(write))


# Reading for the person -----------------------------------------------------------------------------------------------

# (call, permisos.v1 snapshot, client registry) that the guard of `call_tool` leaves for the tool.
scope: ContextVar = ContextVar('event_scope', default=None)


def _detail_tool(notice: EventNotice, project: str | None):
    """The connector's tool that reads the detail from its owner, which checks the permission again. All four need
    `project_id`: if the client has no linked Plane project no call would work, and it returns None."""
    if not project:
        return None
    native_id = notice.entity_id.split(':', 1)[1]
    if notice.entity_type == 'pieza':
        tool, arguments = 'get_work_item', {'work_item_id': native_id}
    elif notice.entity_type == 'anuncio':
        tool, arguments = 'get_analysis_ad', {'ad_id': native_id}
    elif notice.entity_type == 'cuenta_publicitaria':
        tool, arguments = 'get_analysis_totals', {}
    else:  # fuente_crm: the client's results
        tool, arguments = 'get_analysis_dealer_results', {}
    if tool != 'get_work_item' and tool not in get_settings().anuncios_tool_set:
        return None
    return {'herramienta': tool, 'argumentos': {'project_id': project, **arguments}}


def allowed(notice: EventNotice, photo, registry, levels, *, person_connection=False) -> bool:
    """Denies by default: a known client, `leer` in the app of the type and the area allowed to the connection."""
    area = 'crm' if notice.app == 'crm' and (get_settings().consent_areas_v2_enabled or person_connection) else AREAS.get(notice.app)
    if not notice.client_id or not area or levels.get(area) not in ('read', 'write'):
        return False
    return registry.allows(photo.scopes.get(notice.app, {}).get('leer'), notice.client_id)


def cursor_for(notice: EventNotice) -> str:
    return notice.occurred_at.replace(tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z') + '|' + notice.id


def parse_cursor(value: str):
    timestamp, _, ident = value.partition('|')
    try:
        moment = datetime.fromisoformat(timestamp.replace('Z', '+00:00'))
    except ValueError:
        raise ValueError('cursor') from None
    if not ID.fullmatch(ident) or moment.tzinfo is None:
        raise ValueError('cursor')
    return moment.astimezone(timezone.utc).replace(tzinfo=None), ident


def _after(query, cursor: str):
    moment, ident = parse_cursor(cursor)
    return query.where((EventNotice.occurred_at < moment)
                          | ((EventNotice.occurred_at == moment) & (EventNotice.id < ident)))


def changes(session: Session, *, since: datetime, client_id: str | None, limit: int, cursor: str | None,
            photo, registry, levels, person_connection=False):
    """The most recent first, only what the person can read. It does not say how many were removed for lack of permission.

    The permission is checked in Python, so it reads in batches with a stable cursor (`ocurrido_en`, `id`) until it
    fills `limit` or the window ends. If SCAN_LIMIT rows are walked without filling it, it returns the `next_cursor` of
    the last one walked, even if it is not shown: the agent goes on paging and never receives a «nothing» that is not
    true."""
    now = datetime.now(timezone.utc)
    since = max(since.astimezone(timezone.utc), now - WINDOW)
    base = select(EventNotice).where(EventNotice.occurred_at >= since.replace(tzinfo=None))
    if client_id:
        base = base.where(EventNotice.client_id == client_id)
    if cursor:
        base = _after(base, cursor)
    base = base.order_by(EventNotice.occurred_at.desc(), EventNotice.id.desc())
    output, last_output, next_cursor, scanned, position = [], None, None, 0, None
    while next_cursor is None:
        batch = session.exec((_after(base, position) if position else base).limit(BATCH_SIZE)).all()
        for notice in batch:
            scanned += 1
            if allowed(notice, photo, registry, levels, person_connection=person_connection):
                if len(output) == limit:
                    next_cursor = cursor_for(last_output)
                    break
                output.append({
                    'id': notice.id, 'tipo': notice.event_type, 'version_tipo': notice.type_version,
                    'client_id': notice.client_id, 'entidad': {'tipo': notice.entity_type, 'id': notice.entity_id},
                    'ocurrido_at': cursor_for(notice).split('|', 1)[0],
                    'actor': {'tipo': notice.actor_type, 'via': notice.actor_via},
                    'secuencia': notice.sequence, 'datos': json.loads(notice.data),
                    'leer_con': _detail_tool(notice, registry.current.get(notice.client_id))})
                last_output = notice
            if scanned >= SCAN_LIMIT:
                next_cursor = cursor_for(notice)
                break
        if len(batch) < BATCH_SIZE:
            break  # end of window
        position = cursor_for(batch[-1])
    return {'desde': since.isoformat().replace('+00:00', 'Z'), 'cambios': output, 'next_cursor': next_cursor}
