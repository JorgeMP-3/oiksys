"""Native personal counters over OAuth/JSON-RPC; no inbox content or writes."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PATH = '/api/v1/workspaces/demo/users/notifications/unread/'


@pytest.fixture
def counters(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    value = {'total_unread_notifications_count': 0, 'mention_unread_notifications_count': 0}
    requests = []
    def respond(request):
        if request.url.path != PATH:
            return original.handler(request)
        requests.append(request)
        assert request.method == 'GET' and request.headers['X-Api-Key'].startswith('plane_api_')
        return httpx.Response(200, json=value)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, value, requests


@pytest.mark.parametrize('ordinary,mentions', [(0, 0), (2, 3)])
def test_counters_are_native_values_including_zero_and_never_mark_notifications(client, counters, ordinary, mentions):
    access, value, requests = counters
    value.update(total_unread_notifications_count=ordinary, mention_unread_notifications_count=mentions)
    assert _call(client, access, 'get_unread_notification_counts', {'workspace_slug': 'demo'}) == value
    assert len(requests) == 1 and _call(client, access, 'list_my_changes')['changes'] == []


def test_work_read_consent_is_required_before_personal_http(client, counters):
    access, _, requests = counters
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': 'none'})
        session.add(connection); session.commit()
    result = _rpc(client, access, 'tools/call', {
        'name': 'get_unread_notification_counts', 'arguments': {'workspace_slug': 'demo'},
    }).json()['result']
    assert result['isError'] and not requests


@pytest.mark.parametrize('status', [403, 404])
def test_native_denial_is_not_retried_with_another_identity(client, counters, monkeypatch, status):
    access, _, requests = counters
    def denied(request):
        requests.append(request)
        return httpx.Response(status, json={'error': 'Unavailable'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(denied))
    result = _rpc(client, access, 'tools/call', {
        'name': 'get_unread_notification_counts', 'arguments': {'workspace_slug': 'demo'},
    }).json()['result']
    assert result['isError'] and len(requests) == 1


def test_catalog_is_read_only_and_cannot_select_another_receiver(client, counters):
    access, _, _ = counters
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    tool = catalog['get_unread_notification_counts']
    assert tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
    assert set(tool['inputSchema']['properties']) == {'workspace_slug'}
