from typing import Any, Annotated
from pydantic import Field
from plane_mcp.mcp_server import READ, UNDO
from plane_mcp import actions
from plane_mcp.tools._common import Id, Limit
from plane_mcp.tools.client_context import connection_of, waiting
from mcp.server.mcpserver.exceptions import ToolError


Confirmation = Annotated[str, Field(strict=True, min_length=1, max_length=16000)]
ChangeCursor = Annotated[str | None, Field(max_length=4096)]


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def whoami(detail: bool = False) -> dict[str, Any]:
        """Read the connected person's own profile. Application content requires a separate read."""
        call = bridge.current_call()
        principal = await bridge.principal(call)
        profile = await bridge._identity.person(principal.user_id) if principal else None
        photo = await bridge._permissions.snapshot(profile.user_id) if profile else None
        if not profile or not photo:
            raise ToolError('Identity unavailable')
        scopes = {app: {action: sorted(value) if isinstance(value, frozenset) else value
                        for action, value in actions.items()} for app, actions in photo.scopes.items()}
        result = {'user_id': profile.user_id, 'display_name': profile.display_name,
                  'member_type': profile.member_type, 'role': photo.role, 'permissions': scopes}
        if bridge._requests:
            connection, _, asks = connection_of(bridge)
            many, told = await waiting(bridge, connection, asks)
            if many:
                result.update(questions_waiting=many, message=told.strip())
        return result

    @server.tool(structured_output=True, annotations=READ)
    async def list_my_changes(limit: Limit = 50, cursor: ChangeCursor = None) -> dict[str, Any]:
        """Read this OAuth connection's durable action log, shared across its conversations. Follow next_cursor for older changes. Pending changes may require reconciliation."""
        return actions.list_actions(bridge.current_call(), limit, cursor)

    @server.tool(structured_output=True, annotations=UNDO)
    async def undo_change(action_id: Id, confirm_token: Confirmation | None = None) -> dict[str, Any]:
        """Undo only a change returned with undoable=true, while its changed content still matches. Use list_my_changes to find this connection's action_id and current undoable flag. Only supported changes in Anuncios can be undone. Example: action_id="your-action-uuid"."""
        return await actions.undo(bridge,action_id,confirm_token)
