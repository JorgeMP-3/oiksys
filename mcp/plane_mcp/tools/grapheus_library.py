"""Write the project library through the same person-authorized handlers as the UI."""
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import actions
from plane_mcp.mcp_server import WRITE, SET
from plane_mcp.tools._common import Slug, Id, Data, uuid
from plane_mcp.tools._m3 import grapheus, app_api, compact
from plane_mcp.tools._m2 import ConfirmToken

Title = Annotated[str, Field(min_length=1, max_length=160)]
Reference = Annotated[str, Field(max_length=120)]
Tags = Annotated[list[Annotated[str, Field(min_length=1, max_length=80)]], Field(max_length=20)]
Members = Annotated[list[Id], Field(min_length=1, max_length=80)]
Kind = Literal['logo', 'font', 'image', 'template', 'reference', 'composition', 'presentation_template']
Status = Literal['draft', 'approved', 'retired']
Command = Literal['approve', 'retire']


class ResourceTaggingDecision(BaseModel):
    model_config = ConfigDict(extra='forbid')
    request_id: UUID
    action: Literal['accept', 'dismiss']
    expected_source_sha256: Annotated[str, Field(pattern='^[a-f0-9]{64}$')]
    expected_metadata_sha256: Annotated[str, Field(pattern='^[a-f0-9]{64}$')]
    expected_suggestion_sha256: Annotated[str, Field(pattern='^[a-f0-9]{64}$')]
    selected_tags: Annotated[list[Annotated[str, Field(min_length=1, max_length=80)]], Field(max_length=4)]
    selected_kind: Literal['image'] | None

    @model_validator(mode='after')
    def selection(self):
        if len(set(self.selected_tags)) != len(self.selected_tags) or (self.action == 'dismiss') == bool(self.selected_tags or self.selected_kind):
            raise ValueError('Select tags/kind for accept; dismiss requires an empty selection')
        return self


def resource_body(source_asset_id, title, kind, client_ref, brand_ref, allowed_uses, tags, parent_version_id):
    return dict(source_asset_id=uuid(source_asset_id) if source_asset_id else None, title=title, kind=kind,
        client_ref=client_ref, brand_ref=brand_ref, allowed_uses=allowed_uses, tags=tags,
        parent_version_id=uuid(parent_version_id) if parent_version_id else None)


async def library_write(bridge, path, *, tool, body, entity, detail=False):
    action_id = actions.begin(bridge.check('grapheus', 'write'), tool=tool, area='grapheus',
        summary=actions.summary(tool, path, body))
    with actions.writing(action_id):
        result = await app_api(bridge, path, area='grapheus', access='write', method='POST', json=body)
    value = result.get(entity) if isinstance(result, dict) else None
    try:
        valid = (isinstance(value, dict) and isinstance(value.get('version_id'), str)
                 and str(UUID(value['version_id'])) == value['version_id']
                 and value.get('status') in ('draft', 'approved', 'retired'))
    except ValueError:
        valid = False
    if not valid:
        raise ToolError('Plane returned an invalid catalog receipt. Inspect the library and change log before retrying; the write may have committed.')
    actions.finish(action_id, entity_id=value['version_id'])
    return {'result': result if detail else compact(result), 'action_id': action_id, 'undoable': False,
        'undo_reason': 'Catalog versions are immutable. Use the retire command with the current expected_status; history and existing selections are preserved.'}


