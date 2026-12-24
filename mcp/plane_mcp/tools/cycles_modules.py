from typing import Any
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.tools._common import Ids, Slug, Id, Data, Limit, Cursor, workspace, project, uuid, params, page, compact
from plane_mcp.tools._m2 import logged, ConfirmToken
from plane_mcp.tools._memberships import remove_items
from plane_mcp.tools._work_item_access import require_active_work_items


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_cycle_work_items(workspace_slug: Slug, project_id: Id, cycle_id: Id,
                                    limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List native work items in a cycle, at most 50 per page; follow next_cursor. Example: list_cycle_work_items(..., cycle_id='uuid', limit=20)."""
        path = project(workspace_slug, project_id) + 'cycles/' + uuid(cycle_id) + '/cycle-issues/'
        return page(await bridge.api(path, params(limit, cursor), area='work'), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_module_work_items(workspace_slug: Slug, project_id: Id, module_id: Id,
                                     limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List native work items in a module, at most 50 per page; follow next_cursor. Example: list_module_work_items(..., module_id='uuid', limit=20)."""
        path = project(workspace_slug, project_id) + 'modules/' + uuid(module_id) + '/module-issues/'
        return page(await bridge.api(path, params(limit, cursor), area='work'), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_cycles(workspace_slug: Slug, project_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List cycles; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(project(workspace_slug, project_id) + "cycles/", params(limit, cursor), area="work"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_cycle(workspace_slug: Slug, project_id: Id, cycle_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one cycle, including its native fields and progress."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "cycles/" + uuid(cycle_id) + "/", area="work"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_archived_cycles(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                                   cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List archived cycles with native progress; at most 50 per page, follow next_cursor. Use detail=true for full native fields. Example: list_archived_cycles(..., limit=20)."""
        return page(await bridge.api(project(workspace_slug, project_id) + "archived-cycles/",
                                     params(limit, cursor), area="work"), detail)

    @server.tool(structured_output=True, annotations=SET)
    async def archive_cycle(workspace_slug: Slug, project_id: Id, cycle_id: Id) -> dict[str, Any]:
        """Archive a cycle whose end_date has passed, using Plane's native permissions and validation. Pieces survive; native cycle favorites are removed. Requires work write consent. Logged with undoable=false; unarchive_cycle restores the cycle, without restoring favorites. Example: cycle_id='uuid'."""
        return await logged(bridge, tool="archive_cycle", area="work", method="POST",
                            path=project(workspace_slug, project_id) + "cycles/" + uuid(cycle_id) + "/archive/",
                            entity_id=uuid(cycle_id))

    @server.tool(structured_output=True, annotations=SET)
    async def unarchive_cycle(workspace_slug: Slug, project_id: Id, cycle_id: Id) -> dict[str, Any]:
        """Restore an archived cycle through Plane's native route. Requires work write consent, not allow_delete; pieces survive. Logged with undoable=false; favorites removed by archive are not restored. Example: cycle_id='uuid'."""
        return await logged(bridge, tool="unarchive_cycle", area="work", method="DELETE",
                            path=project(workspace_slug, project_id) + "archived-cycles/" + uuid(cycle_id) + "/unarchive/",
                            entity_id=uuid(cycle_id), non_destructive_delete=True)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_cycle(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Create cycle. Supported fields: name description start_date end_date owned_by timezone. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="create_cycle", area="work",
                    method="POST", path=project(workspace_slug, project_id) + "cycles/",
                    payload={**fields, "project_id": uuid(project_id)},
                    allowed="name description start_date end_date owned_by timezone project_id".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_cycle(workspace_slug: Slug, project_id: Id, cycle_id: Id, fields: Data) -> dict[str, Any]:
        """Update cycle. Supported fields: name description start_date end_date owned_by timezone. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="update_cycle", area="work",
                    method="PATCH", path=project(workspace_slug, project_id) + "cycles/" + uuid(cycle_id) + "/", payload=fields,
                    allowed="name description start_date end_date owned_by timezone".split())

    @server.tool(structured_output=True, annotations=READ)
    async def list_modules(workspace_slug: Slug, project_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List modules; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(project(workspace_slug, project_id) + "modules/", params(limit, cursor), area="work"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_module(workspace_slug: Slug, project_id: Id, module_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one module, including its native fields and progress."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "modules/" + uuid(module_id) + "/", area="work"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_archived_modules(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                                    cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List archived modules with native progress; at most 50 per page, follow next_cursor. Use detail=true for full native fields. Example: list_archived_modules(..., limit=20)."""
        return page(await bridge.api(project(workspace_slug, project_id) + "archived-modules/",
                                     params(limit, cursor), area="work"), detail)

    @server.tool(structured_output=True, annotations=SET)
    async def archive_module(workspace_slug: Slug, project_id: Id, module_id: Id) -> dict[str, Any]:
        """Archive a completed/cancelled module using Plane's native permissions and validation. Pieces survive; native module favorites are removed. Requires work write consent. Logged with undoable=false; unarchive_module restores the module, without restoring favorites. Example: module_id='uuid'."""
        return await logged(bridge, tool="archive_module", area="work", method="POST",
                            path=project(workspace_slug, project_id) + "modules/" + uuid(module_id) + "/archive/",
                            entity_id=uuid(module_id))

    @server.tool(structured_output=True, annotations=SET)
    async def unarchive_module(workspace_slug: Slug, project_id: Id, module_id: Id) -> dict[str, Any]:
        """Restore an archived module through Plane's native route. Requires work write consent, not allow_delete; pieces survive. Logged with undoable=false; favorites removed by archive are not restored. Example: module_id='uuid'."""
        return await logged(bridge, tool="unarchive_module", area="work", method="DELETE",
                            path=project(workspace_slug, project_id) + "archived-modules/" + uuid(module_id) + "/unarchive/",
                            entity_id=uuid(module_id), non_destructive_delete=True)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_module(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Create module. Supported fields: name description start_date target_date status lead members. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="create_module", area="work",
                    method="POST", path=project(workspace_slug, project_id) + "modules/", payload=fields,
                    allowed="name description start_date target_date status lead members".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_module(workspace_slug: Slug, project_id: Id, module_id: Id, fields: Data) -> dict[str, Any]:
        """Update module. Supported fields: name description start_date target_date status lead members. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="update_module", area="work",
                    method="PATCH", path=project(workspace_slug, project_id) + "modules/" + uuid(module_id) + "/", payload=fields,
                    allowed="name description start_date target_date status lead members".split())

    @server.tool(structured_output=True, annotations=WRITE)
    async def add_cycle_items(workspace_slug: Slug, project_id: Id, cycle_id: Id, work_item_ids: Ids) -> dict[str, Any]:
        """Add up to 50 unarchived pieces to a cycle. Example: cycle_id="cycle-uuid", work_item_ids=["item-uuid"]."""
        path = project(workspace_slug,project_id)+"cycles/"+uuid(cycle_id)+"/cycle-issues/"
        ids=[uuid(value) for value in work_item_ids]
        await require_active_work_items(bridge, workspace_slug, project_id, ids)
        return await logged(bridge, tool="add_cycle_items", area="work", path=path,
                            method="POST", payload={"issues": ids}, full_result=True)

    @server.tool(structured_output=True, annotations=REMOVE)
    async def remove_cycle_items(workspace_slug: Slug, project_id: Id, cycle_id: Id,
                                  work_item_ids: Ids, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Unlink up to 50 pieces from a cycle; pieces survive. Requires allow_delete, preview and confirm_token after approval. Reports removed_ids and not_member_ids; missing members are successful no-ops. Undoable=false. Example: cycle_id='uuid', work_item_ids=['uuid']."""
        path = project(workspace_slug, project_id) + 'cycles/' + uuid(cycle_id) + '/cycle-issues/'
        return await remove_items(bridge, tool='remove_cycle_items', path=path,
                                  ids=[uuid(value) for value in work_item_ids], confirm_token=confirm_token)

    @server.tool(structured_output=True, annotations=WRITE)
    async def add_module_items(workspace_slug: Slug, project_id: Id, module_id: Id, work_item_ids: Ids) -> dict[str, Any]:
        """Add up to 50 unarchived pieces to a module. Example: module_id="module-uuid", work_item_ids=["item-uuid"]."""
        path = project(workspace_slug,project_id)+"modules/"+uuid(module_id)+"/module-issues/"
        ids=[uuid(value) for value in work_item_ids]
        await require_active_work_items(bridge, workspace_slug, project_id, ids)
        return await logged(bridge, tool="add_module_items", area="work", path=path,
                            method="POST", payload={"issues": ids}, full_result=True)

    @server.tool(structured_output=True, annotations=REMOVE)
    async def remove_module_items(workspace_slug: Slug, project_id: Id, module_id: Id,
                                  work_item_ids: Ids, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Unlink up to 50 pieces from a module; pieces survive. Requires allow_delete, preview and confirm_token after approval. Reports removed_ids and not_member_ids; missing members are successful no-ops. Undoable=false. Example: module_id='uuid', work_item_ids=['uuid']."""
        path = project(workspace_slug, project_id) + 'modules/' + uuid(module_id) + '/module-issues/'
        return await remove_items(bridge, tool='remove_module_items', path=path,
                                  ids=[uuid(value) for value in work_item_ids], confirm_token=confirm_token)

    @server.tool(structured_output=True, annotations=WRITE)
    async def transfer_cycle_items(workspace_slug: Slug, project_id: Id, cycle_id: Id, new_cycle_id: Id) -> dict[str, Any]:
        """Transfer incomplete items from a completed cycle. Example: cycle_id="old-cycle-uuid", new_cycle_id="new-cycle-uuid"."""
        return await logged(bridge, tool="transfer_cycle_items", area="work", method="POST",
                    path=project(workspace_slug,project_id)+"cycles/"+uuid(cycle_id)+"/transfer-issues/",
                    payload={"new_cycle_id":uuid(new_cycle_id)}, full_result=True)
