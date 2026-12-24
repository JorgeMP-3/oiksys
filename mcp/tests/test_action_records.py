"""The change log distinguishes rejected writes from uncertain outcomes."""
import httpx
import pytest
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.tools import cycles_modules, work_items
from plane_mcp.tools import _m3
from plane_mcp.presentation import output_dates
from test_m2_tools import fake, invoke, action_rows, P, I, ROOT

from plane_mcp import plane
from test_oauth import _register, _tokens, _rpc, _call

PROJECT='11111111-1111-4111-8111-111111111111'
BASE={'workspace_slug':'synthetic','project_id':PROJECT}


def test_rejected_creation_is_failed_and_not_pending(client,monkeypatch):
    previous=plane.transport.handler
    def respond(request):
        if request.method=='POST' and request.url.path.startswith('/api/v1/'):
            return httpx.Response(400,json={'name':['invalid name']})
        return previous(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    result=_rpc(client,access,'tools/call',{'name':'create_work_item','arguments':{
        **BASE,'fields':{'name':'Synthetic rejected item'}}}).json()['result']
    assert result['isError']
    changes=_call(client,access,'list_my_changes')['changes']
    assert len(changes)==1 and changes[0]['status']=='failed'
    assert not changes[0]['undoable']


def test_date_formatting_preserves_text_and_opaque_values_without_mutating_the_input():
    stamp = '2026-10-14T13:00:00+02:00'
    original = {'name': stamp, 'description': stamp, 'id': stamp, 'next_cursor': stamp,
                'events': [{'created_at': stamp, 'start_date': '2026-10-01T00:00:01+02:00'}]}
    projected = output_dates(original)
    assert all(projected[key] == stamp for key in ('name', 'description', 'id', 'next_cursor'))
    assert projected['events'] == [{'created_at': '2026-10-14T11:00:00Z', 'start_date': '2026-10-01'}]
    assert original['events'][0]['created_at'] == stamp


def test_the_presentation_boundary_preserves_enums_and_example_descriptions(client):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = {row['name']: row for row in _rpc(client, access, 'tools/list').json()['result']['tools']}
    assert set(catalog['add_relation']['inputSchema']['properties']['relation_type']['enum']) == {
        'blocking', 'blocked_by', 'duplicate', 'relates_to', 'start_before', 'start_after', 'finish_before', 'finish_after'}
    schema = catalog['create_estimate']['inputSchema']
    fields = schema['properties']['fields']
    if '$ref' in fields:
        fields = schema['$defs'][fields['$ref'].rsplit('/', 1)[-1]]
    assert fields['properties']['type']['enum'] == ['categories', 'points']
    for name in ('add_relation', 'create_estimate', 'add_cycle_items', 'remove_cycle_items',
                 'add_module_items', 'remove_module_items', 'transfer_cycle_items'):
        assert 'Example:' in catalog[name]['description']


def test_invalid_relation_choice_is_rejected_locally_with_the_allowed_choices(client, simulated_plane):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, access, 'tools/call', {'name': 'add_relation', 'arguments': {
        'workspace_slug': 'demo', 'project_id': PROJECT, 'work_item_id': I,
        'relation_type': 'inventado', 'work_item_ids': [P]}}).json()['result']
    assert result['isError'] and 'inventado' in str(result) and 'relates_to' in str(result)
    assert not any(r.url.path.startswith('/api/v1/') for r in simulated_plane['requests'])


@pytest.mark.parametrize('phase', ['reserve', 'complete'])
@pytest.mark.parametrize('status', [400, 409, 429])
def test_native_attachment_failures_use_the_same_action_outcome_rules(fake, monkeypatch, phase, status):
    from test_attachment_uploads import install_reserve
    from plane_mcp.tools import _attachment_transfer as transfer
    install_reserve(fake, monkeypatch)
    original = plane.transport.handler
    def respond(request):
        response = original(request)
        if request.method == ('POST' if phase == 'reserve' else 'PATCH'):
            return httpx.Response(status)
        return response
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    monkeypatch.setattr(transfer, 'storage_transport', httpx.MockTransport(lambda request: httpx.Response(204)))
    with pytest.raises(ToolError):
        invoke(fake, 'attach_work_item_file', workspace_slug='demo', project_id=P, work_item_id=I,
               content_base64='SGVsbG8=', filename='hello.txt')
    row, = action_rows()
    assert row.status == ('failed' if status == 400 else 'pending')


def test_native_snooze_and_external_update_timestamps_use_utc():
    value = {'snoozed_till': '2026-10-14T13:00:00+02:00', 'updated_time': '2026-10-14T13:00:00+02:00'}
    assert output_dates(value) == {key: '2026-10-14T11:00:00Z' for key in value}


