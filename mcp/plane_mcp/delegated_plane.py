"""Closed data and panel-grant boundary for the pending delegated Plane channel.

This module is not an authentication mechanism or a route. Its caller must verify
and consume a delegation assertion and enforce the connection's consent first.
"""
import asyncio
from contextvars import ContextVar
import re
from datetime import date
from uuid import UUID
from time import monotonic

delegated_pagination = ContextVar('delegated_pagination', default=False)

TOOLS = frozenset({
    'list_projects', 'get_project', 'list_work_items', 'filter_work_items',
    'search_work_items', 'get_work_item', 'get_work_item_by_identifier',
    'list_work_item_steps', 'list_states',
})
COLLECTIONS = frozenset({'list_projects', 'list_work_items', 'filter_work_items',
                         'search_work_items', 'list_work_item_steps', 'list_states'})

COMMON_ARGUMENTS = {'workspace_slug', 'limit', 'cursor', 'detail'}
PROJECT_ARGUMENTS = {'project_id', 'project_identifier'}
ARGUMENTS = {
    'list_projects': COMMON_ARGUMENTS,
    'get_project': {'workspace_slug', 'detail'} | PROJECT_ARGUMENTS,
    'list_work_items': COMMON_ARGUMENTS | PROJECT_ARGUMENTS | {'assignee'},
    'filter_work_items': COMMON_ARGUMENTS | PROJECT_ARGUMENTS | {'assignee', 'state_ids',
        'start_date_from', 'start_date_to', 'target_date_from', 'target_date_to'},
    'search_work_items': {'workspace_slug', 'query', 'limit', 'detail'} | PROJECT_ARGUMENTS,
    'get_work_item': {'workspace_slug', 'work_item_id', 'detail'} | PROJECT_ARGUMENTS,
    'get_work_item_by_identifier': {'workspace_slug', 'identifier', 'detail'},
    'list_work_item_steps': COMMON_ARGUMENTS | PROJECT_ARGUMENTS | {'work_item_id'},
    'list_states': COMMON_ARGUMENTS | PROJECT_ARGUMENTS,
}


def _uuid(value):
    if not isinstance(value, str):
        return None
    try:
        return str(UUID(value)) if str(UUID(value)) == value.lower() else None
    except ValueError:
        return None


def _date(value):
    if not isinstance(value, str) or len(value) != 10:
        return None
    try:
        return value if date.fromisoformat(value).isoformat() == value else None
    except ValueError:
        return None


def _row(name, row):
    if not isinstance(row, dict):
        raise ValueError('Invalid Plane response')
    result = {}
    for key in ('id', 'project_id'):
        value = _uuid(row.get(key))
        if value:
            result[key] = value
    if name in ('list_work_items', 'filter_work_items', 'search_work_items',
                'get_work_item', 'get_work_item_by_identifier'):
        project_value = row.get('project')
        project_alias = _uuid(project_value.get('id')) if isinstance(project_value, dict) else _uuid(project_value)
        if project_alias:
            if 'project_id' in result and result['project_id'] != project_alias:
                raise ValueError('Invalid Plane response')
            result['project_id'] = project_alias
    if name in ('list_projects', 'get_project', 'list_work_items', 'filter_work_items',
                'search_work_items', 'get_work_item', 'get_work_item_by_identifier', 'list_states'):
        if isinstance(row.get('name'), str):
            result['name'] = row['name']
    if name in ('list_work_items', 'filter_work_items', 'search_work_items',
                'get_work_item', 'get_work_item_by_identifier'):
        identifier = row.get('identifier')
        if isinstance(identifier, str) and re.fullmatch(r'[A-Za-z0-9_]{1,64}-[0-9]{1,18}', identifier):
            result['identifier'] = identifier
        for key in ('start_date', 'target_date', 'end_date'):
            value = _date(row.get(key))
            if row.get(key) is not None and not value:
                raise ValueError('Invalid Plane response')
            if value:
                result[key] = value
        state = _uuid(row.get('state'))
        if state:
            result['state'] = state
    elif name == 'list_work_item_steps':
        if row.get('state') not in ('pending', 'done', 'na'):
            raise ValueError('Invalid Plane response')
        result['state'] = row['state']
    elif name == 'list_states':
        if row.get('group') not in ('backlog', 'unstarted', 'started', 'completed', 'cancelled'):
            raise ValueError('Invalid Plane response')
        result['group'] = row['group']
    if 'id' not in result:
        raise ValueError('Invalid Plane response')
    return result


