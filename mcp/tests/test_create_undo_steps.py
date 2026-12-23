"""Creation undo preserves Pasos through the public MCP and native HTTP boundary."""
import httpx
import pytest

from plane_mcp import plane
from test_oauth import _call, _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
BASE = {'workspace_slug': 'demo', 'project_id': PROJECT}
CREATED = '2026-10-16T10:00:00.000000Z'


@pytest.fixture
def created_piece(client, simulated_plane, monkeypatch, request):
    fields = {'name': 'VN protected creation', **getattr(request, 'param', {})}
    original = plane.transport.handler
    steps = [{'id': '33333333-3333-4333-8333-333333333333', 'title': 'Diseño gráfico',
              'state': 'pending', 'is_completed': False, 'assignee_id': None,
              'closed_by_id': None, 'closed_at': None, 'sort_order': 0,
              'created_at': '2026-10-16T10:00:00.020000Z',
              'updated_at': '2026-10-16T10:00:00.020010Z'}]

    steps[0]['assignee_id'] = (fields.get('assignees') or [None])[0]

    def respond(request):
        if request.method == 'GET' and request.url.path.endswith('/steps/'):
            simulated_plane['requests'].append(request)
            return httpx.Response(200, json=steps)
        response = original(request)
        if request.method == 'POST' and request.url.path.endswith('/work-items/'):
            entity = response.json()
            entity.update(created_at=CREATED, updated_at=CREATED)
            simulated_plane['entities'][request.url.path + entity['id'] + '/'] = entity
            return httpx.Response(201, json=entity)
        return response

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    access = _tokens(client, _register(client), 'person-a')['access_token']
    created = _call(client, access, 'create_work_item', {**BASE, 'fields': fields})
    native = [request for request in simulated_plane['requests'] if request.url.path.startswith('/api/v1/')]
    assert [request.method for request in native] == ['POST', 'GET']
    return access, created, steps


def test_creation_undo_preserves_a_completed_step(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    steps[0].update(state='done', is_completed=True, closed_by_id='person-a',
                    closed_at='2026-10-16T10:01:00Z', updated_at='2026-10-16T10:01:00Z')
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert 'Un Paso de esta pieza ha cambiado' in str(result)
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])
    assert _call(client, access, 'list_my_changes')['changes'][0]['undoable']


def test_creation_undo_preserves_a_step_assigned_outside_the_piece(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    steps[0]['assignee_id'] = '44444444-4444-4444-8444-444444444444'
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert 'Un Paso de esta pieza ha cambiado' in str(result)
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


@pytest.mark.parametrize('created_piece', [{}, {'assignees': ['44444444-4444-4444-8444-444444444444']}], indirect=True)
def test_creation_undo_allows_untouched_template_steps(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    assert _call(client, access, 'undo_change', {'action_id': created['action_id']})['status'] == 'undone'
    assert any(request.method == 'GET' and request.url.path.endswith('/steps/') for request in simulated_plane['requests'])
    assert sum(request.method == 'DELETE' for request in simulated_plane['requests']) == 1


def test_creation_undo_preserves_a_renamed_step(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    steps[0].update(title='Diseño ya revisado', updated_at='2026-10-16T10:01:00Z')
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


def test_creation_undo_preserves_a_later_added_step(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    steps.append({**steps[0], 'id': '55555555-5555-4555-8555-555555555555', 'title': 'Meta añadido',
                  'sort_order': 1, 'created_at': '2026-10-16T10:01:00Z', 'updated_at': '2026-10-16T10:01:00Z'})
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


def test_creation_undo_preserves_reordered_steps(client, simulated_plane, created_piece):
    access, created, steps = created_piece
    second = {**steps[0], 'id': '55555555-5555-4555-8555-555555555555', 'title': 'Vídeo',
              'created_at': '2026-10-16T10:00:00.030000Z', 'updated_at': '2026-10-16T10:00:00.030010Z'}
    # App reorder changes sort_order in bulk, without updating the audit timestamps.
    steps[0]['sort_order'] = 1
    steps.insert(0, second)
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


@pytest.mark.parametrize('change', [
    {'state': 'na'}, {'is_completed': True},
    {'closed_by_id': 'person-a'}, {'closed_at': '2026-10-16T10:00:00.020000Z'},
])
def test_creation_undo_preserves_noninitial_state_or_closure(client, simulated_plane, created_piece, change):
    access, created, steps = created_piece
    steps[0].update(change)
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


def test_creation_undo_does_not_delete_after_an_incomplete_step_read(client, simulated_plane, created_piece, monkeypatch):
    access, created, steps = created_piece
    original = plane.transport.handler
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(200, json={'results': [], 'next_page_results': True, 'next_cursor': 'more'})
        if request.method == 'GET' and request.url.path.endswith('/steps/') else original(request)))
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError'), result
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])


@pytest.mark.parametrize('created_piece', [{'assignees': [
    '44444444-4444-4444-8444-444444444444', '66666666-6666-4666-8666-666666666666']}], indirect=True)
def test_creation_undo_allows_inheritance_without_relying_on_assignee_list_order(client, created_piece):
    access, created, steps = created_piece
    # The detail GET gives assignees, not their relation creation timestamps.
    steps[0]['assignee_id'] = '66666666-6666-4666-8666-666666666666'
    assert _call(client, access, 'undo_change', {'action_id': created['action_id']})['status'] == 'undone'


@pytest.mark.parametrize('created_at,updated_at,refused', [
    ('2026-10-16T12:00:00.020000+02:00', '2026-10-16T10:00:00.021000Z', False),
    ('2026-10-16T10:00:00.020000Z', '2026-10-16T10:00:00.021001Z', True),
    ('2026-10-16T10:00:01.000000Z', '2026-10-16T10:00:01.000010Z', False),
    ('2026-10-16T10:00:01.000001Z', '2026-10-16T10:00:01.000011Z', True),
    ('invalid', '2026-10-16T10:00:00.020000Z', True),
    ('2026-10-16T10:00:00.020000', '2026-10-16T10:00:00.020010', True),
    (None, None, True),
])
def test_creation_undo_uses_bounded_utc_audit_tolerances(client, simulated_plane, created_piece, created_at, updated_at, refused):
    access, created, steps = created_piece
    steps[0].update(created_at=created_at, updated_at=updated_at)
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert bool(result.get('isError')) is refused, result
    assert any(request.method == 'DELETE' for request in simulated_plane['requests']) is not refused


def test_creation_undo_preserves_the_piece_when_steps_are_forbidden(client, simulated_plane, created_piece, monkeypatch):
    access, created, steps = created_piece
    original = plane.transport.handler
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(403) if request.method == 'GET' and request.url.path.endswith('/steps/') else original(request)))
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                  'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result.get('isError') and '403' in str(result)
    assert not any(request.method == 'DELETE' for request in simulated_plane['requests'])
    assert _call(client, access, 'list_my_changes')['changes'][0]['undoable']
