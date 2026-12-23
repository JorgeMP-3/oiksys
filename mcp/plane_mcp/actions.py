"""Durable action log. Undo checks later edits before calling native v1 routes."""
import json
import re
import base64
import binascii
from uuid import UUID
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from sqlmodel import Session, select
from sqlalchemy import update, and_, or_
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from plane_mcp import confirm
from plane_mcp.plane import PlaneError, call_api

UNDO_TTL = timedelta(days=30)
VOLATILE = {'updated_at', 'updated_by'}
REJECTED_STATUSES = {400, 403, 404, 422}
RECONCILIATION_AGE = timedelta(minutes=10)
# auto_now_add and auto_now are evaluated separately when inserting a Paso.
STEP_TIMESTAMP_TOLERANCE = timedelta(milliseconds=1)
# Automatic templates run synchronously after the piece creation transaction.
STEP_CREATION_GRACE = timedelta(seconds=1)
STEP_UNDO_CONFLICT = 'Conflict (409): Un Paso de esta pieza ha cambiado; el undo no la borra. Revísala en Plane'


def content(value):
    if isinstance(value, dict):
        return {k: content(v) for k, v in value.items() if k not in VOLATILE}
    if isinstance(value, list):
        return sorted((content(v) for v in value), key=lambda v: json.dumps(v, sort_keys=True))
    return value


def begin(call, *, tool, area, summary, undo_kind=None, undo_data=None, entity_id=None):
    with Session(_engine) as session:
        connection = session.get(AgentConnection, call.connection_id)
        action = AgentAction(user_id=call.user_id, person_id=getattr(call, 'person_id', None), connection_id=call.connection_id,
                    client_name=connection.client_name, tool=tool, area=area, summary=summary,
                    entity_id=entity_id, undo_kind=undo_kind,
                    undo_data=json.dumps(undo_data) if undo_data else None, status='pending')
        session.add(action)
        session.commit()
        return action.id


def failure_cause(error):
    # PlaneError has already crossed the HTTP credential-redaction boundary.
    # Sanitize again before persisting; never retain headers, body or traceback.
    from plane_mcp.plane import _private_values, _safe_error_payload
    message = str(error)
    private = _private_values(message)
    safe = _safe_error_payload(message, private) if private is not None else None
    return json.dumps({'status': error.status_code if isinstance(error, PlaneError) else None,
                      'message': (safe or 'Change rejected; check the native validation in Plane.')[:500]})


def finish(action_id, *, status='applied', data=None, entity_id=None, clear_undo=False, error=None):
    with Session(_engine) as session:
        action = session.get(AgentAction, action_id)
        action.status = status
        action.error = failure_cause(error) if status == 'failed' and error is not None else None
        if data is not None:
            action.undo_data = json.dumps(data)
        if entity_id is not None:
            action.entity_id = entity_id
        if clear_undo:
            action.undo_kind = None
            action.undo_data = None
        session.add(action)
        session.commit()


@contextmanager
def writing(action_id):
    """Track one fresh action per attempt; never use for shared idempotent rows."""
    try:
        yield
    except PlaneError as exc:
        if exc.status_code in REJECTED_STATUSES:
            finish(action_id, status='failed', clear_undo=True, error=exc)
        raise


def summary(tool, path, payload=None, before=None):
    for source in (payload, before):
        if isinstance(source, dict):
            for key in ('name', 'title', 'identifier', 'filename'):
                if isinstance(source.get(key), str) and source[key]:
                    return tool + ': ' + source[key][:255]
    ids = re.findall(r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}', path)
    return tool + ': ' + (ids[-1] if ids else path)


async def _snapshot(bridge, check, area):
    # Native CE silently ignores state, label and parent filters. A dependency
    # snapshot must filter every authorized native page instead of trusting them.
    wanted = check.get('filter', {})
    cursor = None
    seen = set()
    matched = []
    while True:
        value = await bridge.api(check['path'], {**(check.get('params') or {}),
                                 'per_page': 50, **({'cursor': cursor} if cursor else {})}, area=area)
        if isinstance(value, dict) and 'results' not in value:
            return content(value)  # native relations are grouped rather than paginated
        rows = value.get('results', []) if isinstance(value, dict) else value
        for row in rows:
            def has_value(key, expected):
                actual = row.get(key)
                if isinstance(actual, dict):
                    actual = actual.get('id')
                if isinstance(actual, list):
                    return expected in [item.get('id') if isinstance(item, dict) else item for item in actual]
                return actual == expected
            if all(has_value(key, expected) for key, expected in wanted.items()):
                matched.append(row)
        cursor = value.get('next_cursor') if isinstance(value,dict) and value.get('next_page_results') else None
        if isinstance(value, dict) and value.get('next_page_results') and (not cursor or cursor in seen):
            raise ToolError('Dependency pagination incomplete; undo is unavailable')
        if not cursor:
            return content(matched)
        seen.add(cursor)


