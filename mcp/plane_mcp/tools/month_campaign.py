"""«Nueva campaña del mes»: the web's preview, apply and undo, for agents."""
from typing import Annotated, Any
from pydantic import Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import WRITE
from plane_mcp import actions, confirm
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import Slug, Id, project, uuid
from plane_mcp.tools._m2 import ConfirmToken

TOOL = 'clone_month_campaign'
Month = Annotated[str | None, Field(pattern=r'^\d{4}-\d{2}$')]


def preview_of(plan):
    """What the person approves: the pieces, where they go and what stays behind."""
    return {'operation': TOOL, 'source_month': plan['source']['month'], 'target': plan['target'],
            **({'source_months': plan['months']} if 'months' in plan else {}),
            'pieces': [{key: piece[key] for key in ('source_identifier', 'name', 'piece_type', 'order_type', 'steps',
                                                    'omitted_step_assignees', 'offer_fields', 'audiovisual')}
                       for piece in plan['pieces']],
            'skipped': plan['skipped'],
            'note': ('Copies title (month moved), description, labels, active assignees, priority, piece and order '
                     'type, Pasos reset with their assignees, audiovisual production and the offer sheet with '
                     'every field in doubt. State, dates, attachments, comments, links, relations and children '
                     'stay behind.'),
            'undoable': bool(plan['pieces'])}


def register(server, bridge):
    @server.tool(structured_output=True, annotations=WRITE)
    async def clone_month_campaign(workspace_slug: Slug, project_id: Id, cycle_id: Id | None = None,
                                   module_id: Id | None = None, month: Month = None,
                                   confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """New campaign of the month: copy a month cycle's pieces (cycle named like 2026-10 or «octubre 26», or spanning exactly one calendar month) into the next month's cycle, creating that cycle if missing. Pass cycle_id, or module_id for a campaign module: then the source is the module's pieces in one month cycle (month='2026-09', default the newest; the preview lists source_months) and the copies stay in that module. Without confirm_token it only returns a preview and a token; show the preview to the person and call again with identical arguments and the token after approval. Applying requires work write consent, and structure write consent when the month cycle must be created. Already copied pieces are skipped, so repeating is safe. Returns action_id; undo_change removes the copies nobody has changed yet and reports the kept ones. Example: cycle_id='uuid'."""
        if (cycle_id is None) == (module_id is None):
            raise ToolError('Pass exactly one of cycle_id or module_id')
        if month and module_id is None:
            raise ToolError('month only applies to module_id; a cycle is already one month')
        scope, scope_id = ('modules', module_id) if module_id else ('cycles', cycle_id)
        path = project(workspace_slug, project_id) + scope + '/' + uuid(scope_id) + '/month-campaign/'
        call = bridge.check('work', 'write')
        plan = await bridge.api(path, {'month': month} if month else None, area='work')
        # From a module, apply exactly the month this preview showed, never the backend's newest at that moment.
        body = {'month': plan['source']['month']} if module_id else {}
        if plan['target']['create'] and plan['pieces']:
            bridge.check('structure', 'write')

        async def apply():
            action_id = actions.begin(call, tool=TOOL, area='work', entity_id=uuid(scope_id),
                summary=f"Nueva campaña del mes: {plan['source']['month']} → {plan['target']['month']}",
                undo_kind='month_campaign', undo_data={'path': path})
            try:
                with actions.writing(action_id):
                    result = await bridge.api(path, area='work', access='write', method='POST',
                                              json={'expected_revision': plan['revision'], **body})
            except PlaneError as exc:
                # The backend re-collects under its lock and refuses a stale revision before any write.
                if exc.status_code == 409 and exc.code == 'stale_preview':
                    actions.finish(action_id, status='failed', clear_undo=True, error=exc)
                    raise ToolError('Conflict (409): the month cycle changed after the preview; nothing was '
                                    'created. Call clone_month_campaign without confirm_token for a new preview') from exc
                raise
            created = result.get('created') or []
            if created:
                actions.finish(action_id, data={'path': path, 'receipt': result['receipt']},
                               entity_id=result['target']['cycle_id'])
            else:
                actions.finish(action_id, clear_undo=True)
            return {'result': {'target': result['target'], 'created': created, 'skipped': result['skipped'],
                              **({'campaign_scope': result['campaign_scope']} if 'campaign_scope' in result else {})},
                    'action_id': action_id, 'undoable': bool(created)}

        # The token carries the backend revision: any change after the preview invalidates it,
        # and the backend refuses a stale revision again under its own lock.
        return await bridge.structural(TOOL, {'path': path, **body}, confirm_token, area='work', access='write',
            state=confirm.state_of(plan['revision']), preview=preview_of(plan), apply=apply)