def register(server, bridge):
    @server.tool(annotations=WRITE, structured_output=True)
    async def decide_grapheus_resource_tagging(workspace_slug: Slug, project_id: Id, version_id: Id,
            body: ResourceTaggingDecision, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Preview accepting selected draft tags or dismissing one suggestion. Read get_grapheus_resource(tagging=true) first. Repeat the identical body and token only after the person's confirmation. Acceptance appends to human tags in a new draft; an explicit different kind creates a separate logical resource. Never approves or calls Jev. Keep request_id and all three hashes on retries; a second decision conflicts."""
        from plane_mcp import confirm
        from plane_mcp.tools._m2 import logged
        import hashlib
        import json
        bridge.check('grapheus', 'write')
        path = grapheus(workspace_slug, project_id) + 'resources/' + uuid(version_id) + '/tagging/'
        current = await app_api(bridge, path, area='grapheus')
        payload = body.model_dump(mode='json')
        resource, suggestion = current.get('resource', {}), current.get('suggestion')
        fingerprint = hashlib.sha256(json.dumps(suggestion, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()
        if (current.get('schema_version') != 'grapheus.resource-tagging.v1' or resource.get('version_id') != uuid(version_id)
                or resource.get('source_sha256') != body.expected_source_sha256
                or resource.get('metadata_sha256') != body.expected_metadata_sha256
                or fingerprint != body.expected_suggestion_sha256):
            raise ToolError('Suggestion changed. Read the current tagging receipt before deciding.')
        if (not isinstance(suggestion, dict) or not isinstance(suggestion.get('tags'), list)
                or any(tag not in {item.get('value') for item in suggestion['tags'] if isinstance(item, dict)} for tag in body.selected_tags)
                or body.selected_kind is not None and body.selected_kind != suggestion.get('kind')):
            raise ToolError('Select only values present in the current draft suggestion.')
        if (current.get('state') not in ('accepted', 'dismissed')
                and current.get('permissions', {}).get('can_' + body.action) is not True):
            raise ToolError('This suggestion cannot be decided with the current permissions or state.')
        async def apply():
            return await logged(bridge, tool='decide_grapheus_resource_tagging', area='grapheus', method='POST',
                path=path + 'commands/', payload=payload, entity_id=uuid(version_id), full_result=True)
        return await bridge.structural('decide_grapheus_resource_tagging', {'path': path, 'body': payload}, confirm_token,
            area='grapheus', access='write', state=confirm.state_of(current), preview=dict(
                operation=body.action, selected_tags=body.selected_tags, selected_kind=body.selected_kind,
                creates_draft=body.action == 'accept', approval_required=body.action == 'accept', undoable=False), apply=apply)

    @server.tool(annotations=WRITE, structured_output=True)
    async def register_grapheus_resource(workspace_slug: Slug, project_id: Id,
            source_asset_id: Id, title: Title, kind: Kind, client_ref: Reference = '',
            brand_ref: Reference = '', allowed_uses: Tags = [], tags: Tags = [],
            parent_version_id: Id | None = None, metadata: Data | None = None, detail: bool = False) -> dict[str, Any]:
        """Register an uploaded work-item attachment in this project's library. Upload first with prepare_attachment_upload, transfer its signed multipart fields, then complete_attachment_upload (or use attach_work_item_file). Pass the returned asset ID as source_asset_id. Example: kind='template', title='Offer template', brand_ref='VW'. Optional metadata preserves native template-family and design-review metadata. New versions start as draft; admins approve using command_grapheus_resource. Same source/parent retries reconcile; changed metadata can conflict. Logged; retire compensates without deleting history."""
        body = resource_body(source_asset_id, title, kind, client_ref, brand_ref, allowed_uses, tags, parent_version_id)
        if metadata is not None:
            body['metadata'] = metadata
        return await library_write(bridge, grapheus(workspace_slug, project_id) + 'resources/',
            tool='register_grapheus_resource', body=body, entity='resource', detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_grapheus_resource_kit(workspace_slug: Slug, project_id: Id,
            request_id: Id, title: Title, member_version_ids: Members,
            client_ref: Reference = '', brand_ref: Reference = '',
            parent_version_id: Id | None = None, detail: bool = False) -> dict[str, Any]:
        """Create an immutable draft kit of 1–80 distinct library versions. Example: title='VW brand kit', member_version_ids=['<resource version UUID>'], request_id='<new UUID>'. Reuse request_id and identical arguments on retry. Only the project's own authorized resources are accepted; admins approve with command_grapheus_resource_kit after approving its members. Logged; retire compensates, never deletes history."""
        ids = [uuid(value) for value in member_version_ids]
        if len(set(ids)) != len(ids):
            raise ToolError('Kit members must be distinct resource version IDs')
        body = dict(request_id=uuid(request_id), title=title, member_version_ids=ids,
            client_ref=client_ref, brand_ref=brand_ref,
            parent_version_id=uuid(parent_version_id) if parent_version_id else None)
        return await library_write(bridge, grapheus(workspace_slug, project_id) + 'resource-kits/',
            tool='create_grapheus_resource_kit', body=body, entity='kit', detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def command_grapheus_resource(workspace_slug: Slug, project_id: Id, version_id: Id,
            action: Command, expected_status: Status, detail: bool = False) -> dict[str, Any]:
        """Admin-only approval or retirement of a resource, including templates awaiting «revisar-diseño». Example: action='approve', expected_status='draft'. Read/inspect the version first. Plane preserves role, source, archive and concurrent-state checks (409 on stale status). Retire prevents future selection while preserving history and frozen proposals. Logged; no transition back to draft and no generic undo."""
        return await library_write(bridge, grapheus(workspace_slug, project_id) + 'resources/' + uuid(version_id) + '/commands/',
            tool='command_grapheus_resource', body=dict(action=action, expected_status=expected_status), entity='resource', detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def command_grapheus_resource_kit(workspace_slug: Slug, project_id: Id, version_id: Id,
            action: Command, expected_status: Status, detail: bool = False) -> dict[str, Any]:
        """Admin-only kit approval or retirement with current expected_status. Example: action='approve', expected_status='draft'. Its members must be approved and available. Retirement preserves immutable composition, history and existing frozen proposals. Stale status returns 409. Logged; no generic undo."""
        return await library_write(bridge, grapheus(workspace_slug, project_id) + 'resource-kits/' + uuid(version_id) + '/commands/',
            tool='command_grapheus_resource_kit', body=dict(action=action, expected_status=expected_status), entity='kit', detail=detail)