def project(name, body):
    """Return only approved fields; never forward unapproved nested objects.

    Cursor handling is deliberately left to the authenticated channel: a native
    cursor is untrusted text and must not be returned directly to the model.
    """
    if name not in TOOLS or not isinstance(body, dict):
        raise ValueError('Invalid Plane response')
    if name in COLLECTIONS:
        rows = body.get('results')
        if not isinstance(rows, list) or len(rows) > 50:
            raise ValueError('Invalid Plane response')
        incomplete = body.get('_delegated_incomplete') is True
        result = {'results': [_row(name, row) for row in rows],
                  'has_more': incomplete or body.get('next_cursor') is not None}
        if incomplete:
            result['incomplete'] = True
        return result
    return _row(name, body)


async def panel_scope(permissions, person_id):
    """Fetch a fresh panel snapshot and registry; deny if either is unavailable."""
    if not _uuid(person_id) or permissions is None:
        return None
    snapshot = await permissions.snapshot(person_id)
    if snapshot is None or snapshot.scopes.get('mcp', {}).get('leer') != '*':
        return None
    scope = snapshot.scopes.get('plane', {}).get('leer')
    if not scope:
        return None
    registry = await permissions.registry()
    if registry is None:
        return None
    return snapshot, scope, registry


def allows_project(panel, project_id):
    if panel is None or not _uuid(project_id):
        return False
    _, scope, registry = panel
    return registry.allows(scope, project_id)


async def guarded_read(*, enabled, permissions, person_id, name, arguments,
                       consent, invoke, audit, plane_user_id, list_projects=None, resolve_team=None,
                       panel=None):
    """Apply the data boundary after the future channel verifies delegation.

    ``invoke`` must use the verified person's own active Plane connection. There
    is intentionally no route to this helper until the assertion contract exists.
    """
    outcome = 'denied'
    pagination_token = delegated_pagination.set(True)
    try:
        if (enabled is not True or name not in TOOLS or not isinstance(arguments, dict)
                or not await consent(person_id)):
            raise PermissionError('Delegated read unavailable')
        started = monotonic()
        # OikSys agents pass their own, already narrowed scope (oiksys.agents.v2 §5.3).
        panel = panel if panel is not None else await panel_scope(permissions, person_id)
        if panel is None:
            raise PermissionError('Delegated read unavailable')
        resolved_name, resolved_args = await resolve_arguments(
            name, arguments, plane_user_id=plane_user_id, panel=panel, list_projects=list_projects)
        cursor = resolved_args.pop('cursor', None)
        cursor_binding = _cursor_binding(person_id, plane_user_id, name, arguments, resolved_args, panel)
        native_cursor = decode_cursor(cursor, cursor_binding) if cursor is not None else None
        if native_cursor is not None:
            resolved_args['cursor'] = native_cursor
        project_id = resolved_args.get('project_id')
        if project_id is not None and not allows_project(panel, project_id):
            raise PermissionError('Delegated read unavailable')
        if name in {'get_project', 'list_work_items', 'filter_work_items',
                    'get_work_item', 'list_work_item_steps', 'list_states'} and project_id is None:
            raise PermissionError('Delegated read unavailable')
        body = await invoke(resolved_name, resolved_args)
        safe = project(resolved_name, body)
        if name in COLLECTIONS and body.get('next_cursor') is not None:
            safe['next_cursor'] = encode_cursor(body['next_cursor'], cursor_binding)
        if monotonic() - started >= 15:
            raise PermissionError('Delegated read unavailable')
        if name in COLLECTIONS:
            if project_id is not None and any(
                    row.get('project_id') is not None and row['project_id'] != project_id
                    for row in safe['results']):
                raise ValueError('Invalid Plane response')
            if name in {'list_projects', 'search_work_items'}:
                key = 'id' if name == 'list_projects' else 'project_id'
                if any(not _uuid(row.get(key)) for row in safe['results']):
                    raise ValueError('Invalid Plane response')
                safe['results'] = [row for row in safe['results'] if allows_project(panel, row[key])]
        elif project_id is not None and safe.get('project_id') is not None and safe['project_id'] != project_id:
            raise ValueError('Invalid Plane response')
        elif name == 'get_project' and safe['id'] != project_id:
            raise ValueError('Invalid Plane response')
        elif name == 'get_work_item_by_identifier':
            if not allows_project(panel, safe.get('project_id')):
                raise PermissionError('Delegated read unavailable')
        try:
            await asyncio.wait_for(add_team_assignees(resolved_name, body, safe, resolve_team), timeout=1.5)
        except TimeoutError:
            pass  # An unavailable assignee does not discard the work item.
        if monotonic() - started >= 15:
            raise PermissionError('Delegated read unavailable')
        outcome = 'ok'
        return safe
    finally:
        delegated_pagination.reset(pagination_token)
        # Only fixed metadata crosses the audit boundary; no arguments or output.
        await audit(person_id if _uuid(person_id) else None, name if name in TOOLS else 'invalid', outcome)


