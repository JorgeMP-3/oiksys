"""ClickUp double, real personal OAuth bridge and MCP consent on synthetic data."""
import copy
import io
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session

from functools import partial

from plane_mcp import oiksys_listings, plane
from plane_mcp.action_scope import clickup_filter
from plane_mcp.config import encrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import User, AgentConnection, AgentPolicy
from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
from plane_mcp.tools import clickup, clickup_read
from plane_mcp.clickup_core.source import ClickUp
from plane_mcp.clickup_core.transport import CachedSourceHTTP, FreshSourceHTTP, ImportFailure
from plane_mcp.clickup_core.privacy import MASKS, sanitize
from test_m2_tools import fake, invoke

P = '11111111-1111-4111-8111-111111111111'
Q = '22222222-2222-4222-8222-222222222222'
NORTE, PRIVADO = 'cl_00000000000000000000000001', 'cl_00000000000000000000000002'
# The portal lets both people read every client: here Plane is the one that tells them apart.
PHOTO = PermissionSnapshot('"synthetic"', {'plane': {'leer': '*'}})
REGISTRY = RegistrySnapshot(1, frozenset({NORTE, PRIVADO}), {P: NORTE, Q: PRIVADO}, frozenset(),
                            {NORTE: P, PRIVADO: Q}, {NORTE: 'Norte', PRIVADO: 'Privado'})
PII = 'josé.prueba@example.test +34 612 345 678 12345678Z X1234567L B12345678 ES91 2100 0418 4502 0005 1332'
SECRET = 'synthetic-clickup-credential-not-a-real-token'


class ArchiveHTTP:
    source = True
    token = SECRET

    def __init__(self):
        self.requests = []
        self.spaces = [dict(id='11', name='Grupo Norte'), dict(id='12', name='Privado'),
                       dict(id='13', name='Producción Audiovisual'), dict(id='14', name='Sin correspondencia')]
        self.folders = {'13': [dict(id='31', name='Grup Norte'), dict(id='32', name='Privado')]}
        self.lists = [dict(id='21', name='Campañas', space_id='11'), dict(id='22', name='Privadas', space_id='12'),
                      dict(id='23', name='Vídeo Norte', space_id='13', folder={'id': '31', 'name': 'Grup Norte'}),
                      dict(id='24', name='Vídeo Privado', space_id='13', folder={'id': '32', 'name': 'Privado'}),
                      dict(id='25', name='Sin destino', space_id='14')]
        self.tasks = {tid: dict(id=tid, name='Campaña ' + PII, space={'id': sid}, list={'id': lid},
            status={'status': 'open'}, assignees=[{'id': 99, 'username': 'Visible Person', 'email': 'private@example.test',
                'profilePicture': 'https://private.invalid/avatar'}], creator={'id': 99, 'username': 'Visible Creator', 'email': 'private@example.test'},
            description=PII + ' ' + SECRET, markdown_description='**' + PII + '**',
            custom_fields=[{'id': 'cf1', 'name': 'Contacto', 'type': 'text', 'value': PII},
                           {'id': 'cf2', 'name': 'Teléfono', 'type': 'number', 'value': 612345678},
                           {'id': 'cf3', 'name': 'Personas', 'type': 'users', 'value': [{'id': 99, 'username': 'Visible Person', 'email': 'private@example.test'}]}],
            attachments=[{'id': 'att1', 'title': PII + '.pdf', 'url': 'https://signed.invalid/?token=' + SECRET}],
            due_date='1792540800000', date_created='1792454400000', date_updated='1792540800000', subtasks=[])
            for tid, sid, lid in [('public', '11', '21'), ('private', '12', '22'), ('video', '13', '23'),
                                  ('videoPrivate', '13', '24'), ('unmapped', '14', '25')]}
        self.tasks['public']['subtasks'] = [{'id': 'video'}, {'id': 'private'}]
        self.force_rows = None

    def get(self, path, **query):
        self.requests.append((path, copy.deepcopy(query)))
        return copy.deepcopy(self.respond(path, query))

    def respond(self, path, query):
        if path == '/team':
            return {'teams': [{'id': '1', 'members': [{'user': {'id': 99, 'username': 'Visible Person', 'email': 'private@example.test'}}]}]}
        if path == '/team/1/space':
            return {'spaces': self.spaces if query['archived'] == 'false' else []}
        for space in self.spaces:
            sid = space['id']
            if path == f'/space/{sid}':
                return space
            if path == f'/space/{sid}/folder':
                return {'folders': self.folders.get(sid, []) if query['archived'] == 'false' else []}
            if path == f'/space/{sid}/list':
                return {'lists': [row for row in self.lists if row['space_id'] == sid and not row.get('folder')]
                        if query['archived'] == 'false' else []}
        if path.startswith('/folder/'):
            fid = path.split('/')[2]
            return {'lists': [row for row in self.lists if row.get('folder', {}).get('id') == fid]
                    if query['archived'] == 'false' else []}
        if path.startswith('/list/'):
            return next(row for row in self.lists if row['id'] == path.split('/')[2])
        if path == '/team/1/task':
            rows = self.force_rows if self.force_rows is not None else [task for task in self.tasks.values()
                if task['list']['id'] in query['list_ids[]']]
            if query.get('statuses[]'):
                rows = [task for task in rows if task['status']['status'] in query['statuses[]']]
            return {'tasks': rows if query['page'] == 0 else [], 'last_page': query['page'] != 0}
        if path.endswith('/comment'):
            if query.get('start'):
                return {'comments': []}
            return {'comments': [{'id': '909876543', 'date': '1792540800000', 'comment_text': PII + ' ' + SECRET,
                'user': {'id': 99, 'username': 'Visible Person', 'email': 'private@example.test'},
                'attachments': [{'id': 'att1', 'title': PII, 'url': 'https://signed.invalid/' + SECRET}], 'reply_count': 0}]}
        if path.startswith('/task/'):
            return self.tasks[path.split('/')[2]]
        raise AssertionError((path, query))


