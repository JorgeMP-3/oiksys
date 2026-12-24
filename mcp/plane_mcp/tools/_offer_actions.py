"""Offer writes and undo use the native revision compare-and-swap."""
from datetime import datetime, timezone

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlmodel import Session

from plane_mcp import actions
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp.plane import PlaneError


def restore_fields(before, fields, initial_kind):
    return {'data': {key: before['data'].get(key) for key in fields},
        'provenance': {key: ({k: v for k, v in before['provenance'][key].items() if k not in ('by', 'at')}
                            if key in before['provenance'] else None) for key in fields},
        'offer_type': before['offer_type'] if before['revision'] else initial_kind}


async def import_offer(bridge, *, tool, path, route, payload, work_item_id):
    """Description and PDF imports share consent, native CAS and field-scoped undo."""
    apply = payload['apply']
    call = bridge.check('work', 'write' if apply else 'read')
    if not apply:
        return await bridge.api(path + route, area='work', method='POST', read_only_post=True, json=payload)
    before = await bridge.api(path, area='work')
    expected_revision = payload['expected_revision']
    if before['revision'] != expected_revision:
        raise ToolError(f'Conflict (409): ficha de oferta changed; use {tool} with apply=false to review a new preview')
    action_id = actions.begin(call, tool=tool, area='work',
        summary=f'Importar ficha de oferta: {work_item_id}', entity_id=work_item_id, undo_kind='restore_offer')
    try:
        with actions.writing(action_id):
            result = await bridge.api(path + route, area='work', access='write', method='POST', json=payload)
    except PlaneError as exc:
        if exc.status_code == 409:
            actions.finish(action_id, status='failed', clear_undo=True, error=exc)
        raise
    undoable = result.get('applied') is True and result.get('revision') == expected_revision + 1
    if undoable:
        actions.finish(action_id, data={'path': path, 'revision': result['revision'],
            'before': restore_fields(before, result['data'].keys(), result['offer_type'])})
    else:
        actions.finish(action_id, clear_undo=True)
    return {**result, 'action_id': action_id, 'undoable': undoable}


async def mutate_offer(bridge, *, tool, area, method, path, payload):
    if area != 'work' or method != 'PATCH' or not path.endswith('/offer/'):
        raise ToolError('Revisioned offer mutation requires the work offer PATCH route')
    call = bridge.check(area, 'write')
    before = await bridge.api(path, area=area)
    if before['revision'] != payload['expected_revision']:
        raise ToolError('Conflict (409): ficha de oferta changed; use get_offer_sheet to read its current revision')
    if not before['revision'] and 'offer_type' not in payload:
        if not before['offer_type']:
            raise ToolError('Indica offer_type para crear la primera ficha de oferta de esta pieza')
        payload = {**payload, 'offer_type': before['offer_type']}
    fields = set(payload.get('data', {})) | set(payload.get('provenance', {}))
    restore = restore_fields(before, fields, payload.get('offer_type'))
    action_id = actions.begin(call, tool=tool, area=area, summary=f'Actualizar ficha de oferta: {path.split("/")[-3]}',
        undo_kind='restore_offer', undo_data={'path': path, 'before': restore}, entity_id=path.split('/')[-3])
    try:
        with actions.writing(action_id):
            result = await bridge.api(path, area=area, access='write', method='PATCH', json=payload)
    except PlaneError as exc:
        # This endpoint's revision conflict definitively writes nothing.
        if exc.status_code == 409:
            actions.finish(action_id, status='failed', clear_undo=True, error=exc)
        raise
    if result.get('revision') != before['revision'] + 1:
        actions.finish(action_id, clear_undo=True)
        return {'result': result, 'action_id': action_id, 'undoable': False,
                'warning': 'Write returned without a verifiable revision; inspect Plane before another write.'}
    actions.finish(action_id, data={'path': path, 'before': restore, 'revision': result['revision']})
    return {'result': result, 'action_id': action_id, 'undoable': True}


async def undo_offer(bridge, action_id, data):
    bridge.check('work', 'write')
    current = await bridge.api(data['path'], area='work')
    if current['revision'] != data['revision']:
        raise ToolError('Conflict (409): ficha de oferta changed; later edits are preserved. Use get_offer_sheet to review the current revision')
    with Session(_engine) as session:
        claimed = session.exec(update(AgentAction).where(AgentAction.id == action_id,
            AgentAction.status == 'applied').values(status='undoing'))
        session.commit()
        if claimed.rowcount != 1:
            raise ToolError('Another undo is already in progress')
    try:
        payload = {**data['before'], 'expected_revision': data['revision']}
        if 'campaign_scope' in data:
            payload['campaign_scope'] = data['campaign_scope']
        result = await bridge.api(data['path'], area='work', access='write', method='PATCH',
            json=payload)
    except PlaneError as exc:
        if 400 <= exc.status_code < 500:
            actions.finish(action_id, status='applied')
        raise
    # Lost responses and 5xx deliberately leave undoing for reconciliation.
    if result.get('revision') != data['revision'] + 1:
        raise ToolError('Undo response could not be verified; reconcile the ficha de oferta in Plane.')
    with Session(_engine) as session:
        session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='undone',
            undone_at=datetime.now(timezone.utc), undo_data=None))
        session.commit()
    return {'status': 'undone', 'action_id': action_id}