async def binding_eligible(http, person_id, binding_id, binding_version):
    """Ask the BFF for the current binding; no cached positive decision."""
    import httpx
    if (http is None or not _uuid(person_id) or not _uuid(binding_id)
            or type(binding_version) is not int or binding_version < 1):
        return False
    try:
        response = await http.post('/internal/agent-delegation/v1/check',
            json={'person_id': person_id, 'binding_id': binding_id, 'binding_version': binding_version},
            follow_redirects=False, timeout=3.0)
        if response.status_code != 200 or len(response.content) > 1024:
            return False
        body = response.json()
        return isinstance(body, dict) and set(body) == {'eligible'} and body['eligible'] is True
    except (httpx.HTTPError, ValueError, TypeError, RecursionError):
        return False


def channel_connection(session, profile, binding_id, binding_version):
    """Resolve exactly one active, current WhatsApp-specific Plane connection."""
    from sqlalchemy.exc import SQLAlchemyError
    from sqlmodel import select
    from plane_mcp.agent_connections import same_generation
    from plane_mcp.models import AgentConnection, WhatsappPlaneConnection
    from plane_mcp import permissions

    if (profile is None or profile.member_type != 'team' or not _uuid(profile.user_id)
            or not _uuid(profile.plane_user_id) or not _uuid(profile.generation)
            or not _uuid(binding_id) or type(binding_version) is not int or binding_version < 1):
        return None
    try:
        links = session.exec(select(WhatsappPlaneConnection).where(
            WhatsappPlaneConnection.person_id == profile.user_id,
            WhatsappPlaneConnection.revoked_at.is_(None))).all()
        connections = []
        for link in links:
            connection = session.get(AgentConnection, link.connection_id)
            if connection and connection.revoked_at is None:
                connections.append((link, connection))
        if len(connections) != 1:
            return None
        link, connection = connections[0]
        if ((connection.person_id is not None and connection.person_id != profile.user_id)
                or connection.user_id != profile.plane_user_id or link.plane_generation != profile.generation
                or link.binding_id != binding_id or link.binding_version != binding_version
                or (connection.plane_generation and connection.plane_generation != profile.generation)
                or not connection.plane_token_encrypted
                # A connection of a person ends with their access (oiksys.agent-connections.v1).
                or (connection.person_id and not same_generation(connection, profile))):
            return None
        consent = permissions.effective_permissions(session, profile.user_id, connection.id)
        if connection.person_id:
            permissions.check(consent, 'mcp', 'read')
        permissions.check(consent, 'work', 'read')
        permissions.check(consent, 'structure', 'read')
        return connection
    except (SQLAlchemyError, permissions.PermissionDenied):
        return None


def binding_client(settings):
    """Build the dedicated mTLS client; never use the ordinary HTTP BFF client."""
    import ssl
    from urllib.parse import urlsplit
    import httpx

    try:
        parts = urlsplit(settings.delegation_bff_url)
        if (parts.scheme != 'https' or not parts.hostname or parts.username or parts.password
                or parts.path not in ('', '/') or parts.query or parts.fragment or parts.port is None
                or not all((settings.delegation_bff_ca_file, settings.delegation_bff_client_cert_file,
                            settings.delegation_bff_client_key_file))):
            raise ValueError('invalid delegation authority')
        context = ssl.create_default_context(cafile=settings.delegation_bff_ca_file)
        context.load_cert_chain(settings.delegation_bff_client_cert_file, settings.delegation_bff_client_key_file)
        return httpx.AsyncClient(base_url=settings.delegation_bff_url, verify=context,
                                 trust_env=False, follow_redirects=False)
    except (ValueError, OSError, ssl.SSLError, TypeError):
        raise ValueError('delegation authority unavailable') from None


