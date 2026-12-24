from typing import Any
from typing import Literal
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp.tools._common import Slug, Id, Name, Limit, Cursor, project, uuid
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken
from plane_mcp.tools._names import NameResolver


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_project_memberships(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                                       cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List membership UUIDs and roles. Native members/ lists user UUIDs, which cannot address membership mutations."""
        return collection(await bridge.api(project(workspace_slug, project_id) + "project-memberships/",
            area="structure"), limit, cursor, detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def add_project_member(workspace_slug: Slug, project_id: Id, user_id: Name,
                                 role: Literal[5, 15, 20] = 15) -> dict[str, Any]:
        """Add an active workspace user by UUID, exact name/email or me (5 guest, 15 member, 20 admin). Name lookup adds one workspace catalog read; UUID/me adds none. Logged; no generic undo. Example: user_id='robin@example.com', role=15."""
        bridge.check('structure', 'write')
        user_id = await NameResolver(bridge, workspace_slug, area='structure').resolve('person', user_id)
        return await logged(bridge, tool="add_project_member", area="structure", method="POST",
            path=project(workspace_slug, project_id) + "members/", payload={"member": user_id, "role": role})

    @server.tool(annotations=SET, structured_output=True)
    async def update_project_member_role(workspace_slug: Slug, project_id: Id, membership_id: Id,
                                          role: Literal[5, 15, 20]) -> dict[str, Any]:
        """Change a membership role by membership UUID (not user UUID). Logged; no generic undo."""
        return await logged(bridge, tool="update_project_member_role", area="structure", method="PATCH",
            path=project(workspace_slug, project_id) + "members/" + uuid(membership_id) + "/",
            payload={"role": role}, entity_id=uuid(membership_id))

    @server.tool(annotations=REMOVE, structured_output=True)
    async def remove_project_member(workspace_slug: Slug, project_id: Id, membership_id: Id,
                                     confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Preview removing a membership and require confirm_token, including its current role. Logged; no generic undo."""
        current = await bridge.api(project(workspace_slug, project_id) + "project-memberships/" + uuid(membership_id) + "/",
                                   area="structure")
        return await destructive(bridge, tool="remove_project_member", area="structure", current=current,
            confirm_token=confirm_token, path=project(workspace_slug, project_id) + "members/" + uuid(membership_id) + "/")
