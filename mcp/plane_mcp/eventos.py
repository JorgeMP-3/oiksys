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
from plane_mcp.models import EventoAviso

SCHEMA = 'oiksys.eventos.v1'
PREFIJO = 'whsec_'
TOLERANCIA = 300  # 5 minutos (§8.2)
MAX_SOBRE = 16 * 1024  # §8.1
MAX_DATOS = 4 * 1024
RETENCION = timedelta(days=30)  # §8.5: repeated notices are discarded for at least 30 days
VENTANA = timedelta(days=7)  # the furthest back the tool shows
LOTE = 500  # rows each query of `cambios` reads
RECORRIDO = 20_000  # cap of rows walked in one call; when reached without filling the page, `next_cursor` is returned
RUTA = '/internal/eventos/v1/recibir'

ID = re.compile(r'ev_[0-9a-hjkmnp-tv-z]{26}')
CLIENTE = re.compile(r'cl_[0-9a-hjkmnp-tv-z]{26}')
SHA256 = re.compile(r'[0-9a-f]{64}')
INSTANTE = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z')
ACTORES = ('persona', 'servicio', 'automatizacion', 'desconocido')
VIAS = ('web', 'mcp', 'servicio', 'herramienta')
GRUPOS_PLANE = ('backlog', 'unstarted', 'started', 'completed', 'cancelled', 'triage')

# What the person sees and under which consent: the app of permisos.v1 and the area of the agent's connection.
AREAS = {'plane': 'work', 'anuncios': 'analysis', 'crm': 'analysis'}


class FirmaInvalida(ValueError):
    pass


class SobreInvalido(ValueError):
    pass


# Signature (Standard Webhooks, §7 and §8) -----------------------------------------------------------------------------