async def resolve_arguments(name, arguments, *, plane_user_id, panel, list_projects):
    """Resolve channel-only aliases using the current person's Plane connection.

    Call only after verifying the assertion over the *original* arguments and
    loading the current connection and panel snapshot. ``list_projects`` reads
    one native, permission-filtered page with the person's credential.
    """
    import re
    if name not in TOOLS or not isinstance(arguments, dict) or not _uuid(plane_user_id):
        raise PermissionError('Delegated read unavailable')
    args = dict(arguments)
    if set(args) - ARGUMENTS[name]:
        raise PermissionError('Delegated read unavailable')
    if {'assignee_ids', 'assignees', 'recording_assignment'} & args.keys():
        raise PermissionError('Delegated read unavailable')
    has_assignee = 'assignee' in args
    assignee = args.pop('assignee', None)
    if has_assignee:
        if assignee != 'me' or name not in {'list_work_items', 'filter_work_items'}:
            raise PermissionError('Delegated read unavailable')
        name = 'filter_work_items'
        args['assignee_ids'] = [plane_user_id]
    if 'project_identifier' in args:
        code = args.pop('project_identifier')
        if (not isinstance(code, str) or not re.fullmatch(r'[A-Za-z0-9_]{1,64}', code)
                or 'project_id' in args or name not in {'get_project', 'list_work_items',
                    'filter_work_items', 'search_work_items', 'get_work_item',
                    'list_work_item_steps', 'list_states'}):
            raise PermissionError('Delegated read unavailable')
        if not callable(list_projects):
            raise PermissionError('Delegated read unavailable')
        cursor = None
        seen = set()
        matches = set()
        for _ in range(100):
            page = await list_projects(args.get('workspace_slug'), cursor)
            if (not isinstance(page, dict) or page.get('_delegated_incomplete') is True
                    or not isinstance(page.get('results'), list) or len(page['results']) > 50):
                raise PermissionError('Delegated read unavailable')
            for row in page['results']:
                if not isinstance(row, dict):
                    raise PermissionError('Delegated read unavailable')
                identifier = row.get('identifier')
                if isinstance(identifier, str) and identifier.casefold() == code.casefold():
                    project_id = _uuid(row.get('id'))
                    if not project_id:
                        raise PermissionError('Delegated read unavailable')
                    if allows_project(panel, project_id):
                        matches.add(project_id)
            cursor = page.get('next_cursor')
            if cursor is None:
                break
            if not isinstance(cursor, str) or not cursor or len(cursor) > 4096 or cursor in seen:
                raise PermissionError('Delegated read unavailable')
            seen.add(cursor)
        else:
            raise PermissionError('Delegated read unavailable')
        if len(matches) != 1:
            raise PermissionError('Delegated read unavailable')
        args['project_id'] = matches.pop()
    return name, args


