"""Undo of «Nueva campaña del mes»: the backend removes only untouched copies."""
from datetime import datetime, timezone

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlmodel import Session

from plane_mcp import actions
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp.plane import PlaneError


async def undo_month_campaign(bridge, action_id, data):
    bridge.check('work', 'write')
    with Session(_engine) as session:
        claimed = session.exec(update(AgentAction).where(AgentAction.id == action_id,
            AgentAction.status == 'applied').values(status='undoing'))
        session.commit()
        if claimed.rowcount != 1:
            raise ToolError('Another undo is already in progress')
    try:
        result = await bridge.api(data['path'] + 'undo/', area='work', access='write', method='POST',
                                  json={'receipt': data['receipt']})
    except PlaneError as exc:
        if 400 <= exc.status_code < 500:
            actions.finish(action_id, status='applied')
        raise
    # Lost responses and 5xx deliberately leave undoing for reconciliation.
    if not isinstance(result, dict) or not isinstance(result.get('removed'), list) or not isinstance(result.get('kept'), list):
        raise ToolError('Undo response could not be verified; reconcile the month cycle in Plane.')
    # Kept copies were worked on (or are not yours to delete) and stay; nothing else is left to undo.
    with Session(_engine) as session:
        session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='undone',
            undone_at=datetime.now(timezone.utc), undo_data=None))
        session.commit()
    return {'status': 'partially_undone' if result['kept'] else 'undone', 'action_id': action_id,
            'removed': result['removed'], 'kept': result['kept']}
