"""Durable keyset pagination and explicit uncertain outcomes, per OAuth connection."""
from datetime import datetime, timedelta, timezone

import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session, select

from plane_mcp import actions
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp.tools import context
from action_fixture import fake, invoke


def seed(fake, count=60, *, status='applied', age=0):
    stamp = datetime.now(timezone.utc) - timedelta(minutes=age)
    with Session(_engine) as session:
        for index in range(count):
            session.add(AgentAction(id=f'{index:032x}', user_id='person-a', connection_id='connection',
                client_name='Synthetic', tool='create_page', area='work', summary=f'Page {index}',
                status=status, created_at=stamp))
        session.add(AgentAction(user_id='person-a', connection_id='other', client_name='Other',
            tool='create_page', area='work', summary='Other connection', created_at=stamp))
        session.commit()


def test_more_than_fifty_equal_timestamps_have_no_gaps_or_cross_connection_rows(fake):
    context.register(fake.registry, fake.bridge)
    seed(fake)
    first = invoke(fake, 'list_my_changes', limit=50)
    assert len(first['changes']) == 50 and first['next_cursor']
    # A later arrival must not shift a page boundary.
    actions.begin(fake.call, tool='create_page', area='work', summary='Newer action')
    second = invoke(fake, 'list_my_changes', limit=50, cursor=first['next_cursor'])
    ids = [row['id'] for page in (first, second) for row in page['changes']]
    assert ids == [f'{index:032x}' for index in reversed(range(60))]
    assert second['next_cursor'] is None


@pytest.mark.parametrize('cursor', ['garbage', 'offset:50', 'a'*100, 'W10='])
def test_bad_change_cursor_is_a_tool_error(fake, cursor):
    context.register(fake.registry, fake.bridge)
    with pytest.raises(ToolError, match='Invalid change cursor'):
        invoke(fake, 'list_my_changes', cursor=cursor)


@pytest.mark.parametrize('status,age,needed', [('pending',11,True), ('undoing',11,True),
    ('pending',9,False), ('failed',11,False), ('applied',11,False)])
def test_old_uncertain_changes_are_flagged_without_retry_or_claiming_failure(fake, simulated_plane, status, age, needed):
    context.register(fake.registry, fake.bridge)
    seed(fake, 1, status=status, age=age)
    row, = invoke(fake, 'list_my_changes')['changes']
    assert row['status'] == status and row['reconciliation_required'] is needed
    assert ('Check' in row['reconciliation_note']) if needed else row['reconciliation_note'] is None
    assert simulated_plane['requests'] == []
    with Session(_engine) as session:
        assert session.exec(select(AgentAction).where(AgentAction.id == row['id'])).one().status == status