@pytest.fixture(autouse=True)
def native_transport(simulated_plane):
    return plane.transport


@pytest.fixture
def archive(fake, monkeypatch, native_transport):
    source = ClickUp(ArchiveHTTP())
    monkeypatch.setattr(clickup, 'source', lambda **kw: source)
    monkeypatch.setattr(plane, 'take_limit', lambda *a, **kw: True)
    monkeypatch.setattr(fake.bridge, 'current_call', lambda: fake.call)
    with Session(_engine) as session:
        session.add(User(id='person-b'))
        session.add(AgentConnection(id='connection-b', user_id='person-b', client_id='client', client_name='Synthetic',
            plane_token_id='synthetic-b', plane_token_encrypted=encrypt('plane_api_synthetic_b')))
        session.commit()
    control = {'admin': False, 'deny_all': False, 'native_requests': [], 'revoked': False}

    def respond(request):
        if request.url.path.startswith(('/auth/mcp/', '/api/v1/users/me/')):
            return native_transport.handler(request)
        assert request.method == 'GET'
        assert 'authorization' not in request.headers
        control['native_requests'].append(request)
        if control['revoked']:
            return httpx.Response(401, json={'error': 'revoked'})
        person_b = request.headers['x-api-key'] == 'plane_api_synthetic_b'
        root = '/api/v1/workspaces/demo/'
        if request.url.path == root + 'members/resolve/':
            return httpx.Response(200, json=[{'id': 'person-a', 'role': 20 if control['admin'] else 15}, {'id': 'person-b', 'role': 15}])
        if request.url.path == root + 'projects/':
            return httpx.Response(200, json=[{'id': P, 'name': 'Norte'}, {'id': Q, 'name': 'Privado'}])
        pid = request.url.path.split('/projects/')[1].split('/')[0]
        if control['deny_all'] or (not control['admin'] and (pid == P if person_b else pid == Q)):
            return httpx.Response(403, json={'error': 'private content must never appear'})
        if request.url.path.endswith('/work-items/'):
            tid = request.url.params.get('external_id')
            if tid == 'public':
                return httpx.Response(200, json={'id': '33333333-3333-4333-8333-333333333333',
                    'external_source': 'clickup', 'external_id': tid})
            return httpx.Response(404, json={})
        return httpx.Response(200, json={'id': pid})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    clickup_read.register(fake.registry, fake.bridge)
    guard = PlaneMCP.authorize_listing

    async def listing(self, call, name):
        person, photo, scope = await guard(self, call, name)
        return person, photo and PHOTO, scope

    async def registry(self):
        return REGISTRY
    monkeypatch.setattr(PlaneMCP, 'authorize_listing', listing)
    monkeypatch.setattr(PlaneMCP, 'registry_for_listing', registry)
    # What the guard leaves for the tools that these tests call directly.
    scoped = clickup_filter.set(partial(oiksys_listings.clickup_projects, PHOTO, REGISTRY, set()))
    yield source, control
    clickup_filter.reset(scoped)


