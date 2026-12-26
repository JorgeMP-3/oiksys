"""Nullable failure causes migrate old SQLite files without changing action outcomes."""
import asyncio
import json

import httpx
from sqlalchemy import create_engine, text
from sqlmodel import Session

from plane_mcp import actions, plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from test_m2_tools import fake, invoke, action_rows


def test_old_sqlite_migration_is_idempotent_reversible_and_preserves_existing_rows(tmp_path):
    from plane_mcp.migrations import action_error_column
    engine = create_engine('sqlite:///' + str(tmp_path / 'legacy.sqlite'))
    with engine.begin() as connection:
        connection.exec_driver_sql('CREATE TABLE agentaction (id TEXT PRIMARY KEY, summary TEXT, status TEXT)')
        connection.exec_driver_sql("INSERT INTO agentaction VALUES ('old', 'Legacy action', 'failed')")
    for _ in range(2):
        action_error_column(engine)
    with engine.begin() as connection:
        assert connection.exec_driver_sql('SELECT id,summary,status,error FROM agentaction').one() == ('old','Legacy action','failed',None)
        connection.exec_driver_sql('UPDATE agentaction SET error=\'{"status":400,"message":"Rejected"}\'')
    action_error_column(engine, reverse=True)
    with engine.connect() as connection:
        assert 'error' not in {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentaction)')}
        assert connection.exec_driver_sql('SELECT * FROM agentaction').one() == ('old','Legacy action','failed')
    action_error_column(engine)
    engine.dispose()


def test_rejected_write_retains_only_the_safe_native_cause(fake, monkeypatch):
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda r:httpx.Response(400,
        json={'priority':['Invalid choice'], 'headers':{'Authorization':'Bearer synthetic-hidden-credential'},
              'token':'plane_api_synthetic'})))
    try:
        invoke(fake,'create_page',workspace_slug='demo',project_id='11111111-1111-4111-8111-111111111111',fields={'name':'Page'})
    except plane.PlaneError:
        pass
    row, = action_rows()
    assert row.status == 'failed'
    cause = json.loads(row.error)
    assert cause['status'] == 400 and 'priority' in cause['message']
    assert 'plane_api_synthetic' not in row.error and 'synthetic-hidden-credential' not in row.error
    assert 'headers' not in cause['message'].lower()
    listed = actions.list_actions(fake.call)
    assert listed['changes'][0]['error'] == cause


def test_legacy_failed_actions_do_not_invent_a_cause(fake):
    action_id = actions.begin(fake.call,tool='create_page',area='work',summary='Old failure')
    actions.finish(action_id,status='failed')
    assert actions.list_actions(fake.call)['changes'][0]['error'] is None


def test_uncertain_errors_keep_pending_and_have_no_definitive_failure_cause(fake, monkeypatch):
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda r:httpx.Response(500,json={'detail':'private traceback'})))
    try:
        invoke(fake,'create_page',workspace_slug='demo',project_id='11111111-1111-4111-8111-111111111111',fields={'name':'Page'})
    except plane.PlaneError:
        pass
    row, = action_rows()
    assert row.status == 'pending' and row.error is None


def test_shared_link_cause_is_only_definitive_after_all_attempts_fail(fake):
    from plane_mcp.tools._analysis_link import begin_link, finish_attempt
    from test_m2_tools import E, I
    payload = {'request_id': E, 'expected_revision': 0, 'action': 'link', 'work_item_id': I}
    action_id, first = begin_link(fake.call, E, payload)
    _, second = begin_link(fake.call, E, payload)
    finish_attempt(action_id, first, 'failed', plane.PlaneError(400, 'Rejected input'))
    row, = action_rows()
    assert row.status == 'pending' and row.error is None
    finish_attempt(action_id, second, 'failed', plane.PlaneError(403, 'Plane denied access (403).'))
    row, = action_rows()
    assert row.status == 'failed' and json.loads(row.error)['status'] == 403
    _, retry = begin_link(fake.call, E, payload)
    assert action_rows()[0].error is None
    finish_attempt(action_id, retry, 'applied')
    assert action_rows()[0].status == 'applied' and action_rows()[0].error is None
