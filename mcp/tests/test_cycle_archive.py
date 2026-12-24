"""Cycle archive routes through OAuth/JSON-RPC; Plane HTTP is a native-shaped double."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
CYCLE = '44444444-4444-4444-8444-444444444444'
ROOT = f'/api/v1/workspaces/demo/projects/{PROJECT}/'
ARGS = dict(workspace_slug='demo', project_id=PROJECT, cycle_id=CYCLE)
PATHS = {'archive_cycle': ROOT + f'cycles/{CYCLE}/archive/',
         'unarchive_cycle': ROOT + f'archived-cycles/{CYCLE}/unarchive/'}


@pytest.fixture
def archive_api(client, simulated_plane, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    calls = []

    def respond(request):
        if request.url.path in PATHS.values():
            calls.append(request)
            return httpx.Response(204)
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, calls


@pytest.mark.parametrize('name,method', [('archive_cycle', 'POST'), ('unarchive_cycle', 'DELETE')])
def test_archive_and_restore_are_personal_logged_and_do_not_require_delete_consent(client, archive_api, name, method):
    access, calls = archive_api
    result = _call(client, access, name, ARGS)
    assert result['undoable'] is False and result['result'] == {}
    request, = calls
    assert (request.method, request.url.path) == (method, PATHS[name])
    assert request.headers['X-Api-Key'].startswith('plane_api_')
    assert not request.content or json.loads(request.content) is None
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        assert not connection.allow_delete
        row = session.get(AgentAction, result['action_id'])
        assert row.tool == name and row.area == 'work' and row.status == 'applied'
        assert row.entity_id == CYCLE and row.user_id == 'person-a'
        assert row.connection_id == connection.id and row.undo_kind is None
    assert _call(client, access, 'list_my_changes')['changes'][0]['id'] == result['action_id']
    # Restoration's DELETE exception never grants the destructive tool permission.
    denied = _rpc(client, access, 'tools/call', {'name': 'delete_cycle', 'arguments': ARGS}).json()['result']
    assert denied['isError'] and len(calls) == 1


@pytest.mark.parametrize('name', PATHS)
@pytest.mark.parametrize('level', ['read', 'none'])
def test_write_consent_is_checked_before_http_or_action(client, archive_api, name, level):
    access, calls = archive_api
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': level})
        session.add(connection)
        session.commit()
    result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': ARGS}).json()['result']
    assert result['isError'] and not calls
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


@pytest.mark.parametrize('name', PATHS)
@pytest.mark.parametrize('status', [400, 403, 404, 500, 'timeout'])
def test_native_rejection_or_uncertain_response_is_logged_without_retry(client, archive_api, monkeypatch, name, status):
    access, calls = archive_api

    def respond(request):
        calls.append(request)
        if status == 'timeout':
            raise httpx.ReadTimeout('synthetic lost response', request=request)
        return httpx.Response(status, json={'error': 'Native archive validation'})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': ARGS}).json()['result']
    assert result['isError'] and len(calls) == 1
    with Session(_engine) as session:
        row, = session.exec(select(AgentAction)).all()
        assert row.status == ('failed' if status in (400, 403, 404) else 'pending')
        assert row.undo_kind is None and row.entity_id == CYCLE


def test_archived_cycles_page_preserves_cursor_progress_and_native_detail(client, archive_api, monkeypatch):
    access, calls = archive_api
    rows = [{'id': CYCLE, 'name': 'Planning', 'end_date': '2026-10-19T12:00:00Z', 'total_issues': 4,
             'completed_issues': 3, 'archived_at': '2026-10-20T12:00:00Z', 'description': 'Full native text'}]

    def respond(request):
        calls.append(request)
        assert request.url.path == ROOT + 'archived-cycles/'
        return httpx.Response(200, json={'results': rows, 'next_cursor': '250:1:0',
                                        'next_page_results': True, 'total_count': 2})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = dict(workspace_slug='demo', project_id=PROJECT, limit=1, cursor='250:0:0')
    result = _call(client, access, 'list_archived_cycles', args)
    assert result['next_cursor'] == '250:1:0' and result['total_count'] == 2
    assert result['results'][0]['completed_issues'] == 3
    assert 'description' not in result['results'][0]
    assert dict(calls[0].url.params) == {'per_page': '1', 'cursor': '250:0:0'}
    assert calls[0].headers['X-Api-Key'].startswith('plane_api_')
    # The shared MCP presentation normalizes native end_date to a calendar date.
    assert _call(client, access, 'list_archived_cycles', {**args, 'detail': True})['results'] == [
        {**rows[0], 'end_date': '2026-10-19'}]


def test_catalog_bounds_and_invalid_targets_never_make_native_calls(client, archive_api):
    access, calls = archive_api
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    for name in PATHS:
        assert catalog[name]['annotations']['idempotentHint']
        assert not catalog[name]['annotations']['destructiveHint']
        assert 'non_destructive_delete' not in catalog[name]['inputSchema']['properties']
        for invalid in ('not-a-uuid', 'x' * 36):
            result = _rpc(client, access, 'tools/call', {
                'name': name, 'arguments': {**ARGS, 'cycle_id': invalid},
            }).json()['result']
            assert result['isError']
    assert catalog['list_archived_cycles']['annotations']['readOnlyHint']
    assert catalog['list_archived_cycles']['inputSchema']['properties']['limit']['maximum'] == 50
    result = _rpc(client, access, 'tools/call', {'name': 'list_archived_cycles',
        'arguments': dict(workspace_slug='demo', project_id=PROJECT, limit=51)}).json()['result']
    assert result['isError'] and not calls