def read(fake, name='list_clickup_tasks', **kwargs):
    args = {'workspace_slug': 'demo'}
    if name in ('list_clickup_tasks', 'list_clickup_hierarchy'):
        args['team_id'] = '1'
    return invoke(fake, name, **args, **kwargs)


def test_two_people_see_only_current_readable_client_projects(fake, archive):
    source, control = archive
    first = read(fake)
    assert {t['id'] for t in first['results']} == {'public', 'video'}
    assert first['next_page'] == 1
    imported = next(t for t in first['results'] if t['id'] == 'public')
    assert imported['plane_piece']['external_source'] == 'clickup'
    assert imported['plane_piece']['project_id'] == P
    assert imported['url'] == 'https://app.clickup.com/t/public'
    fake.call = AgentCall('person-b', 0, 'connection-b', 'client')
    second = read(fake)
    assert {t['id'] for t in second['results']} == {'private', 'videoPrivate'}
    fake.call = AgentCall('person-a', 0, 'connection', 'client')
    control['admin'] = True
    assert {t['id'] for t in read(fake)['results']} == set(source.http.tasks) - {'unmapped'}


def test_without_the_guard_nothing_is_read(fake, archive):
    source, _ = archive
    clickup_filter.set(None)
    with pytest.raises(ToolError, match='clickup_access_denied'):
        read(fake)
    assert not source.http.requests


def test_hierarchy_pagination_has_parent_ids_and_hides_other_client_folders(fake, archive):
    all_rows = []
    page = 0
    while page is not None:
        value = read(fake, 'list_clickup_hierarchy', page=page, limit=2)
        all_rows.extend(value['results'])
        page = value['next_page']
    assert {r['id'] for r in all_rows} == {'11', '21', '13', '31', '23'}
    assert next(r for r in all_rows if r['id'] == '23')['folder_id'] == '31'
    assert all(r['url'].startswith('https://app.clickup.com/') for r in all_rows)
    assert 'Privado' not in str(all_rows)


def test_native_filters_name_resolution_iso_bounds_and_pagination(fake, archive):
    source, _ = archive
    value = read(fake, list_ids=['23'], folder_ids=['31'], space_ids=['13'], statuses=['open'],
        assignees=['Visible Person', '99'], due_from='2026-10-20', due_to='2026-10-21T23:59:59+02:00',
        created_from='2026-10-01T00:00:00Z', created_to='2026-10-31', updated_from='2026-10-01',
        updated_to='2026-10-31', include_closed=True, subtasks=True)
    assert [row['id'] for row in value['results']] == ['video']
    query = next(q for path, q in source.http.requests if path == '/team/1/task')
    assert query['list_ids[]'] == ['23'] and query['project_ids[]'] == ['31'] and query['space_ids[]'] == ['13']
    assert query['assignees[]'] == ['99', '99'] and query['statuses[]'] == ['open']
    assert query['include_closed'] == query['subtasks'] == 'true'
    assert query['due_date_gt'] == int(datetime(2026, 10, 20, tzinfo=timezone.utc).timestamp() * 1000)
    assert all(key in query for key in ('due_date_lt', 'date_created_gt', 'date_created_lt', 'date_updated_gt', 'date_updated_lt'))
    assert read(fake, page=1)['next_page'] is None
    assert read(fake, statuses=['closed'])['results'] == []


