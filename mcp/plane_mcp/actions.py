"""Durable action log. Old Plane records cannot be replayed."""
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
from plane_mcp.plane import PlaneError

UNDO_TTL = timedelta(days=30)
VOLATILE = {'updated_at', 'updated_by'}
REJECTED_STATUSES = {400, 403, 404, 422}
RECONCILIATION_AGE = timedelta(minutes=10)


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
                 'undoable': row.status == 'applied' and row.undone_at is None and can_undo(row),
                 'reconciliation_required': reconcile,
                 'reconciliation_note': 'Check the object and its native history in Plane before retrying this uncertain change. Age does not prove failure.' if reconcile else None})
        return {'changes': changes, 'next_cursor': next_cursor}


def can_undo(action):
    """Old actions remain visible, but only current handlers may use their stored data."""
    if not action.undo_data:
        return False
    if action.area == 'analysis' and action.undo_kind == 'unlink_analysis_ad':
        from plane_mcp import anuncios
        try:
            data = json.loads(action.undo_data)
        except (ValueError, TypeError):
            return False
        return isinstance(data, dict) and data.get('source') == 'anuncios' and anuncios.enabled('link_analysis_ad')
    return False


async def undo(bridge, action_id, confirm_token=None):
    call = bridge.current_call()
    with Session(_engine) as session:
        action = session.get(AgentAction, action_id)
        if action is None or action.connection_id != call.connection_id or action.user_id != call.user_id:
            raise ToolError('Change not found for this connection')
        if action.undone_at is not None:
            return {'status': 'already_undone', 'action_id': action_id}
        if action.status != 'applied' or not can_undo(action):
            raise ToolError('This change requires reconciliation or has no available undo. Use list_my_changes to check its status and undoable flag.')
        created_at = action.created_at.replace(tzinfo=timezone.utc) if action.created_at.tzinfo is None else action.created_at
        if created_at < datetime.now(timezone.utc) - UNDO_TTL:
            raise ToolError('Undo expired after 30 days')
        data, area, kind = json.loads(action.undo_data), action.area, action.undo_kind
    bridge.check(area, 'write')
    if kind == 'unlink_analysis_ad':
        from plane_mcp.tools._analysis_link_undo import undo_link
        return await undo_link(bridge, action_id, data)
    raise ToolError('Undo unavailable')
