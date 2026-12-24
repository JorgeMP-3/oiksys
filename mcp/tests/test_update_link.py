"""Existing link edits cross OAuth, consent, personal HTTP and the shared undo log."""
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
LINK = '44444444-4444-4444-8444-444444444444'
ROOT = f'/api/v1/workspaces/demo/projects/{PROJECT}/work-items/{ITEM}/'
ARGS = dict(workspace_slug='demo', project_id=PROJECT, work_item_id=ITEM, link_id=LINK)


@pytest.fixture
def existing_link(client, simulated_plane):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    simulated_plane['entities'][ROOT] = {'id': ITEM, 'name': 'Piece', 'archived_at': None}
    simulated_plane['entities'][ROOT + f'links/{LINK}/'] = {
        'id': LINK, 'title': 'Original', 'url': 'https://example.com/original',
        'metadata': {'favicon': 'data:image/png;base64,synthetic'},
    }
    return access, simulated_plane


def edit(client, access, fields, **args):
    return _rpc(client, access, 'tools/call', {
        'name': 'update_link', 'arguments': {**ARGS, **args, 'fields': fields},
    }).json()['result']


@pytest.mark.parametrize('fields', [
    {'title': 'Edited'}, {'url': 'https://example.com/edited'},
    {'title': 'Edited', 'url': 'https://example.com/edited'},
])
def test_edit_is_scoped_logged_and_undo_restores_only_supplied_fields(client, existing_link, fields):
    access, native = existing_link
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    annotations = catalog['update_link']['annotations']
    assert annotations['idempotentHint'] and not annotations['readOnlyHint']
    changed = edit(client, access, fields)['structuredContent']
    assert changed['undoable']
    assert changed['result']['id'] == LINK
    assert 'favicon' not in json.dumps(changed)
    patches = [r for r in native['requests'] if r.method == 'PATCH']
    assert len(patches) == 1
    assert patches[0].url.path == ROOT + f'links/{LINK}/'
    assert json.loads(patches[0].content) == fields
    assert patches[0].headers['X-Api-Key'].startswith('plane_api_')
    with Session(_engine) as session:
        action = session.get(AgentAction, changed['action_id'])
        assert action.tool == 'update_link' and action.area == 'work'
        assert action.entity_id == LINK and action.status == 'applied'
    link = native['entities'][ROOT + f'links/{LINK}/']
    # A later edit to an untouched field must survive the undo.
    untouched = 'url' if 'url' not in fields else 'title' if 'title' not in fields else None
    if untouched:
        link[untouched] = 'https://example.com/later' if untouched == 'url' else 'Later title'
    link['metadata'] = {'title': 'Crawler changed metadata'}
    assert _call(client, access, 'undo_change', {'action_id': changed['action_id']})['status'] == 'undone'
    for key in fields:
        assert link[key] == ('Original' if key == 'title' else 'https://example.com/original')
    if untouched:
        assert link[untouched] == ('https://example.com/later' if untouched == 'url' else 'Later title')
    assert link['metadata'] == {'title': 'Crawler changed metadata'}
    assert not any(r.method == 'DELETE' for r in native['requests'])


def test_undo_refuses_a_later_edit_to_the_same_field(client, existing_link):
    access, native = existing_link
    changed = edit(client, access, {'title': 'Edited'})['structuredContent']
    native['entities'][ROOT + f'links/{LINK}/']['title'] = 'Later human edit'
    result = _rpc(client, access, 'tools/call', {
        'name': 'undo_change', 'arguments': {'action_id': changed['action_id']},
    }).json()['result']
    assert result['isError'] and '409' in str(result)
    assert len([r for r in native['requests'] if r.method == 'PATCH']) == 1


def test_read_only_consent_denies_edit_before_personal_http(client, existing_link):
    access, native = existing_link
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': 'read'})
        session.add(connection)
        session.commit()
    before = len(native['requests'])
    assert edit(client, access, {'title': 'Denied'})['isError']
    assert len(native['requests']) == before
    assert _call(client, access, 'list_my_changes')['changes'] == []


@pytest.mark.parametrize('fields', [{}, {'metadata': {}}, {'issue': ITEM}, {'title': 'x', 'url': 'x', 'created_by': ITEM}])
def test_unsupported_fields_never_reach_plane(client, existing_link, fields):
    access, native = existing_link
    before = len(native['requests'])
    assert edit(client, access, fields)['isError']
    assert len(native['requests']) == before


@pytest.mark.parametrize('target', ['piece', 'link'])
def test_native_permission_or_not_found_stops_edit_without_an_action(client, existing_link, monkeypatch, target):
    access, native = existing_link
    original = plane.transport
    denied_path = ROOT if target == 'piece' else ROOT + f'links/{LINK}/'

    def respond(request):
        if request.url.path == denied_path:
            native['requests'].append(request)
            return httpx.Response(403 if target == 'piece' else 404, json={'error': 'unavailable'})
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    assert edit(client, access, {'title': 'Denied'})['isError']
    assert not any(r.method == 'PATCH' for r in native['requests'])
    assert _call(client, access, 'list_my_changes')['changes'] == []
