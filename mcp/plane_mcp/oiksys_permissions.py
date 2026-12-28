"""Fail-closed queries to the portal's permissions contract."""
from collections import OrderedDict
from dataclasses import dataclass, field
import logging
import re
from time import monotonic
from uuid import UUID

import httpx


SCHEMA = 'oiksys.permisos.v1'
APPS = frozenset({'plane', 'anuncios', 'crm', 'tableros', 'mcp', 'clientes'})
ACTIONS = frozenset({'leer', 'editar', 'borrar'})
AGENT_APPS = frozenset({'plane', 'anuncios', 'crm', 'tableros'})
MAX_AGE = 15.0
MAX_ENTRIES = 4096
# The answer about a person. The portal saves up to 1,000 clients in the list «Clientes» and gives that list to every
# application that has «all», so it is much longer than what was saved. The same room as the registry of clients.
MAX_ANSWER = 4_000_000
MAX_CLIENTS = 10_000


def _uuid(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = UUID(value)
    except ValueError:
        return None
    return str(parsed) if str(parsed) == value.lower() else None


def _client_id(value, *, directory=False):
    if isinstance(value, str) and re.fullmatch(r'cl_[0-9a-hjkmnp-tv-z]{26}', value):
        return value
    return None if directory else _uuid(value)


@dataclass(frozen=True)
class _Entry:
    permitted: bool
    etag: str | None
    expires: float


@dataclass(frozen=True)
class PermissionSnapshot:
    etag: str
    scopes: dict
    role: str | None = None


@dataclass(frozen=True)
class RegistrySnapshot:
    revision: int
    ids: frozenset
    owners: dict
    ambiguous: frozenset
    current: dict = field(default_factory=dict)  # cl_… -> Plane project linked today
    names: dict = field(default_factory=dict)  # cl_… -> visible name, which need not be unique

    def named(self, matches):
        """Every client whose name satisfies ``matches``. One without a readable name could be any of them."""
        return sorted(cid for cid in self.ids if cid not in self.names or matches(self.names[cid]))

    def canonical(self, value):
        if isinstance(value, str) and value.startswith('cl_'):
            return value if value in self.ids else None
        project = _uuid(value)
        if not project or project in self.ambiguous:
            return None
        return self.owners.get(project, 'plane:' + project)

    def allows(self, scope, project):
        target = self.canonical(project)
        if target is None:
            return False
        if scope == '*':
            return True
        return isinstance(scope, (list, frozenset)) and any(self.canonical(item) == target for item in scope)


class _TooLong(ValueError):
    """More than this connector takes. It denies, as any other fault, and is the only one that the log names: whoever
    administers cannot see it in the portal, where the person has their permissions."""


class PermissionClient:
    """The server gets the person from an authenticated link, never from the agent."""

    def __init__(self, http: httpx.AsyncClient, clock=monotonic):
        self._http = http
        self._clock = clock
        self._cache = OrderedDict()

    async def registry(self):
        try:
            response = await self._http.get('/internal/client-registry/v1/clients', follow_redirects=False, timeout=3.0)
            if response.status_code != 200 or len(response.content) > 4_000_000:
                raise ValueError('registro indisponible')
            body = response.json()
            if (not isinstance(body, dict) or body.get('schema_version') != 'oiksys.client-registry.v1'
                    or type(body.get('revision')) is not int or body['revision'] < 0
                    or not isinstance(body.get('clients'), list) or len(body['clients']) > 10000):
                raise ValueError('registro inválido')
            ids, owners, ambiguous, current, names = set(), {}, set(), {}, {}
            for client in body['clients']:
                if not isinstance(client, dict):
                    raise ValueError('cliente inválido')
                cid, history, plane = client.get('id'), client.get('plane_history'), client.get('plane')
                if not isinstance(cid, str) or not cid.startswith('cl_') or _client_id(cid) != cid or cid in ids or not isinstance(history, list):
                    raise ValueError('cliente inválido')
                ids.add(cid)
                if isinstance(client.get('name'), str) and client['name'].strip():
                    names[cid] = client['name']
                projects = list(history)
                if plane is not None:
                    if not isinstance(plane, dict):
                        raise ValueError('vínculo inválido')
                    projects.append(plane.get('project_id'))
                    if _uuid(plane.get('project_id')):
                        current[cid] = _uuid(plane.get('project_id'))
                for value in projects:
                    project = _uuid(value)
                    if not project:
                        raise ValueError('proyecto inválido')
                    if project in owners and owners[project] != cid:
                        ambiguous.add(project)
                    else:
                        owners[project] = cid
            return RegistrySnapshot(body['revision'], frozenset(ids), owners, frozenset(ambiguous), current, names)
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            return None

    async def snapshot(self, person):
        person = _uuid(person)
        if not person:
            return None
        started = self._clock()
        try:
            response = await self._http.get('/internal/permisos/v1/personas/' + person,
                                            follow_redirects=False, timeout=3.0)
            if response.status_code != 200:
                raise ValueError('foto indisponible')
            if len(response.content) > MAX_ANSWER:
                raise _TooLong(f'{len(response.content)} bytes, at most {MAX_ANSWER}')
            body, etag = response.json(), response.headers.get('etag')
            if (not isinstance(body, dict) or body.get('schema_version') != SCHEMA
                    or body.get('user_id') != person or body.get('member_type') != 'team'
                    or not isinstance(body.get('permisos'), dict) or not isinstance(etag, str)
                    or len(etag) > 256 or not re.fullmatch(r'"[A-Za-z0-9_-]+"', etag)
                    or self._clock() >= started + MAX_AGE):
                raise ValueError('foto inválida o vencida')
            scopes = {}
            for app, actions in body['permisos'].items():
                # A wildcard service sees modules that this connector cannot use.
                if app not in APPS:
                    continue
                if not isinstance(actions, dict):
                    raise ValueError('aplicación inválida')
                scopes[app] = {}
                for action, value in actions.items():
                    if action not in ACTIONS or (app == 'clientes' and action != 'leer'):
                        raise ValueError('invalid action')
                    if isinstance(value, list) and len(value) > MAX_CLIENTS:
                        raise _TooLong(f'{len(value)} clients in {app}, at most {MAX_CLIENTS}')
                    if value == '*':
                        scopes[app][action] = '*'
                    elif (app != 'mcp' and isinstance(value, list) and value
                          and all(isinstance(item, str) and _client_id(item, directory=app == 'clientes') == item
                                  for item in value) and len(set(value)) == len(value)):
                        scopes[app][action] = frozenset(value)
                    else:
                        raise ValueError('alcance inválido')
            role = body.get('role')
            if role is not None and (not isinstance(role, str) or len(role) > 128):
                raise ValueError('invalid role')
            return PermissionSnapshot(etag, scopes, role)
        except _TooLong as error:
            logging.getLogger(__name__).warning('permissions_too_long: a person is denied everything (%s)', error)
            return None
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            return None

    async def agent_snapshot(self, agent_id):
        """Fresh grants of an OikSys agent (oiksys.agents.v2 §3.5); None denies.

        Keep only applications supported by this connector. For those,
        an agent can hold only ``leer`` and malformed grants deny the snapshot.
        """
        from plane_mcp.agent_assertion import valid_agent_id
        if not valid_agent_id(agent_id):
            return None
        started = self._clock()
        try:
            response = await self._http.get('/internal/permisos/v1/agentes/' + agent_id,
                                            follow_redirects=False, timeout=3.0)
            if response.status_code != 200 or len(response.content) > 65536:
                raise ValueError('foto indisponible')
            body, etag = response.json(), response.headers.get('etag')
            if (not isinstance(body, dict) or body.get('schema_version') != SCHEMA
                    or body.get('agent_id') != agent_id or body.get('state') != 'active'
                    or not isinstance(body.get('permisos'), dict)
                    or self._clock() >= started + MAX_AGE):
                raise ValueError('foto inválida o vencida')
            if etag is not None and (not isinstance(etag, str) or len(etag) > 256
                                     or not re.fullmatch(r'"[A-Za-z0-9_-]+"', etag)):
                raise ValueError('etag inválido')
            scopes = {}
            for app, actions in body['permisos'].items():
                if app not in AGENT_APPS:
                    continue
                if not isinstance(actions, dict) or set(actions) - {'leer'}:
                    raise ValueError('aplicación o acción inválida')
                value = actions.get('leer')
                if value is None:
                    continue
                if value == '*':
                    scopes[app] = {'leer': '*'}
                elif (isinstance(value, list) and 1 <= len(value) <= 500
                      and all(_client_id(item) == item for item in value) and len(set(value)) == len(value)):
                    scopes[app] = {'leer': frozenset(value)}
                elif value == []:
                    continue
                else:
                    raise ValueError('alcance inválido')
            return PermissionSnapshot(etag or '"agent"', scopes, None)
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            return None

    async def allows(self, person, app, action, client=None, generation=None):
        if not await self.check(person, 'mcp', action, generation=generation):
            return False
        if app == 'mcp':
            return client is None
        return await self.check(person, app, action, client, generation=generation)

    async def check(self, person, app, action, client=None, generation=None):
        person = _uuid(person)
        client_id = _client_id(client, directory=app == 'clientes') if client is not None else None
        if (not person or not isinstance(app, str) or app not in APPS
                or not isinstance(action, str) or action not in ACTIONS
                or (app == 'clientes' and action != 'leer')
                or (client is not None and not client_id)):
            return False
        if app == 'mcp' and client is not None:
            return False
        if generation is not None and not _uuid(generation):
            return False
        key = (person, app, action, client_id, generation)
        started = self._clock()
        previous = self._cache.get(key)
        if previous and started < previous.expires:
            self._cache.move_to_end(key)
            return previous.permitted
        params = {'persona': person, 'app': app, 'accion': action}
        if client_id:
            params['cliente'] = client_id
        headers = {'If-None-Match': previous.etag} if previous and previous.etag else {}
        try:
            response = await self._http.get('/internal/permisos/v1/comprobar', params=params, headers=headers,
                                            follow_redirects=False, timeout=3.0)
            if response.status_code == 304 and previous and previous.etag and response.headers.get('etag') == previous.etag:
                permitted = previous.permitted
                etag = previous.etag
            elif response.status_code == 200:
                if len(response.content) > 65536:
                    raise ValueError('respuesta de permisos demasiado grande')
                body = response.json()
                if (not isinstance(body, dict) or body.get('schema_version') != SCHEMA
                        or type(body.get('permitido')) is not bool
                        or body.get('fuente') not in ('rol', 'persona', 'ninguna')
                        or (body.get('permitido') is True and body.get('fuente') == 'ninguna')):
                    raise ValueError('respuesta de permisos inválida')
                permitted = body['permitido']
                etag = response.headers.get('etag')
            else:
                raise ValueError('servicio de permisos indisponible')
            if self._clock() >= started + MAX_AGE:
                raise ValueError('respuesta de permisos vencida')
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            self._cache.pop(key, None)
            return False
        self._cache[key] = _Entry(permitted, etag, started + MAX_AGE)
        self._cache.move_to_end(key)
        if len(self._cache) > MAX_ENTRIES:
            self._cache.popitem(last=False)
        return permitted
