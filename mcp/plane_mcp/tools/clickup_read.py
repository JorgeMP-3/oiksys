"""Personal, masked ClickUp archive reads. The service credential is never exposed."""
import asyncio
from functools import partial
from typing import Annotated, Any

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from plane_mcp.config import get_settings
from plane_mcp.mcp_server import READ
from plane_mcp.clickup_core.audiovisual import mapping_file
from plane_mcp.clickup_core.clients import client_links
from plane_mcp.clickup_core.destination import Plane
from plane_mcp.clickup_core.reading import Reader, date_filters
from plane_mcp.clickup_core.privacy import attachment
from plane_mcp.clickup_core.single import task_id
from plane_mcp.clickup_core.transport import ImportFailure
from plane_mcp.tools import clickup
from plane_mcp.tools._common import Slug, Limit

SourceId = Annotated[str, Field(min_length=1, max_length=128, pattern=r'^[a-zA-Z0-9_-]+$')]
TeamId = Annotated[str, Field(min_length=1, max_length=30, pattern=r'^[0-9]+$')]
Page = Annotated[int, Field(ge=0, le=100000)]
SourceIds = Annotated[list[SourceId], Field(max_length=100)]
Hints = Annotated[list[Annotated[str, Field(min_length=1, max_length=255)]], Field(max_length=50)]
ISODate = Annotated[str, Field(min_length=10, max_length=35)]


