"""Lists filtered with a snapshot of permissions; the cursor does not reveal the native paging."""
import json

from cryptography.fernet import Fernet, InvalidToken
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import CallToolResult, TextContent

from plane_mcp.config import get_settings
from plane_mcp.oiksys_permissions import _uuid
from plane_mcp import anuncios, installation
from plane_mcp.clickup_core.clients import owners

CATALOGS = {'list_projects': 'plane', 'list_project_favorites': 'plane', 'list_analysis_clients': 'anuncios'}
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
    if 'user_id' in data:  # the person of OikSys, who may have no Plane account
        if person is None or data['user_id'] != person.user_id:
            raise ToolError('Unable to read personal identity')
        return result({key: data[key] for key in ('user_id', 'display_name', 'member_type', 'role', 'permissions', 'questions_waiting', 'message',
                                                 *(('plane',) if installation.PLANE else ()))
                       if key in data})
    if data.get('id') != call.user_id:
        raise ToolError('Unable to read personal identity')
    own = {key: data[key] for key in ('id', 'display_name', 'first_name', 'last_name', 'email', 'avatar') if key in data}
    return result(own)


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
            project = (_uuid(row.get('project_id') or row.get('entity_identifier')) if name == 'list_project_favorites'
                       else _uuid(row.get('id'))) if isinstance(row, dict) else None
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
            if name == 'list_project_favorites':
                data = row.get('entity_data') if isinstance(row.get('entity_data'), dict) else {}
                title = row.get('name') if 'project_id' in row else data.get('name')
                safe = {'id': row.get('id'), 'project_id': project, 'name': title}
                rows.append({k: v for k, v in safe.items() if isinstance(v, str) and len(v) <= 500})
            else:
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
MULTI = {'mi_dia', 'list_my_changes', 'search_work_items', 'get_work_item_by_identifier', 'list_relations',
         'list_notifications', 'get_unread_notification_counts'}
CLICKUP = {'list_clickup_hierarchy', 'list_clickup_tasks', 'get_clickup_task', 'list_clickup_task_comments'}
CLICKUP_IMPORT = {'preview_clickup_import', 'import_clickup_task'}
# The same for every refusal, so that it does not tell whether a campaign or a client exists.
CLICKUP_HINT = ('If this should be within your reach, ask whoever administers the installation to check your permissions '
                'and the client links of the ClickUp archive.')


def allowed_project(photo, registry, denied, app, value):
    project = _uuid(value)
    if not project:
        return False
    if project in registry.ambiguous:
        denied.add(project)
        return False
    return registry.allows(photo.scopes.get(app, {}).get('leer'), project)


def clickup_projects(photo, registry, denied, links, place, visible):
    """The Plane projects of the clients a ClickUp space or folder belongs to, one for each client; none if the person
    may not read every one of those clients. ``visible`` are the projects the person sees in Plane."""
    clients, found = owners(place, registry, links), []
    if not all(registry.allows(photo.scopes.get('plane', {}).get('leer'), client) for client in clients):
        return []
    for client in clients:
        own = [p for p in visible if registry.owners.get(p) == client and allowed_project(photo, registry, denied, 'plane', p)]
        if own:
            found.append(registry.current[client] if registry.current.get(client) in own else own[0])
    return found


def project_of(row):
    if not isinstance(row, dict):
        return None
    value = row.get('project_id') or row.get('project') or row.get('client')
    return value.get('id') if isinstance(value, dict) else value


def safe_section(value, app, photo, registry, denied):
    if not isinstance(value, dict):
        raise ToolError('Unable to read listing')
    if value.get('state') == 'unavailable':
        # Native errors can contain values that do not belong to the scope.
        reason = value.get('reason')
        allowed_reasons = {'consent', 'forbidden', 'not_found', 'read_conflict', 'read_limit', 'section_unavailable'}
        return {'state': 'unavailable', 'reason': reason if reason in allowed_reasons else 'section_unavailable'}
    if not isinstance(value.get('items'), list):
        raise ToolError('Unable to read listing')
    return {'items': [row for row in value['items'] if allowed_project(photo, registry, denied, app, project_of(row))]}