@pytest.mark.parametrize('selection', [{'space_ids': ['12']}, {'folder_ids': ['32']}, {'list_ids': ['22']}])
def test_explicit_inaccessible_scope_is_denied_before_task_listing(fake, archive, selection):
    source, _ = archive
    with pytest.raises(ToolError, match='clickup_access_denied'):
        read(fake, **selection)
    assert not any(path.endswith('/task') for path, _ in source.http.requests)


def assert_masked(value):
    text = json.dumps(value, ensure_ascii=False)
    for private in ('josé.prueba', 'example.test', '612', '345 678', '12345678', '1234567', 'B12345678', '2100 0418', SECRET, 'signed.invalid', 'profilePicture'):
        assert private not in text, (private, text)


def test_detail_masks_all_free_text_fields_attachments_and_people(fake, archive):
    value = read(fake, 'get_clickup_task', task='https://app.clickup.com/t/public', detail=True)
    assert_masked(value)
    assert value['assignees'] == [{'name': 'Visible Person'}]
    assert [t['id'] for t in value['subtasks']] == ['video']
    assert value['custom_fields'][2]['value'] == [{'name': 'Visible Person'}]
    assert value['due_date'] == '2026-10-21T00:00:00Z'
    assert len(value['description']) > 0
    assert 'description' not in read(fake, 'get_clickup_task', task='public')
    assert_masked(read(fake, detail=True))


def test_comment_page_masks_pii_and_preserves_opaque_cursor_and_names(fake, archive):
    value = read(fake, 'list_clickup_task_comments', task='public', detail=True)
    assert_masked(value)
    assert value['results'][0]['user'] == {'name': 'Visible Person'}
    assert value['next_start_id'] == value['results'][0]['id'] == '909876543'
    assert value['plane_piece'] is not None
    end = read(fake, 'list_clickup_task_comments', task='public', start=value['next_start'], start_id=value['next_start_id'])
    assert end['results'] == [] and end['next_start'] is None
    with pytest.raises(ToolError, match='clickup_comment_cursor_required'):
        read(fake, 'list_clickup_task_comments', task='public', start_id='x')


@pytest.mark.parametrize('name', ['get_clickup_task', 'list_clickup_task_comments'])
def test_direct_private_task_or_comments_are_denied_without_comment_read(fake, archive, name):
    source, _ = archive
    with pytest.raises(ToolError, match='clickup_access_denied'):
        read(fake, name, task='private', detail=True)
    assert not any(path.endswith('/comment') for path, _ in source.http.requests)


def test_consent_and_native_revocation_rechecked_on_each_call(fake, archive):
    source, control = archive
    read(fake)
    control['deny_all'] = True
    assert read(fake)['results'] == []
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, 'person-a')
        policy.levels = json.dumps({'work': 'none'})
        session.add(policy)
        session.commit()
    before = len(source.http.requests)
    with pytest.raises(ToolError, match='does not allow'):
        read(fake)
    assert len(source.http.requests) == before


def test_buggy_native_filter_cannot_disclose_a_private_task(fake, archive):
    source, _ = archive
    source.http.force_rows = list(source.http.tasks.values())
    assert {t['id'] for t in read(fake)['results']} == {'public', 'video'}