async def run(bridge, workspace_slug, operation, *, detail):
    call = bridge.check('work', 'read')
    loop = asyncio.get_running_loop()
    plane = Plane(clickup.OAuthHTTP(bridge, loop), workspace_slug)

    def read():
        from plane_mcp.action_scope import clickup_filter
        source = clickup.source(cached=True)  # fail closed before remote I/O without token
        projects_of = clickup_filter.get()
        if projects_of is None:  # Only the guard of the tools sets it.
            raise ImportFailure('clickup_access_denied')
        links = client_links(mapping_file(get_settings().clickup_audiovisual_mapping_file, private=True))
        reader = Reader(source, plane, call.user_id, projects_of=partial(projects_of, links))
        return reader.clean(operation(reader), detail)

    try:
        return await asyncio.to_thread(read)
    except ImportFailure as exc:
        raise ToolError('ClickUp read: ' + exc.code + (f' ({exc.status})' if exc.status else '')) from None


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_clickup_hierarchy(workspace_slug: Slug, team_id: TeamId,
            page: Page = 0, limit: Limit = 50, detail: bool = False,
            cursor: Annotated[str | None, Field(max_length=4096)] = None) -> dict[str, Any]:
        """List ClickUp spaces, folders and lists of the clients this person can read. Follow next_cursor. Uses work:read; places of no known client are excluded."""
        def operation(reader):
            nodes, _ = reader.hierarchy(team_id)
            start = page * limit
            selected = nodes[start:start + limit]
            for node in selected:
                kind = {'space': 's', 'folder': 'f', 'list': 'l'}[node['kind']]
                node['url'] = f'https://app.clickup.com/{team_id}/v/{kind}/{node["id"]}'
            return {'results': selected, 'page': page,
                    'next_page': page + 1 if start + limit < len(nodes) else None}
        return await run(bridge, workspace_slug, operation, detail=detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_clickup_tasks(workspace_slug: Slug, team_id: TeamId,
            list_ids: SourceIds | None = None, folder_ids: SourceIds | None = None,
            space_ids: SourceIds | None = None, statuses: Hints | None = None,
            assignees: Hints | None = None, due_from: ISODate | None = None,
            due_to: ISODate | None = None, created_from: ISODate | None = None,
            created_to: ISODate | None = None, updated_from: ISODate | None = None,
            updated_to: ISODate | None = None, include_closed: bool = False,
            subtasks: bool = False, page: Page = 0,
            offset: Annotated[int, Field(ge=0, le=99)] = 0, limit: Limit = 20,
            detail: bool = False, cursor: Annotated[str | None, Field(max_length=4096)] = None) -> dict[str, Any]:
        """List ClickUp tasks of the clients this person can read. Use filters and follow next_cursor with the same arguments. Requires work:read and current native access."""
        def operation(reader):
            query = date_filters(due_from=due_from, due_to=due_to, created_from=created_from,
                created_to=created_to, updated_from=updated_from, updated_to=updated_to)
            nodes, visible = reader.hierarchy(team_id)
            for kind, requested in (('list', list_ids), ('folder', folder_ids), ('space', space_ids)):
                allowed = {node['id'] for node in nodes if node['kind'] == kind}
                if requested and set(requested) - allowed:
                    raise ImportFailure('clickup_access_denied')
            selected = {lid: meta for lid, meta in visible.items()
                        if (not list_ids or lid in list_ids)
                        and (not folder_ids or meta['folder_id'] in folder_ids)
                        and (not space_ids or meta['space_id'] in space_ids)}
            if not selected:
                return {'results': [], 'page': page, 'next_page': None, 'next_offset': None}
            if len(selected) > 100:
                raise ImportFailure('clickup_narrow_scope_required')
            query.update({'list_ids[]': sorted(selected), 'page': page, 'include_closed': str(include_closed).lower(),
                          'subtasks': str(subtasks).lower(), 'include_markdown_description': str(detail).lower()})
            if space_ids:
                query['space_ids[]'] = space_ids
            if folder_ids:
                query['project_ids[]'] = folder_ids  # ClickUp's native Folder parameter
            if statuses:
                query['statuses[]'] = statuses
            if assignees:
                query['assignees[]'] = reader.assignees(team_id, assignees)
            value = reader.source.http.get(f'/team/{team_id}/task', **query)
            rows = value['tasks']
            output = []
            for row in rows[offset:offset + limit]:
                lid = str((row.get('list') or {}).get('id'))
                if lid not in selected:
                    continue
                # Do not trust the native filter alone or a task's former location.
                try:
                    pid = reader.authorize(row)
                except ImportFailure as exc:
                    if exc.code == 'clickup_access_denied':
                        continue
                    raise
                output.append(reader.task_output(row, pid, detail=detail))
            more = value.get('last_page') is False or (value.get('last_page') is not True and len(rows) == 100)
            within_page = offset + limit < len(rows)
            return {'results': output, 'page': page,
                    'next_page': page if within_page else page + 1 if more else None,
                    'next_offset': offset + limit if within_page else 0 if more else None}
        return await run(bridge, workspace_slug, operation, detail=detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_clickup_task(workspace_slug: Slug, task: clickup.Task,
                               subtask_page: Page = 0, subtask_limit: Limit = 20,
                               detail: bool = False, cursor: Annotated[str | None, Field(max_length=4096)] = None) -> dict[str, Any]:
        """Read a ClickUp task of a client this person can read and its permitted subtasks. Follow next_cursor with the same arguments. Requires work:read and current native access."""
        def operation(reader):
            identity = task_id(task)
            row = reader.source.http.get(f'/task/{identity}', include_subtasks='true', include_markdown_description='true')
            pid = reader.authorize(row)
            result = reader.task_output(row, pid, detail=detail)
            children = row.get('subtasks') or []
            result['subtasks'] = []
            child_start = subtask_page * subtask_limit
            result['next_subtask_page'] = subtask_page + 1 if child_start + subtask_limit < len(children) else None
            for child in children[child_start:child_start + subtask_limit]:
                cid = task_id(str(child['id']))
                child = reader.source.http.get(f'/task/{cid}', include_markdown_description='true')
                try:
                    child_pid = reader.authorize(child)
                except ImportFailure as exc:
                    if exc.code == 'clickup_access_denied':
                        continue
                    raise
                result['subtasks'].append(reader.task_output(child, child_pid, detail=detail))
            return result
        return await run(bridge, workspace_slug, operation, detail=detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_clickup_task_comments(workspace_slug: Slug, task: clickup.Task,
            start: Annotated[str, Field(pattern=r'^\d{1,20}$')] | None = None,
            start_id: SourceId | None = None, detail: bool = False) -> dict[str, Any]:
        """Read a masked page of ClickUp comments (up to 25, newest first) after authorizing the task's client. Continue with both next_start and next_start_id until null. Compact text by default; detail adds masked attachment names and reply counts. Authors expose display names only. Includes task link and imported Plane piece. No ClickUp writes."""
        def operation(reader):
            if bool(start) != bool(start_id):
                raise ImportFailure('clickup_comment_cursor_required')
            identity = task_id(task)
            row = reader.source.http.get(f'/task/{identity}', include_markdown_description='true')
            pid = reader.authorize(row)
            context = reader.task_output(row, pid)
            query = {'start': start, 'start_id': start_id} if start else {}
            rows = reader.source.http.get(f'/task/{identity}/comment', **query)['comments']
            if rows and (str(rows[-1]['date']), str(rows[-1]['id'])) == (start, start_id):
                raise ImportFailure('comment_pagination_stalled')
            output = []
            for comment in rows:
                text = comment.get('comment_text')
                if text is None:
                    text = ''.join(part.get('text', '') for part in comment.get('comment', []) if isinstance(part, dict))
                item = {'id': str(comment['id']), 'date': comment.get('date'),
                        'comment_text': text, 'user': comment.get('user'), 'url': context['url'],
                        'plane_piece': context['plane_piece']}
                if detail:
                    item.update({'attachments': [attachment(a) for a in comment.get('attachments', [])],
                                 'reply_count': comment.get('reply_count', 0)})
                output.append(item)
            return {'results': output, 'url': context['url'], 'plane_piece': context['plane_piece'],
                    'next_start': str(rows[-1]['date']) if rows else None,
                    'next_start_id': str(rows[-1]['id']) if rows else None}
        return await run(bridge, workspace_slug, operation, detail=detail)