async def multi(server, name, arguments, call, photo, registry, denied):
    if not isinstance(arguments, dict):
        raise ToolError('Invalid listing request')
    if name == 'list_my_changes':
        return await change_list(server, arguments, call, photo, registry, denied)
    if name == 'list_relations':
        return await relations(server, arguments, call, photo, registry, denied)
    if name in ('list_notifications', 'get_unread_notification_counts'):
        return await notifications(server, name, arguments, call, photo, registry, denied)
    allowed_args = {'workspace_slug'} if name == 'mi_dia' else (
        {'workspace_slug', 'query', 'project_id', 'limit', 'detail'} if name == 'search_work_items'
        else {'workspace_slug', 'identifier', 'detail'})
    if set(arguments) - allowed_args:
        raise ToolError('Invalid listing request')
    try:
        value = await server._call_authorized(name, arguments)
    except Exception:
        raise ToolError('Unable to read listing') from None
    if not isinstance(value, CallToolResult) or value.is_error or not isinstance(value.structured_content, dict):
        raise ToolError('Unable to read listing')
    body = value.structured_content
    if name == 'mi_dia':
        return result({'workspace_slug': arguments.get('workspace_slug'),
                       'today': safe_section(body.get('today'), 'plane', photo, registry, denied),
                       'reception': safe_section(body.get('reception'), 'plane', photo, registry, denied),
                       'paid_alerts': safe_section(body.get('paid_alerts'), 'anuncios', photo, registry, denied),
                       'offer_alerts': safe_section(body.get('offer_alerts'), 'anuncios', photo, registry, denied)})
    if name == 'get_work_item_by_identifier':
        if not allowed_project(photo, registry, denied, 'plane', project_of(body)):
            raise ToolError('Permission denied')
        return result(body)
    rows = body.get('results')
    if not isinstance(rows, list):
        raise ToolError('Unable to read listing')
    return result({'results': [row for row in rows if allowed_project(photo, registry, denied, 'plane', project_of(row))],
                   'next_cursor': None})


async def relations(server, arguments, call, photo, registry, denied):
    from plane_mcp.tools._relations import RelationType
    from typing import get_args
    if set(arguments) - {'workspace_slug', 'project_id', 'work_item_id', 'limit', 'cursor', 'detail'}:
        raise ToolError('Invalid listing request')
    if not allowed_project(photo, registry, denied, 'plane', arguments.get('project_id')):
        raise ToolError('Permission denied')
    base = {k: v for k, v in arguments.items() if k != 'cursor'}
    limit = base.get('limit', 50)
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ToolError('Invalid listing request')
    native, skip = cursor_decode(arguments.get('cursor'), 'list_relations', base, call, photo.etag, registry.revision)
    groups = {kind: [] for kind in get_args(RelationType)}
    count, seen = 0, set()
    for _ in range(MAX_PAGES):
        if native in seen:
            raise ToolError('Unable to read listing')
        seen.add(native)
        try:
            page = await server._call_authorized('list_relations', {**base, **({'cursor': native} if native else {})})
        except Exception:
            raise ToolError('Unable to read listing') from None
        if not isinstance(page, CallToolResult) or page.is_error or not isinstance(page.structured_content, dict):
            raise ToolError('Unable to read listing')
        body = page.structured_content
        rows = body.get('results')
        if not isinstance(rows, dict) or set(rows) - set(groups) or any(not isinstance(v, list) for v in rows.values()):
            raise ToolError('Unable to read listing')
        index = 0
        for kind in groups:
            for row in rows.get(kind, []):
                if not allowed_project(photo, registry, denied, 'plane', project_of(row)):
                    continue
                if index < skip:
                    index += 1
                    continue
                if count == limit:
                    token = cursor_encode('list_relations', base, call, photo.etag, registry.revision, native, index)
                    return result({'results': groups, 'next_cursor': token})
                groups[kind].append(row)
                count += 1
                index += 1
        if skip > index:
            raise ToolError('Invalid or expired listing cursor')
        skip = 0
        native = body.get('next_cursor')
        if native is None:
            return result({'results': groups, 'next_cursor': None})
        if not isinstance(native, str) or not native:
            raise ToolError('Unable to read listing')
    raise ToolError('Unable to read listing')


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


