"""Cover tools through OAuth/JSON-RPC with conditional native-shaped HTTP responses."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
ITEM = '33333333-3333-4333-8333-333333333333'
OLD = '44444444-4444-4444-8444-444444444444'
NEW = '55555555-5555-4555-8555-555555555555'
PATH = f'/api/v1/workspaces/demo/projects/{PROJECT}/work-items/{ITEM}/cover/'
ARGS = dict(workspace_slug='demo', project_id=PROJECT, work_item_id=ITEM)


@pytest.fixture
def cover(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    state = {'id': ITEM, 'asset_id': OLD}
    requests = []

    def respond(request):
        if request.url.path != PATH:
            return original.handler(request)
        requests.append(request)
        assert request.headers['X-Api-Key'].startswith('plane_api_')
        if request.method == 'GET':
            return httpx.Response(200, json=state)
        assert request.method == 'PATCH'
        data = json.loads(request.content)
        assert set(data) == {'asset_id', 'expected_asset_id'}
        if data['expected_asset_id'] != state['asset_id']:
            return httpx.Response(409, json={'error': 'The cover changed', 'code': 'cover_conflict'})
        state['asset_id'] = data['asset_id']
        return httpx.Response(200, json=state)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, state, requests


@pytest.mark.parametrize('target', [NEW, None])
def test_setting_or_clearing_cover_is_logged_and_undo_restores_only_cover(client, cover, target):
    access, state, requests = cover
    assert _call(client, access, 'get_work_item_cover', ARGS) == {'id': ITEM, 'asset_id': OLD}
    result = _call(client, access, 'set_work_item_cover', {**ARGS, 'asset_id': target})
    assert result['undoable'] and result['result'] == {'id': ITEM, 'asset_id': target}
    assert json.loads(requests[-1].content) == {'asset_id': target, 'expected_asset_id': OLD}
    with Session(_engine) as session:
        row = session.get(AgentAction, result['action_id'])
        assert row.tool == 'set_work_item_cover' and row.area == 'work' and row.status == 'applied'
        assert row.entity_id == ITEM and row.user_id == 'person-a'
    state['name'] = 'Later edit to an unrelated field'
    assert _call(client, access, 'undo_change', {'action_id': result['action_id']})['status'] == 'undone'
    assert state['asset_id'] == OLD and state['name'] == 'Later edit to an unrelated field'
    assert json.loads(requests[-1].content) == {'asset_id': OLD, 'expected_asset_id': target}
    assert not any(r.method in ('POST', 'DELETE') for r in requests)


@pytest.mark.parametrize('stage', ['before_read', 'after_read'])
def test_undo_preserves_later_cover_edits_even_between_read_and_restore(client, cover, monkeypatch, stage):
    access, state, requests = cover
    result = _call(client, access, 'set_work_item_cover', {**ARGS, 'asset_id': NEW})
    if stage == 'before_read':
        state['asset_id'] = None
    else:
        original = plane.transport
        def changed_after_read(request):
            response = original.handler(request)
            if request.method == 'GET':
                state['asset_id'] = None
            return response
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(changed_after_read))
    error = _rpc(client, access, 'tools/call', {
        'name': 'undo_change', 'arguments': {'action_id': result['action_id']},
    }).json()['result']
    assert error['isError'] and '409' in str(error)
    assert state['asset_id'] is None
    with Session(_engine) as session:
        row = session.get(AgentAction, result['action_id'])
        assert row.status == 'applied' and row.undone_at is None


def test_setting_uses_read_snapshot_and_logs_a_native_conflict_as_failed(client, cover, monkeypatch):
    access, state, requests = cover
    original = plane.transport
    def race(request):
        response = original.handler(request)
        if request.method == 'GET':
            state['asset_id'] = None
        return response
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(race))
    result = _rpc(client, access, 'tools/call', {
        'name': 'set_work_item_cover', 'arguments': {**ARGS, 'asset_id': NEW},
    }).json()['result']
    assert result['isError'] and state['asset_id'] is None
    with Session(_engine) as session:
        row, = session.exec(select(AgentAction)).all()
        assert row.status == 'failed' and row.undo_data is None


@pytest.mark.parametrize('level', ['read', 'none'])
def test_write_consent_is_checked_before_read_or_action(client, cover, level):
    access, state, requests = cover
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': level})
        session.add(connection)
        session.commit()
    result = _rpc(client, access, 'tools/call', {
        'name': 'set_work_item_cover', 'arguments': {**ARGS, 'asset_id': NEW},
    }).json()['result']
    assert result['isError'] and not requests and state['asset_id'] == OLD
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()
    result = _rpc(client, access, 'tools/call', {'name': 'get_work_item_cover', 'arguments': ARGS}).json()['result']
    assert bool(result.get('isError')) == (level == 'none')


@pytest.mark.parametrize('status', [400, 403, 404, 409, 500, 'timeout'])
def test_definitive_rejections_and_uncertain_writes_are_never_retried(client, cover, monkeypatch, status):
    access, state, requests = cover
    original = plane.transport
    def fail(request):
        if request.method == 'GET':
            return original.handler(request)
        requests.append(request)
        if status == 'timeout':
            raise httpx.ReadTimeout('synthetic lost response', request=request)
        return httpx.Response(status, json={'error': 'Native cover validation'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(fail))
    result = _rpc(client, access, 'tools/call', {
        'name': 'set_work_item_cover', 'arguments': {**ARGS, 'asset_id': NEW},
    }).json()['result']
    assert result['isError'] and [r.method for r in requests] == ['GET', 'PATCH']
    with Session(_engine) as session:
        row, = session.exec(select(AgentAction)).all()
        assert row.status == ('failed' if status in (400, 403, 404, 409) else 'pending')
        assert row.entity_id == ITEM


@pytest.mark.parametrize('value', ['https://example.com/image.png', 'x' * 36, 'not-a-uuid'])
def test_invalid_cover_values_never_reach_plane(client, cover, value):
    access, state, requests = cover
    result = _rpc(client, access, 'tools/call', {
        'name': 'set_work_item_cover', 'arguments': {**ARGS, 'asset_id': value},
    }).json()['result']
    assert result['isError'] and not requests


def test_catalog_requires_explicit_nullable_asset_and_no_delete_permission(client, cover):
    access, _, _ = cover
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    assert catalog['get_work_item_cover']['annotations']['readOnlyHint']
    tool = catalog['set_work_item_cover']
    assert tool['annotations']['idempotentHint'] and not tool['annotations']['destructiveHint']
    assert 'asset_id' in tool['inputSchema']['required']
    assert {'type': 'null'} in tool['inputSchema']['properties']['asset_id']['anyOf']
