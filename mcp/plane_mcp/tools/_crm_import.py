"""Exact native replay and conditional undo, retaining only bounded hashes/IDs."""
from plane_mcp import permissions
from datetime import datetime, timezone
import hashlib
import json
from uuid import UUID, uuid4, uuid5, NAMESPACE_URL

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from plane_mcp import actions
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection, CrmImportClaim, CrmImportAttempt
from plane_mcp.plane import PlaneError


def hashed(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def claim(call, root, body):
    identity = uuid5(NAMESPACE_URL, f'plane-mcp:crm-import:{call.user_id}:{call.connection_id}:{body["request_id"]}').hex
    content_hash = hashed({'root': root, 'payload': {k: v for k, v in body.items() if k != 'confirm_token'}})
    token_hash = hashed(body['confirm_token'])
    with Session(_engine) as session:
        previous = session.get(CrmImportClaim, identity)
        if previous is None:
            connection = session.get(AgentConnection, call.connection_id)
            if connection is None:
                raise ToolError('Reconnect your Plane account.')
            action = AgentAction(id=identity, user_id=call.user_id, connection_id=call.connection_id,
                client_name=connection.client_name, tool='apply_crm_import', area='analysis',
                summary='Cargar captura CRM manual', status='pending', undo_kind='crm_import')
            try:
                session.add(action)
                session.flush()
                session.add(CrmImportClaim(id=identity, action_id=identity, payload_hash=content_hash, token_hash=token_hash))
                session.commit()
            except IntegrityError:
                session.rollback()
            previous = session.get(CrmImportClaim, identity)
        if previous is None or previous.payload_hash != content_hash or previous.token_hash != token_hash:
            raise ToolError('CRM request_id already belongs to different arguments or confirmation. Use a new preview and request_id for a different intent.')
        action = session.get(AgentAction, identity)
        if action.status in ('undoing', 'undone'):
            raise ToolError('This CRM import is withdrawing or already withdrawn; check list_my_changes.')
        if action.status == 'failed':
            raise ToolError('This CRM import was rejected. Obtain a fresh preview with a new request_id.')
        attempt = CrmImportAttempt(action_id=identity)
        session.add(attempt)
        session.commit()
        return identity, attempt.id


def refused(identity, attempt_id, status):
    with Session(_engine) as session:
        session.exec(update(CrmImportAttempt).where(CrmImportAttempt.id == attempt_id).values(status='failed'))
        uncertain = select(CrmImportAttempt.id).where(CrmImportAttempt.action_id == identity,
            CrmImportAttempt.status != 'failed').exists()
        session.exec(update(AgentAction).where(AgentAction.id == identity,
            AgentAction.status == 'pending', ~uncertain).values(status='failed', undo_kind=None, undo_data=None,
                error=actions.failure_cause(PlaneError(status, 'CRM import rejected by native validation.'))))
        session.commit()


RECEIPT_KEYS = {'id', 'import_id', 'batch_id', 'request_id', 'actor_id', 'project_id', 'source_id',
    'source', 'origin', 'payload_hash', 'kind', 'state', 'generation', 'undo_of', 'impact'}
IMPACT_KEYS = {'rows', 'created_results', 'updated_results', 'older_results_preserved', 'missing_lead_identity',
    'missing_lead_date', 'missing_state_date', 'applied_sales', 'coverage', 'observed_at',
    'personal_data_detected', 'source_has_worker', 'warning'}


def receipt(value, *, call, project_id, request_id, payload_hash, source, kind, imported=None):
    try:
        if set(value) != {'schema', 'change'} or value['schema'] != 'analysis.crm.import-receipt.v1':
            raise ValueError()
        row = value['change']
        if set(row) != RECEIPT_KEYS:
            raise ValueError()
        for key in ('id', 'import_id', 'batch_id', 'request_id', 'project_id', 'source_id'):
            if not isinstance(row[key], str) or str(UUID(row[key])) != row[key]:
                raise ValueError()
        if (row['actor_id'] != call.user_id or row['project_id'] != project_id or row['request_id'] != request_id
                or row['origin'] != 'mcp_manual' or row['kind'] != kind or row['source'] != source
                or row['payload_hash'] != payload_hash or type(row['generation']) is not int or row['generation'] < 1
                or row['state'] != ('published' if kind == 'import' else 'withdrawn')
                or row['undo_of'] != (imported['import_id'] if imported else None)):
            raise ValueError()
        if kind == 'import' and (row['id'] != row['import_id'] or set(row['impact']) != IMPACT_KEYS):
            raise ValueError()
        if imported and (row['import_id'] != imported['import_id'] or row['batch_id'] != imported['batch_id']
                or row['source_id'] != imported['source_id'] or row['generation'] != imported['generation'] + 1
                or set(row['impact']) != {'withdrawn_rows', 'restored_results', 'removed_results'}):
            raise ValueError()
    except (KeyError, ValueError, TypeError, AttributeError):
        raise ToolError('CRM receipt could not be verified. The change may have committed; retry only the exact request or check Plane history.') from None
    return row


async def apply_import(bridge, root, project_id, body):
    call = bridge.check(permissions.crm_area(), 'write')
    identity, attempt_id = claim(call, root, body)
    try:
        value = await bridge.api(root, area=permissions.crm_area(), access='write', method='POST', json=body)
    except PlaneError as exc:
        if 400 <= exc.status_code < 500:
            refused(identity, attempt_id, exc.status_code)
        raise
    row = receipt(value, call=call, project_id=project_id, request_id=body['request_id'],
        payload_hash=hashed({k: v for k, v in body.items() if k != 'confirm_token'}), source=body['source'], kind='import')
    # One native receipt reconciles every retry. Preserve a concurrently started undo.
    data = {'root': root, 'project_id': project_id, 'import_id': row['import_id'], 'source_id': row['source_id'],
        'batch_id': row['batch_id'], 'source': row['source'], 'generation': row['generation'],
        'payload_hash': row['payload_hash'], 'undo_request_id': str(uuid4())}
    with Session(_engine) as session:
        session.exec(update(CrmImportAttempt).where(CrmImportAttempt.id == attempt_id).values(status='applied'))
        action = session.get(AgentAction, identity)
        if action.status == 'pending':
            session.exec(update(AgentAction).where(AgentAction.id == identity, AgentAction.status == 'pending')
                .values(status='applied', undo_data=json.dumps(data), entity_id=row['import_id'], error=None))
        session.commit()
        action = session.get(AgentAction, identity)
        undoable = action.status == 'applied' and bool(action.undo_data)
    return {'result': value, 'action_id': identity, 'undoable': undoable}


async def undo_import(bridge, action_id, data, confirm_token=None, *, retry=False):
    call = bridge.check(permissions.crm_area(), 'write')
    path = data['root'] + data['import_id'] + '/undo/'
    body = {'request_id': data['undo_request_id']}
    if confirm_token is None:
        value = await bridge.api(path + 'preview/', area=permissions.crm_area(), access='write', method='POST', json=body)
        if (not isinstance(value, dict) or value.get('schema') != 'analysis.crm.import-preview.v1'
                or value.get('import_id') != data['import_id'] or not isinstance(value.get('confirm_token'), str)
                or not value['confirm_token'] or not isinstance(value.get('impact'), dict)
                or set(value['impact']) != {'withdrawn_rows', 'restored_results', 'removed_results'}):
            raise ToolError('CRM undo preview could not be verified. Check the import in Plane.')
        return {**value, 'status': 'preview', 'action_id': action_id}
    token_hash = hashed(confirm_token)
    if retry:
        if data.get('undo_token_hash') != token_hash:
            raise ToolError('Retry this uncertain CRM undo with its original action_id and confirm_token.')
    else:
        data = {**data, 'undo_token_hash': token_hash}
        with Session(_engine) as session:
            result = session.exec(update(AgentAction).where(AgentAction.id == action_id, AgentAction.status == 'applied')
                .values(status='undoing', undo_data=json.dumps(data)))
            session.commit()
            if result.rowcount != 1:
                raise ToolError('Another undo is already in progress.')
    try:
        value = await bridge.api(path, area=permissions.crm_area(), access='write', method='POST',
            json={**body, 'confirm_token': confirm_token})
    except PlaneError as exc:
        if not retry and 400 <= exc.status_code < 500:
            actions.finish(action_id, status='applied')
        raise
    receipt(value, call=call, project_id=data['project_id'], request_id=data['undo_request_id'],
        payload_hash=data['payload_hash'], source=data['source'], kind='undo', imported=data)
    with Session(_engine) as session:
        session.exec(update(AgentAction).where(AgentAction.id == action_id).values(status='undone',
            undone_at=datetime.now(timezone.utc), undo_data=None))
        session.commit()
    return {'status': 'undone', 'action_id': action_id, 'result': value}
