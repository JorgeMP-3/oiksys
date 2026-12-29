"""Lists filtered with a snapshot of permissions; the cursor does not reveal the native paging."""
import json

from cryptography.fernet import Fernet, InvalidToken
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import CallToolResult, TextContent

from plane_mcp.config import get_settings
from plane_mcp.oiksys_permissions import _uuid
from plane_mcp import anuncios

CATALOGS = {'list_analysis_clients': 'anuncios'}
PERSONAL = 'whoami'
CLIENT_CHANGES = 'list_client_changes'  # notices from Eventos; each one is filtered with the snapshot and the registry
MAX_PAGES = 100


def result(body):
    return CallToolResult(content=[TextContent(type='text', text=json.dumps(body, ensure_ascii=False, separators=(',', ':')))],
                          structured_content=body)


def arguments_for(name, arguments):
    if not isinstance(arguments, dict):
        raise ToolError('Invalid listing request')
    allowed = {'detail'} if name == PERSONAL else {'workspace_slug', 'limit', 'cursor', 'detail'}
    if set(arguments) - allowed:
        raise ToolError('Invalid listing request')
    base = {k: v for k, v in arguments.items() if k != 'cursor'}
    if 'detail' in base and type(base['detail']) is not bool:
        raise ToolError('Invalid listing request')
    if name != PERSONAL:
        import re
        if not isinstance(base.get('workspace_slug'), str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', base['workspace_slug']):
            raise ToolError('Invalid listing request')
        if 'limit' in base and (type(base['limit']) is not int or not 1 <= base['limit'] <= 50):
            raise ToolError('Invalid listing request')
    return base


def cipher():
    return Fernet(get_settings().encryption_key.encode())


def cursor_decode(value, name, base, call, etag, revision):
    if value is None:
        return None, 0
    if not isinstance(value, str) or len(value) > 4096:
        raise ToolError('Invalid or expired listing cursor')
    try:
        payload = json.loads(cipher().decrypt(value.encode(), ttl=900))
        if (not isinstance(payload, dict) or payload.get('name') != name or payload.get('args') != base
                or payload.get('connection') != call.connection_id or payload.get('etag') != etag
                or payload.get('revision') != revision
                or (payload.get('cursor') is not None and not isinstance(payload['cursor'], str))
                or type(payload.get('skip')) is not int or not 0 <= payload['skip'] <= 50):
            raise ValueError('cursor')
        return payload['cursor'], payload['skip']
    except (InvalidToken, ValueError, TypeError, KeyError, UnicodeError):
        raise ToolError('Invalid or expired listing cursor') from None


def cursor_encode(name, base, call, etag, revision, native, skip):
    payload = {'name': name, 'args': base, 'connection': call.connection_id, 'etag': etag,
               'revision': revision, 'cursor': native, 'skip': skip}
    encoded = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()
    if len(encoded) > 2048:
        raise ToolError('Unable to read listing')
    return cipher().encrypt(encoded.ljust(2048, b' ')).decode()


async def personal(server, arguments, call, person=None):
    base = arguments_for(PERSONAL, arguments)
    value = await server._call_authorized(PERSONAL, base)
    if not isinstance(value, CallToolResult) or value.is_error or not isinstance(value.structured_content, dict):
        raise ToolError('Unable to read personal identity')
    data = value.structured_content
    if person is None or data.get('user_id') != person.user_id:
        raise ToolError('Unable to read personal identity')
    return result({key: data[key] for key in ('user_id', 'display_name', 'member_type', 'role', 'permissions',
                                              'questions_waiting', 'message') if key in data})


async def catalog(server, name, arguments, call, photo, scope, registry, denied):
    base = arguments_for(name, arguments)
    native, skip = cursor_decode(arguments.get('cursor'), name, base, call, photo.etag, registry.revision)
    limit = base.get('limit', 50)
    rows, seen = [], set()
    for _ in range(MAX_PAGES):
        if native in seen:
            raise ToolError('Unable to read listing')
        seen.add(native)
        query = {**base, **({'cursor': native} if native is not None else {})}
        try:
            page = await server._call_authorized(name, query)
        except Exception as exc:
            # A failure in Anuncios is explained: a 503 is not an empty list. The text is the connector's fixed one.
            if isinstance(exc.__cause__, anuncios.AnunciosError):
                raise ToolError(str(exc.__cause__)) from None
            raise ToolError('Unable to read listing') from None
        if not isinstance(page, CallToolResult) or page.is_error or not isinstance(page.structured_content, dict):
            raise ToolError('Unable to read listing')
        body = page.structured_content
        if not isinstance(body.get('results'), list):
            raise ToolError('Unable to read listing')
        index = 0
        for row in body['results']:
            project = _uuid(row.get('id')) if isinstance(row, dict) else None
            if not project:
                raise ToolError('Unable to read listing')
            if project in registry.ambiguous:
                denied.add(project)
                continue
            if not registry.allows(scope, project):
                continue
            if index < skip:
                index += 1
                continue
            if len(rows) == limit:
                return result({'results': rows, 'next_cursor': cursor_encode(name, base, call, photo.etag, registry.revision, native, index)})
            # A visible project does not authorize nested fields that may name other projects.
            rows.append({key: value for key, value in row.items()
                             if key in ('id', 'name', 'identifier', 'mode') and isinstance(value, str) and len(value) <= 500})
            index += 1
        if skip > index:
            raise ToolError('Invalid or expired listing cursor')
        skip = 0
        next_cursor = body.get('next_cursor')
        if next_cursor is None:
            return result({'results': rows, 'next_cursor': None})
        if not isinstance(next_cursor, str) or not next_cursor:
            raise ToolError('Unable to read listing')
        native = next_cursor
    raise ToolError('Unable to read listing')

# Personal views that mix projects: filtered with the same snapshot, never with a check for each row.
MULTI = {'list_my_changes'}


def allowed_project(photo, registry, denied, app, value):
    project = _uuid(value)
    if not project:
        return False
    if project in registry.ambiguous:
        denied.add(project)
        return False
    return registry.allows(photo.scopes.get(app, {}).get('leer'), project)


async def change_list(server, arguments, call, photo, registry, denied):
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    from plane_mcp.action_scope import action_projects
    from plane_mcp.oiksys_tool_policies import POLICIES

    if set(arguments) - {'limit', 'cursor'}:
        raise ToolError('Invalid listing request')
    base = {k: v for k, v in arguments.items() if k != 'cursor'}
    limit = base.get('limit', 50)
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ToolError('Invalid listing request')
    native, skip = cursor_decode(arguments.get('cursor'), 'list_my_changes', base, call, photo.etag, registry.revision)
    changes, seen = [], set()
    for _ in range(MAX_PAGES):
        if native in seen:
            raise ToolError('Unable to read listing')
        seen.add(native)
        try:
            page = await server._call_authorized('list_my_changes', {**base, **({'cursor': native} if native else {})})
        except Exception:
            raise ToolError('Unable to read listing') from None
        if not isinstance(page, CallToolResult) or page.is_error or not isinstance(page.structured_content, dict):
            raise ToolError('Unable to read listing')
        body = page.structured_content
        if not isinstance(body.get('changes'), list):
            raise ToolError('Unable to read listing')
        index = 0
        for row in body['changes']:
            if not isinstance(row, dict) or not isinstance(row.get('id'), str):
                raise ToolError('Unable to read listing')
            with Session(_engine) as session:
                action = session.get(AgentAction, row['id'])
                if not action or action.user_id != call.user_id or action.connection_id != call.connection_id:
                    raise ToolError('Unable to read listing')
                projects = action_projects(action)
                policy = POLICIES.get(action.tool)
            if not projects or not policy or policy[0] == 'mcp' or not all(
                    allowed_project(photo, registry, denied, policy[0], project) for project in projects):
                continue
            if index < skip:
                index += 1
                continue
            if len(changes) == limit:
                return result({'changes': changes, 'next_cursor': cursor_encode('list_my_changes', base, call,
                                photo.etag, registry.revision, native, index)})
            changes.append(row)
            index += 1
        if skip > index:
            raise ToolError('Invalid or expired listing cursor')
        skip = 0
        native = body.get('next_cursor')
        if native is None:
            return result({'changes': changes, 'next_cursor': None})
        if not isinstance(native, str) or not native:
            raise ToolError('Unable to read listing')
    raise ToolError('Unable to read listing')
