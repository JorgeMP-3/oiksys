"""Atomic, bounded reservations in the per-person native minute bucket."""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
import time

from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import text
from sqlmodel import Session

from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection

_budget = ContextVar('plane_request_budget', default=None)


def debit(session, user_id, count):
    now, limit = int(time.time()), get_settings().limite_plane_min
    if not 1 <= count <= limit:
        raise ToolError(f'This workflow needs {count} requests; reduce options to fit the {limit} requests/minute limit')
    # One bucket per person, shared by all of their connections.
    key = f'plane-user-minute:{user_id}:{now // 60}'
    result = session.exec(text('INSERT INTO ratebucket (id, count, expires_at) VALUES (:key, :count, :expiry) '
        'ON CONFLICT(id) DO UPDATE SET count=count+:count WHERE count+:count<=:limit RETURNING count')
        .bindparams(key=key, count=count, expiry=now + 60, limit=limit)).first()
    if result is None:
        raise ToolError(f'This workflow needs {count} requests; retry in {60 - now % 60} seconds or reduce options')
    return now // 60


@dataclass
class Budget:
    connection_id: str
    user_id: str
    token_id: str
    remaining: int
    minute: int


@contextmanager
def reserve_requests(call, count):
    if _budget.get() is not None:
        raise ToolError('Nested native request reservations are not supported')
    with Session(_engine) as session:
        connection = session.get(AgentConnection, call.connection_id)
        if connection is None or connection.revoked_at or connection.user_id != call.user_id:
            raise ToolError('Reconnect your Plane account')
        minute = debit(session, connection.user_id, count)
        session.commit()
        value = Budget(call.connection_id, call.user_id, connection.plane_token_id, count, minute)
    marker = _budget.set(value)
    try:
        yield
    finally:
        # Unused slots stay charged until the fixed minute expires. Refunding
        # could undercount requests whose response was lost.
        _budget.reset(marker)


def spend_reserved(call, token_id, session):
    value = _budget.get()
    if value is None or (value.connection_id, value.user_id, value.token_id) != (call.connection_id, call.user_id, token_id):
        return False
    if value.remaining < 1:
        raise ToolError('Workflow exceeded its reserved native request budget')
    if int(time.time()) // 60 != value.minute:
        value.minute = debit(session, value.user_id, value.remaining)
    value.remaining -= 1
    return True
