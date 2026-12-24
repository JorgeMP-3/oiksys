from typing import Annotated, Any
from pydantic import Field
from plane_mcp.mcp_server import READ, WRITE, SET
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Name, Data, Limit, Cursor, workspace, project, uuid, params, page, compact, clean_fields
from plane_mcp.tools._names import NameResolver

StateFields = Annotated[dict[str, Any], Field(max_length=30, json_schema_extra={'properties': {
    'group': {'type': 'string', 'enum': ['backlog', 'unstarted', 'started', 'completed', 'cancelled']}}})]


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_states(workspace_slug: Slug, project_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List states; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(project(workspace_slug, project_id) + "states/", params(limit, cursor), area="structure"), detail)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_state(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Create state. Supported fields: name description color group default sequence. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="create_state", area="structure",
                    method="POST", path=project(workspace_slug, project_id) + "states/", payload=fields,
                    allowed="name description color group default sequence".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_state(workspace_slug: Slug, project_id: Id, state_id: Name, fields: StateFields) -> dict[str, Any]:
        """Update a state by UUID or exact project name. Fields: name description color group default sequence. A name adds one catalog read; UUID adds none. Returns action_id for undo. Example: state_id='Design', fields={'group':'started'}."""
        bridge.check('structure', 'write')
        fields = clean_fields(fields, 'name description color group default sequence'.split())
        state_id = await NameResolver(bridge, workspace_slug, project_id, area='structure').resolve('state', state_id)
        return await actions.mutation(bridge, tool="update_state", area="structure",
                    method="PATCH", path=project(workspace_slug, project_id) + "states/" + uuid(state_id) + "/", payload=fields,
                    allowed="name description color group default sequence".split())

    @server.tool(structured_output=True, annotations=READ)
    async def list_labels(workspace_slug: Slug, project_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List labels; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(project(workspace_slug, project_id) + "labels/", params(limit, cursor), area="structure"), detail)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_label(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Create a label. Fields: name description color parent. Parent accepts a UUID or exact project label name; null leaves it at the root. Names add one catalog read. Returns action_id for undo. Example: fields={'name':'Meta','parent':'Creative'}."""
        bridge.check('structure', 'write')
        fields = dict(clean_fields(fields, 'name description color parent'.split()))
        if fields.get('parent') is not None:
            fields['parent'] = await NameResolver(bridge, workspace_slug, project_id, area='structure').resolve('label', fields['parent'])
        return await actions.mutation(bridge, tool="create_label", area="structure",
                    method="POST", path=project(workspace_slug, project_id) + "labels/", payload=fields,
                    allowed="name description color parent".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_label(workspace_slug: Slug, project_id: Id, label_id: Name, fields: Data) -> dict[str, Any]:
        """Update a label by UUID or exact project name. Fields: name description color parent. Target and parent names share one catalog read; UUIDs add none. Null parent moves it to the root. Returns action_id for undo. Example: label_id='Meta', fields={'parent':'Creative'}."""
        bridge.check('structure', 'write')
        fields = dict(clean_fields(fields, 'name description color parent'.split()))
        resolver = NameResolver(bridge, workspace_slug, project_id, area='structure')
        label_id = await resolver.resolve('label', label_id)
        if fields.get('parent') is not None:
            fields['parent'] = await resolver.resolve('label', fields['parent'])
        return await actions.mutation(bridge, tool="update_label", area="structure",
                    method="PATCH", path=project(workspace_slug, project_id) + "labels/" + uuid(label_id) + "/", payload=fields,
                    allowed="name description color parent".split())
