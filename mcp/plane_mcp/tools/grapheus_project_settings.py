"""Versioned Grapheus project settings and runner selection for a person."""
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import actions

from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Slug, Id, Limit, uuid
from plane_mcp.tools._m3 import grapheus, read, app_api, compact


Revision = Annotated[int, Field(strict=True, ge=0)]
BeforeRevision = Annotated[int | None, Field(strict=True, ge=1)]
Phase = Literal['briefing', 'ready_for_design', 'needs_information', 'generating_proposal',
    'proposal_review', 'needs_attention', 'producing_deliverables', 'final_review']
RunnerId = Annotated[str, Field(strict=True, pattern=r'^(?:default|[0-9a-f]{32})$')] | None


class ProjectSettingsChanges(BaseModel):
    model_config = ConfigDict(extra='forbid')
    workflow_mapping: dict[Phase, UUID] | None = None


async def _update_settings(bridge, workspace_slug, project_id, request_id, expected_revision, values, *, tool, detail=False):
    call = bridge.check('grapheus', 'write')
    if not values:
        raise ToolError('Supply at least one project setting to change')
    path = grapheus(workspace_slug, project_id) + 'settings/'
    body = {'request_id': uuid(request_id), 'expected_revision': expected_revision, 'changes': values}
    data = {'path': path, 'expected': {}, 'undo_request_id': str(uuid4())}
    action_id = actions.begin(call, tool=tool, area='grapheus',
        summary='Update Grapheus project settings: ' + uuid(project_id) + ' (' + ', '.join(sorted(values)) + ')',
        undo_kind='grapheus_project_settings', undo_data=data, entity_id=uuid(project_id))
    with actions.writing(action_id):
        result = await app_api(bridge, path, area='grapheus', access='write', method='PATCH', json=body)
    if (not isinstance(result, dict) or result.get('schema_version') != 'grapheus-project-settings.v1'
            or result.get('project_id') != uuid(project_id)
            or type(result.get('revision')) is not int or result['revision'] < expected_revision + 1):
        raise ToolError('Plane returned an invalid settings receipt. Inspect the current settings and change log before retrying; the write may have committed.')
    data['expected'] = {'revision': result['revision']}
    undoable = result['revision'] == expected_revision + 1
    actions.finish(action_id, data=data, entity_id=uuid(project_id), clear_undo=not undoable)
    return {'result': compact(result, detail), 'action_id': action_id, 'undoable': undoable}


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_runners(workspace_slug: Slug, detail: bool = False) -> dict[str, Any]:
        """List this workspace's Grapheus runners and the admitted default under this person's current workspace-admin role. Returns labels, availability, authentication/login status and observed usage. Read-only: account creation and login are performed by a person in workspace settings. Use set_grapheus_project_runner to select one for new project conversations."""
        return await read(bridge, grapheus(workspace_slug) + 'runners/', area='grapheus', detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_project_settings(workspace_slug: Slug, project_id: Id,
            detail: bool = False) -> dict[str, Any]:
        """Read versioned Grapheus project settings, effective values, inheritance sources and native edit permissions. Null fields inherit server configuration; revision=0 means no database row. Project members/admins may read; guests cannot. This can prepare a phase mapping before Grapheus HTTP admission, which remains server-controlled."""
        return await read(bridge, grapheus(workspace_slug, project_id) + 'settings/', area='grapheus', detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def set_grapheus_project_runner(workspace_slug: Slug, project_id: Id,
            request_id: Id, expected_revision: Revision, runner_id: RunnerId,
            detail: bool = False) -> dict[str, Any]:
        """Choose the project's conversation runner using current F1 expected_revision and an idempotent request_id. Requires workspace admin AND project membership, plus Grapheus write consent. Choose a 32-character lowercase hex ID from list_grapheus_runners, 'default' for the admitted server runner, or null to inherit the engine default. Changes only conversation_runner_id. Plane validates syntax and authority; the engine checks workspace ownership and availability when a conversation opens. Existing chat threads keep their runner. Logged and undoable via undo_change while the resulting F1 revision remains current. Account creation and login are performed by a person in workspace settings."""
        return await _update_settings(bridge, workspace_slug, project_id, request_id, expected_revision,
            {'conversation_runner_id': runner_id}, tool='set_grapheus_project_runner', detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def update_grapheus_project_settings(workspace_slug: Slug, project_id: Id,
            request_id: Id, expected_revision: Revision, changes: ProjectSettingsChanges,
            detail: bool = False) -> dict[str, Any]:
        """Partially update F1 project settings using a new request_id and current expected_revision. Read get_grapheus_project_settings first; reuse identical inputs/request_id on retry. Omitted fields stay unchanged; explicit null inherits server configuration. workflow_mapping replaces the whole mapping, accepts partial phase associations and must use distinct states from this project. Project/workspace admins may edit workflow. This tool edits only phase associations; other native settings stay unchanged. Use set_grapheus_project_runner for conversation runner selection; HTTP admission remains server-controlled. Logged and undoable via undo_change while the resulting revision remains current."""
        return await _update_settings(bridge, workspace_slug, project_id, request_id, expected_revision,
            changes.model_dump(mode='json', exclude_unset=True), tool='update_grapheus_project_settings', detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_project_settings_history(workspace_slug: Slug, project_id: Id,
            limit: Limit = 20, before: BeforeRevision = None, detail: bool = False) -> dict[str, Any]:
        """Read bounded F1 settings revisions, actions, settings and actors under this person's project access. Continue with before=next_before. Updates, undo and imports remain in immutable native history. detail=true includes longer settings; truncated_fields names shortened values. Revision identities and next_before always survive compaction."""
        value = await app_api(bridge, grapheus(workspace_slug, project_id) + 'settings/history/',
            area='grapheus', params={'limit': limit, **({'before': before} if before is not None else {})})
        result = compact(value, detail)
        result['next_before'] = value.get('next_before')
        restored = {'next_before'}
        for index, (row, native_row) in enumerate(zip(result.get('revisions', []), value.get('revisions', []))):
            row['revision'] = native_row['revision']
            restored.add(f'revisions[{index}].revision')
        if 'truncated_fields' in result:
            result['truncated_fields'] = [path for path in result['truncated_fields'] if path not in restored]
            if not result['truncated_fields']:
                del result['truncated_fields']
        return result