def test_large_native_page_is_sliced_with_resume_without_losing_rows(fake, archive):
    source, control = archive
    source.http.force_rows = [{**source.http.tasks['public'], 'id': f'campaign{i}'} for i in range(100)]
    results, page, offset = [], 0, 0
    while page == 0:
        before = len(control['native_requests'])
        value = read(fake, page=page, offset=offset)
        assert len(control['native_requests']) - before < 60
        results.extend(row['id'] for row in value['results'])
        page, offset = value['next_page'], value['next_offset']
    assert results == [f'campaign{i}' for i in range(100)]
    assert page == 1 and offset == 0
    assert read(fake, page=page, offset=offset)['next_page'] is None


def test_real_mcp_calls_validate_arguments_serialize_masked_results_and_consent(client, fake, archive):
    from test_oauth import _tokens, _register, _call, _rpc
    access = _tokens(client, _register(client), 'person-a')['access_token']
    for name, arguments in (
        ('list_clickup_hierarchy', {'team_id': '1'}),
        ('list_clickup_tasks', {'team_id': '1', 'assignees': ['Visible Person'], 'detail': True}),
        ('get_clickup_task', {'task': 'public', 'detail': True}),
        ('list_clickup_task_comments', {'task': 'public', 'detail': True}),
    ):
        value = _call(client, access, name, {'workspace_slug': 'demo', **arguments})
        assert_masked(value)
    source, _ = archive
    before = len(source.http.requests)
    bad = _rpc(client, access, 'tools/call', {'name': 'list_clickup_tasks',
        'arguments': {'workspace_slug': 'demo', 'team_id': '../evil'}}).json()['result']
    assert bad['isError'] and len(source.http.requests) == before
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, 'person-a')
        policy.levels = json.dumps({'work': 'none'})
        session.add(policy)
        session.commit()
    denied = _rpc(client, access, 'tools/call', {'name': 'get_clickup_task',
        'arguments': {'workspace_slug': 'demo', 'task': 'public'}}).json()['result']
    assert denied['isError'] and len(source.http.requests) == before


@pytest.mark.parametrize('value', ['2026-10-21T14:00:00', 'nonsense-date', '2026-99-99'])
def test_bad_dates_do_not_reach_task_endpoint(fake, archive, value):
    source, _ = archive
    with pytest.raises(ToolError, match='invalid_iso_date'):
        read(fake, due_from=value)
    assert not any(path == '/team/1/task' for path, _ in source.http.requests)


def test_reverse_date_range_and_ambiguous_person_fail_safely(fake, archive):
    with pytest.raises(ToolError, match='invalid_date_range'):
        read(fake, due_from='2026-10-22', due_to='2026-10-21')
    with pytest.raises(ToolError, match='clickup_assignee_ambiguous_or_missing'):
        read(fake, assignees=['unknown ' + PII])


def test_read_annotations(fake, archive):
    for name in ('list_clickup_hierarchy', 'list_clickup_tasks', 'get_clickup_task', 'list_clickup_task_comments'):
        assert fake.registry.metadata[name]['annotations'].read_only_hint is True


class Response(io.BytesIO):
    def __init__(self, payload=b'{}', status=200, headers=None):
        super().__init__(payload)
        self.code, self.headers = status, headers or {}


def test_shared_transport_cache_429_backoff_safe_errors_and_get_only():
    requests, waits = [], []
    clock = [0.0]
    def sleep(delay):
        waits.append(delay)
        clock[0] += delay
    class Opener:
        def open(self, request, timeout):
            requests.append(request)
            assert request.method == 'GET'
            assert request.headers['Authorization'] == SECRET
            if len(requests) == 1:
                return Response(SECRET.encode(), 429, {'Retry-After': '2'})
            return Response(b'{"tasks": []}')
    http = CachedSourceHTTP(SECRET, opener=Opener(), sleep=sleep, now=lambda: clock[0])
    first = http.get('/team/1/task', page=0)
    first['tasks'].append('caller mutation')
    assert http.get('/team/1/task', page=0) == {'tasks': []}
    assert len(requests) == 2 and 2.0 in waits
    assert http.interval == 0.65
    http.get('/team/1/task', page=1)
    assert len(requests) == 3
    clock[0] += 31
    http.get('/team/1/task', page=0)
    assert len(requests) == 4
    with pytest.raises(ImportFailure, match='clickup_read_only'):
        http.request('POST', '/task/public', {})
    class Broken:
        def open(self, request, timeout):
            raise OSError(SECRET)
    with pytest.raises(ImportFailure) as error:
        CachedSourceHTTP(SECRET, opener=Broken()).get('/team')
    assert SECRET not in str(error.value)