def _step_timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        stamp = datetime.fromisoformat(value)
    except ValueError:
        return None
    return stamp if stamp.tzinfo is not None else None


async def _check_created_steps(bridge, data, area):
    """Read only on undo: content() would drop the timestamps and sort the rows.

    Templates insert contiguous positions in creation order. A one-second birth
    window permits synchronous seeding, and 1 ms covers the two auto_now* fields.
    The v1 detail snapshot has no initial step IDs/count/template flags. Thus a
    compacted deletion, a reorder of equal-created_at rows, or an untouched new
    row inside the birth window cannot be distinguished from initial steps.
    """
    value = await bridge.api(data['path'] + 'steps/', area=area)
    steps = value.get('results') if isinstance(value, dict) else value
    if not isinstance(steps, list) or isinstance(value, dict) and value.get('next_page_results'):
        raise ToolError(STEP_UNDO_CONFLICT)
    piece_created = _step_timestamp(data['expected'].get('created_at'))
    assignees = data['expected'].get('assignees') or []
    owners = [person.get('id') if isinstance(person, dict) else person for person in assignees]
    # Native templates may inherit a piece assignee; do not assume the v1 list
    # has the same order as the IssueAssignee rows used by the template.
    allowed_assignees = [None, *owners]
    previous_created = piece_created
    for index, row in enumerate(steps):
        if (not isinstance(row, dict) or row.get('state') != 'pending'
                or row.get('is_completed', False) is not False
                or row.get('closed_by_id') is not None or row.get('closed_at') is not None
                or row.get('assignee_id') not in allowed_assignees
                or type(row.get('sort_order')) is not int or row['sort_order'] != index):
            raise ToolError(STEP_UNDO_CONFLICT)
        created, updated = (_step_timestamp(row.get(key)) for key in ('created_at', 'updated_at'))
        if (piece_created is None or created is None or updated is None
                or not timedelta(0) <= created - piece_created <= STEP_CREATION_GRACE
                or not timedelta(0) <= updated - created <= STEP_TIMESTAMP_TOLERANCE
                or created < previous_created):
            raise ToolError(STEP_UNDO_CONFLICT)
        previous_created = created


async def mutation(bridge, *, tool, area, method, path, payload, allowed, revisioned_offer=False):
    from plane_mcp.tools._common import clean_fields, compact
    payload = clean_fields(payload, allowed)
    if revisioned_offer:
        from plane_mcp.tools._offer_actions import mutate_offer
        return await mutate_offer(bridge, tool=tool, area=area, method=method, path=path, payload=payload)
    call = bridge.check(area, 'write')
    before = await bridge.api(path, area=area) if method == 'PATCH' else None
    if before is not None:
        data = {'path': path, 'before': {k: before.get(k) for k in payload}, 'expected': {}}
        kind = 'restore'
    else:
        data = {'path': path, 'expected': {}}
        kind = 'delete_created'
    action_id = begin(call, tool=tool, area=area, summary=summary(tool, path, payload, before), undo_kind=kind, undo_data=data)
    with writing(action_id):
        result = await bridge.api(path, area=area, access='write', method=method, json=payload)
    entity_id = result.get('id') if isinstance(result, dict) else None
    if method == 'PATCH' and isinstance(before, dict):
        entity_id = entity_id or before.get('id')
        if isinstance(result, dict) and entity_id:
            result = {**result, 'id': entity_id}
    if method == 'POST' and tool == 'add_link':
        data['automatic_link_title'] = not payload.get('title')
    if method == 'POST' and entity_id:
        data['path'] = path + str(entity_id) + '/'
    if method == 'POST' and not entity_id:
        finish(action_id, data=data)
        return {'result': compact(result), 'action_id': action_id, 'undoable': False}
    try:
        after = await bridge.api(data['path'], area=area)
        data['expected'] = after if before is None else {k: after.get(k) for k in payload}
        if method == 'POST':
            # A new parent's definition can stay unchanged while someone adds child
            # content. Capture the native collections so undo never cascades over it.
            routes = []
            if path.endswith('/work-items/'):
                routes = [(data['path'] + suffix + '/', None) for suffix in
                          ('comments', 'links', 'relations', 'attachments')]
                routes.append((path, {'filter': {'parent': entity_id}}))
            elif path.endswith('/projects/'):
                routes = [(data['path'] + suffix + '/', None) for suffix in
                          ('work-items', 'cycles', 'modules', 'members')]
            elif path.endswith('/states/') or path.endswith('/labels/'):
                key = 'state' if path.endswith('/states/') else 'labels'
                parent = path.rsplit('/', 2)[0] + '/'
                routes = [(parent + 'work-items/', {'filter': {key: entity_id}})]
            elif path.endswith('/cycles/'):
                routes = [(data['path'] + 'cycle-issues/', None)]
            elif path.endswith('/modules/'):
                routes = [(data['path'] + 'module-issues/', None)]
            data['checks'] = []
            for check_path, check_params in routes:
                check = {'path': check_path, **(check_params or {})}
                if path.endswith('/work-items/'):
                    # Native creation starts with no child content. Undo still
                    # reads every collection/page, and refuses any later addition.
                    check['expected'] = []
                    check['empty'] = True
                else:
                    check['expected'] = await _snapshot(bridge, check, area)
                data['checks'].append(check)
    except Exception:
        finish(action_id, entity_id=entity_id, clear_undo=True)
        return {'result': compact(result, fields=payload), 'action_id': action_id, 'undoable': False,
                'warning': 'Mutation succeeded; undo snapshot unavailable. Do not repeat the mutation.'}
    finish(action_id, data=data, entity_id=entity_id)
    # Native PATCH serializers can omit identity or write-only fields. The
    # already-required detail GET provides the canonical edited entity.
    return {'result': compact(after if method == 'PATCH' else result, fields=payload), 'action_id': action_id, 'undoable': True}