async def clickup(server, name, arguments, call, photo, registry):
    """The readers already filter by project; do not reveal the positions of discarded rows."""
    if not isinstance(arguments, dict):
        raise ToolError('Invalid listing request')
    if name == 'list_clickup_task_comments':
        try:
            return await server._call_authorized(name, arguments)
        except Exception:
            raise ToolError('Unable to read listing') from None
    base = {k: v for k, v in arguments.items() if k not in ('cursor', 'page', 'offset', 'subtask_page')}
    if any(arguments.get(k, 0) != 0 for k in ('page', 'offset', 'subtask_page')):
        raise ToolError('Use the returned listing cursor')
    limit = base.get('subtask_limit', 20) if name == 'get_clickup_task' else base.get('limit', 50 if name == 'list_clickup_hierarchy' else 20)
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ToolError('Invalid listing request')
    native, skip = cursor_decode(arguments.get('cursor'), name, base, call, photo.etag, registry.revision)
    items, seen, parent = [], set(), None
    for _ in range(MAX_PAGES):
        if native in seen:
            raise ToolError('Unable to read listing')
        seen.add(native)
        try:
            numbers = [int(v) for v in native.split(':')] if native is not None else [0, 0]
            if len(numbers) != 2 or min(numbers) < 0 or max(numbers) > 100000:
                raise ValueError('cursor')
            query = dict(base)
            if name == 'get_clickup_task':
                query['subtask_page'] = numbers[0]
            else:
                query['page'] = numbers[0]
                if name == 'list_clickup_tasks':
                    query['offset'] = numbers[1]
            page = await server._call_authorized(name, query)
        except Exception:
            raise ToolError('Unable to read listing') from None
        if not isinstance(page, CallToolResult) or page.is_error or not isinstance(page.structured_content, dict):
            raise ToolError('Unable to read listing')
        body = page.structured_content
        if name == 'get_clickup_task':
            rows = body.get('subtasks')
            if parent is None:
                parent = {k: v for k, v in body.items() if k not in ('subtasks', 'next_subtask_page')}
            nxt = body.get('next_subtask_page')
            next_native = f'{nxt}:0' if type(nxt) is int and nxt >= 0 else None if nxt is None else False
        else:
            rows = body.get('results')
            nxt = body.get('next_page')
            offset = body.get('next_offset', 0)
            next_native = f'{nxt}:{offset}' if type(nxt) is int and nxt >= 0 and type(offset) is int and offset >= 0 else None if nxt is None else False
        if not isinstance(rows, list) or next_native is False:
            raise ToolError('Unable to read listing')
        index = 0
        for row in rows:
            if not isinstance(row, dict):
                raise ToolError('Unable to read listing')
            if index < skip:
                index += 1
                continue
            if len(items) == limit:
                token = cursor_encode(name, base, call, photo.etag, registry.revision, native, index)
                return result(({**parent, 'subtasks': items, 'next_cursor': token} if parent is not None
                               else {'results': items, 'next_cursor': token}))
            items.append(row)
            index += 1
        if skip > index:
            raise ToolError('Invalid or expired listing cursor')
        skip = 0
        if next_native is None:
            return result(({**parent, 'subtasks': items, 'next_cursor': None} if parent is not None
                           else {'results': items, 'next_cursor': None}))
        native = next_native
    raise ToolError('Unable to read listing')


