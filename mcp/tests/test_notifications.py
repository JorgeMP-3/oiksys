"""Own native notification pages across OAuth/JSON-RPC, consent and compact/detail modes."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PATH = '/api/v1/workspaces/demo/users/notifications/'


@pytest.fixture
def inbox(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    row = {'id': '11111111-1111-4111-8111-111111111111', 'title': 'New comment',
           'sender': 'issue.updated', 'entity_name': 'issue', 'entity_identifier': 'piece-uuid',
           'read_at': None, 'archived_at': None, 'snoozed_till': None,
           'message_html': '<p>Native message</p>', 'data': {'issue': {'name': 'Native snapshot'}}}
    requests = []
    def respond(request):
        if request.url.path != PATH:
            return original.handler(request)
        requests.append(request)
        assert request.method == 'GET' and request.headers['X-Api-Key'].startswith('plane_api_')
        return httpx.Response(200, json={'results': [row], 'next_page_results': True,
                                        'next_cursor': '10:1:0', 'total_count': 11})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, row, requests


def test_first_page_forces_native_paging_and_default_ordinary_tab_without_writes(client, inbox):
    access, row, requests = inbox
    result = _call(client, access, 'list_notifications', {'workspace_slug': 'demo', 'limit': 10})
    assert dict(requests[0].url.params) == {'per_page': '10', 'cursor': '10:0:0', 'archived': 'false', 'snoozed': 'false'}
    assert result['next_cursor'] == '10:1:0' and result['total_count'] == 11
    assert result['results'][0] == {k: v for k, v in row.items() if k not in ('message_html', 'data')}
    assert _call(client, access, 'list_my_changes')['changes'] == []


@pytest.mark.parametrize('read', [None, False, True])
def test_mentions_and_native_read_archive_snooze_filters_survive_next_cursor(client, inbox, read):
    access, row, requests = inbox
    args = dict(workspace_slug='demo', mentions=True, read=read, archived=True, snoozed=True,
                cursor='10:1:0', limit=10, detail=True)
    result = _call(client, access, 'list_notifications', args)
    query = dict(requests[0].url.params)
    assert query == {'per_page': '10', 'cursor': '10:1:0', 'archived': 'true', 'snoozed': 'true',
                     'mentioned': 'true', **({'read': str(read).lower()} if read is not None else {})}
    assert result['results'] == [row]


def test_work_read_consent_is_checked_before_personal_http(client, inbox):
    access, _, requests = inbox
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': 'none'})
        session.add(connection); session.commit()
    result = _rpc(client, access, 'tools/call', {'name': 'list_notifications',
        'arguments': {'workspace_slug': 'demo'}}).json()['result']
    assert result['isError'] and not requests


@pytest.mark.parametrize('status', [400, 403, 404])
def test_native_rejections_are_not_retried_or_replaced_with_other_identity(client, inbox, monkeypatch, status):
    access, _, requests = inbox
    def denied(request):
        requests.append(request)
        return httpx.Response(status, json={'error': 'Unavailable'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(denied))
    result = _rpc(client, access, 'tools/call', {'name': 'list_notifications',
        'arguments': {'workspace_slug': 'demo'}}).json()['result']
    assert result['isError'] and len(requests) == 1


def test_catalog_bounds_and_schema_cannot_select_another_receiver(client, inbox):
    access, _, requests = inbox
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    tool = catalog['list_notifications']
    assert tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
    assert set(tool['inputSchema']['properties']) == {'workspace_slug', 'mentions', 'read', 'archived', 'snoozed', 'limit', 'cursor', 'detail'}
    assert tool['inputSchema']['properties']['limit']['maximum'] == 50
    result = _rpc(client, access, 'tools/call', {'name': 'list_notifications',
        'arguments': {'workspace_slug': 'demo', 'limit': 51}}).json()['result']
    assert result['isError'] and not requests
