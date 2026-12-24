"""Optional discovery, limited to the service doors of a fixed snapshot."""
from collections import OrderedDict
import json
import logging
from pathlib import Path
import re
from time import monotonic

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import Tool, ToolAnnotations

from plane_mcp import anuncios
from plane_mcp.oiksys_permissions import _uuid

# Derived from the doors declared in the pinned OpenAPI files of OikSys.
GEMELAS = json.loads((Path(__file__).parent / 'catalogo/gemelas.json').read_text())
LOG = logging.getLogger(__name__)
_UNKNOWN = set()
_PARAM = re.compile(r'\{([a-z][a-z0-9_]*)\}')
_SEGMENT = re.compile(r'[A-Za-z0-9_-]{1,128}')
_CLIENT = re.compile(r'cl_[0-9a-hjkmnp-tv-z]{26}')


def name_for(key):
    ident, version = key.rsplit('@', 1)
    return 'cap_' + ident + '_v' + version


def twins():
    return GEMELAS['gemelas']

class Client:
    def __init__(self, http, clock=monotonic):
        self.http, self.clock, self.cache = http, clock, OrderedDict()

    async def available(self, person):
        if not _uuid(person):
            return []
        started = self.clock()
        cached = self.cache.get(person)
        if cached and started < cached[0]:
            self.cache.move_to_end(person)
            return cached[1]
        self.cache.pop(person, None)
        try:
            response = await self.http.get('/internal/capacidades/v1/personas/' + person, timeout=3, follow_redirects=False)
            if response.status_code != 200 or len(response.content) > 1_000_000:
                raise ValueError('catálogo indisponible')
            data = response.json()
            if (not isinstance(data, dict) or data.get('schema_version') != 'oiksys.capacidades-disponibles.v1'
                    or not isinstance(data.get('capacidades'), list) or len(data['capacidades']) > 5000
                    or self.clock() >= started + 15):
                raise ValueError('catálogo inválido')
            entries = data['capacidades']
            if any(not isinstance(e, dict) or not isinstance(e.get('id'), str) or not isinstance(e.get('version'), str)
                   for e in entries) or len({(e['id'], e['version']) for e in entries}) != len(entries):
                raise ValueError('catálogo inválido')
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            return []
        self.cache[person] = (started + 15, entries)
        if len(self.cache) > 4096:
            self.cache.popitem(last=False)
        return entries


def eligible(entries, photo, routes):
    if photo.scopes.get('mcp', {}).get('leer') != '*':
        return {}
    result = {}
    for entry in entries:
        key = entry['id'] + '@' + entry['version']
        twin = routes.get(key)
        if not twin:
            if key not in _UNKNOWN and len(_UNKNOWN) < 4096:
                LOG.warning('Capacidad sin gemela de servicio conocida: %s', key[:120])
                _UNKNOWN.add(key)
            continue
        meta = twin['meta']
        if (not isinstance(entry.get('descripcion'), str) or len(entry['descripcion']) > 2000
                or entry.get('metodo') != 'GET' or entry.get('ruta') != twin['ruta']
                or any(entry.get(k) != meta.get(k) for k in ('dueno', 'contrato', 'permisos', 'por_cliente'))
                or not isinstance(meta.get('permisos'), list) or not meta['permisos']
                or any(not isinstance(p, str) or not p.endswith(':leer') or not photo.scopes.get(p[:-5], {}).get('leer')
                       for p in meta['permisos'])):
            continue
        name = name_for(key)
        if len(name) <= 100:
            result[name] = (entry, twin)
    return result


def tool(name, entry, twin):
    params = _PARAM.findall(twin['ruta'])
    return Tool(name=name, description=entry.get('descripcion') or entry['id'],
                inputSchema={'type': 'object', 'properties': {p: {'type': 'string'} for p in params},
                             'required': params, 'additionalProperties': False},
                annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False))


async def invoke(bridge, person, entry, twin, arguments):
    params = _PARAM.findall(twin['ruta'])
    if not isinstance(arguments, dict) or set(arguments) != set(params):
        raise ToolError('Invalid capability arguments')
    if any(not isinstance(v, str) or not _SEGMENT.fullmatch(v) for v in arguments.values()):
        raise ToolError('Invalid capability arguments')
    client = arguments.get('client_id') if entry['por_cliente'] else None
    if entry['por_cliente'] and (not client or not _CLIENT.fullmatch(client)):
        raise ToolError('Invalid capability client')
    for permission in entry['permisos']:
        app, action = permission.split(':')
        if not await bridge._permissions.allows(person.user_id, app, action, client, generation=person.generation):
            raise ToolError('Permission denied')
    path = _PARAM.sub(lambda m: arguments[m[1]], twin['servicio'])
    return await anuncios.get(bridge, path[len(anuncios.ROOT):], root=True)
