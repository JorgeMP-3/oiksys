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


@pytest.mark.parametrize('name', ['list_analysis_clients'])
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
    first = run(listings.catalog(server, 'list_analysis_clients', args, CALL, PHOTO, frozenset([A]), registry(), set()))
    token = first.structured_content['next_cursor']
    assert token and 'native-secret' not in json.dumps(first.model_dump())
    second = run(listings.catalog(server, 'list_analysis_clients', {**args, 'cursor': token}, CALL, PHOTO, frozenset([A]), registry(), set()))
    assert [r['id'] for r in second.structured_content['results']] == [P2]
    assert second.structured_content['next_cursor'] is None
    for photo, reg in ((PermissionSnapshot('"other"', {}), registry()), (PHOTO, registry(revision=8))):
        with pytest.raises(ToolError, match='Invalid or expired'):
            run(listings.catalog(server, 'list_analysis_clients', {**args, 'cursor': token}, CALL, photo, frozenset([A]), reg, set()))
    hidden = Native({None: page([row(P1, 'first')], 'hidden'), 'hidden': page([row(P3, 'hidden-item')])})
    output = run(listings.catalog(hidden, 'list_analysis_clients', args, CALL, PHOTO, frozenset([A]), registry(), set()))
    assert output.structured_content['next_cursor'] is None


def test_native_failure_hides_all_projects():
    server = Native({None: RuntimeError('secret ' + P3)})
    with pytest.raises(ToolError) as err:
        run(listings.catalog(server, 'list_analysis_clients', {'workspace_slug': 'demo'}, CALL, PHOTO, '*', registry(), set()))
    assert P3 not in str(err.value) and 'secret' not in str(err.value)


def test_whoami_returns_only_the_person():
    server = Native({None: {'user_id': PERSON, 'display_name': 'me', 'workspaces': [{'id': P3, 'name': 'hidden-item'}]}})
    result = run(listings.personal(server, {}, CALL, Person(PERSON, GEN)))
    assert result.structured_content == {'user_id': PERSON, 'display_name': 'me'}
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
            native = Native({None: {'user_id': PERSON, 'display_name': 'me', 'workspaces': [{'id': P3}]}})
            monkeypatch.setattr(bridge.server, '_call_authorized', native._call_authorized)
            result = await bridge.server.call_tool('whoami', {})
            assert result.structured_content == {'user_id': PERSON, 'display_name': 'me'}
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
    result = run(listings.catalog(server, 'list_analysis_clients', {'workspace_slug': 'demo'}, CALL, PHOTO, '*', reg, denied))
    assert [r['id'] for r in result.structured_content['results']] == [P2]
    assert denied == {P1} and P1 not in json.dumps(result.model_dump())


@pytest.mark.parametrize('failure', ['503', 'guest', 'registry'])
def test_guard_fails_closed_and_audits(failure, monkeypatch):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'anuncios_tools', 'list_analysis_clients')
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
                'permisos': {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}}})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            async def execute(*args): executed.append(args)
            monkeypatch.setattr(bridge.server, '_call_authorized', execute)
            with pytest.raises(ToolError, match='Permission denied'):
                await bridge.server.call_tool('list_analysis_clients', {'workspace_slug': 'demo'})
            assert not executed and requests.count('/internal/permisos/v1/personas/' + PERSON) == 1
            with Session(_engine) as session:
                audit = session.exec(select(ToolAudit)).one()
                assert audit.result == 'denied' and audit.person_id == PERSON
                if failure == 'registry':
                    assert audit.permission_etag == '"photo"' and audit.registry_denied == 'unavailable'
    run(scenario())


def test_guard_audits_snapshot_revision_and_ambiguity(monkeypatch):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'anuncios_tools', 'list_analysis_clients')
    async def scenario():
        requests = []
        def respond(request):
            requests.append(request.url.path)
            if request.url.path.endswith('/clients'):
                return httpx.Response(200, json={'schema_version': 'oiksys.client-registry.v1', 'revision': 7,
                    'clients': [{'id': A, 'plane_history': [P1], 'plane': None}, {'id': B, 'plane_history': [P1], 'plane': None}]})
            return httpx.Response(200, headers={'etag': '"photo"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'team', 'permisos': {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}}})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            native = Native({None: page([row(P1, 'ambiguous'), row(P2, 'visible')])})
            monkeypatch.setattr(bridge.server, '_call_authorized', native._call_authorized)
            result = await bridge.server.call_tool('list_analysis_clients', {'workspace_slug': 'demo'})
            assert [r['id'] for r in result.structured_content['results']] == [P2]
            assert requests == ['/internal/permisos/v1/personas/' + PERSON, '/internal/client-registry/v1/clients']
            with Session(_engine) as session:
                audit = session.exec(select(ToolAudit)).one()
                assert (audit.result, audit.permission_etag, audit.registry_revision) == ('ok', '"photo"', 7)
                assert json.loads(audit.registry_denied) == {'ambiguous_projects': [P1]}
    run(scenario())


def test_actions_filter_by_project_and_deny_missing_attribution():
    from plane_mcp.models import AgentAction
    from plane_mcp.action_scope import current_projects
    with Session(_engine) as session:
        for ident, projects in [('a', [P1]), ('b', [P3]), ('c', None), ('d', [P1, P3])]:
            session.add(AgentAction(id=ident, user_id=P1, connection_id='connection', client_name='sintetico',
                tool='create_analysis_comment', area='analysis', summary=ident, projects=json.dumps(projects) if projects else None))
        session.commit()
    native = Native({None: {'changes': [{'id': x, 'summary': x} for x in 'abcd'], 'next_cursor': None}})
    value = run(listings.change_list(native, {}, CALL, PHOTO, registry(), set()))
    assert [row['id'] for row in value.structured_content['changes']] == ['a']
    # New actions keep the scope even if they have no undo data.
    token = current_projects.set([P1])
    try:
        with Session(_engine) as session:
            action = AgentAction(user_id=P1, connection_id='connection', client_name='sintetico',
                tool='create_analysis_comment', area='analysis', summary='x')
            session.add(action); session.commit(); session.refresh(action)
            assert json.loads(action.projects) == [P1]
    finally:
        current_projects.reset(token)
