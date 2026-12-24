"""Personal HTTP facade and durable receipts for native CRM mapping decisions."""
from plane_mcp import permissions
from datetime import datetime, timezone
import hashlib
import json
from uuid import UUID, uuid4

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlmodel import Session

from plane_mcp import actions
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp.plane import PlaneError


def unavailable():
    # The backend deliberately uses the same 404 for a disabled flag and hidden
    # resources. Preserve that indistinguishability without reporting a failure.
    return {'status': 'unavailable', 'message': 'CRM mapping editing is not available for this project or source.'}


async def native(bridge, path, *, method='GET', body=None, access='read'):
    try:
        return await bridge.api(path, area=permissions.crm_area(), access=access, method=method, json=body)
    except PlaneError as exc:
        if exc.status_code == 404:
            return None
        raise


def receipt(value, *, source_id, revision, kind, actor, reason, undo_of=None):
    """Check identity before offering undo; uncertain responses stay pending."""
    change = value.get('change') if isinstance(value, dict) else None
    try:
        if (not isinstance(change, dict) or str(UUID(change['id'])) != change['id']
                or change['source_id'] != source_id or type(change['revision']) is not int
                or change['revision'] != revision or change['kind'] != kind
                or change['actor_id'] != actor or change['origin'] != 'mcp'
                or change['reason'] != reason or change.get('undo_of') != undo_of):
            raise ValueError()
    except (KeyError, TypeError, ValueError, AttributeError):
        raise ToolError('CRM change receipt could not be verified. Check the native history in Plane before retrying; the change may have committed.') from None
    return change


async def activate(bridge, root, source_id, body):
    call = bridge.check(permissions.crm_area(), 'write')
    action_id = actions.begin(call, tool='update_crm_mapping', area='analysis',
        summary='Actualizar interpretación CRM: ' + source_id, entity_id=source_id,
        undo_kind='crm_mapping')
    try:
        with actions.writing(action_id):
            result = await native(bridge, root + 'sources/' + source_id + '/mapping/',
                method='PUT', body=body, access='write')
    except PlaneError as exc:
        # Native validation, consent and CAS conflicts commit no decision.
        if exc.status_code in (401, 409, 429):
            actions.finish(action_id, status='failed', clear_undo=True, error=exc)
        raise
    if result is None:
        actions.finish(action_id, status='failed', clear_undo=True,
            error=PlaneError(404, unavailable()['message']))
        return unavailable()
    change = receipt(result, source_id=source_id, revision=body['expected_revision'] + 1,
        kind='mapping', actor=call.user_id, reason=body['reason'])
    actions.finish(action_id, data={'root': root, 'source_id': source_id,
        'change_id': change['id'], 'revision': change['revision'],
        'request_id': body['request_id'], 'undo_request_id': str(uuid4())})
    # Never compact rules, impacts or signed tokens: they must round-trip intact.
    return {'result': result, 'action_id': action_id, 'undoable': True}


async def undo_mapping(bridge, action_id, data, confirm_token=None, *, retry=False):
    call = bridge.check(permissions.crm_area(), 'write')
    path = data['root'] + 'changes/' + data['change_id'] + '/undo/'
    body = {'request_id': data['undo_request_id'], 'expected_revision': data['revision'], 'reason': 'undo'}
    if confirm_token is None:
        value = await native(bridge, path + 'preview/', method='POST', body=body, access='write')
        if value is None:
            return unavailable()
        if (not isinstance(value, dict) or value.get('source_id') != data['source_id']
                or not isinstance(value.get('confirm_token'), str) or not value['confirm_token']):
            raise ToolError('CRM undo preview could not be verified. Request a new preview in Plane.')
        return {**value, 'status': 'preview', 'action_id': action_id}
    token_hash = hashlib.sha256(confirm_token.encode()).hexdigest()
    if retry:
        if data.get('undo_confirm_hash') != token_hash:
            raise ToolError('This undo is uncertain. Retry only with its original confirm_token and action_id; check native history before any new preview.')
    else:
        data = {**data, 'undo_confirm_hash': token_hash}
        with Session(_engine) as session:
            claimed = session.exec(update(AgentAction).where(AgentAction.id == action_id,
                AgentAction.status == 'applied').values(status='undoing', undo_data=json.dumps(data)))
            session.commit()
            if claimed.rowcount != 1:
                raise ToolError('Another undo is already in progress')
    try:
        result = await native(bridge, path, method='POST', access='write',
            body={**body, 'confirm_token': confirm_token})
    except PlaneError as exc:
        if 400 <= exc.status_code < 500 and not retry:
            actions.finish(action_id, status='applied')
        raise
    if result is None:
        if not retry:
            actions.finish(action_id, status='applied')
        return unavailable()
    receipt(result, source_id=data['source_id'], revision=data['revision'] + 1,
        kind='undo', actor=call.user_id, reason='undo', undo_of=data['change_id'])
    # Lost responses, 5xx and invalid receipts leave undoing. Only an explicit
    # replay with the original token can reconcile that same native request.
    with Session(_engine) as session:
        session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='undone',
            undone_at=datetime.now(timezone.utc), undo_data=None))
        session.commit()
    return {'status': 'undone', 'action_id': action_id}
