"""Personal project favorite reads across OAuth/JSON-RPC and bounded presentation."""
import json
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PATH = '/api/v1/workspaces/demo/project-favorites/'


@pytest.fixture
def favorites(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    rows = [{'id': str(uuid4()), 'entity_type': 'project', 'entity_identifier': str(uuid4()),
             'entity_data': {'name': f'Client {i}', 'logo_props': {'emoji': '⭐'}},
             'name': 'Personal bookmark', 'sequence': i} for i in range(51)]
    requests = []
    def respond(request):
        if request.url.path != PATH:
            return original.handler(request)
        requests.append(request)
        assert request.method == 'GET' and request.headers['X-Api-Key'].startswith('plane_api_')
        return httpx.Response(200, json=rows)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, rows, requests


def test_read_own_favorites_pages_keeps_identity_and_native_detail_without_writing(client, favorites):
    access, rows, requests = favorites
    first = _call(client, access, 'list_project_favorites', {'workspace_slug': 'demo'})
    assert len(first['results']) == 50 and first['total_count'] == 51 and first['next_cursor'] == 'offset:50'
    assert first['results'][0] == {'id': rows[0]['id'], 'project_id': rows[0]['entity_identifier'], 'name': 'Client 0'}
    second = _call(client, access, 'list_project_favorites', {
        'workspace_slug': 'demo', 'cursor': first['next_cursor'], 'detail': True})
    assert second['results'] == rows[50:] and second['next_cursor'] is None
    assert len(requests) == 2 and _call(client, access, 'list_my_changes')['changes'] == []


def test_structure_read_consent_is_required_before_native_io(client, favorites):
    access, _, requests = favorites
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'structure': 'none'})
        session.add(connection); session.commit()
    result = _rpc(client, access, 'tools/call', {
        'name': 'list_project_favorites', 'arguments': {'workspace_slug': 'demo'},
    }).json()['result']
    assert result['isError'] and not requests


@pytest.mark.parametrize('status', [403, 404])
def test_native_rejections_are_not_retried_or_replaced_with_other_identity(client, favorites, monkeypatch, status):
    access, _, requests = favorites
    def denied(request):
        requests.append(request)
        return httpx.Response(status, json={'error': 'Unavailable'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(denied))
    result = _rpc(client, access, 'tools/call', {
        'name': 'list_project_favorites', 'arguments': {'workspace_slug': 'demo'},
    }).json()['result']
    assert result['isError'] and len(requests) == 1


def test_read_catalog_has_bounded_paging_and_no_person_or_admin_arguments(client, favorites):
    access, _, requests = favorites
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    tool = catalog['list_project_favorites']
    assert tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
    assert set(tool['inputSchema']['properties']) == {'workspace_slug', 'limit', 'cursor', 'detail'}
    assert tool['inputSchema']['properties']['limit']['maximum'] == 50
    result = _rpc(client, access, 'tools/call', {
        'name': 'list_project_favorites', 'arguments': {'workspace_slug': 'demo', 'limit': 51},
    }).json()['result']
    assert result['isError'] and not requests


def test_empty_catalog_retains_paging_envelope(client, favorites):
    access, rows, _ = favorites
    rows.clear()
    assert _call(client, access, 'list_project_favorites', {'workspace_slug': 'demo'}) == {
        'results': [], 'total_count': 0, 'next_cursor': None}
