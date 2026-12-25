import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import CallToolResult, TextContent
from sqlmodel import Session, select

from plane_mcp import oiksys_listings as listings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import ToolAudit
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import PermissionClient, PermissionSnapshot, RegistrySnapshot

pytestmark = pytest.mark.oiksys_guard
P1 = '11111111-1111-4111-8111-111111111111'
P2 = '22222222-2222-4222-8222-222222222222'
P3 = '33333333-3333-4333-8333-333333333333'
ORPHAN = '44444444-4444-4444-8444-444444444444'
PERSON = '55555555-5555-4555-8555-555555555555'
GEN = '66666666-6666-4666-8666-666666666666'
A, B, EMPTY, MISSING = ('cl_' + c * 26 for c in '1234')
CALL = AgentCall(P1, 1, 'connection', 'client')
PHOTO = PermissionSnapshot('"photo"', {'mcp': {'leer': '*'}, 'plane': {'leer': [A]}, 'anuncios': {'leer': [A]}})


def run(value):
    return asyncio.run(value)


def registry(clients=None, revision=7, status=200):
    data = {'schema_version': 'oiksys.client-registry.v1', 'revision': revision, 'clients': clients if clients is not None else [
        {'id': A, 'plane_history': [P1], 'plane': {'project_id': P2}},
        {'id': B, 'plane_history': [P3], 'plane': None}, {'id': EMPTY, 'plane_history': [], 'plane': None}]}
    async def read():
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(lambda _: httpx.Response(status, json=data))) as http:
            return await PermissionClient(http).registry()
    return run(read())


def test_registry_matches_client_allowlist():
    index = registry()
    for scope in ('*', [MISSING], [P1, MISSING], []):
        assert not index.allows(scope, MISSING)
    for asked in ('cl_mal', '', None, 42, 'no-uuid'):
        assert not index.allows('*', asked)
    for asked in (A, B, EMPTY, P1, P3, ORPHAN):
        assert index.allows('*', asked)
    for scope, asked in (([A], A), ([A], P2), ([P2], A), ([P1], A), ([P1], P2), ([P2.upper()], P1)):
        assert index.allows(scope, asked)
    for scope in ([A], [P1], [P2]):
        for asked in (B, P3):
            assert not index.allows(scope, asked)
    assert not index.allows([P1, P3], EMPTY)
    assert index.allows([EMPTY], EMPTY)
    assert index.allows([ORPHAN], ORPHAN)
    assert not index.allows([ORPHAN], A)
    assert not index.allows([A], ORPHAN)
    for scope in ([], None, 'todo', [MISSING]):
        assert not index.allows(scope, A)


def test_invalid_or_unavailable_registry_denies():
    assert registry(status=503) is None
    assert registry([{'id': A, 'plane_history': ['invalid'], 'plane': None}]) is None
    assert registry([{'id': A, 'plane_history': [], 'plane': None}] * 2) is None


class Native:
    def __init__(self, pages):
        self.pages, self.calls = pages, []
    async def _call_authorized(self, name, args):
        self.calls.append(args)
        page = self.pages[args.get('cursor')]
        if isinstance(page, Exception):
            raise page
        return CallToolResult(content=[TextContent(type='text', text='native secret')], structured_content=page)


def page(rows, next_cursor=None):
    return {'results': rows, 'next_cursor': next_cursor, 'total_count': 999}


def row(project, name):
    return {'id': project, 'name': name, 'mode': 'ads', 'other_project': {'id': P3, 'name': 'secret'}}


@pytest.mark.parametrize('name', ['list_projects', 'list_analysis_clients'])
def test_wildcard_respects_intersection(name):
    server = Native({None: page([row(P1, 'visible'), row(P3, 'hidden-item'), row(ORPHAN, 'orphan')])})
    args = {'workspace_slug': 'demo', 'detail': True}
    visible = run(listings.catalog(server, name, args, CALL, PHOTO, frozenset([A]), registry(), set()))
    assert visible.structured_content == {'results': [{'id': P1, 'name': 'visible', 'mode': 'ads'}], 'next_cursor': None}
    text = json.dumps(visible.model_dump())
    assert all(secret not in text for secret in ('hidden-item', P3, 'secret', '999', ORPHAN))
    all_rows = run(listings.catalog(server, name, args, CALL, PHOTO, '*', registry(), set()))
    assert [r['id'] for r in all_rows.structured_content['results']] == [P1, P3, ORPHAN]


