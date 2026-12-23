from typing import Any
from plane_mcp.mcp_server import REMOVE
from plane_mcp.tools._common import Slug, Id, Name, project, workspace, item, uuid
from plane_mcp.tools._names import NameResolver
from plane_mcp.tools._m2 import destructive, ConfirmToken


def register(server, bridge):
    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: work_item_id="item-uuid"; repeat with the returned confirm_token after user approval."""
        return await destructive(bridge, tool="delete_work_item", area="work", confirm_token=confirm_token,
            path=item(workspace_slug, project_id, work_item_id))

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_comment(workspace_slug: Slug, project_id: Id, work_item_id: Id, comment_id: Id,
                              confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: work_item_id="item-uuid", comment_id="comment-uuid"; repeat with confirm_token after approval."""
        return await destructive(bridge, tool="delete_comment", area="work", confirm_token=confirm_token,
            path=item(workspace_slug, project_id, work_item_id) + "comments/" + uuid(comment_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_link(workspace_slug: Slug, project_id: Id, work_item_id: Id, link_id: Id,
                           confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: work_item_id="item-uuid", link_id="link-uuid"; repeat with confirm_token after approval."""
        return await destructive(bridge, tool="delete_link", area="work", confirm_token=confirm_token,
            path=item(workspace_slug, project_id, work_item_id) + "links/" + uuid(link_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_state(workspace_slug: Slug, project_id: Id, state_id: Name,
                            confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. State by UUID or exact project name, as update_state. Preview deletion, then confirm with confirm_token; Plane enforces state-use rules.
        Example: state_id="Design"; repeat with the returned confirm_token after approval. No native undo."""
        bridge.check("structure", "delete")
        state_id = await NameResolver(bridge, workspace_slug, project_id, area="structure").resolve("state", state_id)
        return await destructive(bridge, tool="delete_state", area="structure", confirm_token=confirm_token,
            path=project(workspace_slug, project_id) + "states/" + uuid(state_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_label(workspace_slug: Slug, project_id: Id, label_id: Name,
                            confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Label by UUID or exact project name, as update_label. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: label_id="Urgente"; repeat with the returned confirm_token after approval."""
        bridge.check("structure", "delete")
        label_id = await NameResolver(bridge, workspace_slug, project_id, area="structure").resolve("label", label_id)
        return await destructive(bridge, tool="delete_label", area="structure", confirm_token=confirm_token,
            path=project(workspace_slug, project_id) + "labels/" + uuid(label_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_cycle(workspace_slug: Slug, project_id: Id, cycle_id: Id,
                            confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: cycle_id="cycle-uuid"; repeat with the returned confirm_token after approval."""
        return await destructive(bridge, tool="delete_cycle", area="structure", confirm_token=confirm_token,
            path=project(workspace_slug, project_id) + "cycles/" + uuid(cycle_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_module(workspace_slug: Slug, project_id: Id, module_id: Id,
                             confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deletion, then confirm with confirm_token; no native undelete.
        Example: module_id="module-uuid"; repeat with the returned confirm_token after approval."""
        return await destructive(bridge, tool="delete_module", area="structure", confirm_token=confirm_token,
            path=project(workspace_slug, project_id) + "modules/" + uuid(module_id) + "/")

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_project(workspace_slug: Slug, project_id: Id, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deleting a project and its contents, then confirm with confirm_token.
        Example: project_id="project-uuid"; repeat with the returned confirm_token after approval. No native undelete."""
        return await destructive(bridge, tool="delete_project", area="structure", confirm_token=confirm_token,
            path=workspace(workspace_slug) + "projects/" + uuid(project_id) + "/")