async def execute_verified_channel(*, enabled, authenticated_service, assertion, keys, name, arguments,
                                   engine, identity, permissions, binding_http, invoke, list_projects, pilot_person_id):
    """Orchestrate a call after independent transport authentication.

    The not-yet-exposed HTTP channel must authenticate the service and reject
    duplicate headers before entering here. An absent dependency fails closed.
    """
    import hashlib
    from sqlalchemy.exc import SQLAlchemyError
    from sqlmodel import Session
    from plane_mcp import delegation_assertion
    from plane_mcp.models import DelegatedReadAudit
    from plane_mcp.config import get_settings
    from plane_mcp.db import take_limit

    safe_name = name if isinstance(name, str) and name in TOOLS else 'invalid'
    try:
        with Session(engine) as session:
            record = DelegatedReadAudit(tool=safe_name)
            session.add(record)
            session.commit()
            audit_id = record.id
    except SQLAlchemyError:
        raise PermissionError('Delegated read unavailable') from None
    outcome, reason, claims = 'denied', 'authentication', None
    try:
        if enabled is not True or authenticated_service is not True:
            raise PermissionError('Delegated read unavailable')
        claims = delegation_assertion.verify(assertion, keys, name, arguments)
        with Session(engine) as session:
            record = session.get(DelegatedReadAudit, audit_id)
            if record is None:
                raise PermissionError('Delegated read unavailable')
            record.person_id = claims['sub']
            record.binding_id = claims['binding_id']
            record.correlation = hashlib.sha256(claims['jti'].encode('ascii')).hexdigest()
            session.add(record)
            session.commit()
            if not delegation_assertion.consume(session, claims):
                reason = 'replay'
                raise PermissionError('Delegated read unavailable')
            reason = 'rate_limit'
            permitted_rate = take_limit(session, 'whatsapp-delegated-minute', 'bridge',
                                        get_settings().limit_plane_min, 60)
            session.commit()
            if not permitted_rate:
                raise PermissionError('Delegated read unavailable')
        reason = 'pilot'
        if not _uuid(pilot_person_id) or claims['sub'] != pilot_person_id:
            raise PermissionError('Delegated read unavailable')
        reason = 'binding'
        if not await binding_eligible(binding_http, claims['sub'], claims['binding_id'], claims['binding_version']):
            raise PermissionError('Delegated read unavailable')
        reason = 'identity'
        profile = await identity.person(claims['sub'], fresh=True) if identity else None
        if profile is None or profile.user_id != claims['sub']:
            raise PermissionError('Delegated read unavailable')
        with Session(engine) as session:
            connection = channel_connection(session, profile, claims['binding_id'], claims['binding_version'])
            if connection is None:
                reason = 'connection'
                raise PermissionError('Delegated read unavailable')
            connection_id = connection.id
        reason = 'permission'
        async def consent(person_id):
            # Re-read the connection and its consent after the network checks.
            with Session(engine) as session:
                current = channel_connection(session, profile, claims['binding_id'], claims['binding_version'])
                return bool(person_id == profile.user_id and current and current.id == connection_id)
        async def invoke_person(tool, args):
            token = current_delegated_binding.set((claims['binding_id'], claims['binding_version']))
            try:
                return await invoke(connection_id, tool, args)
            finally:
                current_delegated_binding.reset(token)
        async def projects_person(workspace, cursor):
            token = current_delegated_binding.set((claims['binding_id'], claims['binding_version']))
            try:
                return await list_projects(connection_id, workspace, cursor)
            finally:
                current_delegated_binding.reset(token)
        async def no_content_audit(person_id, tool, result):
            return None
        value = await guarded_read(enabled=True, permissions=permissions, person_id=profile.user_id,
            name=name, arguments=arguments, consent=consent, invoke=invoke_person, audit=no_content_audit,
            plane_user_id=profile.plane_user_id, list_projects=projects_person,
            resolve_team=lambda plane_id: active_team_name(identity, plane_id))
        outcome, reason = 'ok', 'allowed'
        return value
    except (PermissionError, ValueError):
        raise PermissionError('Delegated read unavailable') from None
    except Exception:
        outcome = 'error'
        raise PermissionError('Delegated read unavailable') from None
    finally:
        try:
            with Session(engine) as session:
                record = session.get(DelegatedReadAudit, audit_id)
                if record is None:
                    raise PermissionError('Delegated read unavailable')
                record.result, record.reason = outcome, reason
                session.add(record)
                session.commit()
        except SQLAlchemyError:
            raise PermissionError('Delegated read unavailable') from None


async def active_team_name(identity, plane_id):
    """Resolve a native assignee to the active team without forwarding person data."""
    if identity is None or not _uuid(plane_id):
        return None
    try:
        link = await identity.resolve(plane_id, fresh=True)
        if not link:
            return None
        profile = await identity.person(link.user_id, fresh=True)
        if (not profile or profile.member_type != 'team' or profile.plane_user_id != plane_id
                or profile.generation != link.generation or not isinstance(profile.display_name, str)):
            return None
        return profile.display_name
    except Exception:
        return None


async def add_team_assignees(name, body, safe, resolve_team):
    """Attach only verified team names to rows that passed the project guard."""
    if resolve_team is None or name not in {'list_work_items', 'filter_work_items',
            'search_work_items', 'get_work_item', 'get_work_item_by_identifier', 'list_work_item_steps'}:
        return
    source = body.get('results') if name in COLLECTIONS else [body]
    selected = safe.get('results') if name in COLLECTIONS else [safe]
    rows = {}
    for row in source:
        if not isinstance(row, dict) or not _uuid(row.get('id')) or row['id'] in rows:
            raise ValueError('Invalid Plane response')
        rows[row['id']] = row
    cache = {}
    for target in selected:
        original = rows.get(target['id'])
        if original is None:
            raise ValueError('Invalid Plane response')
        values = [original.get('assignee_id')] if name == 'list_work_item_steps' else original.get('assignees', [])
        if not isinstance(values, list) or len(values) > 50:
            continue
        names = []
        for value in values:
            plane_id = _uuid(value.get('id')) if isinstance(value, dict) else _uuid(value)
            if not plane_id:
                continue
            if plane_id not in cache:
                try:
                    cache[plane_id] = await resolve_team(plane_id)
                except Exception:
                    cache[plane_id] = None
            if isinstance(cache[plane_id], str) and cache[plane_id] not in names:
                names.append(cache[plane_id])
        if names:
            target['assignees'] = names


