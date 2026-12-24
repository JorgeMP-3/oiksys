"""F2 runner selection through public OAuth/MCP and the person-token API."""
import json

import pytest

from test_m3_tools import native, BASE, PROJECT  # noqa: F401
from test_oauth import _register, _tokens, _call

RUNNER = 'a' * 32
CATALOG = '/api/v1/workspaces/synthetic/grapheus/runners/'
SETTINGS = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/grapheus/settings/'


def test_runner_catalog_reads_the_workspace_person_surface_without_an_action(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = {'schema_version': 'grapheus-runners.v1', 'runners': [
        {'id': RUNNER, 'kind': 'codex', 'label': 'Synthetic account', 'enabled': True,
         'authenticated': True, 'login': 'idle', 'usage': {'turns': 3, 'tokens': 42}},
        {'id': 'default', 'label': 'Server account', 'read_only': True}]}
    native['routes'][('GET', CATALOG)] = catalog
    result = _call(client, token, 'list_grapheus_runners', {'workspace_slug': 'synthetic'})
    assert result == catalog
    assert [(r.method, r.url.path) for r in native['calls']] == [('GET', CATALOG)]
    assert not _call(client, token, 'list_my_changes')['changes']


@pytest.mark.parametrize('runner_id', [RUNNER, 'default', None])
def test_runner_selection_updates_only_f1_conversation_runner_and_uses_owned_native_undo(client, native, runner_id):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    request_id = '44444444-4444-4444-8444-444444444444'
    value = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
             'revision': 5, 'settings': {'conversation_runner_id': runner_id}}
    native['routes'][('PATCH', SETTINGS)] = value
    native['routes'][('GET', SETTINGS)] = value
    native['routes'][('POST', SETTINGS + 'undo/')] = {**value, 'revision': 6}
    changed = _call(client, token, 'set_grapheus_project_runner', {**BASE, 'request_id': request_id,
        'expected_revision': 4, 'runner_id': runner_id})
    assert changed['undoable'] is True and changed['result'] == value
    assert json.loads(native['calls'][0].content) == {'request_id': request_id, 'expected_revision': 4,
        'changes': {'conversation_runner_id': runner_id}}
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['tool'] == 'set_grapheus_project_runner' and action['entity_id'] == PROJECT
    assert action['status'] == 'applied' and action['undoable'] is True
    assert _call(client, token, 'undo_change', {'action_id': changed['action_id']})['status'] == 'undone'
    assert [(r.method, r.url.path) for r in native['calls']] == [
        ('PATCH', SETTINGS), ('GET', SETTINGS), ('POST', SETTINGS + 'undo/')]
    assert json.loads(native['calls'][-1].content)['expected_revision'] == 5


@pytest.mark.parametrize('runner_id', ['', PROJECT, 'A' * 32, 'a' * 33, '../login',
                                      'https://synthetic.test', RUNNER + '\n', True, 42, {}])
def test_invalid_runner_ids_never_reach_http_or_the_action_log(client, native, runner_id):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, token, 'tools/call', {'name': 'set_grapheus_project_runner', 'arguments': {
        **BASE, 'request_id': PROJECT, 'expected_revision': 0, 'runner_id': runner_id}}).json()['result']
    assert result['isError'] is True and not native['calls']
    assert not _call(client, token, 'list_my_changes')['changes']


@pytest.mark.parametrize('name,args,level', [
    ('list_grapheus_runners', {'workspace_slug': 'synthetic'}, 'none'),
    ('set_grapheus_project_runner', {**BASE, 'request_id': PROJECT, 'expected_revision': 0,
                                    'runner_id': RUNNER}, 'read'),
])
def test_runner_tools_require_their_grapheus_consent_before_http(client, native, name, args, level):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'grapheus': level})
        session.add(connection)
        session.commit()
    result = _rpc(client, token, 'tools/call', {'name': name, 'arguments': args}).json()['result']
    assert result['isError'] is True and not native['calls']
    assert not _call(client, token, 'list_my_changes')['changes']


def test_later_f1_revision_preserves_the_runner_choice_and_blocks_undo(client, native):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    value = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
             'revision': 1, 'settings': {'conversation_runner_id': RUNNER}}
    native['routes'][('PATCH', SETTINGS)] = value
    native['routes'][('GET', SETTINGS)] = {**value, 'revision': 2}
    changed = _call(client, token, 'set_grapheus_project_runner', {**BASE, 'request_id': PROJECT,
        'expected_revision': 0, 'runner_id': RUNNER})
    result = _rpc(client, token, 'tools/call', {'name': 'undo_change', 'arguments': {
        'action_id': changed['action_id']}}).json()['result']
    assert result['isError'] is True and '409' in str(result)
    assert [r.method for r in native['calls']] == ['PATCH', 'GET']
    assert _call(client, token, 'list_my_changes')['changes'][0]['status'] == 'applied'


def test_discovery_exposes_only_read_and_selection_for_runners(client):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tools = _rpc(client, token, 'tools/list').json()['result']['tools']
    runners = {t['name']: t for t in tools if 'runner' in t['name']}
    assert set(runners) == {'list_grapheus_runners', 'set_grapheus_project_runner'}
    assert runners['list_grapheus_runners']['annotations']['readOnlyHint'] is True
    assert runners['set_grapheus_project_runner']['annotations']['readOnlyHint'] is False
