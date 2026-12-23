from typing import Any
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Data, Limit, Cursor, project, uuid, compact, clean_fields
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken

FIELDS = "name description_html access color view_props logo_props".split()


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_pages(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                         cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List accessible pages, including archived pages; follow next_cursor."""
        value = await bridge.api(project(workspace_slug, project_id) + "pages/", area="work")
        return collection(value, limit, cursor, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_page(workspace_slug: Slug, project_id: Id, page_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read a page; detail=true includes its complete description_html content."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "pages/" + uuid(page_id) + "/",
                                        {"track_visit": "false"}, area="work"), detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_page(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Create a page with description_html (access=0 public, 1 private). Logged with undoable=false: Plane requires archive before deletion."""
        return await logged(bridge, tool="create_page", area="work", method="POST",
            path=project(workspace_slug, project_id) + "pages/", payload=clean_fields(fields, FIELDS))

    @server.tool(annotations=SET, structured_output=True)
    async def update_page(workspace_slug: Slug, project_id: Id, page_id: Id, fields: Data) -> dict[str, Any]:
        """Edit a page's name/content/access/style; native ownership rules apply. Logs with undo when unchanged later."""
        return await actions.mutation(bridge, tool="update_page", area="work", method="PATCH",
            path=project(workspace_slug, project_id) + "pages/" + uuid(page_id) + "/",
            payload=fields, allowed=FIELDS)

    @server.tool(annotations=SET, structured_output=True)
    async def archive_page(workspace_slug: Slug, project_id: Id, page_id: Id) -> dict[str, Any]:
        """Archive a page and its descendants. Logged with undoable=false; use unarchive_page explicitly."""
        return await logged(bridge, tool="archive_page", area="work", method="POST",
            path=project(workspace_slug, project_id) + "pages/" + uuid(page_id) + "/archive/", entity_id=uuid(page_id))

    @server.tool(annotations=SET, structured_output=True)
    async def unarchive_page(workspace_slug: Slug, project_id: Id, page_id: Id) -> dict[str, Any]:
        """Restore an archived page and descendants using Plane's native rule. Logged with undoable=false."""
        return await logged(bridge, tool="unarchive_page", area="work", method="DELETE",
            path=project(workspace_slug, project_id) + "pages/" + uuid(page_id) + "/archive/", entity_id=uuid(page_id),
            non_destructive_delete=True)  # Restores content; does not delete the page.

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_page(workspace_slug: Slug, project_id: Id, page_id: Id,
                          confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Archive first, preview deletion, then confirm with confirm_token; no native undo.
        Example: page_id="page-uuid"; repeat with the returned confirm_token after approval."""
        path = project(workspace_slug, project_id) + "pages/" + uuid(page_id) + "/"
        bridge.check("work", "delete")
        current = await bridge.api(path, area="work")
        # Plane refuses to delete a live page: say so before a token is spent on it.
        if isinstance(current, dict) and not current.get("archived_at"):
            raise ToolError("Archive the page first with archive_page; Plane only deletes archived pages")
        return await destructive(bridge, tool="delete_page", area="work", confirm_token=confirm_token,
            path=path, current=current)
