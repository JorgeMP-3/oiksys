"""Archive retrieval crosses the personal OAuth bridge and shared stdlib writer."""
import copy
import json
from uuid import NAMESPACE_URL, uuid4, uuid5

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy
from plane_mcp.tools import clickup
from plane_mcp.clickup_core.single import task_id
from test_m2_tools import fake, invoke, action_rows, P

ROOT = f'/api/v1/workspaces/demo/projects/{P}/'


class Archive:
    def __init__(self):
        self.source = True
        self.http = self
        self.calls = []
        self.root = {'id': 'abc809', 'name': 'Archived campaign', 'description': '<script>source</script>',
            'list': {'id': 'list809'}, 'space': {'id': 'space809'}, 'parent': None,
            'status': {'id': 'status809', 'status': 'Ready', 'type': 'closed'},
            'subtasks': [{'id': 'child809'}], 'assignees': [], 'tags': [], 'attachments': [],
            'date_created': '1700000000000'}
        self.child = {**self.root, 'id': 'child809', 'name': 'Meta', 'parent': 'abc809', 'subtasks': []}
        self.audiovisual = False

    def get(self, path, **query):
        self.calls.append((path, query))
        if path == '/task/' + self.root['id']:
            return copy.deepcopy(self.root)
        if path == '/task/' + self.child['id']:
            return copy.deepcopy(self.child)
        if path == '/list/list809':
            return {'id': 'list809', 'name': 'Campaigns', 'folder': {'id': 'folder809', 'name': 'Grupo Norte'}}
        if path == '/space/space809':
            return {'id': 'space809', 'name': 'Producción Audiovisual' if self.audiovisual else 'Grupo Norte'}
        raise AssertionError(path)

    def comments(self, identity):
        return [{'id': 'comment-' + identity, 'date': '1700000000000',
            'comment_text': 'Original source comment', 'user': {'username': 'Original author'}}]


