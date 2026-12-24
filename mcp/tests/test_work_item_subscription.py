"""Own subscription toggles over OAuth/JSON-RPC and personal native-shaped HTTP."""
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
PATH = f'/api/v1/workspaces/demo/projects/{PROJECT}/work-items/{ITEM}/subscribe/'
ARGS = dict(workspace_slug='demo', project_id=PROJECT, work_item_id=ITEM)


@pytest.fixture
def subscription(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    state, requests = {'subscribed': False}, []
    def respond(request):
        if request.url.path != PATH:
            return original.handler(request)
        requests.append(request)
        assert request.headers['X-Api-Key'].startswith('plane_api_')
        if request.method == 'GET':
            return httpx.Response(200, json=state)
        assert not request.content or json.loads(request.content) is None
        if request.method == 'POST':
            state['subscribed'] = True
            return httpx.Response(201, json={'id': ITEM, 'subscriber': 'person-a'})
        assert request.method == 'DELETE'
        state['subscribed'] = False
        return httpx.Response(204)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, state, requests


def test_subscription_is_only_personal_logged_reversible_and_repeat_is_a_noop(client, subscription):
    access, state, requests = subscription
    assert _call(client, access, 'get_work_item_subscription', ARGS) == {'subscribed': False}
    added = _call(client, access, 'subscribe_work_item', ARGS)
    assert added['changed'] and not added['undoable'] and state['subscribed']
    duplicate = _call(client, access, 'subscribe_work_item', ARGS)
    assert not duplicate['changed'] and 'action_id' not in duplicate
    removed = _call(client, access, 'unsubscribe_work_item', ARGS)
    assert removed['changed'] and not removed['undoable'] and not state['subscribed']
    repeated = _call(client, access, 'unsubscribe_work_item', ARGS)
    assert not repeated['changed'] and 'action_id' not in repeated
    assert [r.method for r in requests if r.method != 'GET'] == ['POST', 'DELETE']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        assert not connection.allow_delete
        rows = session.exec(select(AgentAction)).all()
        assert len(rows) == 2 and {row.id for row in rows} == {added['action_id'], removed['action_id']}
        assert all(row.area == 'work' and row.entity_id == ITEM and row.user_id == 'person-a'
                   and row.connection_id == connection.id and row.status == 'applied' for row in rows)


@pytest.mark.parametrize('level', ['read', 'none'])
@pytest.mark.parametrize('name', ['subscribe_work_item', 'unsubscribe_work_item'])
def test_personal_preferences_require_write_consent_before_native_io(client, subscription, level, name):
    access, _, requests = subscription
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': level})
        session.add(connection); session.commit()
    result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': ARGS}).json()['result']
    assert result['isError'] and not requests
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


@pytest.mark.parametrize('method,status', [('GET', 403), ('GET', 404), ('POST', 400),
    ('POST', 403), ('POST', 404), ('POST', 'timeout'), ('DELETE', 403), ('DELETE', 'timeout')])
def test_native_denial_or_lost_response_has_no_retry_or_identity_fallback(client, subscription, monkeypatch, method, status):
    access, state, requests = subscription
    state['subscribed'] = method == 'DELETE'
    original = plane.transport
    def denied(request):
        if request.method != method:
            return original.handler(request)
        requests.append(request)
        if status == 'timeout':
            raise httpx.ReadTimeout('synthetic lost response', request=request)
        return httpx.Response(status, json={'error': 'Unavailable'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(denied))
    name = 'unsubscribe_work_item' if method == 'DELETE' else 'subscribe_work_item'
    result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': ARGS}).json()['result']
    assert result['isError']
    assert len(requests) == (1 if method == 'GET' else 2)
    with Session(_engine) as session:
        rows = session.exec(select(AgentAction)).all()
        if method == 'GET':
            assert not rows
        else:
            row, = rows
            assert row.status == ('pending' if status == 'timeout' else 'failed')
            assert row.undo_kind is None


def test_catalog_exposes_no_other_subscriber_or_transport_options(client, subscription):
    access, _, _ = subscription
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    for name in ('get_work_item_subscription', 'subscribe_work_item', 'unsubscribe_work_item'):
        assert set(catalog[name]['inputSchema']['properties']) == set(ARGS)
        assert catalog[name]['annotations']['readOnlyHint'] == (name == 'get_work_item_subscription')
        assert not catalog[name]['annotations']['destructiveHint']