def test_pagination_hides_excluded_rows_and_expires_on_snapshot_changes():
    server = Native({None: page([row(P1, 'first'), row(P3, 'hidden-item')], 'native-secret'),
                     'native-secret': page([row(P2, 'second'), row(P3, 'hidden-item')])})
    args = {'workspace_slug': 'demo', 'limit': 1}
    first = run(listings.catalog(server, 'list_projects', args, CALL, PHOTO, frozenset([A]), registry(), set()))
    token = first.structured_content['next_cursor']
    assert token and 'native-secret' not in json.dumps(first.model_dump())
    second = run(listings.catalog(server, 'list_projects', {**args, 'cursor': token}, CALL, PHOTO, frozenset([A]), registry(), set()))
    assert [r['id'] for r in second.structured_content['results']] == [P2]
    assert second.structured_content['next_cursor'] is None
    for photo, reg in ((PermissionSnapshot('"other"', {}), registry()), (PHOTO, registry(revision=8))):
        with pytest.raises(ToolError, match='Invalid or expired'):
            run(listings.catalog(server, 'list_projects', {**args, 'cursor': token}, CALL, photo, frozenset([A]), reg, set()))
    hidden = Native({None: page([row(P1, 'first')], 'hidden'), 'hidden': page([row(P3, 'hidden-item')])})
    output = run(listings.catalog(hidden, 'list_projects', args, CALL, PHOTO, frozenset([A]), registry(), set()))
    assert output.structured_content['next_cursor'] is None


def test_native_failure_hides_all_projects():
    server = Native({None: RuntimeError('secret ' + P3)})
    with pytest.raises(ToolError) as err:
        run(listings.catalog(server, 'list_projects', {'workspace_slug': 'demo'}, CALL, PHOTO, '*', registry(), set()))
    assert P3 not in str(err.value) and 'secret' not in str(err.value)


def test_whoami_returns_only_the_person():
    server = Native({None: {'id': P1, 'display_name': 'me', 'workspaces': [{'id': P3, 'name': 'hidden-item'}]}})
    result = run(listings.personal(server, {}, CALL))
    assert result.structured_content == {'id': P1, 'display_name': 'me'}
    assert P3 not in json.dumps(result.model_dump())