def test_concurrent_cache_misses_share_one_request_and_budget():
    count = []
    class Opener:
        def open(self, request, timeout):
            count.append(request)
            return Response(b'{"id": "ok"}')
    http = CachedSourceHTTP(SECRET, opener=Opener())
    with ThreadPoolExecutor(max_workers=5) as pool:
        assert list(pool.map(lambda _: http.get('/space/11'), range(5))) == [{'id': 'ok'}] * 5
    assert len(count) == 1


def test_fresh_import_snapshot_bypasses_cache_but_shares_throttle():
    count, waits = [], []
    class Opener:
        def open(self, request, timeout):
            count.append(request)
            return Response(json.dumps({'version': len(count)}).encode())
    shared = CachedSourceHTTP(SECRET, opener=Opener(), now=lambda: 1, sleep=waits.append)
    assert shared.get('/task/public')['version'] == 1
    assert shared.get('/task/public')['version'] == 1
    assert FreshSourceHTTP(shared).get('/task/public')['version'] == 2
    assert shared.get('/task/public')['version'] == 2
    assert 0.65 in waits


def test_rate_limit_exhaustion_never_echoes_response_or_credential():
    class Opener:
        def open(self, request, timeout):
            return Response(SECRET.encode(), 429)
    with pytest.raises(ImportFailure) as result:
        CachedSourceHTTP(SECRET, opener=Opener(), sleep=lambda _: None).get('/team')
    assert result.value.code == 'rate_limit' and result.value.status == 429
    assert SECRET not in str(result.value)


def test_vendor_mask_rules_match_existing_plane_jev():
    # This portable constant is also used by Plane's existing minimizer. No Django required.
    import ast
    from pathlib import Path
    path = Path(__file__).resolve().parents[3] / 'plane/overlay-api/adds/apps/api/plane/utils/plane_jev.py'
    if not path.exists():
        pytest.skip('overlay source is only available in repository-wide validation')
    tree = ast.parse(path.read_text())
    assignment = next(node for node in tree.body if isinstance(node, ast.Assign)
                      and any(isinstance(t, ast.Name) and t.id == 'MASKS' for t in node.targets))
    import re
    namespace = {'re': re}
    exec(compile(ast.Module(body=[assignment], type_ignores=[]), str(path), 'exec'), namespace)
    assert [(p.pattern, p.flags, token) for p, token in MASKS] == [(p.pattern, p.flags, token) for p, token in namespace['MASKS']]


def test_encoded_pii_typed_fields_and_no_display_id_in_people():
    value = sanitize({'description': 'jos%C3%A9%40example.test &#54;12 345 678 b12345678',
        'custom_fields': [{'name': 'IBAN', 'value': 123456789}, {'type': 'phone', 'value': 123}],
        'creator': {'id': 99, 'username': 'Visible', 'email': 'secret@example.test'}}, detail=True)
    assert '@' not in value['description'] and '612' not in value['description'] and 'b12345678' not in value['description']
    assert value['creator'] == {'name': 'Visible'}
    assert all(field['value'] == '[enmascarado]' for field in value['custom_fields'])


def test_lowercase_iban_and_international_phone_with_parentheses():
    text = sanitize('es91 2100 0418 4502 0005 1332 +1 (202) 555-0198', detail=True)
    assert text == '[IBAN] [teléfono]'