def test_signed_upload_values_are_opaque_to_the_date_formatter():
    value = {'upload_data': {'fields': {'date': '2026-10-14T13:00:00+02:00'}, 'url': 'https://storage.synthetic/'}}
    assert output_dates(value) == value


@pytest.mark.parametrize('kind', ['cycle', 'module'])
def test_partial_membership_removal_remains_pending(fake, kind):
    cycles_modules.register(fake.registry, fake.bridge)
    deleted = []
    def respond(request):
        if request.method == 'GET':
            return httpx.Response(200, json={'results': [{'issue': I}, {'issue': P}]})
        deleted.append(request.url.path)
        return httpx.Response(204 if len(deleted) == 1 else 404)
    fake.monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = dict(workspace_slug='demo', project_id=P, **{f'{kind}_id': I}, work_item_ids=[I, P])
    preview = invoke(fake, f'remove_{kind}_items', **args)
    with pytest.raises(plane.PlaneError):
        invoke(fake, f'remove_{kind}_items', **args, confirm_token=preview['confirm_token'])
    assert len(deleted) == 2
    assert action_rows()[0].status == 'pending'


@pytest.mark.parametrize('entry,status', [
    ('mutation', 400), ('logged', 403), ('m3', 422), ('relation', 422),
    ('cycle', 404), ('estimate', 400),
])
def test_every_write_helper_closes_a_rejected_action(fake, entry, status):
    work_items.register(fake.registry, fake.bridge)
    cycles_modules.register(fake.registry, fake.bridge)
    fake.monkeypatch.setattr(plane, 'transport', httpx.MockTransport(
        lambda request: httpx.Response(200, json={'id': I, 'name': 'Source'}) if entry == 'relation' and request.method == 'GET'
        else httpx.Response(status, json={'detail': 'Rejected'})))
    args = {'workspace_slug': 'demo', 'project_id': P}
    with pytest.raises(plane.PlaneError) as caught:
        if entry == 'mutation':
            invoke(fake, 'create_work_item', **args, fields={'name': 'Rejected item'})
        elif entry == 'logged':
            invoke(fake, 'archive_work_item', **args, work_item_id=I)
        elif entry == 'm3':
            asyncio.run(_m3.write(fake.bridge, ROOT + 'analysis/user/ads/', tool='test_m3', area='analysis'))
        elif entry == 'relation':
            invoke(fake, 'add_relation', **args, work_item_id=I, relation_type='relates_to', work_item_ids=[P])
        elif entry == 'cycle':
            invoke(fake, 'transfer_cycle_items', **args, cycle_id=I, new_cycle_id=P)
        else:
            invoke(fake, 'create_estimate', **args, fields={'name': 'Rejected estimate'})
    assert caught.value.status_code == status
    assert len(action_rows()) == 1
    row = action_rows()[0]
    assert row.status == 'failed' and row.undo_data is None and row.undo_kind is None


@pytest.mark.parametrize('status', [401, 409, 429, 500, 503])
def test_uncertain_errors_remain_pending_and_are_not_retried(fake, status):
    seen = []
    def respond(request):
        seen.append(request)
        return httpx.Response(status)
    fake.monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(plane.PlaneError):
        invoke(fake, 'create_page', workspace_slug='demo', project_id=P, fields={'name': 'Uncertain'})
    assert len(seen) == 1 and action_rows()[0].status == 'pending'


def test_changes_name_the_object_and_return_a_zoned_timestamp(client):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, access, 'tools/call', {'name': 'create_work_item', 'arguments': {
        'workspace_slug': 'demo', 'project_id': PROJECT, 'fields': {'name': 'Readable object'}}}).json()['result']
    assert not result.get('isError')
    row = _call(client, access, 'list_my_changes')['changes'][0]
    assert 'Readable object' in row['summary']
    assert row['created_at'].endswith('Z')


