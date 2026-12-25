"""Pasos are checklist rows on one piece, never child work items."""
from typing import Annotated, Any, Literal
from pydantic import Field
from plane_mcp import actions
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp.tools._common import Slug, Id, Name, Limit, Cursor, item, uuid
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken
from plane_mcp.tools._names import NameResolver


def step_path(slug, project_id, work_item_id, step_id=None):
    path = item(slug, project_id, work_item_id) + 'steps/'
    return path + uuid(step_id) + '/' if step_id else path


def register(server, bridge):
    @server.tool(structured_output=True, annotations=REMOVE)
    async def delete_work_item_step(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                    step_id: Id, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Delete one Paso, preserving the piece and other Pasos. Requires allow_delete: first show the preview, then repeat identical arguments with confirm_token after approval. No undo. Example: delete_work_item_step(..., step_id='uuid')."""
        return await destructive(bridge, tool='delete_work_item_step', area='work',
            path=step_path(workspace_slug, project_id, work_item_id, step_id), confirm_token=confirm_token)

    @server.tool(structured_output=True, annotations=SET)
    async def reorder_work_item_steps(workspace_slug: Slug, project_id: Id, work_item_id: Id,
            step_ids: Annotated[list[Id], Field(max_length=50)]) -> dict[str, Any]:
        """Set the complete order of a piece's Pasos. List every current step UUID exactly once (up to 50); [] is valid only for an empty piece. Native validation rejects omissions, duplicates and foreign IDs. Undo restores the previous order only while the resulting order/membership still matches. Example: step_ids=['second-uuid','first-uuid']."""
        return await actions.mutation(bridge, tool='reorder_work_item_steps', area='work', method='PATCH',
            path=step_path(workspace_slug, project_id, work_item_id) + 'reorder/',
            payload={'item_ids': [uuid(value) for value in step_ids]}, allowed=['item_ids'])

    @server.tool(structured_output=True, annotations=WRITE)
    async def apply_work_item_step_template(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                            piece_type: Literal['vn', 'vo', 'video']) -> dict[str, Any]:
        """Apply the workspace's Pasos template for the selected piece type, as in Plane. Also fills an empty description and sets the piece type. Existing Pasos are preserved (applied=false); it still sets the type, but leaves the description unchanged. Top-level pieces only; undoable=false. Example: piece_type='video'."""
        return await logged(bridge, tool='apply_work_item_step_template', area='work', method='POST',
            path=step_path(workspace_slug, project_id, work_item_id) + 'apply-template/',
            payload={'piece_type': piece_type}, full_result=True,
            summary=f'Apply {piece_type} Pasos template to piece {work_item_id}; fills an empty description')

    @server.tool(structured_output=True, annotations=READ)
    async def list_work_item_steps(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                   limit: Limit = 50, cursor: Cursor = None,
                                   detail: bool = False) -> dict[str, Any]:
        """Read a piece's Pasos in order, including pending/done/na, assignee and closure audit. These are the same lightweight rows displayed by Plane; follow next_cursor for more. Example: list_work_item_steps(..., work_item_id='uuid')."""
        rows = await bridge.api(step_path(workspace_slug, project_id, work_item_id), area='work')
        return collection(rows, limit, cursor, detail)

    @server.tool(structured_output=True, annotations=WRITE)
    async def create_work_item_step(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                    title: Name, assignee: Name | None = None) -> dict[str, Any]:
        """Append a pending Paso to a piece. Optionally assign one active project member by UUID, name, email or me. Creates no child work item. Logged with undoable=false. Example: create_work_item_step(..., work_item_id='uuid', title='Meta', assignee='me')."""
        bridge.check('work', 'write')
        payload = {'title': title}
        if assignee is not None:
            payload['assignee_id'] = await NameResolver(bridge, workspace_slug, project_id).resolve('person', assignee, eligible=True)
        return await logged(bridge, tool='create_work_item_step', area='work', method='POST',
            path=step_path(workspace_slug, project_id, work_item_id), payload=payload,
            summary=f'Add Paso {title}')

    @server.tool(structured_output=True, annotations=SET)
    async def rename_work_item_step(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                   step_id: Id, title: Name) -> dict[str, Any]:
        """Rename the title of a Paso, as in Plane. Preserves its identity, state, assignee and closure audit. Requires work write consent and an active project Admin or Member on an unarchived piece/project. Returns action_id and undoable=true when the title snapshot is available; undo restores the previous title only while the current title still matches. Example: rename_work_item_step(..., step_id='uuid', title='Revisar texto legal')."""
        return await actions.mutation(bridge, tool='rename_work_item_step', area='work', method='PATCH',
            path=step_path(workspace_slug, project_id, work_item_id, step_id),
            payload={'title': title}, allowed=['title'])

    @server.tool(structured_output=True, annotations=SET)
    async def set_work_item_step_state(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                       step_id: Id, state: Literal['pending', 'done', 'na']) -> dict[str, Any]:
        """Mark a Paso pending, done or na. Plane records the closing person/time; pending clears that audit, and na is excluded from progress. Repeating the same state preserves its closure audit. Logged with undoable=false. Example: set_work_item_step_state(..., work_item_id='uuid', step_id='uuid', state='done')."""
        return await logged(bridge, tool='set_work_item_step_state', area='work', method='PATCH',
            path=step_path(workspace_slug, project_id, work_item_id, step_id), payload={'state': state},
            entity_id=uuid(step_id), summary=f'Mark Paso {step_id}: {state}')

    @server.tool(structured_output=True, annotations=SET)
    async def assign_work_item_step(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                    step_id: Id, assignee: Name | None) -> dict[str, Any]:
        """Assign one active project member to a Paso by UUID, name, email or me; null clears the assignee. Does not change its state or closing person/time. Logged with undoable=false. Example: assign_work_item_step(..., work_item_id='uuid', step_id='uuid', assignee='me')."""
        bridge.check('work', 'write')
        person = (await NameResolver(bridge, workspace_slug, project_id).resolve('person', assignee, eligible=True)
                  if assignee is not None else None)
        return await logged(bridge, tool='assign_work_item_step', area='work', method='PATCH',
            path=step_path(workspace_slug, project_id, work_item_id, step_id), payload={'assignee_id': person},
            entity_id=uuid(step_id), summary=f'Assign Paso {step_id}')