@pytest.fixture
def archive(fake, monkeypatch, tmp_path):
    source = Archive()
    monkeypatch.setattr(clickup, 'source', lambda: source)
    settings = get_settings()
    monkeypatch.setattr(settings, 'clickup_state_dir', str(tmp_path / 'state'))
    # Quotas are tested by the existing OAuth suite; this fixture concentrates on
    # multi-phase recovery without advancing a wall clock minute.
    monkeypatch.setattr(plane, 'take_limit', lambda *a, **kw: True)
    data = {'states': [{'id': str(uuid4()), 'name': 'Ready'}],
        'labels': [{'id': str(uuid4()), 'name': 'clickup-needs-review'}],
        'modules': [{'id': str(uuid4()), 'name': 'Campaigns', 'external_source': 'clickup', 'external_id': 'list809'}],
        'members': [], 'project-memberships': [{'member': 'person-a', 'role': 20}], 'work-items': []}
    children = {}
    control = {'deny_write': False, 'lose_comment': False, 'write_calls': [], 'fail_after_step': False,
               'step_conflict': None, 'workspace_members': []}

    def respond(request):
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        assert 'authorization' not in request.headers
        path, method = request.url.path, request.method
        fake.requests.append(request)
        if path == '/api/v1/workspaces/demo/projects/':
            return httpx.Response(200, json=[{'id': P, 'name': 'Norte', 'identifier': 'NORTE'}])
        if path == '/api/v1/workspaces/demo/members/':
            return httpx.Response(200, json=control['workspace_members'])
        if path == ROOT:
            return httpx.Response(200, json={'id': P, 'name': 'Norte', 'identifier': 'NORTE'})
        suffix = path.removeprefix(ROOT).strip('/')
        if method == 'GET':
            if suffix.endswith('/audiovisual'):
                return httpx.Response(200, json=copy.deepcopy(children.get(suffix,
                    {'recording_assignment': None, 'platforms': [], 'sharepoint_url': ''})))
            if suffix.startswith('work-items/') and suffix.count('/') == 1:
                return httpx.Response(200, json=next(i for i in data['work-items'] if i['id'] == suffix.split('/')[1]))
            if suffix in data:
                rows = data[suffix]
                if suffix == 'work-items':
                    rows = [r for r in rows if all(str(r.get(k)) == v for k, v in request.url.params.items())]
                if suffix == 'work-items' and request.url.params.get('external_id'):
                    return httpx.Response(200, json=copy.deepcopy(rows[0])) if rows else httpx.Response(404, json={'error': 'not found'})
                return httpx.Response(200, json=copy.deepcopy(rows))
            return httpx.Response(200, json=copy.deepcopy(children.get(suffix, [])))
        control['write_calls'].append((method, suffix))
        if control['deny_write']:
            return httpx.Response(403, json={'secret': 'must not leak'})
        value = json.loads(request.content)
        if suffix.endswith('/audiovisual') and method == 'PATCH':
            current = children.setdefault(suffix, {'recording_assignment': None, 'platforms': [], 'sharepoint_url': ''})
            current.update(value)
            return httpx.Response(200, json=copy.deepcopy(current))
        if method == 'PATCH' and suffix.startswith('work-items/') and suffix.count('/') == 1:
            item = next(i for i in data['work-items'] if i['id'] == suffix.split('/')[1])
            item.update(value)
            return httpx.Response(200, json=item)
        if suffix == 'work-items/with-steps' or suffix == 'work-items':
            value = {**value, 'id': str(uuid4())}
            data['work-items'].append(value)
        elif suffix.endswith('/steps'):
            if control['step_conflict']:
                return httpx.Response(409, json={'code': control['step_conflict']})
            item_id = suffix.split('/')[1]
            value = {**value, 'id': str(uuid5(NAMESPACE_URL, f'clickup:{item_id}:{value["external_id"]}'))}
            children.setdefault(suffix, []).append(value)
            if control['fail_after_step']:
                control['fail_after_step'] = False
                raise httpx.ReadError('synthetic lost step response')
        elif suffix.endswith('/comments'):
            value = {**value, 'id': str(uuid4())}
            children.setdefault(suffix, []).append(value)
            if control['lose_comment']:
                control['lose_comment'] = False
                raise httpx.ReadError('synthetic lost comment response')
        elif suffix.endswith('/module-issues'):
            children.setdefault(suffix, []).extend({'id': ident} for ident in value['issues'])
        elif suffix in data:
            value = {**value, 'id': str(uuid4())}
            data[suffix].append(value)
        return httpx.Response(201 if method == 'POST' else 200, json=value)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    clickup.register(fake.registry, fake.bridge)
    return source, data, children, control


def preview(fake, **kwargs):
    return invoke(fake, 'preview_clickup_import', workspace_slug='demo', task='abc809', **kwargs)


def apply(fake, value, **kwargs):
    return invoke(fake, 'import_clickup_task', workspace_slug='demo', task='abc809',
        confirm_token=value['confirm_token'], **kwargs)


def test_preview_id_and_url_are_read_only_then_import_and_retry_complete_without_duplicates(fake, archive):
    source, data, children, control = archive
    p = preview(fake)
    assert p['project_id'] == P and p['would_reconcile']['steps'] == 1 and not p['already_exists']
    url = invoke(fake, 'preview_clickup_import', workspace_slug='demo', task='https://app.clickup.com/t/abc809')
    assert url['root_task_id'] == p['root_task_id']
    assert control['write_calls'] == [] and action_rows() == []
    result = apply(fake, p)
    assert result['report']['complete'] and result['report']['totals']['steps_created'] == 1
    assert len(data['work-items']) == 1 and data['work-items'][0]['steps'] == []
    assert '&lt;script&gt;' in data['work-items'][0]['description_html']
    comments = [c for key, values in children.items() if key.endswith('/comments') for c in values]
    assert len(comments) == 3 and all(c['external_source'] == 'clickup' for c in comments)
    assert any('Original author' in c['comment_html'] and '14/11/2023 23:13' in c['comment_html'] for c in comments)
    before = copy.deepcopy(children), len(control['write_calls'])
    fresh = preview(fake)
    assert fresh['already_exists'] and fresh['work_item_id'] == data['work-items'][0]['id']
    assert fresh['would_create'] == {'pieces': 0, 'steps': 0, 'comments': 0, 'attachments': 0}
    repeated = apply(fake, fresh)
    assert repeated['report']['totals']['steps_existing'] == 1
    assert repeated['report']['totals']['comments_created'] == 0
    assert len(data['work-items']) == 1 and before == (children, len(control['write_calls']))
    assert all(row.status == 'applied' for row in action_rows())


