from typing import Any
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Data, Limit, Cursor, project, workspace, uuid, compact
from plane_mcp.tools._m2 import collection, destructive, ConfirmToken
from plane_mcp.tools._view_filters import view_fields

FIELDS = "name description filters display_filters display_properties rich_filters logo_props sort_order".split()


def base(slug, project_id):
    return (project(slug, project_id) if project_id else workspace(slug)) + "views/"


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_views(workspace_slug: Slug, project_id: Id | None = None, limit: Limit = 50,
                         cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List saved project views, or workspace views when project_id is omitted."""
        return collection(await bridge.api(base(workspace_slug, project_id), area="structure"), limit, cursor, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_view(workspace_slug: Slug, view_id: Id, project_id: Id | None = None,
                       detail: bool = False) -> dict[str, Any]:
        """Read a saved view; detail=true includes filters and display settings."""
        return compact(await bridge.api(base(workspace_slug, project_id) + uuid(view_id) + "/", area="structure"), detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_view(workspace_slug: Slug, fields: Data, project_id: Id | None = None) -> dict[str, Any]:
        """Create a saved project/workspace view; returns action_id for undo.
        Simple filters: state, labels, cycle, module, assignees, mentions, created_by,
        project (UUID or UUID list), priority, state_group. Example: filters={"labels":["label-uuid"]}.
        Alternatively supply native rich_filters for dates/advanced logic; never supply both."""
        return await actions.mutation(bridge, tool="create_view", area="structure", method="POST",
            path=base(workspace_slug, project_id), payload=view_fields(fields), allowed=FIELDS)

    @server.tool(annotations=SET, structured_output=True)
    async def update_view(workspace_slug: Slug, view_id: Id, fields: Data,
                          project_id: Id | None = None) -> dict[str, Any]:
        """Edit filters or presentation; returns action_id for undo. filters replaces the complete
        filter selection ({} clears it); same simple fields as create_view. Use rich_filters
        for dates/advanced logic. Supply only one filter representation."""
        return await actions.mutation(bridge, tool="update_view", area="structure", method="PATCH",
            path=base(workspace_slug, project_id) + uuid(view_id) + "/", payload=view_fields(fields), allowed=FIELDS)

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_view(workspace_slug: Slug, view_id: Id, project_id: Id | None = None,
                          confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deleting a saved view, then confirm with confirm_token; no native undo.
        Example: view_id="view-uuid"; repeat with the returned confirm_token after approval."""
        return await destructive(bridge, tool="delete_view", area="structure", confirm_token=confirm_token,
            path=base(workspace_slug, project_id) + uuid(view_id) + "/")