def test_whoami_requires_no_client_or_registry(monkeypatch):
    async def scenario():
        requests = []
        def respond(request):
            requests.append(request.url.path)
            return httpx.Response(200, headers={'etag': '"photo"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'team', 'permisos': {'mcp': {'leer': '*'}}})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            native = Native({None: {'id': P1, 'display_name': 'me', 'workspaces': [{'id': P3}]}})
            monkeypatch.setattr(bridge.server, '_call_authorized', native._call_authorized)
            result = await bridge.server.call_tool('whoami', {})
            assert result.structured_content == {'id': P1, 'display_name': 'me'}
            assert requests == ['/internal/permisos/v1/personas/' + PERSON]
            with Session(_engine) as session:
                audit = session.exec(select(ToolAudit)).one()
                assert (audit.result, audit.permission_etag, audit.registry_revision) == ('ok', '"photo"', None)
    run(scenario())


def test_ambiguous_link_denies_even_with_wildcard_and_is_audited():
    reg = registry([{'id': A, 'plane_history': [P1], 'plane': None}, {'id': B, 'plane_history': [P1, P2], 'plane': None}])
    assert not reg.allows('*', P1)
    server = Native({None: page([row(P1, 'ambiguous'), row(P2, 'allowed')])})
    denied = set()
    result = run(listings.catalog(server, 'list_projects', {'workspace_slug': 'demo'}, CALL, PHOTO, '*', reg, denied))
    assert [r['id'] for r in result.structured_content['results']] == [P2]
    assert denied == {P1} and P1 not in json.dumps(result.model_dump())


@pytest.mark.parametrize('failure', ['503', 'guest', 'registry'])
def test_guard_fails_closed_and_audits(failure, monkeypatch):
    async def scenario():
        requests, executed = [], []
        def respond(request):
            requests.append(request.url.path)
            if request.url.path.endswith('/clients'):
                return httpx.Response(503)
            if failure == '503':
                return httpx.Response(503)
            return httpx.Response(200, headers={'etag': '"photo"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'guest' if failure == 'guest' else 'team',
                'permisos': {'mcp': {'leer': '*'}, 'plane': {'leer': '*'}}})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            async def execute(*args): executed.append(args)
            monkeypatch.setattr(bridge.server, '_call_authorized', execute)
            with pytest.raises(ToolError, match='Permission denied'):
                await bridge.server.call_tool('list_projects', {'workspace_slug': 'demo'})
            assert not executed and requests.count('/internal/permisos/v1/personas/' + PERSON) == 1
            with Session(_engine) as session:
                audit = session.exec(select(ToolAudit)).one()
                assert audit.result == 'denied' and audit.person_id == PERSON
                if failure == 'registry':
                    assert audit.permission_etag == '"photo"' and audit.registry_denied == 'unavailable'
    run(scenario())


def test_guard_audits_snapshot_revision_and_ambiguity(monkeypatch):
    async def scenario():
        requests = []
        def respond(request):
            requests.append(request.url.path)
            if request.url.path.endswith('/clients'):
                return httpx.Response(200, json={'schema_version': 'oiksys.client-registry.v1', 'revision': 7,
                    'clients': [{'id': A, 'plane_history': [P1], 'plane': None}, {'id': B, 'plane_history': [P1], 'plane': None}]})
            return httpx.Response(200, headers={'etag': '"photo"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'team', 'permisos': {'mcp': {'leer': '*'}, 'plane': {'leer': '*'}}})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            native = Native({None: page([row(P1, 'ambiguous'), row(P2, 'visible')])})
            monkeypatch.setattr(bridge.server, '_call_authorized', native._call_authorized)
            result = await bridge.server.call_tool('list_projects', {'workspace_slug': 'demo'})
            assert [r['id'] for r in result.structured_content['results']] == [P2]
            assert requests == ['/internal/permisos/v1/personas/' + PERSON, '/internal/client-registry/v1/clients']
            with Session(_engine) as session:
                audit = session.exec(select(ToolAudit)).one()
                assert (audit.result, audit.permission_etag, audit.registry_revision) == ('ok', '"photo"', 7)
                assert json.loads(audit.registry_denied) == {'ambiguous_projects': [P1]}
    run(scenario())


def test_my_day_filters_each_section_and_removes_totals_and_cursors():
    def section(p):
        return {'total': 999, 'has_more': True, 'next_cursor': 'secret', 'items': [
            {'project': {'id': p}, 'name': 'visible'}, {'project': {'id': P3}, 'name': 'hidden-item'}]}
    data = {name: section(P1) for name in ('today', 'reception', 'paid_alerts', 'offer_alerts')}
    output = run(listings.multi(Native({None: data}), 'mi_dia', {'workspace_slug': 'demo'}, CALL, PHOTO, registry(), set()))
    for name in data:
        assert output.structured_content[name] == {'items': [{'project': {'id': P1}, 'name': 'visible'}]}
    assert all(hidden not in json.dumps(output.model_dump()) for hidden in (P3, 'hidden-item', '999', 'secret'))


def test_search_and_identifier_lookup_hide_other_projects():
    data = {'results': [{'id': P2, 'project_id': P1, 'name': 'visible'},
                        {'id': ORPHAN, 'project_id': P3, 'name': 'hidden-item'}], 'total_count': 2}
    response = run(listings.multi(Native({None: data}), 'search_work_items',
        {'workspace_slug': 'demo', 'query': 'x'}, CALL, PHOTO, registry(), set()))
    assert len(response.structured_content['results']) == 1
    assert P3 not in json.dumps(response.model_dump()) and 'hidden-item' not in json.dumps(response.model_dump())
    with pytest.raises(ToolError, match='Permission denied'):
        run(listings.multi(Native({None: {'id': ORPHAN, 'project_id': P3, 'name': 'hidden-item'}}),
            'get_work_item_by_identifier', {'workspace_slug': 'demo', 'identifier': 'XYZ-1'}, CALL, PHOTO, registry(), set()))


def test_actions_filter_by_project_and_deny_missing_attribution():
    from plane_mcp.models import AgentAction
    from plane_mcp.action_scope import current_projects
    with Session(_engine) as session:
        for ident, projects in [('a', [P1]), ('b', [P3]), ('c', None), ('d', [P1, P3])]:
            session.add(AgentAction(id=ident, user_id=P1, connection_id='connection', client_name='sintetico',
                tool='create_page', area='work', summary=ident, projects=json.dumps(projects) if projects else None))
        session.commit()
    native = Native({None: {'changes': [{'id': x, 'summary': x} for x in 'abcd'], 'next_cursor': None}})
    value = run(listings.multi(native, 'list_my_changes', {}, CALL, PHOTO, registry(), set()))
    assert [row['id'] for row in value.structured_content['changes']] == ['a']
    # New actions keep the scope even if they have no undo data.
    token = current_projects.set([P1])
    try:
        with Session(_engine) as session:
            action = AgentAction(user_id=P1, connection_id='connection', client_name='sintetico',
                tool='add_comment', area='work', summary='x')
            session.add(action); session.commit(); session.refresh(action)
            assert json.loads(action.projects) == [P1]
    finally:
        current_projects.reset(token)


def test_relations_show_only_permitted_projects_without_totals():
    groups = {'blocking': [{'issue_id': ORPHAN, 'project_id': P1}, {'issue_id': P2, 'project_id': P3}]}
    native = Native({None: {'results': groups, 'total_count': 2, 'next_cursor': None}})
    output = run(listings.multi(native, 'list_relations', {'workspace_slug': 'demo', 'project_id': P1,
        'work_item_id': P2}, CALL, PHOTO, registry(), set()))
    assert output.structured_content['results']['blocking'] == [groups['blocking'][0]]
    assert P3 not in json.dumps(output.model_dump()) and 'total_count' not in json.dumps(output.model_dump())


def test_relation_resolves_projects_with_personal_key_and_requires_both(monkeypatch):
    async def scenario():
        class Permissions:
            async def snapshot(self, person):
                return PermissionSnapshot('"photo"', {'mcp': {'editar': '*'},
                    'plane': {'leer': frozenset([P1, P2]), 'editar': frozenset([P1, P2])}})
        bridge = PlaneMCP(); bridge._permissions = Permissions()
        reg = RegistrySnapshot(7, frozenset(), {}, frozenset())
        async def read_registry(): return reg
        monkeypatch.setattr(bridge, 'registry_for_listing', read_registry)
        calls = []
        async def api(path, params=None, **kwargs):
            calls.append(path)
            if path.endswith('/projects/'):
                return {'results': [{'id': P1}, {'id': P2}], 'next_page_results': False}
            if '/projects/' + P2 + '/' in path:
                return {'id': ORPHAN}
            from plane_mcp.plane import PlaneError
            raise PlaneError(404, 'no')
        monkeypatch.setattr(bridge, 'api', api)
        args = {'workspace_slug': 'demo', 'project_id': P1, 'work_item_ids': [ORPHAN]}
        assert await bridge.resolve_relation_projects(Person(PERSON, GEN), 'add_relation', args) == [P1, P2]
        class Denied:
            async def snapshot(self, person):
                return PermissionSnapshot('"photo"', {'mcp': {'editar': '*'},
                    'plane': {'leer': frozenset([P1, P2]), 'editar': frozenset([P1])}})
        bridge._permissions = Denied(); calls.clear()
        assert await bridge.resolve_relation_projects(Person(PERSON, GEN), 'add_relation', args) is None
        assert not any('/projects/' + P2 + '/' in path for path in calls)
    run(scenario())


def test_favorites_filter_by_project_id_and_hide_pagination():
    native = Native({None: page([{'id': ORPHAN, 'project_id': P1, 'name': 'visible'},
                                 {'id': P2, 'project_id': P3, 'name': 'hidden-item'}])})
    output = run(listings.catalog(native, 'list_project_favorites', {'workspace_slug': 'demo'}, CALL,
                                  PHOTO, frozenset([A]), registry(), set()))
    assert output.structured_content['results'] == [{'id': ORPHAN, 'project_id': P1, 'name': 'visible'}]
    assert P3 not in json.dumps(output.model_dump()) and 'hidden-item' not in json.dumps(output.model_dump())


def clickup_clients(photo, *, links={}, visible=(P1, P2, P3), **registered):
    """The projects of a ClickUp space called «Grupo Norte» for the registry of these tests, with these names."""
    clients = [{**client, 'name': registered.get(key, key)} for key, client in zip('ab', registry_clients())]
    denied = set()
    return listings.clickup_projects(photo, registry(clients), denied, links, {'id': 's1', 'name': 'Grupo Norte'}, visible), denied


def registry_clients():
    return [{'id': A, 'plane_history': [P1], 'plane': {'project_id': P2}}, {'id': B, 'plane_history': [P3], 'plane': None}]


def test_a_clickup_place_gives_the_projects_of_its_client():
    both = PermissionSnapshot('"photo"', {'plane': {'leer': frozenset([A, B])}})
    only_a = PermissionSnapshot('"photo"', {'plane': {'leer': frozenset([A])}})
    assert clickup_clients(only_a, a='NÓRTE')[0] == [P2]  # the current project, before the ones it had
    assert clickup_clients(only_a, a='Norte', visible=(P1, P3))[0] == [P1]
    assert clickup_clients(only_a, a='Norte', visible=(P3,))[0] == []
    assert clickup_clients(only_a, b='Norte')[0] == []
    assert clickup_clients(only_a, a='Norte', b='Norte')[0] == []
    assert clickup_clients(both, a='Norte', b='Norte')[0] == [P2, P3]
    assert clickup_clients(both)[0] == []  # of no known client
    assert clickup_clients(only_a, links={'s1': A})[0] == [P2]
    assert clickup_clients(only_a, a='Norte', links={'s1': B})[0] == []


def test_a_project_of_two_clients_is_denied_and_recorded():
    clients = [{'id': A, 'name': 'Norte', 'plane_history': [P1], 'plane': None},
               {'id': B, 'name': 'Sur', 'plane_history': [P1], 'plane': None}]
    photo, denied = PermissionSnapshot('"photo"', {'plane': {'leer': '*'}}), set()
    place = {'id': 's1', 'name': 'Norte'}
    assert listings.clickup_projects(photo, registry(clients), denied, {}, place, [P1]) == [] and denied == {P1}


def test_opaque_clickup_cursor_hides_empty_pages():
    class NativePages:
        async def _call_authorized(self, name, args):
            index = args.get('page', 0)
            data = {0: {'results': [{'id': 'visible'}], 'next_page': 1},
                    1: {'results': [], 'next_page': 2},
                    2: {'results': [{'id': 'another-visible'}], 'next_page': None}}[index]
            return CallToolResult(content=[], structured_content=data)
    native = NativePages()
    args = {'workspace_slug': 'demo', 'team_id': '1', 'limit': 1}
    first = run(listings.clickup(native, 'list_clickup_hierarchy', args, CALL, PHOTO, registry()))
    assert first.structured_content['results'] == [{'id': 'visible'}]
    token = first.structured_content['next_cursor']
    assert token and 'next_page' not in json.dumps(first.model_dump())
    second = run(listings.clickup(native, 'list_clickup_hierarchy', {**args, 'cursor': token}, CALL, PHOTO, registry()))
    assert second.structured_content == {'results': [{'id': 'another-visible'}], 'next_cursor': None}


def test_notifications_filter_and_exclude_out_of_scope_counts():
    visible = {'id': P2, 'title': 'visible', 'data': {'issue': {'project_id': P1}}}
    hidden = {'id': ORPHAN, 'title': 'hidden-item', 'data': {'issue': {'project_id': P3}}}
    unknown = {'id': P1, 'title': 'no project'}
    native = Native({None: page([visible, hidden, unknown])})
    result = run(listings.multi(native, 'list_notifications', {'workspace_slug': 'demo'}, CALL, PHOTO, registry(), set()))
    assert result.structured_content['results'] == [{'id': P2, 'title': 'visible'}]
    assert all(value not in json.dumps(result.model_dump()) for value in (P3, ORPHAN, 'hidden-item', 'no project', '999'))
    with pytest.raises(ToolError, match='Unable to read listing'):
        run(listings.multi(native, 'get_unread_notification_counts', {'workspace_slug': 'demo'}, CALL, PHOTO, registry(), set()))


def test_notifications_count_only_granted_projects():
    visible = {'id': P2, 'data': {'project_id': P1}}
    hidden = {'id': ORPHAN, 'data': {'project_id': P3}}
    native = Native({None: page([visible, hidden])})
    value = run(listings.multi(native, 'get_unread_notification_counts', {'workspace_slug': 'demo'}, CALL, PHOTO, registry(), set()))
    assert value.structured_content == {'total_unread_notifications_count': 1, 'mention_unread_notifications_count': 1}


@pytest.mark.parametrize('missing_as_result', [True, False])
def test_missing_and_out_of_scope_identifiers_have_the_same_response(monkeypatch, missing_as_result):
    reg = registry()
    async def scenario():
        state = {'exists': True}
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            async def snapshot(self, _): return PHOTO
            async def registry(self): return reg
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
        async def execute(name, args):
            if state['exists']:
                return CallToolResult(content=[], structured_content={'id': ORPHAN, 'project_id': P3, 'name': 'hidden-item'})
            if missing_as_result:
                return CallToolResult(content=[TextContent(type='text', text='404')], isError=True)
            raise ToolError('404 with private details')
        monkeypatch.setattr(bridge.server, '_call_authorized', execute)
        errors = []
        for exists in (True, False):
            state['exists'] = exists
            with pytest.raises(ToolError) as error:
                await bridge.server.call_tool('get_work_item_by_identifier', {'workspace_slug': 'demo', 'identifier': 'XYZ-1'})
            errors.append(str(error.value))
        assert errors == ['Unable to read listing', 'Unable to read listing']
        with Session(_engine) as session:
            audits = session.exec(select(ToolAudit).order_by(ToolAudit.created_at)).all()
            assert [row.result for row in audits] == ['denied', 'error']
    run(scenario())