def clave(secreto: str) -> bytes:
    if not isinstance(secreto, str) or not secreto.startswith(PREFIJO):
        raise ValueError('secreto sin whsec_')
    try:
        valor = base64.b64decode(secreto[len(PREFIJO):], validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError('secreto que no es base64') from exc
    if not valor:
        raise ValueError('secreto vacío')
    return valor


def firma(secreto: str, mensaje: str, instante: int, cuerpo: bytes) -> str:
    contenido = f'{mensaje}.{instante}.'.encode() + cuerpo
    return 'v1,' + base64.b64encode(hmac.new(clave(secreto), contenido, hashlib.sha256).digest()).decode()


def verificar(secretos: list[str], cabeceras, cuerpo: bytes, ahora: int) -> None:
    mensaje = cabeceras.get('webhook-id')
    instante = cabeceras.get('webhook-timestamp')
    recibida = cabeceras.get('webhook-signature')
    if not mensaje or not instante or not recibida:
        raise FirmaInvalida('faltan cabeceras')
    if not instante.isdigit() or len(instante) > 12 or abs(ahora - int(instante)) > TOLERANCIA:
        raise FirmaInvalida('timestamp fuera de plazo')
    esperadas = [firma(s, mensaje, int(instante), cuerpo) for s in secretos]
    for entrada in recibida.split(' '):
        if any(hmac.compare_digest(entrada.encode(), e.encode()) for e in esperadas):
            return
    raise FirmaInvalida('firma')


def leer_secretos(ruta: str) -> list[str]:
    """One or two `whsec_` (two only while rotating) from a regular, private file that is not a symlink. It is read on
    each delivery, so rotating does not need a restart."""
    info = os.lstat(ruta)
    if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
        raise ValueError('el fichero de secretos debe ser regular y privado')
    with open(ruta, encoding='utf-8') as f:
        secretos = f.read(4096).split()
    if not 1 <= len(secretos) <= 2:
        raise ValueError('uno o dos secretos')
    for s in secretos:
        clave(s)
    return secretos


# Envelope and catalogue (§2 and §11) ----------------------------------------------------------------------------------

def _uuid(v):
    try:
        return isinstance(v, str) and str(UUID(v)) == v
    except ValueError:
        return False


def _int(v):
    return type(v) is int


def _fecha(v):
    try:
        return isinstance(v, str) and len(v) == 10 and date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


def _instante(v):
    if not isinstance(v, str) or not INSTANTE.fullmatch(v):
        return False
    try:
        datetime.fromisoformat(v.replace('Z', '+00:00'))
        return True
    except ValueError:
        return False


def _uno(*valores):
    return lambda v: isinstance(v, str) and v in valores


def _o_nulo(f):
    return lambda v: v is None or f(v)


def _lista_uuid(v):
    return isinstance(v, list) and len(v) <= 200 and all(_uuid(x) for x in v) and len(set(v)) == len(v)


@dataclass(frozen=True)
class Tipo:
    app: str
    entidad: str
    datos: dict  # field -> validator; all required in v1


# The types of §11 the `mcp-cambios` subscription asks for. Not `oiksys.cliente.cambiado`: it has no app in permisos.v1
# and the contract does not show it to people.
TIPOS = {
    ('plane.pieza.revision_decidida', 1): Tipo('plane', 'pieza', {
        'decision': _uno('aprobada', 'cambios_pedidos'), 'version_video': _int,
        'artefacto_sha256': lambda v: isinstance(v, str) and SHA256.fullmatch(v) is not None}),
    ('plane.pieza.estado_cambiado', 1): Tipo('plane', 'pieza', {
        'estado_id': _uuid, 'grupo': _uno(*GRUPOS_PLANE), 'grupo_anterior': _o_nulo(_uno(*GRUPOS_PLANE))}),
    ('plane.pieza.asignada', 1): Tipo('plane', 'pieza', {
        'asignados_nuevos': _lista_uuid, 'asignados_retirados': _lista_uuid,
        'sin_vincular': lambda v: _int(v) and v >= 0}),
    ('anuncios.anuncio.detectado', 1): Tipo('anuncios', 'anuncio', {
        'creado_en_meta': _o_nulo(_instante), 'generacion_inventario': _int,
        'con_encargo': lambda v: type(v) is bool}),
    ('anuncios.metricas.publicadas', 1): Tipo('anuncios', 'cuenta_publicitaria', {
        'familias': lambda v: v == ['account', 'ad', 'campaign'], 'generacion': _int,
        'desde': _fecha, 'hasta': _fecha}),
    ('crm.resultados.actualizados', 1): Tipo('crm', 'fuente_crm', {
        'cambio': _uuid, 'lote': _o_nulo(_uuid), 'origen': _uno('manual', 'crmnav'),
        'desde': _fecha, 'hasta': _fecha}),
}


def suscripcion_tipos() -> list[str]:
    """What goes in `tipos` of the subscription in Eventos's `suscripciones.toml`."""
    return sorted(f'{nombre}@{version}' for nombre, version in TIPOS)


def _entidad_id(v, emisor):
    if not isinstance(v, str) or len(v) > 200:
        return False
    prefijo, _, nativo = v.partition(':')
    return prefijo == emisor and re.fullmatch(r'[A-Za-z0-9_.:-]{1,180}', nativo) is not None


def leer_sobre(sobre, mensaje: str):
    """Returns (Tipo, envelope) if it is a type the connector keeps, or None if it is one it ignores (§8.8). Raises
    SobreInvalido without saying which value it had."""
    if not isinstance(sobre, dict) or sobre.get('schema_version') != SCHEMA:
        raise SobreInvalido('schema_version')
    if not isinstance(sobre.get('id'), str) or not ID.fullmatch(sobre['id']) or sobre['id'] != mensaje:
        raise SobreInvalido('id')
    nombre, version = sobre.get('tipo'), sobre.get('version_tipo')
    if not isinstance(nombre, str) or not _int(version):
        raise SobreInvalido('tipo')
    tipo = TIPOS.get((nombre, version))
    if tipo is None:
        return None
    emisor = sobre.get('emisor')
    if emisor != nombre.split('.', 1)[0]:
        raise SobreInvalido('emisor')
    entidad = sobre.get('entidad')
    if (not isinstance(entidad, dict) or entidad.get('tipo') != tipo.entidad
            or not _entidad_id(entidad.get('id'), emisor)):
        raise SobreInvalido('entidad')
    # `entidad.cliente` and `secuencia` are required and nullable (§2): they have to be there, even as null.
    if 'cliente' not in entidad:
        raise SobreInvalido('entidad.cliente')
    cliente = entidad['cliente']
    if cliente is not None and (not isinstance(cliente, str) or not CLIENTE.fullmatch(cliente)):
        raise SobreInvalido('entidad.cliente')
    if 'secuencia' not in sobre:
        raise SobreInvalido('secuencia')
    secuencia = sobre['secuencia']
    if secuencia is not None and (not _int(secuencia) or secuencia < 0):
        raise SobreInvalido('secuencia')
    actor = sobre.get('actor')
    if not isinstance(actor, dict) or actor.get('tipo') not in ACTORES or actor.get('via') not in VIAS:
        raise SobreInvalido('actor')
    if not _instante(sobre.get('ocurrido_en')):
        raise SobreInvalido('ocurrido_en')
    datos = sobre.get('datos')
    if not isinstance(datos, dict) or len(json.dumps(datos, ensure_ascii=False).encode()) > MAX_DATOS:
        raise SobreInvalido('datos')
    # Unknown fields are ignored (§8.8); the known ones have to be valid.
    for campo, valido in tipo.datos.items():
        if campo not in datos or not valido(datos[campo]):
            raise SobreInvalido('datos')
    return tipo, sobre


def _instante_dt(valor: str) -> datetime:
    return datetime.fromisoformat(valor.replace('Z', '+00:00'))


def guardar(session: Session, tipo: Tipo, sobre: dict) -> str:
    """Keep it once for each `id`. Returns `guardado`, `repetido` or `atrasado` (§8.5 and §8.6). Each save prunes what
    is past the retention."""
    if session.get(EventoAviso, sobre['id']):
        return 'repetido'
    entidad = sobre['entidad']
    if sobre['secuencia'] is not None:
        mayor = session.exec(select(EventoAviso.secuencia).where(
            EventoAviso.tipo == sobre['tipo'], EventoAviso.entidad_id == entidad['id'],
            EventoAviso.secuencia >= sobre['secuencia'])).first()
        if mayor is not None:
            return 'atrasado'
    ahora = datetime.now(timezone.utc)
    session.exec(delete(EventoAviso).where(EventoAviso.recibido_en < ahora - RETENCION))
    session.add(EventoAviso(
        id=sobre['id'], tipo=sobre['tipo'], version_tipo=sobre['version_tipo'], app=tipo.app,
        entidad_tipo=entidad['tipo'], entidad_id=entidad['id'], cliente=entidad['cliente'],
        secuencia=sobre['secuencia'], actor_tipo=sobre['actor']['tipo'], actor_via=sobre['actor']['via'],
        ocurrido_en=_instante_dt(sobre['ocurrido_en']),
        datos=json.dumps({k: sobre['datos'][k] for k in tipo.datos}, separators=(',', ':'), sort_keys=True),
        recibido_en=ahora))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        return 'repetido'  # another delivery of the same id won the race
    return 'guardado'


# Route (it only exists with the flag) ---------------------------------------------------------------------------------

router = APIRouter(include_in_schema=False)


def _respuesta(codigo, estado):
    return JSONResponse({'estado': estado}, status_code=codigo, headers={'Cache-Control': 'no-store'})


@router.post(RUTA)
async def recibir(request: Request):
    settings = get_settings()
    # The IP only tells Eventos's machine from the rest (the public proxy arrives with another one and gets a 404). It
    # is not authentication: everything that leaves that machine carries the same IP. What proves it is Eventos is the
    # signature, below.
    if not settings.eventos_enabled or not request.client or request.client.host not in settings.eventos_origen_set:
        return _respuesta(404, 'not_found')
    largo = request.headers.get('content-length')
    if largo is not None and (not largo.isdigit() or int(largo) > MAX_SOBRE):
        return _respuesta(413, 'demasiado_grande')
    cuerpo = b''
    async for trozo in request.stream():
        cuerpo += trozo
        if len(cuerpo) > MAX_SOBRE:
            return _respuesta(413, 'demasiado_grande')
    try:
        secretos = leer_secretos(settings.eventos_secretos_file)
    except (OSError, ValueError):
        return _respuesta(503, 'no_disponible')  # Eventos retries; it is never accepted without verifying
    try:
        verificar(secretos, request.headers, cuerpo, int(time.time()))
    except FirmaInvalida:
        return _respuesta(401, 'firma')
    try:
        leido = leer_sobre(json.loads(cuerpo), request.headers['webhook-id'])
    except (ValueError, SobreInvalido, RecursionError):
        return _respuesta(400, 'invalid_request')
    if leido is None:
        return _respuesta(200, 'ignorado')

    def escribir():
        from plane_mcp.db import _engine
        with Session(_engine) as session:
            return guardar(session, *leido)
    return _respuesta(200, await run_in_threadpool(escribir))


# Reading for the person -----------------------------------------------------------------------------------------------

# (call, permisos.v1 snapshot, client registry) that the guard of `call_tool` leaves for the tool.
alcance: ContextVar = ContextVar('eventos_alcance', default=None)


def _leer_con(aviso: EventoAviso, proyecto: str | None):
    """The connector's tool that reads the detail from its owner, which checks the permission again. All four need
    `project_id`: if the client has no linked Plane project no call would work, and it returns None."""
    if not proyecto:
        return None
    nativo = aviso.entidad_id.split(':', 1)[1]
    if aviso.entidad_tipo == 'pieza':
        herramienta, argumentos = 'get_work_item', {'work_item_id': nativo}
    elif aviso.entidad_tipo == 'anuncio':
        herramienta, argumentos = 'get_analysis_ad', {'ad_id': nativo}
    elif aviso.entidad_tipo == 'cuenta_publicitaria':
        herramienta, argumentos = 'get_analysis_totals', {}
    else:  # fuente_crm: the dealer's results
        herramienta, argumentos = 'get_analysis_dealer_results', {}
    if herramienta != 'get_work_item' and herramienta not in get_settings().anuncios_tool_set:
        return None
    return {'herramienta': herramienta, 'argumentos': {'project_id': proyecto, **argumentos}}


def permitido(aviso: EventoAviso, photo, registry, niveles, *, person_connection=False) -> bool:
    """Denies by default: a known client, `leer` in the app of the type and the area allowed to the connection."""
    area = 'crm' if aviso.app == 'crm' and (get_settings().consent_areas_v2_enabled or person_connection) else AREAS.get(aviso.app)
    if not aviso.cliente or not area or niveles.get(area) not in ('read', 'write'):
        return False
    return registry.allows(photo.scopes.get(aviso.app, {}).get('leer'), aviso.cliente)


def cursor_de(aviso: EventoAviso) -> str:
    return aviso.ocurrido_en.replace(tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z') + '|' + aviso.id


def leer_cursor(valor: str):
    instante, _, ident = valor.partition('|')
    try:
        momento = datetime.fromisoformat(instante.replace('Z', '+00:00'))
    except ValueError:
        raise ValueError('cursor') from None
    if not ID.fullmatch(ident) or momento.tzinfo is None:
        raise ValueError('cursor')
    return momento.astimezone(timezone.utc).replace(tzinfo=None), ident


def _despues(consulta, cursor: str):
    momento, ident = leer_cursor(cursor)
    return consulta.where((EventoAviso.ocurrido_en < momento)
                          | ((EventoAviso.ocurrido_en == momento) & (EventoAviso.id < ident)))


def cambios(session: Session, *, desde: datetime, cliente: str | None, limite: int, cursor: str | None,
            photo, registry, niveles, person_connection=False):
    """The most recent first, only what the person can read. It does not say how many were removed for lack of permission.

    The permission is checked in Python, so it reads in batches with a stable cursor (`ocurrido_en`, `id`) until it
    fills `limite` or the window ends. If RECORRIDO rows are walked without filling it, it returns the `next_cursor` of
    the last one walked, even if it is not shown: the agent goes on paging and never receives a «nothing» that is not
    true."""
    ahora = datetime.now(timezone.utc)
    desde = max(desde.astimezone(timezone.utc), ahora - VENTANA)
    base = select(EventoAviso).where(EventoAviso.ocurrido_en >= desde.replace(tzinfo=None))
    if cliente:
        base = base.where(EventoAviso.cliente == cliente)
    if cursor:
        base = _despues(base, cursor)
    base = base.order_by(EventoAviso.ocurrido_en.desc(), EventoAviso.id.desc())
    salida, salida_ultimo, siguiente, recorridas, posicion = [], None, None, 0, None
    while siguiente is None:
        lote = session.exec((_despues(base, posicion) if posicion else base).limit(LOTE)).all()
        for aviso in lote:
            recorridas += 1
            if permitido(aviso, photo, registry, niveles, person_connection=person_connection):
                if len(salida) == limite:
                    siguiente = cursor_de(salida_ultimo)
                    break
                salida.append({
                    'id': aviso.id, 'tipo': aviso.tipo, 'version_tipo': aviso.version_tipo,
                    'client_id': aviso.cliente, 'entidad': {'tipo': aviso.entidad_tipo, 'id': aviso.entidad_id},
                    'ocurrido_at': cursor_de(aviso).split('|', 1)[0],
                    'actor': {'tipo': aviso.actor_tipo, 'via': aviso.actor_via},
                    'secuencia': aviso.secuencia, 'datos': json.loads(aviso.datos),
                    'leer_con': _leer_con(aviso, registry.current.get(aviso.cliente))})
                salida_ultimo = aviso
            if recorridas >= RECORRIDO:
                siguiente = cursor_de(aviso)
                break
        if len(lote) < LOTE:
            break  # ventana agotada
        posicion = cursor_de(lote[-1])
    return {'desde': desde.isoformat().replace('+00:00', 'Z'), 'cambios': salida, 'next_cursor': siguiente}
