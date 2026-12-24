from typing import Any
from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Slug, Id, Ids, Limit, Cursor, project, item, uuid, params
from plane_mcp.tools._m2 import collection, logged
from mcp.server.mcpserver.exceptions import ToolError


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_archived_work_items(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                                       cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List completed/cancelled archived work items, using native web pagination."""
        return collection(await bridge.api(project(workspace_slug, project_id) + "archived-work-items/",
            params(limit, cursor), area="work"), limit, cursor, detail)

    @server.tool(annotations=SET, structured_output=True)
    async def archive_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Archive a completed/cancelled item. Logged with undoable=false; reverse explicitly with unarchive_work_item."""
        return await logged(bridge, tool="archive_work_item", area="work", method="POST",
            path=item(workspace_slug, project_id, work_item_id) + "archive/", entity_id=uuid(work_item_id))

    @server.tool(annotations=SET, structured_output=True)
    async def unarchive_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Restore an archived item through the native archive route. Logged with undoable=false."""
        return await logged(bridge, tool="unarchive_work_item", area="work", method="DELETE",
            path=item(workspace_slug, project_id, work_item_id) + "archive/", entity_id=uuid(work_item_id),
            non_destructive_delete=True)  # Restores content; does not delete the work item.

    @server.tool(annotations=SET, structured_output=True)
    async def bulk_archive_work_items(workspace_slug: Slug, project_id: Id, work_item_ids: Ids) -> dict[str, Any]:
        """Archive up to 50 completed/cancelled items with area write consent; allow_delete is not required. Unarchive each explicitly. Example: work_item_ids=["item-uuid"]."""
        ids = [uuid(value) for value in work_item_ids]
        if len(set(ids)) != len(ids):
            raise ToolError("Duplicate work item IDs")
        path = project(workspace_slug, project_id) + "work-items/archive/"
        return await logged(bridge, tool="bulk_archive_work_items", area="work", path=path,
                            method="POST", payload={"issue_ids": ids})
