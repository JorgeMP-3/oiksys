"""Keep sidecar writes aligned with the native piece's editable state."""
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import item, project, uuid


async def require_active_work_items(bridge, slug, project_id, work_item_ids):
    bridge.check('work', 'write')
    ids = list(dict.fromkeys(uuid(value) for value in work_item_ids))
    try:
        if len(ids) == 1:
            rows = [await bridge.api(item(slug, project_id, ids[0]), area='work')]
        else:
            value = await bridge.api(project(slug, project_id) + 'work-items/archive/',
                {'issue_ids': ids}, area='work')
            rows = value.get('results', [])
    except PlaneError as exc:
        if exc.status_code == 404:
            raise ToolError('A selected piece is unavailable or archived. Restore archived pieces or check access before editing.') from None
        raise
    if any(not isinstance(row, dict) or row.get('archived_at') for row in rows):
        raise ToolError('Archived pieces are read-only. Restore them before editing.')
    if {row.get('id') for row in rows} != set(ids):
        raise ToolError('Not every selected piece is available; no changes were made.')
