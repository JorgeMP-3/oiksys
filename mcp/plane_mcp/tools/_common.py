from typing import Annotated, Any
from urllib.parse import quote
from uuid import UUID

from pydantic import Field
from mcp.server.mcpserver.exceptions import ToolError

Slug = Annotated[str, Field(min_length=1, max_length=100, pattern=r'^[a-zA-Z0-9_-]+$')]
Id = Annotated[str, Field(min_length=32, max_length=36)]
ClientRef = Annotated[str, Field(min_length=29, max_length=36,
    description='OikSys client ID (cl_); a current Plane project UUID is a deprecated alias when reading from Ads.')]
Text = Annotated[str, Field(max_length=20000)]
Name = Annotated[str, Field(min_length=1, max_length=255)]
Cursor = Annotated[str | None, Field(max_length=100)]
Limit = Annotated[int, Field(ge=1, le=50)]
Ids = Annotated[list[Id], Field(min_length=1, max_length=50)]
Data = Annotated[dict[str, Any], Field(max_length=30)]


def uuid(value):
    try:
        return str(UUID(value))
    except ValueError:
        raise ToolError('Expected a UUID; resolve PROJ-123 with get_work_item_by_identifier') from None


def workspace(slug):
    return '/api/v1/workspaces/' + quote(slug, safe='') + '/'


def project(slug, project_id):
    return workspace(slug) + 'projects/' + uuid(project_id) + '/'


def item(slug, project_id, work_item_id):
    return project(slug, project_id) + 'work-items/' + uuid(work_item_id) + '/'


COMPACT_FIELDS = {
    'id', 'state_id', 'name', 'identifier', 'sequence_id', 'project', 'project_id', 'project__identifier',
    'workspace__slug', 'state', 'assignees', 'labels', 'priority', 'start_date', 'target_date',
    'end_date', 'parent', 'status', 'comment_html', 'url', 'title',
    'group', 'color', 'default', 'display_name', 'first_name', 'last_name', 'email',
    'member', 'role', 'relation_type', 'related_issue', 'issue', 'cycle', 'module',
    'completed_issues', 'total_issues', 'cancelled_issues', 'started_issues',
    'unstarted_issues', 'backlog_issues', 'progress', 'actor', 'field', 'verb',
    'new_value', 'old_value', 'created_at', 'updated_at', 'agent_client',
    'key', 'value', 'issue_detail',
    'steps', 'steps_done', 'steps_total', 'is_completed', 'sort_order', 'assignee_id', 'closed_by_id', 'closed_at',
}


def compact(value, detail=False, *, fields=()):
    if detail:
        return value
    if isinstance(value, list):
        return [compact(row, fields=fields) for row in value]
    if not isinstance(value, dict):
        return value
    return {key: val[:500] if isinstance(val,str) else compact(val) if isinstance(val,(dict,list)) else val
            for key, val in value.items() if key in COMPACT_FIELDS or key in fields}


def page(value, detail=False):
    def finish(rows, cursor=None, **extra):
        result = {'results': compact(rows[:50], detail), 'next_cursor': cursor, **extra}
        if len(rows) > 50:
            from plane_mcp.delegated_plane import delegated_pagination
            if delegated_pagination.get():
                # A native cursor may point past discarded rows. Never offer it.
                result['next_cursor'] = None
                result['_delegated_incomplete'] = True
        return result

    if isinstance(value, list):
        return finish(value)
    if isinstance(value, dict) and 'issues' in value:
        return finish(value['issues'])
    relation_types = {'blocking','blocked_by','duplicate','relates_to','start_before','start_after','finish_before','finish_after'}
    if isinstance(value,dict) and set(value) & relation_types:
        return {'results': {key: compact(rows[:50],detail) for key,rows in value.items() if key in relation_types}, 'next_cursor': None}
    if isinstance(value, dict) and 'results' in value:
        return finish(value['results'], value.get('next_cursor') if value.get('next_page_results') else None,
                      total_count=value.get('total_count'))
    return {'results': compact(value, detail), 'next_cursor': None}


def params(limit, cursor):
    return {'per_page': limit, **({'cursor': cursor} if cursor else {})}


def clean_fields(fields, allowed):
    if not fields or set(fields) - set(allowed):
        raise ToolError('Supply supported fields: ' + ', '.join(sorted(allowed)))
    def bounded(value, depth=0):
        if depth > 8:
            raise ToolError('Payload too deeply nested')
        if isinstance(value, str) and len(value) > 20000:
            raise ToolError('Text exceeds 20000 characters')
        if isinstance(value, (list, dict)):
            if len(value) > 50:
                raise ToolError('At most 50 entries')
            for entry in (value.values() if isinstance(value, dict) else value):
                bounded(entry, depth+1)
    bounded(fields)
    return fields