def _change_cursor(value):
    try:
        stamp, ident = json.loads(base64.b64decode(value, altchars=b'-_', validate=True))
        moment = datetime.fromisoformat(stamp)
        if moment.tzinfo is not None or not isinstance(ident, str) or len(ident) not in (32, 36):
            raise ValueError()
        UUID(ident)
        return moment, ident
    except (ValueError, TypeError, binascii.Error, OverflowError):
        raise ToolError('Invalid change cursor; use the returned next_cursor') from None


def list_actions(call, limit=50, cursor=None):
    boundary = _change_cursor(cursor) if cursor is not None else None
    with Session(_engine) as session:
        now = datetime.now(timezone.utc)
        cutoff = now - UNDO_TTL
        session.exec(update(AgentAction).where(AgentAction.created_at < cutoff).values(undo_data=None))
        session.commit()
        query = select(AgentAction).where(AgentAction.connection_id == call.connection_id,
                    AgentAction.user_id == call.user_id)
        if boundary:
            stamp, ident = boundary
            query = query.where(or_(AgentAction.created_at < stamp,
                and_(AgentAction.created_at == stamp, AgentAction.id < ident)))
        rows = session.exec(query.order_by(AgentAction.created_at.desc(), AgentAction.id.desc()).limit(limit + 1)).all()
        next_cursor = None
        if len(rows) > limit:
            last = rows[limit - 1]
            next_cursor = base64.urlsafe_b64encode(json.dumps(
                [last.created_at.replace(tzinfo=None).isoformat(), last.id], separators=(',', ':')).encode()).decode()
        changes = []
        for row in rows[:limit]:
            created_at = row.created_at.replace(tzinfo=timezone.utc) if row.created_at.tzinfo is None else row.created_at
            reconcile = row.status in ('pending', 'undoing') and now - created_at >= RECONCILIATION_AGE
            changes.append({'id': row.id, 'tool': row.tool, 'area': row.area, 'summary': row.summary,
                 'entity_id': row.entity_id, 'status': row.status,
                 'error': json.loads(row.error) if row.error else None,
                 'created_at': (row.created_at.replace(tzinfo=timezone.utc) if row.created_at.tzinfo is None
                                else row.created_at).astimezone(timezone.utc).isoformat().replace('+00:00', 'Z'),
                 'undone': row.undone_at is not None,
                 'undoable': row.status == 'applied' and row.undo_data is not None and row.undone_at is None,
                 'reconciliation_required': reconcile,
                 'reconciliation_note': 'Check the object and its native history in Plane before retrying this uncertain change. Age does not prove failure.' if reconcile else None})
        return {'changes': changes, 'next_cursor': next_cursor}


