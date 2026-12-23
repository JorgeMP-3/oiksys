from typing import Any, Annotated
from pydantic import Field
from datetime import datetime, timezone
from plane_mcp.mcp_server import READ, UNDO
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Limit, Cursor, workspace, project, item, page, params, compact
from plane_mcp.tools._m2 import collection
from plane_mcp.tools._crm_mapping_schema import Confirmation
from plane_mcp.config import get_settings
from mcp.server.mcpserver.exceptions import ToolError


ContextLimit = Annotated[int, Field(ge=1, le=20)]
ChangeCursor = Annotated[str | None, Field(max_length=4096)]


def _moment(value):
    try:
        moment = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)
    except (ValueError, AttributeError):
        return datetime.min.replace(tzinfo=timezone.utc)


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_notifications(workspace_slug: Slug, mentions: bool = False,
                                  read: bool | None = None, archived: bool = False, snoozed: bool = False,
                                  limit: Limit = 50, cursor: ChangeCursor = None, detail: bool = False) -> dict[str, Any]:
        """Read notifications in permitted projects; follow next_cursor with the same filters. Notifications without a verifiable project are omitted. Native work-read consent applies; no notification is marked read."""
        query = {'per_page': limit, 'cursor': cursor or f'{limit}:0:0',
                 'archived': str(archived).lower(), 'snoozed': str(snoozed).lower()}
        if mentions:
            # The native view tests truthiness: sending 'false' selects mentions.
            query['mentioned'] = 'true'
        if read is not None:
            query['read'] = str(read).lower()
        result = page(await bridge.api(workspace(workspace_slug) + 'users/notifications/', query, area='work'), True)
        if not detail:
            result['results'] = compact(result['results'], fields=(
                'read_at', 'archived_at', 'snoozed_till', 'entity_name', 'entity_identifier',
                'sender', 'is_mentioned_notification', 'message_stripped'))
        return result

    @server.tool(structured_output=True, annotations=READ)
    async def get_unread_notification_counts(workspace_slug: Slug) -> dict[str, Any]:
        """Count unread notifications only in permitted projects. If any notification cannot be attributed to a project, the count is unavailable. Requires work-read consent."""
        return await bridge.api(workspace(workspace_slug) + 'users/notifications/unread/', area='work')

    @server.tool(structured_output=True, annotations=READ)
    async def whoami(detail: bool = False) -> dict[str, Any]:
        """Read the connected person's own profile. Project contents require their own permissions and consent."""
        if get_settings().principal_mode == 'person':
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
            if profile.plane_user_id:
                try:
                    value = await bridge.api('/api/v1/users/me/context/', area='work')
                    result['plane'] = {**compact(value, detail), 'workspaces': value['workspaces']}
                except ToolError:
                    pass  # Plane is optional; it cannot invalidate the OikSys profile.
            return result
        value = await bridge.api('/api/v1/users/me/context/', area=None)
        return {**compact(value, detail), 'workspaces': value['workspaces']}

    @server.tool(structured_output=True, annotations=READ)
    async def list_members(workspace_slug: Slug, project_id: Id | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read accessible workspace or project members."""
        path = project(workspace_slug, project_id) if project_id else workspace(workspace_slug)
        # Native members/ is one flat list: page it here, with total_count, as list_project_memberships does.
        return collection(await bridge.api(path+'members/', area='structure'), limit, cursor, detail)

    @server.tool(structured_output=True, annotations=READ)
    async def whats_happening(workspace_slug: Slug, project_id: Id, limit: ContextLimit = 10, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Work in progress with state, assignees and latest activity; select a project first."""
        states = await bridge.api(project(workspace_slug, project_id)+'states/', {'per_page':50}, area='work')
        rows = states.get('results',[]) if isinstance(states,dict) else states
        started = [row['id'] for row in rows if row.get('group')=='started']
        if not started:
            return {'results': [], 'next_cursor': None}
        next_cursor = cursor
        active = []
        # CE v1.3.1 ignores state filters. Filter verified native pages locally;
        # never claim completed/todo items are work in progress.
        for _ in range(5):
            values = await bridge.api(project(workspace_slug, project_id)+'work-items/',
                        {**params(limit,next_cursor),'expand':'state,assignees','order_by':'-updated_at'},area='work')
            native = page(values,True)
            active = [row for row in native['results'] if
                      (row.get('state',{}).get('id') if isinstance(row.get('state'),dict) else row.get('state')) in started]
            next_cursor = native['next_cursor']
            if active or not next_cursor:
                break
        result = {'results': compact(active,detail), 'next_cursor': next_cursor}
        for row in result['results']:
            activity = await bridge.api(item(workspace_slug,project_id,row['id'])+'activities/', {'per_page':1,'order_by':'-created_at'}, area='work')
            entries = activity.get('results',[]) if isinstance(activity,dict) else activity
            latest = entries[0] if entries else None
            comments = await bridge.api(item(workspace_slug,project_id,row['id'])+'comments/',
                            {'per_page':1,'order_by':'-updated_at'}, area='work')
            comment_rows = comments.get('results',[]) if isinstance(comments,dict) else comments
            if comment_rows:
                comment = comment_rows[0]
                moment = max((comment.get('updated_at'), comment.get('created_at')), key=_moment)
                if latest is None or _moment(moment) > _moment(latest.get('created_at')):
                    latest = {'id': comment['id'], 'field': 'comment', 'verb': 'commented',
                              'actor': comment.get('actor'), 'created_at': moment,
                              'comment_html': comment.get('comment_html')}
            row['last_activity'] = compact(latest,detail) if latest else None
        return result

    @server.tool(structured_output=True, annotations=READ)
    async def list_my_changes(limit: Limit = 50, cursor: ChangeCursor = None) -> dict[str, Any]:
        """Read this OAuth connection's durable action log, shared across its conversations. Follow next_cursor for older changes. Pending/undoing calls older than ten minutes require reconciliation in Plane, never an automatic retry; age does not prove failure."""
        return actions.list_actions(bridge.current_call(), limit, cursor)

    @server.tool(structured_output=True, annotations=UNDO)
    async def undo_change(action_id: Id, confirm_token: Confirmation | None = None) -> dict[str, Any]:
        """Undo only a change returned with undoable=true, while its changed content still matches. Use list_my_changes to find this connection's action_id and current undoable flag. CRM mapping/import undo first returns a native preview without changing anything: show its impact, obtain approval, then repeat with confirm_token. Manual imports withdraw their capture and restore the preceding projection only if no later worker capture/edit changed the source; unavailable retained history also conflicts. Pasos marking, assignment and template application have no undo; renaming and reordering can be undoable. Requires area write consent; allow_delete is not required for your own checked creation. Example: action_id="your-action-uuid"; for CRM repeat with confirm_token="<approved undo preview token>"."""
        return await actions.undo(bridge,action_id,confirm_token)
