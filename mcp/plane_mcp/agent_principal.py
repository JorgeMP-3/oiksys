"""OikSys agents as MCP principals (oiksys.agents.v2 §5).

The bridge of ``oiksys-agent`` calls with its own service credential
(``agent-bridge``) and a fresh signed assertion per tool call naming the
agent, its generation, the run and the run's interlocutor. Nothing here is
cached as a positive decision: every call verifies the assertion, consumes its
``jti``, asks the Agentes module for the agent's current authority, applies the
read-only ceiling and checks Permisos for the agent and, in a conversation, for
the person who wrote. Plane reads use a dedicated read-only service bot and the
delegation v1 field allowlist; never a person's connection.
"""
import hashlib
import hmac
import os
import re
import stat
from contextvars import ContextVar
from types import SimpleNamespace

import httpx

SERVICE = 'agent-bridge'
HEADER = b'oiksys-agent'
DENIED = 'Agent call unavailable'
SCHEMA = 'oiksys.agents.v2'
STATUS_ARGUMENTS = frozenset({'query', 'project', 'app', 'topic', 'due_after', 'due_before', 'limit'})

# Set only by the HTTP layer for one request, and by this module around one Plane read.
request_assertion = ContextVar('agent_request_assertion', default=None)
current_bot_call = ContextVar('agent_bot_call', default=None)


def _uuid(value):
    from plane_mcp.delegation_assertion import _uuid as strict
    return value if strict(value) else None


def _secret(path, *, minimum):
    """Read a 0600 regular file owned by this process; None on any doubt."""
    if not path:
        return None
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.geteuid():
                return None
            value = stream.read(513).strip().decode('utf-8')
        return value if minimum <= len(value) <= 512 else None
    except (OSError, ValueError, UnicodeError):
        return None


def enabled():
    from plane_mcp.config import get_settings
    return get_settings().agents_v2_enabled is True


def token_matches(token):
    """True when the bearer is the bridge's agent credential, with the flag on (collisions included)."""
    from plane_mcp import tokens
    from plane_mcp.config import get_settings
    if (not enabled() or not isinstance(token, str)
            or token.startswith((tokens.ACCESS_PREFIX, tokens.REFRESH_PREFIX, tokens.CODE_PREFIX))):
        return False
    secret = _secret(get_settings().agent_bridge_token_file, minimum=32)
    return bool(secret) and hmac.compare_digest(token.encode('utf-8'), secret.encode('utf-8'))


def collides(token):
    """A credential shared with another service principal: refused for every principal."""
    from plane_mcp import delegated_plane, project_status
    return bool(project_status.valid_token(token) or delegated_plane.service_token_valid(token))


def service_token_valid(token):
    """True only for the bridge's agent credential, with the flag on and no collision."""
    return token_matches(token) and not collides(token)


# The TLS front shares the MCP's network namespace and dials 127.0.0.1:8000; the public route arrives
# through the published port on the container's address. Only the former may carry an agent call.
LOOPBACK = frozenset({'127.0.0.1', '::1'})


def trusted_ingress(scope):
    server = scope.get('server')
    return isinstance(server, (tuple, list)) and len(server) == 2 and server[0] in LOOPBACK


def is_service(access):
    return bool(access and access.claims and access.claims.get('service_principal') == SERVICE)


def bot_credential():
    from plane_mcp.config import get_settings
    return _secret(get_settings().agent_plane_token_file, minimum=16)


def module_token():
    from plane_mcp.config import get_settings
    return _secret(get_settings().agentes_service_token_file, minimum=32)


def authority_client():
    """The internal listener (:8081) that routes the authority check to the Agentes module."""
    from plane_mcp.config import get_settings
    return httpx.AsyncClient(base_url=get_settings().oiksys_bff_url, trust_env=False, follow_redirects=False)


def parse_authority(body, claims):
    """Validate the module's answer against the assertion; returns the agent's tools."""
    from plane_mcp.agent_assertion import CEILING, valid_agent_id
    if (not isinstance(body, dict) or body.get('schema_version') != SCHEMA
            or body.get('agent_id') != claims['agent_id'] or not valid_agent_id(body.get('agent_id'))
            or body.get('state') != 'active' or body.get('class') not in ('team', 'tasks')
            or not _uuid(body.get('generation_id')) or body['generation_id'] != claims['generation_id']):
        raise PermissionError('authority')
    tools = body.get('tools')
    if (not isinstance(tools, list) or len(tools) > 64 or not all(isinstance(t, str) for t in tools)
            or len(set(tools)) != len(tools)):
        raise PermissionError('authority')
    run = body.get('run')
    if (not isinstance(run, dict) or run.get('run_id') != claims['run_id'] or run.get('open') is not True
            or run.get('trigger_kind') not in ('message', 'schedule', 'event')):
        raise PermissionError('run')
    person = run.get('person_id')
    if person is not None and not _uuid(person):
        raise PermissionError('run')
    if person != claims['person'] or (run['trigger_kind'] == 'message') != (person is not None):
        raise PermissionError('person')
    return frozenset(tools) & CEILING


async def authority(http, claims):
    """The agent's current authority from the Agentes module; no positive cache."""
    token = module_token()
    if not token:
        raise PermissionError('authority')
    try:
        response = await http.get('/internal/agentes/v2/authority/' + claims['agent_id'],
                                  params={'run': claims['run_id']},
                                  headers={'Authorization': 'Bearer ' + token},
                                  follow_redirects=False, timeout=3.0)
        if response.status_code != 200 or len(response.content) > 65536:
            raise PermissionError('authority')
        body = response.json()
    except (httpx.HTTPError, ValueError):
        raise PermissionError('authority') from None
    return parse_authority(body, claims)