@pytest.mark.parametrize('lost', ['lose_comment', 'fail_after_step'])
def test_partial_commit_resumes_with_fresh_confirmation(fake, archive, lost):
    _, data, children, control = archive
    p = preview(fake)
    control[lost] = True
    with pytest.raises(httpx.ReadError):
        apply(fake, p)
    assert action_rows()[0].status == 'pending' and len(data['work-items']) == 1
    result = apply(fake, preview(fake))
    assert result['report']['complete'] and len(data['work-items']) == 1
    steps = [s for key, values in children.items() if key.endswith('/steps') for s in values]
    assert len(steps) == 1
    comments = [c['external_id'] for key, values in children.items() if key.endswith('/comments') for c in values]
    assert len(comments) == len(set(comments)) == 3


def test_preview_detects_source_change_and_token_cannot_cross_oauth_connections(fake, archive, monkeypatch):
    source, _, _, control = archive
    p = preview(fake)
    source.root['description'] = 'Changed after preview'
    with pytest.raises(ToolError, match='state changed'):
        apply(fake, p)
    assert control['write_calls'] == []
    p = preview(fake)
    from plane_mcp.identity import AgentCall
    monkeypatch.setattr(fake.bridge, 'current_call', lambda: AgentCall('person-a', 0, 'other', 'client'))
    with pytest.raises(ToolError, match='state changed'):
        apply(fake, p)
    assert control['write_calls'] == []


def test_native_denial_is_a_403_with_callers_key_and_no_fallback_identity(fake, archive):
    _, data, _, control = archive
    p = preview(fake)
    control['deny_write'] = True
    with pytest.raises(plane.PlaneError) as error:
        apply(fake, p)
    assert error.value.status_code == 403 and 'must not leak' not in str(error.value)
    assert data['work-items'] == [] and len(control['write_calls']) == 1


def test_read_consent_denies_import_before_source_or_destination_calls(fake, archive):
    source, _, _, control = archive
    p = preview(fake)
    source.calls.clear()
    fake.requests.clear()
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, fake.call.user_id)
        policy.levels = json.dumps({'work': 'read'})
        session.add(policy); session.commit()
    with pytest.raises(ToolError, match='only allows agents to read'):
        apply(fake, p)
    assert not source.calls and not fake.requests and not control['write_calls']


def test_audiovisual_folder_mapping_and_explicit_target_and_child_mode(fake, archive):
    source, data, children, _ = archive
    source.audiovisual = True
    p = preview(fake, project_id=P, subtasks='child_items')
    assert p['project_id'] == P and p['would_reconcile']['pieces'] == 2 and p['would_reconcile']['steps'] == 0
    result = apply(fake, p, project_id=P, subtasks='child_items')
    assert result['report']['totals']['tasks_created'] == 2
    assert data['work-items'][1]['parent'] == data['work-items'][0]['id']
    assert not any(key.endswith('/steps') for key in children)


@pytest.mark.parametrize('value', ['https://evil.invalid/t/abc809', 'https://app.clickup.com@evil.invalid/t/abc809',
    '../abc809', 'https://app.clickup.com/t/abc809?token=private', 'https://app.clickup.com/t/abc809#private'])
