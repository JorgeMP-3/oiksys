from typing import Annotated, Any
from pydantic import Field
from plane_mcp.mcp_server import READ, WRITE, SET
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Data, Limit, Cursor, workspace, project, uuid, params, page, compact, clean_fields
from plane_mcp.tools._names import NameResolver
from plane_mcp.tools._m2 import collection

ProjectFields = Annotated[dict[str, Any], Field(max_length=30, json_schema_extra={
    'properties': {'network': {'type': 'integer', 'enum': [0, 2]},
                   **{key: {'type': 'boolean'} for key in ('intake_view', 'page_view', 'issue_views_view')}}})]
CatalogCursor = Annotated[str | None, Field(max_length=4096)]


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_project_favorites(workspace_slug: Slug, limit: Limit = 50,
                                     cursor: CatalogCursor = None, detail: bool = False) -> dict[str, Any]:
        """Read the connected person's top-level project favorites, up to 50 per page; follow next_cursor. Matches the web root: favorites inside folders and other entity types are excluded. Only currently readable projects survive; native workspace membership roles and structure read consent apply. Compact rows contain favorite id, project_id and project name; detail=true keeps full native favorite data. Does not change preferences or administer projects. Example: workspace_slug='demo', limit=20."""
        result = collection(await bridge.api(workspace(workspace_slug) + 'project-favorites/', area='structure'),
                            limit, cursor, True)
        if not detail:
            result['results'] = [{'id': row['id'], 'project_id': row['entity_identifier'],
                                  'name': (row.get('entity_data') or {}).get('name')}
                                 for row in result['results']]
        return result

    @server.tool(structured_output=True, annotations=READ)
    async def list_projects(workspace_slug: Slug, limit: Limit = 50, cursor: CatalogCursor = None, detail: bool = False) -> dict[str, Any]:
        """List projects; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(workspace(workspace_slug) + "projects/", params(limit, cursor), area="structure"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_project(workspace_slug: Slug, project_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one project, including its native fields and progress."""
        return compact(await bridge.api(workspace(workspace_slug) + "projects/" + uuid(project_id) + "/", area="structure"), detail)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_project(workspace_slug: Slug, fields: Data) -> dict[str, Any]:
        """Create project. Supported fields: name identifier description emoji cover_image network cycle_view module_view. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="create_project", area="structure",
                    method="POST", path=workspace(workspace_slug) + "projects/", payload=fields,
                    allowed="name identifier description emoji cover_image network cycle_view module_view".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_project(workspace_slug: Slug, project_id: Id, fields: ProjectFields) -> dict[str, Any]:
        """Update project settings. Fields: name identifier description emoji cover_image network cycle_view module_view intake_view page_view issue_views_view project_lead default_assignee. People accept UUID, exact workspace name/email or me; null clears them. Names share one workspace catalog read. Returns action_id for undo. Example: fields={'intake_view':True,'project_lead':'me','default_assignee':'robin@example.com'}."""
        bridge.check('structure', 'write')
        allowed = 'name identifier description emoji cover_image network cycle_view module_view intake_view page_view issue_views_view project_lead default_assignee'.split()
        fields = dict(clean_fields(fields, allowed))
        resolver = NameResolver(bridge, workspace_slug, area='structure')
        for key in ('project_lead', 'default_assignee'):
            if fields.get(key) is not None:
                fields[key] = await resolver.resolve('person', fields[key])
        return await actions.mutation(bridge, tool="update_project", area="structure",
                    method="PATCH", path=workspace(workspace_slug) + "projects/" + uuid(project_id) + "/", payload=fields,
                    allowed=allowed)
