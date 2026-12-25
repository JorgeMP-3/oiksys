import re
from datetime import date
from typing import Annotated, Any, Literal
from pydantic import BaseModel, Field, ConfigDict
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import item, Text, Name, Ids, clean_fields, Slug, Id, Data, Limit, Cursor, workspace, project, uuid, params, page, compact
from plane_mcp.tools._work_item_workflows import create_template, duplicate
from plane_mcp.tools._m2 import logged, destructive, ConfirmToken
from plane_mcp.tools._names import NameResolver, References
from plane_mcp.tools._relations import RelationType, relation_page
from plane_mcp.tools._links import link_result
from plane_mcp.tools._work_item_access import require_active_work_items
from plane_mcp.tools.audiovisual import Platform, VideoType, PublicationStatus, VideoFormat

WorkFields = Annotated[dict[str, Any], Field(max_length=30, json_schema_extra={
    'properties': {'priority': {'type': 'string', 'enum': ['urgent', 'high', 'medium', 'low', 'none']}}})]


class SubitemSpec(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: Name
    assignees: Annotated[list[Name], Field(max_length=1)] | None = None


Subitems = Annotated[list[Name | SubitemSpec], Field(min_length=1, max_length=50)]


def register(server, bridge):
    @server.tool(structured_output=True, annotations=WRITE)
    async def create_work_item_with_subitems(workspace_slug: Slug, project_id: Id,
                                             fields: WorkFields, subitems: Subitems) -> dict[str, Any]:
        """Create one piece and 1 to 50 lightweight Pasos atomically. Subitem means Paso, never a child work item. Supply names or objects with name and at most one assignee in assignees (UUID, name, email or me). Steps start pending and replace automatic template steps for this creation; fields describe the piece. Step descriptions, priorities, labels and dates are unsupported and rejected before writing. Logged with undoable=false; inspect pending actions after an uncertain response instead of retrying. Example: create_work_item_with_subitems(..., fields={'name':'Autumn campaign'}, subitems=['WhatsApp', {'name':'Meta', 'assignees':['me']}])."""
        return await create_template(bridge, workspace_slug, project_id, fields, subitems)

    @server.tool(structured_output=True, annotations=WRITE)
    async def duplicate_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                  target_project_id: Id | None = None, name: Name | None = None,
                                  copy_description: bool = True, copy_labels: bool = True,
                                  copy_subitems: bool = True, copy_links: bool = False,
                                  copy_attachments: bool = False, copy_cycle: bool = False,
                                  copy_modules: bool = False) -> dict[str, Any]:
        """Copy one piece within a workspace, including up to 50 Pasos by default. copy_subitems now means copy Pasos: reset every step to pending with no closure audit, preserve order and eligible target assignees, and report excluded assignees. Never copy descendant issues. Choose description, labels, links, uploaded attachments, cycle and modules. Preserve priority/dates and same-project estimate points; remap state/labels/cycle/module across projects. Reserve the exact write budget before writing. New copies have order_type=clone. Source stays unchanged; empty copied steps stay empty. Logged with undoable=false; partial failures report known IDs and must not be retried automatically. Example: duplicate_work_item(..., work_item_id='uuid', target_project_id='uuid', name='Creative for Levante', copy_attachments=True)."""
        return await duplicate(bridge, workspace_slug, project_id, work_item_id, target_project_id, name,
                               copy_description, copy_labels, copy_subitems, copy_links,
                               copy_attachments, copy_cycle, copy_modules)

    @server.tool(structured_output=True, annotations=READ)
    async def filter_work_items(workspace_slug: Slug, project_id: Id,
            state_ids: References | None = None, assignee_ids: References | None = None, label_ids: References | None = None,
            start_date_from: date | None = None, start_date_to: date | None = None,
            target_date_from: date | None = None, target_date_to: date | None = None,
            cycle_id: Id | None = None, module_id: Id | None = None, parent_id: Id | None = None,
            priority: Literal['urgent', 'high', 'medium', 'low', 'none'] | None = None,
            recording_assignment: Name | None = None,
            platforms: Annotated[list[Platform], Field(min_length=1, max_length=9)] | None = None,
            has_sharepoint: bool | None = None,
            model_name: Name | None = None, video_type: VideoType | None = None,
            publication_status: PublicationStatus | None = None, format_value: VideoFormat | None = None,
            recording_date: date | None = None,
            limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Filter before pagination by state, assignee, label, inclusive ISO dates, cycle, module, parent or audiovisual fields. recording_assignment accepts a member UUID/name/email/me, 'other' or 'unassigned'; platforms matches any listed code; has_sharepoint selects present/absent links; model_name, video_type, publication_status, format_value and recording_date match those production fields exactly. State/assignee/label lists accept UUIDs or exact names; people also accept email/me. Each used catalog is read once; UUIDs/me add none. Lists use OR; different filters use AND. At most 50 items; follow next_cursor with identical filters. Uses the overlay because CE v1 ignores these filters. Example: filter_work_items(..., recording_assignment='me', platforms=['instagram','youtube'], has_sharepoint=True, limit=20)."""
        query = params(limit, cursor)
        resolver = NameResolver(bridge, workspace_slug, project_id)
        for key, kind, values in (('state', 'state', state_ids), ('assignees', 'person', assignee_ids), ('labels', 'label', label_ids)):
            if values is not None:
                query[key] = ','.join(await resolver.many(kind, values, eligible=kind == 'person'))
        for key, value in (('cycle', cycle_id), ('module', module_id), ('parent', parent_id)):
            if value is not None:
                query[key] = uuid(value)
        for key, value in (('start_date_from', start_date_from), ('start_date_to', start_date_to),
                           ('target_date_from', target_date_from), ('target_date_to', target_date_to)):
            if value is not None:
                query[key] = value.isoformat()
        if priority is not None:
            query['priority'] = priority
        if recording_assignment is not None:
            query['recording_assignment'] = (recording_assignment if recording_assignment in ('other', 'unassigned')
                else await resolver.resolve('person', recording_assignment, eligible=True))
        if platforms is not None:
            query['platforms'] = ','.join(dict.fromkeys(platforms))
        if has_sharepoint is not None:
            query['has_sharepoint'] = str(has_sharepoint).lower()
        for key, value in (('model_name', model_name), ('video_type', video_type),
                           ('publication_status', publication_status), ('format_value', format_value),
                           ('recording_date', recording_date)):
            if value is not None:
                query[key] = value.isoformat() if key == 'recording_date' else value
        return page(await bridge.api(project(workspace_slug, project_id) + 'work-items/filter/', query, area='work'), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_work_items(workspace_slug: Slug, project_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List work_items; at most 50 per page. Follow next_cursor."""
        return page(await bridge.api(project(workspace_slug, project_id) + "work-items/", params(limit, cursor), area="work"), detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one work item by UUID, with its native fields. For PROJ-123 use get_work_item_by_identifier; Pasos come from list_work_item_steps."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "work-items/" + uuid(work_item_id) + "/", area="work"), detail)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_work_item(workspace_slug: Slug, project_id: Id, fields: WorkFields) -> dict[str, Any]:
        """Create a work item. State/labels accept UUIDs or exact names; assignees also accept email or me. Names must identify eligible active project members. Each used catalog is read once per call; UUIDs/me add no reads. Fields: name description_html priority state assignees labels start_date target_date parent estimate_point sort_order. Returns action_id for undo. Example: fields={'name':'Creative','state':'Design','assignees':['me'],'labels':['Meta']}."""
        bridge.check('work', 'write')
        fields = clean_fields(fields, 'name description_html priority state assignees labels start_date target_date parent estimate_point sort_order'.split())
        fields = await NameResolver(bridge, workspace_slug, project_id).work_fields(fields)
        return await actions.mutation(bridge, tool="create_work_item", area="work",
                    method="POST", path=project(workspace_slug, project_id) + "work-items/", payload=fields,
                    allowed="name description_html priority state assignees labels start_date target_date parent estimate_point sort_order".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id, fields: WorkFields) -> dict[str, Any]:
        """Update a work item. State/labels accept UUIDs or exact names; assignees also accept email or me. Empty assignees/labels clears them. Each used catalog is read once; UUIDs/me add no reads. Fields: name description_html priority state assignees labels start_date target_date parent estimate_point sort_order. Returns action_id for undo. Example: fields={'state':'Design','assignees':['robin@example.com']}."""
        bridge.check('work', 'write')
        fields = clean_fields(fields, 'name description_html priority state assignees labels start_date target_date parent estimate_point sort_order'.split())
        fields = await NameResolver(bridge, workspace_slug, project_id).work_fields(fields)
        return await actions.mutation(bridge, tool="update_work_item", area="work",
                    method="PATCH", path=project(workspace_slug, project_id) + "work-items/" + uuid(work_item_id) + "/", payload=fields,
                    allowed="name description_html priority state assignees labels start_date target_date parent estimate_point sort_order".split())

    @server.tool(structured_output=True, annotations=READ)
    async def search_work_items(workspace_slug: Slug, query: Name, project_id: Id | None = None, limit: Limit = 50, detail: bool = False) -> dict[str, Any]:
        """Search accessible work-item titles; an exact PROJ-123 resolves that project's item only. An optional project_id also constrains the result. Example: search_work_items(workspace_slug='demo', query='JRV-1')."""
        if re.fullmatch(r'[A-Za-z0-9_]+-[0-9]+', query):
            try:
                value = await bridge.api(workspace(workspace_slug) + 'work-items/' + query + '/', area='work')
            except PlaneError as exc:
                if exc.status_code == 404:
                    return {'results': [], 'next_cursor': None}
                raise
            actual_project = value.get('project_id') or value.get('project')
            if isinstance(actual_project, dict):
                actual_project = actual_project.get('id')
            rows = [] if project_id and actual_project != uuid(project_id) else [compact(value, detail)]
            return {'results': rows, 'next_cursor': None}
        values = await bridge.api(workspace(workspace_slug)+"work-items/search/",
                    {"search":query, "limit":limit, **({"project_id":uuid(project_id)} if project_id else {})},area="work")
        return page(values,detail)

    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item_by_identifier(workspace_slug: Slug, identifier: Name, detail: bool = False) -> dict[str, Any]:
        """Resolve an accessible work item by PROJ-123."""
        if not re.fullmatch(r"[A-Za-z0-9_]+-[0-9]+", identifier):
            raise ToolError("Expected PROJ-123")
        return compact(await bridge.api(workspace(workspace_slug)+"work-items/"+identifier+"/",area="work"),detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_work_item_activity(workspace_slug: Slug, project_id: Id, work_item_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read work_item_activity of this work item."""
        return page(await bridge.api(item(workspace_slug,project_id,work_item_id)+"activities/",params(limit,cursor),area="work"),detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_relations(workspace_slug: Slug, project_id: Id, work_item_id: Id, limit: Limit = 50, cursor: Annotated[str | None, Field(max_length=4096)] = None, detail: bool = False) -> dict[str, Any]:
        """Read grouped relations from this item's perspective. Every row keeps project_id and the related issue_id. At most 50 edges per page across all groups; follow next_cursor. One Plane read per call. Example: list_relations(..., work_item_id='uuid', limit=20)."""
        value = await bridge.api(item(workspace_slug,project_id,work_item_id) + 'relations/manage/', area='work')
        return relation_page(value, limit, cursor, detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_comments(workspace_slug: Slug, project_id: Id, work_item_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read comments of this work item."""
        return page(await bridge.api(item(workspace_slug,project_id,work_item_id)+"comments/",params(limit,cursor),area="work"),detail)

    @server.tool(structured_output=True, annotations=READ)
    async def list_links(workspace_slug: Slug, project_id: Id, work_item_id: Id, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read links. Crawler favicon bytes are omitted even with detail=true, with omitted_fields identifying each omission."""
        result = page(await bridge.api(item(workspace_slug,project_id,work_item_id)+"links/",params(limit,cursor),area="work"),True)
        result["results"] = [link_result(row, detail) for row in result["results"]]
        return result

    @server.tool(structured_output=True, annotations=WRITE)
    async def add_comment(workspace_slug: Slug, project_id: Id, work_item_id: Id, fields: Data) -> dict[str, Any]:
        """Add comment to an unarchived piece. Fields: comment_html."""
        fields = clean_fields(fields, ['comment_html'])
        await require_active_work_items(bridge, workspace_slug, project_id, [work_item_id])
        return await actions.mutation(bridge,tool="add_comment",area="work",method="POST",
                    path=item(workspace_slug,project_id,work_item_id)+"comments/",
                    payload=fields,allowed="comment_html".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_comment(workspace_slug: Slug, project_id: Id, work_item_id: Id, comment_id: Id, fields: Data) -> dict[str, Any]:
        """Update comment on an unarchived piece. Fields: comment_html."""
        fields = clean_fields(fields, ['comment_html'])
        await require_active_work_items(bridge, workspace_slug, project_id, [work_item_id])
        return await actions.mutation(bridge,tool="update_comment",area="work",method="PATCH",
                    path=item(workspace_slug,project_id,work_item_id)+"comments/"+uuid(comment_id)+"/",
                    payload=fields,allowed="comment_html".split())

    @server.tool(structured_output=True, annotations=WRITE)
    async def add_link(workspace_slug: Slug, project_id: Id, work_item_id: Id, fields: Data) -> dict[str, Any]:
        """Add link to an unarchived piece. Fields: url title."""
        fields = clean_fields(fields, ['url', 'title'])
        await require_active_work_items(bridge, workspace_slug, project_id, [work_item_id])
        return await actions.mutation(bridge,tool="add_link",area="work",method="POST",
                    path=item(workspace_slug,project_id,work_item_id)+"links/",
                    payload=fields,allowed="url title".split())

    @server.tool(structured_output=True, annotations=SET)
    async def update_link(workspace_slug: Slug, project_id: Id, work_item_id: Id, link_id: Id, fields: Data) -> dict[str, Any]:
        """Edit an existing link's URL or title on an unarchived piece. Fields: url title; omitted fields stay unchanged. Use list_links to find link_id. Requires work write consent and native project permissions. Logged with conditional undo; undo_change restores only edited fields and refuses later edits to them. Example: fields={'title':'Updated reference'}."""
        fields = clean_fields(fields, ['url', 'title'])
        await require_active_work_items(bridge, workspace_slug, project_id, [work_item_id])
        return await actions.mutation(bridge, tool="update_link", area="work", method="PATCH",
                    path=item(workspace_slug, project_id, work_item_id) + "links/" + uuid(link_id) + "/",
                    payload=fields, allowed=['url', 'title'])

    @server.tool(structured_output=True, annotations=WRITE)
    async def add_relation(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                           relation_type: RelationType,
                           work_item_ids: Ids) -> dict[str, Any]:
        """Add relations within the workspace. Returns related issue_id/project_id and relation_type from this item's perspective (blocking stays blocking). Reads the source name then sends one Plane POST; logged with undoable=false. Example: relation_type='blocking', work_item_ids=['related-item-uuid']."""
        bridge.check('work', 'write')
        source = await bridge.api(item(workspace_slug, project_id, work_item_id), area='work')
        label = actions.summary('add_relation', item(workspace_slug, project_id, work_item_id), before=source)
        return await logged(bridge, tool="add_relation", area="work", method="POST",
                    path=item(workspace_slug,project_id,work_item_id)+'relations/manage/', full_result=True,
                    entity_id=uuid(work_item_id),
                    summary=label + ': ' + relation_type + ' -> ' + ', '.join(uuid(v) for v in work_item_ids),
                    payload={"relation_type":relation_type,"issues":[uuid(v) for v in work_item_ids]})

    @server.tool(structured_output=True, annotations=REMOVE)
    async def remove_relation(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                              related_work_item_id: Id, relation_type: RelationType,
                              confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Unlink exactly this relation/direction; both pieces survive. Requires allow_delete, preview and confirm_token after approval. A missing relation is a successful no-op; undoable=false. Example: relation_type='blocking', related_work_item_id='related-item-uuid'."""
        bridge.check('work', 'delete')
        source = await bridge.api(item(workspace_slug, project_id, work_item_id), area='work')
        path = item(workspace_slug, project_id, work_item_id) + 'relations/manage/'
        relations = await bridge.api(path, area='work')
        related = uuid(related_work_item_id)
        exists = any(row.get('issue_id') == related for row in relations.get(relation_type, []))
        return await destructive(bridge, tool='remove_relation', area='work', path=path,
            current={'id': uuid(work_item_id), 'source': source, 'relations': relations}, confirm_token=confirm_token,
            summary=actions.summary('remove_relation', path, before=source) + ': ' + relation_type + ' -> ' + related,
            payload={'related_issue': uuid(related_work_item_id), 'relation_type': relation_type},
            preview_target={'source': compact(source), 'related_work_item_id': related,
                'relation_type': relation_type, 'exists': exists,
                'note': 'Both pieces survive. A missing relation is a successful no-op.'})