def test_invalid_task_values_rejected_without_io(value):
    from plane_mcp.clickup_core.transport import ImportFailure
    with pytest.raises(ImportFailure):
        task_id(value)


def test_service_credential_file_is_private_and_never_in_preview(fake, archive, tmp_path, monkeypatch):
    path = tmp_path / 'clickup-token'
    path.write_text('private-service-clickup-credential')
    path.chmod(0o644)
    monkeypatch.setattr(get_settings(), 'clickup_token_file', str(path))
    from plane_mcp.clickup_core.transport import ImportFailure
    # Restore the production credential loader for its own no-network check.
    original = __import__('importlib').reload(clickup).source
    with pytest.raises(ImportFailure, match='clickup_credential_unavailable'):
        original()
    path.chmod(0o600)
    actual = original()
    assert actual.http.source and actual.http.token == path.read_text()
    for method in ('POST', 'PATCH', 'PUT', 'DELETE'):
        with pytest.raises(ImportFailure, match='clickup_read_only'):
            actual.http.request(method, '/task/abc809')


def test_guest_cannot_reconcile_even_a_fully_imported_campaign(fake, archive):
    _, data, _, control = archive
    apply(fake, preview(fake))
    data['project-memberships'][0]['role'] = 5
    p = preview(fake)
    writes = len(control['write_calls'])
    with pytest.raises(plane.PlaneError) as error:
        apply(fake, p)
    assert error.value.status_code == 403 and len(control['write_calls']) == writes


def test_cancelled_import_keeps_lock_until_sync_writer_stops(fake, archive, monkeypatch):
    import asyncio
    import threading
    from plane_mcp.clickup_core.importer import Importer
    started, release, finished = threading.Event(), threading.Event(), threading.Event()
    original = Importer.run
    def blocking(self, *args, **kwargs):
        started.set()
        assert release.wait(5)
        try:
            return original(self, *args, **kwargs)
        finally:
            finished.set()
    monkeypatch.setattr(Importer, 'run', blocking)
    async def exercise():
        common = {'workspace_slug': 'demo', 'task': 'abc809'}
        p = await fake.registry.functions['preview_clickup_import'](**common)
        writer = asyncio.create_task(fake.registry.functions['import_clickup_task'](
            **common, confirm_token=p['confirm_token']))
        assert await asyncio.to_thread(started.wait, 5)
        writer.cancel()
        with pytest.raises(asyncio.CancelledError):
            await writer
        with pytest.raises(ToolError, match='clickup_import_busy'):
            await fake.registry.functions['preview_clickup_import'](**common)
        release.set()
        assert await asyncio.to_thread(finished.wait, 5)
        await asyncio.sleep(0.01)  # dispatch the worker completion callback
        fresh = await fake.registry.functions['preview_clickup_import'](**common)
        assert fresh['already_exists'] and fresh['would_create']['steps'] == 0
    try:
        asyncio.run(exercise())
    finally:
        release.set()


def test_historical_assignees_leave_piece_and_step_unassigned_with_name_only(fake, archive):
    source, data, children, _ = archive
    person = {'id': 'private-person-id', 'email': 'private-person@example.test', 'username': 'Persona histórica'}
    source.root['assignees'] = [person]
    source.child['assignees'] = [person]
    p = preview(fake)
    assert any(i['code'] == 'clickup_assignee_left_unassigned' for i in p['issues'])
    result = apply(fake, p)
    assert result['report']['complete']
    piece = data['work-items'][0]
    assert piece['assignees'] == []
    assert 'Asignado en ClickUp: Persona histórica' in piece['description_html']
    for key, values in children.items():
        if key.endswith('/steps'):
            assert all(s['assignee_id'] is None for s in values)
        if key.endswith('/comments'):
            assert all('private-person-id' not in c['comment_html'] and 'private-person@example.test' not in c['comment_html'] for c in values)
    assert 'private-person@example.test' not in piece['description_html'] and 'private-person-id' not in piece['description_html']
    before = piece['description_html']
    apply(fake, preview(fake))
    assert data['work-items'][0]['description_html'] == before


