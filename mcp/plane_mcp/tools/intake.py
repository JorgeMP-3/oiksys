from typing import Annotated, Any
from pydantic import Field
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp.tools._common import Slug, Id, Data, Limit, Cursor, project, uuid, compact, params, clean_fields
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken
from plane_mcp.tools._names import NameResolver

IntakeFields = Annotated[dict[str, Any], Field(max_length=30, json_schema_extra={
    'properties': {'status': {'type': 'integer', 'enum': [-2, -1, 0, 1, 2]}}})]


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_intake_items(workspace_slug: Slug, project_id: Id, limit: Limit = 50,
                                cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List intake requests on native CE v1; no Cloud status route or pql."""
        return collection(await bridge.api(project(workspace_slug, project_id) + "intake-issues/",
            params(limit, cursor), area="work"), limit, cursor, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_intake_item(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                              detail: bool = False) -> dict[str, Any]:
        """Read intake by the underlying work item UUID, not the intake record UUID."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "intake-issues/" + uuid(work_item_id) + "/", area="work"), detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_intake_item(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Submit name/description_html/priority to intake. The work UUID is result.issue (not result.id). Logged with undoable=false."""
        return await logged(bridge, tool="create_intake_item", area="work", method="POST",
            path=project(workspace_slug, project_id) + "intake-issues/",
            payload={"issue": clean_fields(fields, "name description_html priority".split())})

    @server.tool(annotations=SET, structured_output=True)
    async def update_intake_item(workspace_slug: Slug, project_id: Id, work_item_id: Id, fields: IntakeFields) -> dict[str, Any]:
        """Edit nested issue fields or triage status (-2 pending, -1 rejected, 0 snoozed, 1 accepted, 2 duplicate). State/labels accept exact names or UUIDs; assignees also accept email/me. Each used catalog is read once. Logged; no undo. Example: fields={'issue':{'state':'Design','assignees':['me']}}."""
        bridge.check('work', 'write')
        payload = clean_fields(fields, "issue status duplicate_to snoozed_till source".split())
        payload = dict(payload)
        if "issue" in payload:
            clean_fields(payload["issue"], "name description_html priority state assignees labels".split())
            payload['issue'] = await NameResolver(bridge, workspace_slug, project_id).work_fields(payload['issue'])
        return await logged(bridge, tool="update_intake_item", area="work", method="PATCH",
            path=project(workspace_slug, project_id) + "intake-issues/" + uuid(work_item_id) + "/",
            payload=payload,
            entity_id=uuid(work_item_id))

    @server.tool(annotations=SET, structured_output=True)
    async def accept_intake_item(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Accept intake into normal work using PATCH status=1. Logged; native transition has no generic undo."""
        return await logged(bridge, tool="accept_intake_item", area="work", method="PATCH",
            path=project(workspace_slug, project_id) + "intake-issues/" + uuid(work_item_id) + "/",
            payload={"status": 1}, entity_id=uuid(work_item_id))

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_intake_item(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                 confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview intake deletion, then confirm with confirm_token; no native undo.
        Example: work_item_id="work-item-uuid" (the intake record's issue, not its own id); repeat with the returned confirm_token after approval."""
        return await destructive(bridge, tool="delete_intake_item", area="work", confirm_token=confirm_token,
            path=project(workspace_slug, project_id) + "intake-issues/" + uuid(work_item_id) + "/")