def notification_project(row):
    if not isinstance(row, dict):
        return None
    data = row.get('data') if isinstance(row.get('data'), dict) else {}
    issue = data.get('issue') if isinstance(data.get('issue'), dict) else {}
    sources = [row.get('project_id'), data.get('project_id'), issue.get('project_id')]
    for owner in (row, data, issue):
        value = owner.get('project')
        if isinstance(value, dict):
            value = value.get('id')
        if value is not None:
            sources.append(value)
    values = [_uuid(value) for value in sources if value is not None]
    return values[0] if values and all(v == values[0] and v is not None for v in values) else None


async def notifications(server, name, arguments, call, photo, registry, denied, strict=False):
    if name == 'get_unread_notification_counts':
        if set(arguments) != {'workspace_slug'}:
            raise ToolError('Invalid listing request')
        counts = []
        for mentions in (False, True):
            cursor, count = None, 0
            for _ in range(MAX_PAGES):
                args = {'workspace_slug': arguments['workspace_slug'], 'mentions': mentions, 'read': False, 'limit': 50}
                if cursor:
                    args['cursor'] = cursor
                page = await notifications(server, 'list_notifications', args, call, photo, registry, denied, strict=True)
                count += len(page.structured_content['results'])
                cursor = page.structured_content['next_cursor']
                if cursor is None:
                    break
            else:
                raise ToolError('Unable to read listing')
            counts.append(count)
        return result({'total_unread_notifications_count': counts[0], 'mention_unread_notifications_count': counts[1]})
    allowed = {'workspace_slug', 'mentions', 'read', 'archived', 'snoozed', 'limit', 'cursor', 'detail'}
    if set(arguments) - allowed:
        raise ToolError('Invalid listing request')
    base = {k: v for k, v in arguments.items() if k != 'cursor'}
    limit = base.get('limit', 50)
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ToolError('Invalid listing request')
    for key in ('mentions', 'archived', 'snoozed', 'detail'):
        if key in base and type(base[key]) is not bool:
            raise ToolError('Invalid listing request')
    if 'read' in base and base['read'] is not None and type(base['read']) is not bool:
        raise ToolError('Invalid listing request')
    native, skip = cursor_decode(arguments.get('cursor'), name, base, call, photo.etag, registry.revision)
    rows, seen = [], set()
    for _ in range(MAX_PAGES):
        if native in seen:
            raise ToolError('Unable to read listing')
        seen.add(native)
        query = {**base, 'detail': True, **({'cursor': native} if native else {})}
        try:
            page = await server._call_authorized('list_notifications', query)
        except Exception:
            raise ToolError('Unable to read listing') from None
        if not isinstance(page, CallToolResult) or page.is_error or not isinstance(page.structured_content, dict):
            raise ToolError('Unable to read listing')
        body = page.structured_content
        if not isinstance(body.get('results'), list):
            raise ToolError('Unable to read listing')
        index = 0
        for row in body['results']:
            project = notification_project(row)
            if strict and not project:
                raise ToolError('Unable to read listing')
            if not allowed_project(photo, registry, denied, 'plane', project):
                continue
            if index < skip:
                index += 1
                continue
            if len(rows) == limit:
                return result({'results': rows, 'next_cursor': cursor_encode(name, base, call, photo.etag, registry.revision, native, index)})
            keys = {'id', 'title', 'sender', 'entity_name', 'entity_identifier', 'read_at', 'archived_at', 'snoozed_till', 'is_mentioned_notification'}
            rows.append({k: v for k, v in row.items() if k in keys and (v is None or isinstance(v, (str, bool)))})
            index += 1
        if skip > index:
            raise ToolError('Invalid or expired listing cursor')
        skip = 0
        native = body.get('next_cursor')
        if native is None:
            return result({'results': rows, 'next_cursor': None})
        if not isinstance(native, str) or not native:
            raise ToolError('Unable to read listing')
    raise ToolError('Unable to read listing')
