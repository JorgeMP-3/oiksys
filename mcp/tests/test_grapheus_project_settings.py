"""F1 settings contract through public OAuth/MCP and person-authenticated HTTP."""
import pytest

from test_m3_tools import native, BASE, PROJECT  # noqa: F401
from test_oauth import _register, _tokens, _call

PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/grapheus/settings/'


def test_read_project_settings_preserves_effective_values_and_edit_permissions(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
        'revision': 0, 'settings': {'workflow_mapping': None, 'authoring_format': None,
            'agent_enabled': None, 'vocabulary': None},
        'effective': {'workflow_mapping': {}, 'authoring_format': None, 'agent_enabled': False,
            'vocabulary': ['headline', 'amount', 'legal']},
        'sources': {'workflow_mapping': 'environment'}, 'http_enabled': False,
        'workflow_configuration': {'associations': [], 'errors': []},
        'authoring': {'available': False},
        'permissions': {'can_edit_workflow': True, 'can_edit_authoring': False},
        'updated_at': None, 'updated_by': None}
    native['routes'][('GET', PATH)] = envelope
    assert _call(client, token, 'get_grapheus_project_settings', BASE) == envelope
    assert [(r.method, r.url.path) for r in native['calls']] == [('GET', PATH)]


def test_update_uses_revision_guard_and_records_undoable_project_change(client, native):
    import json
    token = _tokens(client, _register(client), 'person-a')['access_token']
    request_id = '44444444-4444-4444-8444-444444444444'
    mapping = {'briefing': '33333333-3333-4333-8333-333333333333'}
    native['routes'][('PATCH', PATH)] = {'schema_version': 'grapheus-project-settings.v1',
        'project_id': PROJECT, 'revision': 1, 'settings': {'workflow_mapping': mapping},
        'permissions': {'can_edit_workflow': True, 'can_edit_authoring': False}}
    result = _call(client, token, 'update_grapheus_project_settings', {**BASE,
        'request_id': request_id, 'expected_revision': 0, 'changes': {'workflow_mapping': mapping}})
    assert result['undoable'] is True and result['result']['revision'] == 1
    request = native['calls'][-1]
    assert request.method == 'PATCH' and request.url.path == PATH
    assert json.loads(request.content) == {'request_id': request_id, 'expected_revision': 0,
        'changes': {'workflow_mapping': mapping}}
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['id'] == result['action_id'] and action['entity_id'] == PROJECT
    assert action['area'] == 'grapheus' and action['undoable'] is True and action['status'] == 'applied'


