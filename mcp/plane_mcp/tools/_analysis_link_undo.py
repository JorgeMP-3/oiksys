"""Revision-checked removal of this action's own Analysis association."""
from datetime import datetime, timezone

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlmodel import Session

from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp.plane import PlaneError
from plane_mcp import anuncios
from plane_mcp.tools import _anuncios_links


async def undo_link(bridge, action_id, data):
    bridge.check('analysis', 'write')
    source = data.get('source') == 'anuncios'
    if source and await _anuncios_links.client_id(bridge, data['project_id']) != data['client_id']:
        raise ToolError('The client link changed; this action cannot be undone.')
    current = (await _anuncios_links.request(bridge, 'GET', data['client_id'], data['ad_id']) if source
               else await bridge.api(data['path'], area='analysis'))
    work = current.get('work_item')
    if current.get('current_revision') != data['revision'] or not isinstance(work, dict) or work.get('id') != data['work_item_id']:
        raise ToolError('Conflict (409): the ad association changed; later mappings are preserved')
    with Session(_engine) as session:
        claimed = session.exec(update(AgentAction).where(AgentAction.id == action_id,
            AgentAction.status == 'applied').values(status='undoing'))
        session.commit()
        if claimed.rowcount != 1:
            raise ToolError('Another undo is already in progress')
    try:
        if source:
            result = await _anuncios_links.request(bridge, 'DELETE', data['client_id'], data['ad_id'],
                item=data['work_item_id'], revision=data['revision'], request_id=data['request_id'], access='write')
        else:
            result = await bridge.api(data['path'], area='analysis', access='write', method='POST',
                json={'action':'unlink', 'expected_revision':data['revision'], 'request_id':data['request_id']})
    except (PlaneError, anuncios.AnunciosError) as exc:
        # Native validation/permission/revision rejection cannot have unlinked it.
        if 400 <= exc.status_code < 500:
            with Session(_engine) as session:
                session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='applied'))
                session.commit()
        raise
    except httpx.HTTPError as exc:
        raise ToolError('Undo outcome is uncertain; check the ad association in Plane before another attempt.') from exc
    if result.get('revision') != data['revision'] + 1 or result.get('work_item') is not None:
        raise ToolError('Undo response could not be verified; reconcile this action in Plane before retrying.')
    with Session(_engine) as session:
        session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='undone',
            undone_at=datetime.now(timezone.utc), undo_data=None))
        session.commit()
    return {'status':'undone', 'action_id':action_id}