# The HTTP layer sets this only for the lifetime of a single MCP request.
request_assertion = ContextVar('delegated_request_assertion', default=None)
current_delegated_call = ContextVar('delegated_current_call', default=None)
current_delegated_binding = ContextVar('delegated_current_binding', default=None)


def is_service(access):
    return bool(access and access.claims and access.claims.get('service_principal') == 'whatsapp-delegated')


def service_token_valid(token):
    """Read a separate revocable service credential, with the same file rules as v1."""
    import hmac
    import os
    import stat
    from plane_mcp.config import get_settings
    from plane_mcp import project_status, tokens
    path = get_settings().delegation_service_token_file
    if (not get_settings().delegated_plane_enabled or not path or not isinstance(token, str)
            or token.startswith((tokens.ACCESS_PREFIX, tokens.REFRESH_PREFIX, tokens.CODE_PREFIX))
            or project_status.valid_token(token)):
        return False
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.geteuid():
                return False
            secret = stream.read(513).strip()
        return 32 <= len(secret) <= 512 and hmac.compare_digest(token.encode('utf-8'), secret)
    except (OSError, ValueError, UnicodeError):
        return False


def public_keys(path):
    """Load configured Ed25519 JWKs; key material is never taken from requests."""
    import base64
    import json
    from pathlib import Path
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    try:
        raw = Path(path).read_bytes()
        if len(raw) > 8192:
            raise ValueError
        data = json.loads(raw, object_pairs_hook=_unique_keys)
        if not isinstance(data, dict) or set(data) != {'keys'} or not isinstance(data['keys'], list) or not 1 <= len(data['keys']) <= 2:
            raise ValueError
        result = {}
        for item in data['keys']:
            if (not isinstance(item, dict) or set(item) != {'kty', 'crv', 'kid', 'x'} or item['kty'] != 'OKP'
                    or item['crv'] != 'Ed25519' or not isinstance(item['kid'], str) or not item['kid']
                    or item['kid'] in result or not isinstance(item['x'], str)
                    or not re.fullmatch(r'[A-Za-z0-9_-]{43}', item['x'])):
                raise ValueError
            raw_key = base64.urlsafe_b64decode(item['x'] + '=')
            if base64.urlsafe_b64encode(raw_key).rstrip(b'=').decode() != item['x']:
                raise ValueError
            result[item['kid']] = Ed25519PublicKey.from_public_bytes(raw_key)
        return result
    except (OSError, ValueError, TypeError, UnicodeError, RecursionError):
        raise ValueError('Delegated service unavailable') from None


def _unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def tool_schema(tool):
    """Publish only delegated parameters, without changing ordinary MCP tools."""
    import copy
    schema = copy.deepcopy(tool.input_schema)
    properties = schema.get('properties', {})
    for field in set(properties) - ARGUMENTS[tool.name]:
        properties.pop(field, None)
    if tool.name in {'list_work_items', 'filter_work_items'}:
        properties['assignee'] = {'type': 'string', 'enum': ['me']}
    if tool.name in {'get_project', 'list_work_items', 'filter_work_items', 'search_work_items',
                     'get_work_item', 'list_work_item_steps', 'list_states'}:
        properties['project_identifier'] = {'type': 'string', 'pattern': '^[A-Za-z0-9_]{1,64}$'}
        schema['required'] = [field for field in schema.get('required', []) if field != 'project_id']
    if 'cursor' in properties:
        properties['cursor'] = {'type': 'string', 'maxLength': 4096}
    schema['additionalProperties'] = False
    return tool.model_copy(update={'input_schema': schema})