async def undo(bridge, action_id, confirm_token=None):
    call = bridge.current_call()
    with Session(_engine) as session:
        action = session.get(AgentAction, action_id)
        if action is None or action.connection_id != call.connection_id or action.user_id != call.user_id:
            raise ToolError('Change not found for this connection')
        if action.undone_at is not None:
            return {'status': 'already_undone', 'action_id': action_id}
        crm_retry = action.undo_kind in ('crm_mapping', 'crm_import') and action.status == 'undoing' and confirm_token is not None
        if (action.status != 'applied' and not crm_retry) or not action.undo_data:
            raise ToolError('This change requires reconciliation or has no available undo. Use list_my_changes to check its status and undoable flag.')
        created_at = action.created_at.replace(tzinfo=timezone.utc) if action.created_at.tzinfo is None else action.created_at
        if created_at < datetime.now(timezone.utc) - UNDO_TTL:
            raise ToolError('Undo expired after 30 days')
        data, area, kind = json.loads(action.undo_data), action.area, action.undo_kind
    if kind in ('crm_mapping', 'crm_import'):
        from plane_mcp.permissions import crm_area
        area = crm_area()  # Historical CRM actions retain their stored analysis area.
    bridge.check(area, 'write')
    if kind == 'crm_import':
        from plane_mcp.tools._crm_import import undo_import
        return await undo_import(bridge, action_id, data, confirm_token, retry=crm_retry)
    if kind == 'crm_mapping':
        from plane_mcp.tools._crm_mapping import undo_mapping
        return await undo_mapping(bridge, action_id, data, confirm_token, retry=crm_retry)
    if kind == 'unlink_analysis_ad':
        from plane_mcp.tools._analysis_link_undo import undo_link
        return await undo_link(bridge, action_id, data)
    if kind == 'restore_offer':
        from plane_mcp.tools._offer_actions import undo_offer
        return await undo_offer(bridge, action_id, data)
    if kind == 'month_campaign':
        from plane_mcp.tools._month_campaign import undo_month_campaign
        return await undo_month_campaign(bridge, action_id, data)
    try:
        current = await bridge.api(data['path'], area=area)
    except PlaneError as exc:
        if exc.status_code == 404 and kind == 'delete_created':
            current = None
        else:
            raise
    if current is not None:
        expected = data['expected']
        if kind == 'delete_created' and action.tool == 'add_link':
            from plane_mcp.tools._links import link_content
            auto = data.get('automatic_link_title', False)
            matched = content(link_content(current, auto)) == content(link_content(expected, auto))
        elif action.tool == 'reorder_work_item_steps':
            # Order is the edited value: content() intentionally sorts ordinary lists.
            matched = current.get('item_ids') == expected.get('item_ids')
        else:
            matched = content(current) == content(expected) if kind == 'delete_created' else all(content(current.get(k)) == content(v) for k, v in expected.items())
        if not matched:
            raise ToolError('Conflict (409): changed since the agent action; later edits are preserved')
        for check in data.get('checks', []):
            checked = await _snapshot(bridge, check, area)
            empty = checked == [] or isinstance(checked, dict) and all(isinstance(rows, list) and not rows for rows in checked.values())
            if (not empty if check.get('empty') else checked != check['expected']):
                raise ToolError('Conflict (409): child content changed since creation; it is preserved')
        if kind == 'delete_created' and action.tool == 'create_work_item':
            await _check_created_steps(bridge, data, area)
        with Session(_engine) as session:
            claimed = session.exec(update(AgentAction).where(AgentAction.id == action_id,
                            AgentAction.status == 'applied').values(status='undoing'))
            session.commit()
            if claimed.rowcount != 1:
                raise ToolError('Another undo is already in progress')
        try:
            if kind == 'delete_created':
                # Restricted exception: this connection's claimed creation only,
                # after checking its unchanged entity and all child dependencies.
                await call_api(bridge.check(area, 'write'), 'DELETE', data['path'])
            elif kind == 'grapheus_project_settings':
                # Native undo atomically rechecks the revision and appends history.
                await bridge.api(data['path'] + 'undo/', area=area, access='write', method='POST',
                    json={'request_id': data['undo_request_id'],
                          'expected_revision': data['expected']['revision']})
            else:
                restore = data['before']
                if action.tool == 'reorder_work_item_steps':
                    # Native endpoint checks under its issue lock too, closing the
                    # read/restore race for order and membership changes.
                    restore = {**restore, 'expected_order': data['expected']['item_ids']}
                elif action.tool == 'set_work_item_cover':
                    restore = {**restore, 'expected_asset_id': data['expected']['asset_id']}
                await bridge.api(data['path'], area=area, access='write',
                                 method='PATCH', json=restore)
        except PlaneError:
            finish(action_id, status='applied')
            raise
    with Session(_engine) as session:
        action = session.get(AgentAction, action_id)
        action.undone_at = datetime.now(timezone.utc)
        action.status = 'undone'
        action.undo_data = None
        session.add(action)
        session.commit()
    return {'status': 'undone', 'action_id': action_id}