def test_deleted_step_is_skipped_without_restoring_or_failing_the_import(fake, archive):
    _, data, children, control = archive
    control['step_conflict'] = 'step_deleted'
    result = apply(fake, preview(fake))
    assert result['report']['complete'] and result['report']['totals']['steps_deleted_skipped'] == 1
    assert any(i['code'] == 'step_deleted' for i in result['report']['issues'])
    assert len(data['work-items']) == 1 and not any(k.endswith('/steps') for k in children)


def test_step_identity_conflict_is_explicit_and_keeps_action_pending(fake, archive):
    _, _, _, control = archive
    control['step_conflict'] = 'step_identity_conflict'
    with pytest.raises(ToolError, match='step_identity_conflict'):
        apply(fake, preview(fake))
    assert action_rows()[0].status == 'pending'


def test_audiovisual_import_uses_private_person_mapping_and_native_field_route(fake, archive, monkeypatch, tmp_path):
    from plane_mcp.clickup_core.audiovisual import RECORDING, PLATFORMS, SHAREPOINT
    source, data, children, control = archive
    member = str(uuid4())
    mapping = tmp_path / 'private-av-map.json'
    mapping.write_text(json.dumps({'audiovisual': {'recording_members': {'synthetic-option': member}}}))
    mapping.chmod(0o600)
    monkeypatch.setattr(get_settings(), 'clickup_audiovisual_mapping_file', str(mapping))
    control['workspace_members'].append({'id': member})
    data['project-memberships'].append({'member': member, 'role': 15})
    source.root['custom_fields'] = [
        {'id': RECORDING, 'name': 'Grabación asignada', 'type': 'drop_down', 'value': 'synthetic-option',
         'type_config': {'options': [{'id': 'synthetic-option', 'name': 'Synthetic person'}]}},
        {'id': PLATFORMS, 'name': 'Plataformas', 'type': 'labels', 'value': ['synthetic-yt'],
         'type_config': {'options': [{'id': 'synthetic-yt', 'label': 'YouTube'}]}},
        {'id': SHAREPOINT, 'name': 'SharePoint', 'type': 'url', 'value': 'https://synthetic.sharepoint.com/video'},
    ]
    p = preview(fake)
    assert p['would_reconcile']['audiovisual_fields'] == 3 and not control['write_calls']
    assert set(p['audiovisual'][0]['fields'].values()) == {'fill'}
    result = apply(fake, p)
    assert result['report']['complete']
    key = f'work-items/{data["work-items"][0]["id"]}/audiovisual'
    assert children[key] == {'recording_assignment': {'kind': 'member', 'member_id': member},
        'platforms': ['youtube'], 'sharepoint_url': 'https://synthetic.sharepoint.com/video'}
    apply(fake, preview(fake))
    assert control['write_calls'].count(('PATCH', key)) == 1
    assert set(path for path, _ in source.calls) == {'/task/abc809', '/task/child809', '/list/list809', '/space/space809'}
    assert 'synthetic.sharepoint.com/video' not in json.dumps(result)
    assert 'Synthetic person' not in json.dumps(result)


def test_audiovisual_mapping_is_rejected_before_source_reads_if_not_private(fake, archive, monkeypatch, tmp_path):
    source, _, _, control = archive
    mapping = tmp_path / 'public-av-map.json'
    mapping.write_text(json.dumps({'audiovisual': {'recording_members': {}}}))
    mapping.chmod(0o644)
    monkeypatch.setattr(get_settings(), 'clickup_audiovisual_mapping_file', str(mapping))
    with pytest.raises(ToolError, match='audiovisual_mapping_requires_private_file_outside_git'):
        preview(fake)
    assert not source.calls and not control['write_calls']