async def grant_existing_connection(*, session, identity, binding_http, person_id, binding_id,
                                    binding_version, connection_id, pilot_person_id):
    """Operator-only primitive: grant one specific, already existing connection.

    The calling command must be restricted to the reviewed operator order. It
    never creates a Plane credential and never chooses a connection implicitly.
    """
    from sqlalchemy.exc import SQLAlchemyError
    from plane_mcp.models import AgentConnection, DelegatedReadAudit, WhatsappPlaneConnection
    if (not _uuid(person_id) or person_id != pilot_person_id or not _uuid(binding_id) or type(binding_version) is not int
            or binding_version < 1 or not isinstance(connection_id, str) or not connection_id):
        return False
    try:
        if not await binding_eligible(binding_http, person_id, binding_id, binding_version):
            return False
        profile = await identity.person(person_id, fresh=True)
        if (not profile or profile.user_id != person_id or profile.member_type != 'team'
                or not _uuid(profile.plane_user_id) or not _uuid(profile.generation)):
            return False
        connection = session.get(AgentConnection, connection_id)
        if (not connection or connection.revoked_at is not None or connection.user_id != profile.plane_user_id
                or (connection.person_id is not None and connection.person_id != person_id)
                or (connection.plane_generation and connection.plane_generation != profile.generation)
                or not connection.plane_token_encrypted):
            return False
        grant = session.get(WhatsappPlaneConnection, person_id)
        if grant and grant.revoked_at is None:
            return False
        if grant is None:
            grant = WhatsappPlaneConnection(person_id=person_id, connection_id=connection_id,
                plane_generation=profile.generation, binding_id=binding_id, binding_version=binding_version)
        else:
            grant.connection_id, grant.plane_generation = connection_id, profile.generation
            grant.binding_id, grant.binding_version, grant.revoked_at = binding_id, binding_version, None
        session.add(grant)
        session.add(DelegatedReadAudit(person_id=person_id, binding_id=binding_id, service='operator',
                                       tool='consent', result='ok', reason='consent_granted'))
        session.commit()
        return True
    except (SQLAlchemyError, ValueError, TypeError):
        session.rollback()
        return False


def revoke_existing_connection(*, session, person_id, connection_id):
    """Revoke only the channel grant; the person's ordinary connection stays intact."""
    from datetime import datetime, timezone
    from sqlalchemy.exc import SQLAlchemyError
    from plane_mcp.models import DelegatedReadAudit, WhatsappPlaneConnection
    if not _uuid(person_id) or not isinstance(connection_id, str) or not connection_id:
        return False
    try:
        grant = session.get(WhatsappPlaneConnection, person_id)
        if not grant or grant.revoked_at is not None or grant.connection_id != connection_id:
            return False
        grant.revoked_at = datetime.now(timezone.utc)
        session.add(grant)
        session.add(DelegatedReadAudit(person_id=person_id, binding_id=grant.binding_id, service='operator',
                                       tool='consent', result='ok', reason='consent_revoked'))
        session.commit()
        return True
    except SQLAlchemyError:
        session.rollback()
        return False


def _cursor_binding(person_id, plane_user_id, name, original, resolved, panel):
    return {'person': person_id, 'plane_user': plane_user_id, 'tool': name,
            'arguments': {k: v for k, v in original.items() if k != 'cursor'},
            'resolved': {k: v for k, v in resolved.items() if k != 'cursor'},
            'etag': panel[0].etag, 'revision': panel[2].revision}


def encode_cursor(native, binding):
    import json
    from cryptography.fernet import Fernet
    from plane_mcp.config import get_settings
    if not isinstance(native, str) or not native or len(native) > 4096:
        raise ValueError('Invalid continuation')
    payload = json.dumps({'binding': binding, 'native': native}, sort_keys=True, separators=(',', ':')).encode()
    if len(payload) > 2048:
        raise ValueError('Invalid continuation')
    return Fernet(get_settings().encryption_key.encode()).encrypt(payload).decode()


def decode_cursor(value, binding):
    import json
    from cryptography.fernet import Fernet, InvalidToken
    from plane_mcp.config import get_settings
    if not isinstance(value, str) or not value or len(value) > 4096:
        raise ValueError('Invalid continuation')
    try:
        payload = json.loads(Fernet(get_settings().encryption_key.encode()).decrypt(value.encode(), ttl=900))
        if (not isinstance(payload, dict) or set(payload) != {'binding', 'native'} or payload['binding'] != binding
                or not isinstance(payload['native'], str) or not payload['native'] or len(payload['native']) > 4096):
            raise ValueError
        return payload['native']
    except (InvalidToken, UnicodeError, ValueError, TypeError, RecursionError):
        raise ValueError('Invalid continuation') from None
