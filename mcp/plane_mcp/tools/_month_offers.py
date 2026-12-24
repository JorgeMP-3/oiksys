"""Local claim/replay; native per-piece writes and existing restore_offer undo."""
import hashlib
import json

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update as sql_update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session
from plane_mcp import actions, confirm
from plane_mcp._api_budget import reserve_requests
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection, MonthOfferClaim
from plane_mcp.plane import PlaneError
from plane_mcp.tools._offer_actions import restore_fields

TOOL = 'update_month_campaign_offers'


def hashed(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def conflict():
    raise ToolError('Conflict (409): request_id, confirmation or preview differs. Review a new preview with a new request_id.')


def outcome(row, **extra):
    return {key: value for key, value in row.items() if key in ('work_item_id', 'status', 'code', 'changed',
        'offer_revision', 'action_id', 'undoable', 'hole')} | extra


def result(identity, rows, status):
    return dict(request_claim=identity, status=status, results=rows,
        counts={state: sum(row['status'] == state for row in rows) for state in ('applied', 'conflict', 'denied', 'error')})


def completed(rows):
    return 'applied' if all(row['status'] == 'applied' for row in rows) else 'partial'


async def update(bridge, root, request_id, body, token):
    call = bridge.check('work', 'write' if token is not None else 'read')
    identity = hashed([call.connection_id, request_id])
    args = dict(actor_id=call.user_id, root=root, request_id=request_id, body=body)
    payload_hash = hashed(args)
    if token is None:
        value = await bridge.api(root + 'preview/', area='work', access='read', method='POST',
            read_only_post=True, json=body)
        plan = value.get('results') if isinstance(value, dict) else None
        if (not isinstance(value, dict) or value.get('schema_version') != 'month-offer-batch.v1' or not isinstance(plan, list)
                or value.get('campaign_scope') != body['campaign_scope']
                or any(not isinstance(row, dict) for row in plan)
                or [row.get('work_item_id') for row in plan] != body['work_item_ids']
                or any(row.get('status') not in ('ready', 'denied', 'error') for row in plan)):
            raise ToolError('Native preview could not be verified; nothing was applied.')
        token = confirm.make(call.connection_id, TOOL, args, confirm.state_of(plan))
        with Session(_engine) as session:
            previous = session.get(MonthOfferClaim, identity)
            if previous and (previous.user_id != call.user_id or previous.payload_hash != payload_hash or previous.status != 'preview'):
                conflict()
            if previous is None:
                previous = MonthOfferClaim(id=identity, user_id=call.user_id, payload_hash=payload_hash,
                    token_hash=hashed(token), plan=json.dumps(plan))
                session.add(previous)
            else:
                renewed = session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity,
                    MonthOfferClaim.status == 'preview', MonthOfferClaim.token_hash == previous.token_hash)
                    .values(token_hash=hashed(token), plan=json.dumps(plan)))
                if renewed.rowcount != 1:
                    session.rollback()
                    conflict()
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                conflict()
        return dict(status='preview', preview=value, confirm_token=token)
    with Session(_engine) as session:
        claim = session.get(MonthOfferClaim, identity)
        if not claim or claim.user_id != call.user_id:
            raise ToolError('Forbidden (403): confirmation belongs to another person or connection. Request your own preview.')
        if claim.payload_hash != payload_hash or claim.token_hash != hashed(token):
            conflict()
        plan = json.loads(claim.plan)
        if claim.status != 'preview':
            return result(identity, json.loads(claim.results), claim.status)
        if not confirm.valid(token, call.connection_id, TOOL, args, confirm.state_of(plan)):
            raise ToolError('Conflict (409): confirmation expired. Request a new preview.')
    ready = sum(row['status'] == 'ready' for row in plan)
    if not ready:
        rows = [outcome(row) for row in plan]
        with Session(_engine) as session:
            claimed = session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity,
                MonthOfferClaim.status == 'preview', MonthOfferClaim.token_hash == hashed(token))
                .values(status=completed(rows), results=json.dumps(rows)))
            if claimed.rowcount != 1:
                session.rollback()
                claim = session.get(MonthOfferClaim, identity)
                if claim.token_hash != hashed(token):
                    conflict()
                return result(identity, json.loads(claim.results), claim.status)
            session.commit()
        return result(identity, rows, completed(rows))
    # Reserve before claiming the write: quota refusal leaves the reviewed plan unused.
    with reserve_requests(call, ready):
        with Session(_engine) as session:
            claimed = session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity,
                MonthOfferClaim.status == 'preview', MonthOfferClaim.token_hash == hashed(token)).values(status='processing'))
            if claimed.rowcount != 1:
                session.rollback()
                claim = session.get(MonthOfferClaim, identity)
                if claim.token_hash != hashed(token):
                    conflict()
                return result(identity, json.loads(claim.results), claim.status)
            connection = session.get(AgentConnection, call.connection_id)
            rows = []
            for row in plan:
                if row['status'] != 'ready':
                    rows.append(outcome(row))
                    continue
                path = root.rsplit('month-campaign-offers/', 1)[0] + 'work-items/' + row['work_item_id'] + '/offer/'
                restore = restore_fields(row['before'], set(row['patch']['data']) | set(row['patch']['provenance']), row['before']['offer_type'])
                action = AgentAction(user_id=call.user_id, connection_id=call.connection_id, client_name=connection.client_name,
                    tool=TOOL, area='work', summary='Actualizar oferta del mes: ' + row['work_item_id'],
                    entity_id=row['work_item_id'], status='pending', undo_kind='restore_offer',
                    undo_data=json.dumps(dict(path=path, before=restore, campaign_scope=body['campaign_scope'])))
                session.add(action)
                rows.append(dict(work_item_id=row['work_item_id'], status='error', code='outcome_unknown',
                    action_id=action.id, undoable=False))
            session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity).values(results=json.dumps(rows)))
            session.commit()
        for index, row in enumerate(plan):
            if row['status'] != 'ready':
                continue
            action_id = rows[index]['action_id']
            try:
                value = await bridge.api(root + 'apply/', area='work', access='write', method='POST',
                    json={'campaign_scope': body['campaign_scope'], **{
                        key: row[key] for key in ('work_item_id', 'expected_revision', 'state_hash', 'patch')}})
                if (not isinstance(value, dict) or value.get('work_item_id') != row['work_item_id']
                        or value.get('status') not in ('applied', 'conflict', 'denied', 'error')):
                    raise ToolError('Native outcome could not be verified')
                if value['status'] == 'applied':
                    changed = value.get('changed')
                    if type(changed) is not bool or value.get('offer_revision') != row['expected_revision'] + int(changed):
                        raise ToolError('Native revision could not be verified')
                    with Session(_engine) as session:
                        action = session.get(AgentAction, action_id)
                        data = json.loads(action.undo_data)
                    actions.finish(action_id, data={**data, 'revision': value['offer_revision']}, clear_undo=not changed)
                    rows[index] = outcome(value, action_id=action_id, undoable=changed)
                else:
                    actions.finish(action_id, status='failed', clear_undo=True)
                    rows[index] = outcome(value, action_id=action_id, undoable=False)
            except Exception as error:
                if isinstance(error, PlaneError) and 400 <= error.status_code < 500:
                    actions.finish(action_id, status='failed', clear_undo=True, error=error)
                    rows[index] = dict(work_item_id=row['work_item_id'], status='denied' if error.status_code in (401, 403, 404) else 'error',
                        code='native_rejected', action_id=action_id, undoable=False)
                # An uncertain write remains pending for list_my_changes; replay never resends it.
            with Session(_engine) as session:
                session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity).values(results=json.dumps(rows)))
                session.commit()
        with Session(_engine) as session:
            session.exec(sql_update(MonthOfferClaim).where(MonthOfferClaim.id == identity).values(status=completed(rows)))
            session.commit()
        return result(identity, rows, completed(rows))
