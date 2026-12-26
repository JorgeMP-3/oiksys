"""Order type is a single choice on a piece, independent of its Pasos."""
from typing import Any, Literal
from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Slug, Id, item, uuid
from plane_mcp.tools._m2 import logged
from plane_mcp import actions
from plane_mcp.plane import PlaneError


def register(server, bridge):
    async def subscription(workspace_slug, project_id, work_item_id, *, subscribed):
        bridge.check('work', 'write')
        path = item(workspace_slug, project_id, work_item_id) + 'subscribe/'
        current = await bridge.api(path, area='work')
        if current['subscribed'] == subscribed:
            return {'result': {'subscribed': subscribed}, 'changed': False, 'undoable': False}
        result = await logged(bridge,
            tool='subscribe_work_item' if subscribed else 'unsubscribe_work_item', area='work',
            method='POST' if subscribed else 'DELETE', path=path, entity_id=uuid(work_item_id),
            non_destructive_delete=not subscribed)
        return {**result, 'result': {'subscribed': subscribed}, 'changed': True}

    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item_subscription(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read whether the connected person follows a piece's changes (subscribed boolean). Requires work read consent and native piece visibility. Does not list other subscribers. Example: work_item_id='uuid'."""
        return await bridge.api(item(workspace_slug, project_id, work_item_id) + 'subscribe/', area='work')

    @server.tool(structured_output=True, annotations=SET)
    async def subscribe_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Follow a visible piece's changes as the connected person, using native membership permissions and work write consent. No other subscriber can be targeted. Already subscribed returns changed=false without writing. Logged with undoable=false; reverse explicitly with unsubscribe_work_item. Example: work_item_id='uuid'."""
        return await subscription(workspace_slug, project_id, work_item_id, subscribed=True)

    @server.tool(structured_output=True, annotations=SET)
    async def unsubscribe_work_item(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Stop following a visible piece as the connected person; work write consent is required, not allow_delete. Removes only this person's subscription; piece, comments and attachments survive. Already unsubscribed returns changed=false. Logged with undoable=false; reverse explicitly with subscribe_work_item. Example: work_item_id='uuid'."""
        return await subscription(workspace_slug, project_id, work_item_id, subscribed=False)

    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item_cover(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read the persisted cover attachment UUID (asset_id), or null. Requires work read consent and native piece visibility. Use list_work_item_attachments to inspect available images. Example: work_item_id='uuid'."""
        return await bridge.api(item(workspace_slug, project_id, work_item_id) + 'cover/', area='work')

    @server.tool(structured_output=True, annotations=SET)
    async def set_work_item_cover(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                  asset_id: Id | None) -> dict[str, Any]:
        """Set a piece's cover to its own image attachment UUID, or null to clear the cover while keeping the attachment. Requires work write consent and active native Admin/Member access to an unarchived piece/project. Uses the web's image/attachment validation; no external URL is fetched. Logged with conditional undo: later cover edits are preserved, and restoring an invalid/deleted attachment is refused. Example: asset_id='attachment-uuid' or asset_id=null."""
        call = bridge.check('work', 'write')
        target = uuid(asset_id) if asset_id is not None else None
        path = item(workspace_slug, project_id, work_item_id) + 'cover/'
        before = await bridge.api(path, area='work')
        data = {'path': path, 'before': {'asset_id': before['asset_id']}, 'expected': {'asset_id': target}}
        action_id = actions.begin(call, tool='set_work_item_cover', area='work',
            summary=actions.summary('set_work_item_cover', path), entity_id=uuid(work_item_id),
            undo_kind='restore', undo_data=data)
        try:
            with actions.writing(action_id):
                result = await bridge.api(path, area='work', access='write', method='PATCH',
                    json={'asset_id': target, 'expected_asset_id': before['asset_id']})
        except PlaneError as exc:
            if exc.status_code == 409:
                actions.finish(action_id, status='failed', clear_undo=True, error=exc)
            raise
        # Use the atomic write response, not a later read that could capture a
        # human's next edit and accidentally make it the expected undo state.
        if not isinstance(result, dict) or 'asset_id' not in result or result['asset_id'] != target:
            actions.finish(action_id, clear_undo=True)
            return {'result': result, 'action_id': action_id, 'undoable': False,
                    'warning': 'Cover response unavailable; inspect the piece before retrying.'}
        actions.finish(action_id, data=data)
        return {'result': result, 'action_id': action_id, 'undoable': True}

    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item_order_type(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read a piece's order type: new_campaign, modify_elements, modify_price, clone, or empty (unspecified). Independent of the piece type and Pasos progress. Example: get_work_item_order_type(..., work_item_id='uuid')."""
        return await bridge.api(item(workspace_slug, project_id, work_item_id) + 'piece/', area='work')

    @server.tool(structured_output=True, annotations=SET)
    async def set_work_item_order_type(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        order_type: Literal['new_campaign', 'modify_elements', 'modify_price', 'clone', '']) -> dict[str, Any]:
        """Set one order type; empty clears it. Does not change Pasos, progress, the piece type or the description. Requires active write membership; archived items and child issues are read-only. Repeating the value is safe. Logged with undoable=false. Example: set_work_item_order_type(..., work_item_id='uuid', order_type='modify_price')."""
        return await logged(bridge, tool='set_work_item_order_type', area='work', method='PATCH',
            path=item(workspace_slug, project_id, work_item_id) + 'piece/', payload={'order_type': order_type},
            entity_id=uuid(work_item_id), full_result=True, summary=f'Set order type: {order_type or "unspecified"}')