def test_creation_uses_two_native_requests_and_keeps_undo(client, simulated_plane, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    created = _call(client, access, 'create_work_item', {'workspace_slug': 'demo', 'project_id': PROJECT,
                                                      'fields': {'name': 'Low cost'}})
    native = [r for r in simulated_plane['requests'] if r.url.path.startswith('/api/v1/')]
    assert [r.method for r in native] == ['POST', 'GET']
    original = plane.transport.handler
    def respond(request):
        if request.url.path.endswith('/relations/'):
            return httpx.Response(200, json={'blocking': [], 'blocked_by': [], 'relates_to': []})
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    assert _call(client, access, 'undo_change', {'action_id': created['action_id']})['status'] == 'undone'


@pytest.mark.parametrize('detail', [False, True])
def test_native_output_uses_utc_timestamps_and_calendar_dates(client, monkeypatch, detail):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    body = {'id': I, 'name': 'October', 'start_date': '2026-10-01T00:00:01+02:00',
            'end_date': '2026-10-31T00:00:01+01:00', 'target_date': '2026-10-31',
            'created_at': '2026-10-14T13:00:00+02:00', 'updated_at': '2026-10-14T11:00:01',
            'cursor': '2026-10-14T13:00:00+02:00'}
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(200, json=body)))
    result = _call(client, access, 'get_cycle', {'workspace_slug': 'demo', 'project_id': PROJECT,
                                               'cycle_id': I, 'detail': detail})
    assert result['start_date'] == '2026-10-01' and result['end_date'] == '2026-10-31'
    assert result['target_date'] == '2026-10-31'
    assert result['created_at'] == '2026-10-14T11:00:00Z'
    assert result['updated_at'] == '2026-10-14T11:00:01Z'
    if detail:
        assert result['cursor'] == body['cursor']


def test_calendar_date_projection_does_not_hide_edits_from_undo(client, simulated_plane):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    created = _call(client, access, 'create_cycle', {'workspace_slug': 'demo', 'project_id': PROJECT,
        'fields': {'name': 'October', 'start_date': '2026-10-01T00:00:01+02:00'}})
    path = next(path for path in simulated_plane['entities'] if '/cycles/' in path)
    simulated_plane['entities'][path]['start_date'] = '2026-10-01T02:00:01+02:00'
    current = _call(client, access, 'get_cycle', {'workspace_slug': 'demo', 'project_id': PROJECT,
                                               'cycle_id': created['result']['id']})
    assert current['start_date'] == created['result']['start_date'] == '2026-10-01'
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                   'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result['isError'] and '409' in str(result)
    assert path in simulated_plane['entities']


@pytest.mark.parametrize('first_status', [403, 409, 429])
def test_overlapping_attempts_keep_the_committed_timeout_pending(client, simulated_plane, monkeypatch, first_status):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport.handler
    entered, overlapping, first_returned = (threading.Event() for _ in range(3))
    attempts = 0
    async def respond(request):
        nonlocal attempts
        if request.method != 'POST' or not request.url.path.endswith('/work-items/'):
            return original(request)
        attempts += 1
        if attempts == 1:
            entered.set()
            assert await asyncio.to_thread(overlapping.wait, 20)
            return httpx.Response(first_status)
        overlapping.set()
        assert await asyncio.to_thread(first_returned.wait, 20)
        assert original(request).status_code == 201  # Plane commits before losing its response.
        raise httpx.ReadTimeout('synthetic lost response after commit', request=request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = {'name': 'create_work_item', 'arguments': {'workspace_slug': 'demo', 'project_id': PROJECT,
                                                     'fields': {'name': 'Overlapping item'}}}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(_rpc, client, access, 'tools/call', args)
        assert entered.wait(20)
        second = pool.submit(_rpc, client, access, 'tools/call', args)
        try:
            result = first.result(timeout=30).json()
            assert result.get('error') or result['result']['isError']
        finally:
            first_returned.set()
        result = second.result(timeout=30).json()
        assert result.get('error') or result['result']['isError']
    assert attempts == 2 and len(simulated_plane['entities']) == 1
    rows = _call(client, access, 'list_my_changes')['changes']
    assert len(rows) == 2 and rows[0]['id'] != rows[1]['id']  # CRUD actions belong to each attempt.
    assert sorted(row['status'] for row in rows) == (['failed', 'pending'] if first_status == 403 else ['pending', 'pending'])


@pytest.mark.parametrize('suffix', ['comments', 'links', 'relations', 'attachments'])
def test_undo_preserves_content_added_before_the_creation_snapshot(client, simulated_plane, monkeypatch, suffix):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport.handler
    inserted = False
    def respond(request):
        nonlocal inserted
        if request.method == 'GET' and request.url.path in simulated_plane['entities']:
            inserted = True
        if inserted and request.url.path.endswith('/' + suffix + '/'):
            row = {'id': I, 'name': 'Later human content'}
            return httpx.Response(200, json={'relates_to': [row]} if suffix == 'relations' else {'results': [row]})
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    created = _call(client, access, 'create_work_item', {'workspace_slug': 'demo', 'project_id': PROJECT,
                                                      'fields': {'name': 'Keep later content'}})
    result = _rpc(client, access, 'tools/call', {'name': 'undo_change',
                   'arguments': {'action_id': created['action_id']}}).json()['result']
    assert result['isError'] and '409' in str(result)
    assert not any(r.method == 'DELETE' for r in simulated_plane['requests'])