def test_undo_uses_native_revision_checked_undo_once_and_keeps_history(client, native):
    import json
    from uuid import UUID
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
        'revision': 1, 'settings': {'workflow_mapping': {}}, 'permissions': {'can_edit_workflow': True}}
    native['routes'][('PATCH', PATH)] = envelope
    native['routes'][('GET', PATH)] = envelope
    native['routes'][('POST', PATH + 'undo/')] = {**envelope, 'revision': 2, 'settings': {'workflow_mapping': None}}
    changed = _call(client, token, 'update_grapheus_project_settings', {**BASE,
        'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}})
    result = _call(client, token, 'undo_change', {'action_id': changed['action_id']})
    assert result == {'status': 'undone', 'action_id': changed['action_id']}
    request = native['calls'][-1]
    assert request.method == 'POST' and request.url.path == PATH + 'undo/'
    payload = json.loads(request.content)
    assert payload['expected_revision'] == 1 and str(UUID(payload['request_id'])) == payload['request_id']
    assert set(payload) == {'expected_revision', 'request_id'}
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['status'] == 'undone' and action['undone'] is True and action['undoable'] is False
    calls = len(native['calls'])
    assert _call(client, token, 'undo_change', {'action_id': changed['action_id']})['status'] == 'already_undone'
    assert len(native['calls']) == calls


def test_history_preserves_revision_continuation_and_provenance(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'revisions': [
        {'revision': 3, 'action': 'undo', 'settings': {'agent_enabled': None}, 'actor': PROJECT},
        {'revision': 2, 'action': 'update', 'settings': {'agent_enabled': False}, 'actor': PROJECT}],
        'next_before': 2}
    native['routes'][('GET', PATH + 'history/')] = envelope
    result = _call(client, token, 'list_grapheus_project_settings_history', {**BASE, 'limit': 2, 'before': 4})
    assert result == envelope
    request = native['calls'][-1]
    assert request.url.path == PATH + 'history/' and request.method == 'GET'
    assert dict(request.url.params) == {'limit': '2', 'before': '4'}


def test_later_revision_blocks_undo_even_when_settings_are_equal(client, native):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
        'revision': 1, 'settings': {'workflow_mapping': {}}}
    native['routes'][('PATCH', PATH)] = envelope
    native['routes'][('GET', PATH)] = {**envelope, 'revision': 2}
    result = _call(client, token, 'update_grapheus_project_settings', {**BASE,
        'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}})
    rejected = _rpc(client, token, 'tools/call', {'name': 'undo_change',
        'arguments': {'action_id': result['action_id']}}).json()['result']
    assert rejected['isError'] is True and '409' in str(rejected)
    assert [r.method for r in native['calls']] == ['PATCH', 'GET']
    assert _call(client, token, 'list_my_changes')['changes'][0]['undone'] is False




def test_history_revision_ids_and_continuation_survive_large_native_pages(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('GET', PATH + 'history/')] = {'schema_version': 'grapheus-project-settings.v1',
        'revisions': [{'revision': number, 'action': 'update', 'settings': {
            'vocabulary': [f'field_{index}_' + 'x' * 50 for index in range(32)]}} for number in range(40, 20, -1)],
        'next_before': 21}
    result = _call(client, token, 'list_grapheus_project_settings_history', BASE)
    assert [row['revision'] for row in result['revisions']] == list(range(40, 20, -1))
    assert result['next_before'] == 21 and result['truncated_fields']
    assert all(not path.endswith('.revision') and path != 'next_before' for path in result['truncated_fields'])


def test_another_connection_cannot_undo_this_connections_settings(client, native):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('PATCH', PATH)] = {'schema_version': 'grapheus-project-settings.v1',
        'project_id': PROJECT, 'revision': 1, 'settings': {'workflow_mapping': {}}}
    result = _call(client, token, 'update_grapheus_project_settings', {**BASE,
        'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}})
    other = _tokens(client, _register(client), 'person-a')['access_token']
    count = len(native['calls'])
    rejected = _rpc(client, other, 'tools/call', {'name': 'undo_change',
        'arguments': {'action_id': result['action_id']}}).json()['result']
    assert rejected['isError'] is True and 'connection' in str(rejected)
    assert len(native['calls']) == count


def test_backend_rejects_forbidden_mapping_and_logs_cause(client, native):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['status'] = 403
    rejected = _rpc(client, token, 'tools/call', {'name': 'update_grapheus_project_settings', 'arguments': {
        **BASE, 'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}}}).json()['result']
    assert rejected['isError'] is True
    assert [r.method for r in native['calls']] == ['PATCH']
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['status'] == 'failed' and action['undoable'] is False and action['error']['status'] == 403
    assert 'must not be disclosed' not in str(rejected) + str(action)


@pytest.mark.parametrize('changes', [
    {}, {'http_enabled': True}, {'conversation_runner_id': PROJECT},
    {'agent_enabled': 'false'}, {'authoring_format': {'width': True, 'height': 1080}},
    {'workflow_mapping': {'arbitrary_phase': PROJECT}},
    {'workflow_mapping': {'briefing': 'not-a-uuid'}}, {'vocabulary': []},
    {'vocabulary': ['bad field']}, {'vocabulary': ['x' * 65]}, {'vocabulary': ['x'] * 33},
])
def test_invalid_or_server_only_fields_cannot_trigger_http_or_an_action(client, native, changes):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    rejected = _rpc(client, token, 'tools/call', {'name': 'update_grapheus_project_settings', 'arguments': {
        **BASE, 'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': changes}}).json()['result']
    assert rejected['isError'] is True and not native['calls']
    assert not _call(client, token, 'list_my_changes')['changes']


@pytest.mark.parametrize('status', [403, 409])
def test_undo_rechecks_native_authority_and_revision_at_write_time(client, native, monkeypatch, status):
    import httpx
    from plane_mcp import plane
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
        'revision': 1, 'settings': {'workflow_mapping': {}}}
    native['routes'][('PATCH', PATH)] = envelope
    native['routes'][('GET', PATH)] = envelope
    result = _call(client, token, 'update_grapheus_project_settings', {**BASE,
        'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}})
    previous = plane.transport.handler
    attempts = []
    def reject(request):
        if request.method == 'POST' and request.url.path == PATH + 'undo/':
            assert request.headers['x-api-key'].startswith('plane_api_')
            attempts.append(request)
            return httpx.Response(status, json={'error': {'code': 'revision_conflict' if status == 409 else 'role_forbidden'}})
        return previous(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(reject))
    rejected = _rpc(client, token, 'tools/call', {'name': 'undo_change',
        'arguments': {'action_id': result['action_id']}}).json()['result']
    assert rejected['isError'] is True and len(attempts) == 1
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['status'] == 'applied' and action['undone'] is False


@pytest.mark.parametrize('field,value', [('revision', 0), ('revision', True), ('project_id', '33333333-3333-4333-8333-333333333333')])
def test_invalid_write_receipt_stays_pending_and_cannot_be_undone(client, native, field, value):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), 'person-a')['access_token']
    envelope = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT, 'revision': 1}
    native['routes'][('PATCH', PATH)] = {**envelope, field: value}
    rejected = _rpc(client, token, 'tools/call', {'name': 'update_grapheus_project_settings', 'arguments': {
        **BASE, 'request_id': '44444444-4444-4444-8444-444444444444', 'expected_revision': 0,
        'changes': {'workflow_mapping': {}}}}).json()['result']
    assert rejected['isError'] is True and len(native['calls']) == 1
    action = _call(client, token, 'list_my_changes')['changes'][0]
    assert action['status'] == 'pending' and action['undoable'] is False


@pytest.mark.parametrize('tool,level,args', [
    ('get_grapheus_project_settings', 'none', {}),
    ('list_grapheus_project_settings_history', 'none', {}),
    ('update_grapheus_project_settings', 'read', {'request_id': '44444444-4444-4444-8444-444444444444',
        'expected_revision': 0, 'changes': {'workflow_mapping': {}}}),
])
def test_every_f1_tool_respects_the_grapheus_consent_before_http(client, native, tool, level, args):
    import json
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
    rejected = _rpc(client, token, 'tools/call', {'name': tool, 'arguments': {**BASE, **args}}).json()['result']
    assert rejected['isError'] is True and not native['calls']
    assert not _call(client, token, 'list_my_changes')['changes']


@pytest.mark.parametrize('tool,values', [
    ('update_grapheus_project_settings', {'changes': {'workflow_mapping': None}}),
    ('set_grapheus_project_runner', {'runner_id': None}),
])
def test_replay_after_a_later_edit_reports_current_revision_without_undoing_it(client, native, tool, values):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args = {**BASE, 'request_id': PROJECT, 'expected_revision': 0, **values}
    receipt = {'schema_version': 'grapheus-project-settings.v1', 'project_id': PROJECT,
               'revision': 1, 'settings': {'workflow_mapping': None, 'conversation_runner_id': None}}
    native['routes'][('PATCH', PATH)] = receipt
    first = _call(client, token, tool, args)
    assert first['undoable'] is True
    # Native replay returns the current envelope, including intervening revisions.
    native['routes'][('PATCH', PATH)] = {**receipt, 'revision': 3}
    replay = _call(client, token, tool, args)
    assert replay['result']['revision'] == 3 and replay['undoable'] is False
    changes = _call(client, token, 'list_my_changes')['changes']
    assert next(row for row in changes if row['id'] == replay['action_id'])['status'] == 'applied'
    assert json_payload(native['calls'][0]) == json_payload(native['calls'][1])


def json_payload(request):
    import json
    return json.loads(request.content)