class _Intersection:
    """Registry view where a project passes only if both scopes allow it."""

    def __init__(self, registry, person_scope):
        self._registry = registry
        self._person_scope = person_scope
        self.revision = registry.revision

    def allows(self, scope, project):
        # Unlike a person's panel, an agent never reads a project without one unambiguous OikSys client.
        from plane_mcp.delegation_assertion import _uuid as strict
        if not (isinstance(project, str) and strict(project) and project not in self._registry.ambiguous
                and str(self._registry.owners.get(project, '')).startswith('cl_')):
            return False
        if not self._registry.allows(scope, project):
            return False
        return self._person_scope is None or self._registry.allows(self._person_scope, project)


async def plane_panel(permissions, agent_id, person):
    """The agent's ``plane · leer`` scope, narrowed by the interlocutor's; None denies."""
    if permissions is None:
        return None
    agent = await permissions.agent_snapshot(agent_id)
    scope = agent and agent.scopes.get('plane', {}).get('leer')
    if not scope:
        return None
    person_scope, person_etag = None, ''
    if person is not None:
        # The interlocutor's own reading rights, without requiring their ``mcp`` grant:
        # they are talking to an OikSys agent, not connecting their own.
        snapshot = await permissions.snapshot(person)
        person_scope = snapshot and snapshot.scopes.get('plane', {}).get('leer')
        if not person_scope:
            return None
        person_etag = snapshot.etag
    registry = await permissions.registry()
    if registry is None:
        return None
    return SimpleNamespace(etag=agent.etag + person_etag), scope, _Intersection(registry, person_scope)


def _audit(engine, audit_id=None, **fields):
    from sqlalchemy.exc import SQLAlchemyError
    from sqlmodel import Session
    from plane_mcp.models import AgentCallAudit
    try:
        with Session(engine) as session:
            record = session.get(AgentCallAudit, audit_id) if audit_id else AgentCallAudit()
            if record is None:
                raise PermissionError('audit')
            for key, value in fields.items():
                setattr(record, key, value)
            session.add(record)
            session.commit()
            return record.id
    except SQLAlchemyError:
        raise PermissionError('audit') from None


async def execute(*, assertion, keys, name, arguments, engine, authority_http, permissions,
                  read_status, read_plane):
    """Authorize and run one agent call. Every failure is the same opaque denial.

    ``read_status(arguments)`` runs ``get_project_status``; ``read_plane(panel,
    name, arguments, plane_user_id)`` runs one Plane read inside the boundary.
    The HTTP layer has already authenticated the ``agent-bridge`` service.
    """
    from plane_mcp import agent_assertion
    from plane_mcp.config import get_settings
    from plane_mcp.db import take_limit
    from sqlmodel import Session

    safe_name = name if isinstance(name, str) and name in agent_assertion.CEILING else 'invalid'
    audit_id = _audit(engine, tool=safe_name)
    outcome, reason = 'denied', 'assertion'
    try:
        if not enabled() or not assertion:
            raise PermissionError('preflight')
        claims = agent_assertion.verify(assertion, keys, name, arguments)
        _audit(engine, audit_id, agent_id=claims['agent_id'], generation_id=claims['generation_id'],
               run_id=claims['run_id'], person_id=claims['person'],
               correlation=hashlib.sha256(claims['jti'].encode('ascii')).hexdigest())
        with Session(engine) as session:
            if not agent_assertion.consume(session, claims):
                reason = 'replay'
                raise PermissionError(reason)
            permitted = take_limit(session, 'agent-minute', claims['agent_id'], get_settings().limite_plane_min, 60)
            session.commit()
        if not permitted:
            reason = 'rate_limit'
            raise PermissionError(reason)
        reason = 'authority'
        tools = await authority(authority_http, claims)
        reason = 'tool'
        if name not in tools:
            raise PermissionError(reason)
        if name == 'get_project_status':
            reason = 'arguments'
            if not isinstance(arguments, dict) or set(arguments) - STATUS_ARGUMENTS:
                raise PermissionError(reason)
            value = await read_status(arguments)
        else:
            reason = 'arguments'
            if not isinstance(arguments, dict) or 'assignee' in arguments:
                raise PermissionError(reason)  # An agent has no «me».
            reason = 'plane_unavailable'
            plane_user = _uuid(get_settings().agent_plane_user_id)
            if not plane_user or not bot_credential():
                raise PermissionError(reason)
            reason = 'permission'
            panel = await plane_panel(permissions, claims['agent_id'], claims['person'])
            if panel is None:
                raise PermissionError(reason)
            subject = 'agent:' + claims['agent_id'] + ':' + (claims['person'] or '-')
            value = await read_plane(panel, name, arguments, plane_user, subject)
        outcome, reason = 'ok', 'allowed'
        return value
    except (PermissionError, ValueError):
        raise PermissionError(DENIED) from None
    except Exception:
        outcome = 'error'
        raise PermissionError(DENIED) from None
    finally:
        _audit(engine, audit_id, result=outcome, reason=reason)


def valid_header_value(value):
    return isinstance(value, str) and 0 < len(value) <= 8192 and re.fullmatch(r'[A-Za-z0-9_.-]+', value) is not None
