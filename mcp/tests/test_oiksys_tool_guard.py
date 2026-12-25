import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import AgentAction, AgentConnection, OAuthToken, ToolAudit
from plane_mcp.oiksys_identity import IdentityClient, Person
from plane_mcp.oiksys_permissions import PermissionClient, PermissionSnapshot, RegistrySnapshot
from plane_mcp.oiksys_tool_policies import POLICIES, PROJECT_SCOPED, MODULE_POLICIES, DYNAMIC_TOOLS, CAPABILITIES

pytestmark = pytest.mark.oiksys_guard


@pytest.fixture(autouse=True)
def enable_ads_and_crm(monkeypatch):
    from plane_mcp import anuncios
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'anuncios_tools', ','.join(anuncios.READS | anuncios.WRITES))
    monkeypatch.setattr(get_settings(), 'oiksys_crm_providers', '{"crm-north": {"manual_only": true}}')


PLANE = '11111111-1111-4111-8111-111111111111'
PERSON = '22222222-2222-4222-8222-222222222222'
GEN = '33333333-3333-4333-8333-333333333333'
PROJECT = '44444444-4444-4444-8444-444444444444'


def test_every_tool_has_a_policy(monkeypatch):
    from mcp.server.mcpserver import MCPServer
    from plane_mcp.tools import client_changes
    for enabled in (False, True):
        monkeypatch.setattr(client_changes, 'get_settings', lambda: SimpleNamespace(eventos_enabled=enabled))
        bridge = PlaneMCP()
        registered = {tool.name for tool in asyncio.run(MCPServer.list_tools(bridge.server))}
        assert registered <= set(POLICIES) | DYNAMIC_TOOLS
        assert registered <= CAPABILITIES.keys()
        assert not set(POLICIES) & DYNAMIC_TOOLS


def test_crm_previews_declare_side_effects_and_require_edit_access():
    from mcp.server.mcpserver import MCPServer
    tools = {tool.name: tool for tool in asyncio.run(MCPServer.list_tools(PlaneMCP().server))}
    for name, solo_lectura in {
        "preview_crm_source_mapping": False,
        "preview_crm_capture": False,
    }.items():
        assert POLICIES[name] == ("crm", "editar")
        annotations = tools[name].model_dump(by_alias=True)["annotations"]
        assert annotations["readOnlyHint"] is solo_lectura
        assert annotations["destructiveHint"] is False
        if not solo_lectura:
            assert annotations["idempotentHint"] is False


def test_tools_list_filters_by_person_and_accepts_client_scope(monkeypatch):
    async def scenario():
        class Identity:
            async def resolve(self, value): return Person(PERSON, GEN)
        class Permissions:
            scopes = {'mcp': {'leer': '*', 'editar': '*'}, 'plane': {'leer': frozenset({PROJECT})}}
            async def snapshot(self, person): return PermissionSnapshot('"synthetic"', self.scopes)
            async def registry(self): return RegistrySnapshot(1, frozenset(), {}, frozenset())
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))
        names = {tool.name for tool in await bridge.server.list_tools()}
        assert {'whoami', 'list_projects', 'get_work_item'} <= names
        assert not {'create_work_item', 'get_analysis_totals', 'undo_change'} & names
        bridge._permissions.scopes = {'mcp': {'leer': '*'}, 'plane': {'leer': '*'}}
        assert 'get_work_item' in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes = {'mcp': {'leer': '*'}, 'anuncios': {'leer': frozenset({PROJECT})},
                                       'crm': {'leer': frozenset({GEN})}}
        assert 'get_analysis_dealer_results' not in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes['crm']['leer'] = frozenset({PROJECT})
        assert 'get_analysis_dealer_results' in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes = {'mcp': {'editar': '*'}, 'plane': {'leer': '*', 'editar': '*'}}
        assert 'duplicate_work_item' not in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes['mcp']['leer'] = '*'
        assert 'duplicate_work_item' in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes['plane'] = {'leer': frozenset({PROJECT}), 'editar': frozenset({GEN})}
        assert 'add_relation' not in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes['plane']['editar'] = frozenset({PROJECT})
        assert 'add_relation' in {tool.name for tool in await bridge.server.list_tools()}
        bridge._permissions.scopes = {}
        assert await bridge.server.list_tools() == []
        bridge._permissions = None
        assert await bridge.server.list_tools() == []
    asyncio.run(scenario())


def test_tools_list_rpc_denies_missing_panel_permission(client, monkeypatch):
    from plane_mcp.main import mcp
    from test_oauth import _tokens, _register, _rpc
    class Identity:
        async def resolve(self, value): return Person(PERSON, GEN)
    class Permissions:
        async def snapshot(self, person):
            return PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}, 'plane': {'leer': frozenset({PROJECT})}})
    monkeypatch.setattr(mcp, '_identity', Identity())
    monkeypatch.setattr(mcp, '_permissions', Permissions())
    access = _tokens(client, _register(client), 'synthetic-person')['access_token']
    tools = _rpc(client, access, 'tools/list').json()['result']['tools']
    names = {tool['name'] for tool in tools}
    assert {'whoami', 'get_work_item'} <= names
    assert not {'create_work_item', 'get_analysis_totals'} & names


@pytest.mark.parametrize('name,action', [('add_relation', 'editar'), ('remove_relation', 'borrar')])
@pytest.mark.parametrize('source_read', [False, True])
def test_relations_require_read_access_to_both_ends(monkeypatch, name, action, source_read):
    async def scenario():
        destination = '55555555-5555-4555-8555-555555555555'
        related = '66666666-6666-4666-8666-666666666666'
        registry = RegistrySnapshot(1, frozenset(), {}, frozenset())
        scopes = {'mcp': {action: '*'}, 'plane': {'leer': [PROJECT, destination] if source_read else [destination],
                                                  action: [PROJECT, destination]}}
        class Identity:
            async def resolve(self, value): return Person(PERSON, GEN)
        class Permissions:
            async def snapshot(self, person): return PermissionSnapshot('"synthetic"', scopes)
            async def registry(self): return registry
            async def allows(self, person, app, operation, target=None, generation=None):
                return scopes['mcp'].get(operation) == '*' and registry.allows(scopes.get(app, {}).get(operation), target)
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))
        async def api(path, params=None, **kwargs):
            if path.endswith('/projects/'): return {'results': [{'id': destination}], 'next_page_results': False}
            if '/projects/' + destination + '/' in path: return {'id': related}
            from plane_mcp.plane import PlaneError
            raise PlaneError(404, 'not found')
        calls = []
        async def execute(tool, args, context):
            calls.append(tool)
            return SimpleNamespace()
        monkeypatch.setattr(bridge, 'api', api)
        monkeypatch.setattr(bridge.server, '_call_authorized', execute)
        args = {'workspace_slug': 'demo', 'project_id': PROJECT}
        args.update({'work_item_ids': [related]} if name == 'add_relation' else {'related_work_item_id': related})
        if source_read:
            await bridge.server.call_tool(name, args)
            assert calls == [name]
        else:
            with pytest.raises(ToolError, match='Permission denied'):
                await bridge.server.call_tool(name, args)
            assert calls == []
    asyncio.run(scenario())


def test_guard_checks_link_and_both_permissions_before_execution_and_audits(monkeypatch):
    async def scenario():
        requests, downstream = [], []
        grants = {'mcp': True, 'plane': True}

        def response(request):
            requests.append(request)
            if request.url.path.startswith('/internal/identity/'):
                return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON, 'generation': GEN})
            app = request.url.params['app']
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                'permitido': grants[app], 'fuente': 'rol' if grants[app] else 'persona'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = IdentityClient(http), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))
            async def execute(name, args, context):
                downstream.append(name)
                return SimpleNamespace()
            monkeypatch.setattr(bridge.server, '_call_authorized', execute)
            arguments = {'project_id': PROJECT}
            await bridge.server.call_tool('get_work_item', arguments)
            assert downstream == ['get_work_item']
            assert [r.url.path for r in requests] == ['/internal/identity/v1/plane/' + PLANE,
                '/internal/permisos/v1/comprobar', '/internal/permisos/v1/comprobar']
            assert requests[-1].url.params['cliente'] == PROJECT
            assert requests[-1].url.params['persona'] == PERSON
            grants['plane'] = False
            bridge._permissions = PermissionClient(http)
            with pytest.raises(ToolError):
                await bridge.server.call_tool('get_work_item', arguments)
            with pytest.raises(ToolError):
                await bridge.server.call_tool('tool_sin_entrada', arguments)
            assert downstream == ['get_work_item']
            with Session(_engine) as session:
                rows = session.exec(select(ToolAudit).order_by(ToolAudit.created_at)).all()
                assert [(r.tool, r.result, r.person_id) for r in rows] == [
                    ('get_work_item', 'ok', PERSON), ('get_work_item', 'denied', PERSON),
                    ('tool_sin_entrada', 'denied', None)]
                assert all(r.plane_user_id == PLANE and json.loads(r.target) == {'project_id': PROJECT} for r in rows)
    asyncio.run(scenario())


def test_unconfigured_bff_denies_and_unreviewed_projects_need_global_scope():
    bridge = PlaneMCP()
    call = AgentCall(PLANE, 1, 'connection', 'client')
    assert asyncio.run(bridge.authorize(call, 'get_work_item', {'project_id': PROJECT})) == (None, False)
    assert POLICIES['delete_work_item'] == ('plane', 'borrar')
    assert 'get_work_item' in PROJECT_SCOPED
    assert 'search_work_items' in PROJECT_SCOPED
    assert 'tool_sin_entrada' not in POLICIES
    assert MODULE_POLICIES['get_analysis_ad'] == ('anuncios', 'leer')
    assert POLICIES['apply_analysis_proposal'] == ('anuncios', 'editar')
    assert POLICIES['delete_analysis_comment'] == ('anuncios', 'borrar')
    assert POLICIES['preview_crm_capture'] == ('crm', 'editar')


def test_undo_uses_own_record_target_and_requires_delete_when_deleting():
    async def scenario():
        checked = []
        class Identity:
            async def resolve(self, value):
                return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, *args, **kwargs):
                checked.append((args, kwargs))
                return True
        with Session(_engine) as session:
            row = AgentAction(user_id=PLANE, connection_id='connection', client_name='synthetic',
                              tool='create_work_item', area='work', summary='synthetic', undo_kind='delete_created',
                              projects=json.dumps([PROJECT]))
            session.add(row); session.commit(); action_id = row.id
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        call = AgentCall(PLANE, 1, 'connection', 'client')
        assert (await bridge.authorize(call, 'undo_change', {'action_id': action_id}))[1]
        assert checked == [((PERSON, 'plane', 'borrar', PROJECT), {'generation': GEN})]
        other = AgentCall(PLANE, 1, 'other-connection', 'client')
        assert not (await bridge.authorize(other, 'undo_change', {'action_id': action_id}))[1]
        assert not (await bridge.authorize(call, 'undo_change', {'action_id': ['invalid']}))[1]
    asyncio.run(scenario())


def test_multi_client_reports_and_crm_data_require_all_permissions():
    async def scenario():
        other = '55555555-5555-4555-8555-555555555555'
        checked = []
        class Identity:
            async def resolve(self, value):
                return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, person, app, action, target, generation):
                checked.append((app, action, target))
                return target != other and app != 'crm'
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        call = AgentCall(PLANE, 1, 'connection', 'client')
        assert not (await bridge.authorize(call, 'get_analysis_workspace_wall', {'project_ids': [PROJECT, other]}))[1]
        assert checked == [('anuncios', 'leer', PROJECT), ('anuncios', 'leer', other)]
        checked.clear()
        assert not (await bridge.authorize(call, 'get_analysis_crm_gap_alert', {'project_id': PROJECT}))[1]
        assert checked == [('anuncios', 'leer', PROJECT), ('crm', 'leer', PROJECT)]
    asyncio.run(scenario())


def test_deletion_requires_current_permission_consent_and_confirmation(client, simulated_plane, monkeypatch):
    from plane_mcp.main import mcp
    from plane_mcp.tokens import digest
    from test_oauth import _tokens, _register, _call, _rpc
    grants = {'borrar': False}
    class Identity:
        async def resolve(self, value):
            return Person(PERSON, GEN)
    class Permissions:
        async def allows(self, person, app, action, target=None, generation=None):
            return action != 'borrar' or grants['borrar']
    monkeypatch.setattr(mcp, '_identity', Identity())
    monkeypatch.setattr(mcp, '_permissions', Permissions())
    access = _tokens(client, _register(client), 'person-a')['access_token']
    args = {'workspace_slug': 'demo', 'project_id': PROJECT}
    created = _call(client, access, 'create_work_item', {**args, 'fields': {'name': 'synthetic'}})
    delete = {**args, 'work_item_id': created['result']['id']}
    def attempt(arguments):
        return _rpc(client, access, 'tools/call', {'name': 'delete_work_item', 'arguments': arguments}).json()['result']
    assert attempt(delete)['isError']
    grants['borrar'] = True
    assert attempt(delete)['isError'], 'el permiso del BFF no sustituye el consentimiento'
    with Session(_engine) as session:
        token = session.get(OAuthToken, digest(access))
        connection = session.get(AgentConnection, token.connection_id)
        connection.allow_delete = True
        session.add(connection); session.commit()
    preview = _call(client, access, 'delete_work_item', delete)
    assert preview['status'] == 'preview'
    grants['borrar'] = False
    assert attempt({**delete, 'confirm_token': preview['confirm_token']})['isError']
    assert not any(r.method == 'DELETE' for r in simulated_plane['requests'])
    grants['borrar'] = True
    _call(client, access, 'delete_work_item', {**delete, 'confirm_token': preview['confirm_token']})
    assert sum(r.method == 'DELETE' for r in simulated_plane['requests']) == 1
    assert attempt({**delete, 'confirm_token': preview['confirm_token']})['isError']


def test_no_project_id_tool_has_global_scope(client):
    from test_oauth import _tokens, _register, _rpc
    access = _tokens(client, _register(client), 'person-a')['access_token']
    tools = _rpc(client, access, 'tools/list').json()['result']['tools']
    missing = [tool['name'] for tool in tools if 'project_id' in tool['inputSchema'].get('properties', {})
               and tool['name'] not in PROJECT_SCOPED]
    assert missing == []


@pytest.mark.parametrize('name,action', [('add_comment', 'editar'), ('create_cycle', 'editar'), ('get_page', 'leer'),
                                        ('clone_month_campaign', 'editar'), ('update_month_campaign_offers', 'editar')])
def test_seeded_member_can_use_only_their_own_project(name, action):
    async def scenario():
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, person, app, operation, target=None, generation=None):
                return app == 'plane' and operation == action and target == PROJECT
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        call = AgentCall(PLANE, 1, 'connection', 'client')
        assert (await bridge.authorize(call, name, {'project_id': PROJECT}))[1]
        assert not (await bridge.authorize(call, name, {'project_id': '55555555-5555-4555-8555-555555555555'}))[1]
    asyncio.run(scenario())


def test_copy_requires_source_read_and_destination_edit():
    async def scenario():
        destination = '55555555-5555-4555-8555-555555555555'
        grants = {('leer', PROJECT), ('editar', destination)}
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, person, app, action, target=None, generation=None): return (action, target) in grants
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        call = AgentCall(PLANE, 1, 'connection', 'client')
        args = {'project_id': PROJECT, 'target_project_id': destination}
        assert (await bridge.authorize(call, 'duplicate_work_item', args))[1]
        grants.remove(('editar', destination))
        assert not (await bridge.authorize(call, 'duplicate_work_item', args))[1]
    asyncio.run(scenario())


def test_migration_adds_action_scope_to_existing_database(tmp_path):
    from sqlalchemy import create_engine
    from plane_mcp.migrations import action_projects_column
    engine = create_engine('sqlite:///' + str(tmp_path / 'state.sqlite'))
    with engine.begin() as conn:
        conn.exec_driver_sql('CREATE TABLE agentaction (id TEXT PRIMARY KEY, summary TEXT)')
        conn.exec_driver_sql("INSERT INTO agentaction VALUES ('old', 'conservado')")
    action_projects_column(engine); action_projects_column(engine)
    with engine.begin() as conn:
        # The earlier schema can still read and create actions without knowing the new column.
        conn.exec_driver_sql("INSERT INTO agentaction (id, summary) VALUES ('old-writer', 'compatible')")
        assert conn.exec_driver_sql('SELECT id, summary FROM agentaction ORDER BY id').all() == [
            ('old', 'conservado'), ('old-writer', 'compatible')]
        assert conn.exec_driver_sql('SELECT projects FROM agentaction ORDER BY id').all() == [(None,), (None,)]


def test_importer_target_is_checked_before_use(monkeypatch):
    async def scenario():
        calls = []
        class Identity:
            async def resolve(self, value): return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, person, app, action, target, generation):
                calls.append((app, action, target))
                return target == PROJECT
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))
        assert await bridge.authorize_resolved_project(PROJECT, 'editar') == PROJECT
        with pytest.raises(ToolError):
            await bridge.authorize_resolved_project('55555555-5555-4555-8555-555555555555', 'editar')
        assert calls == [('plane', 'editar', PROJECT), ('plane', 'editar', '55555555-5555-4555-8555-555555555555')]
    asyncio.run(scenario())


def test_project_accuracy_and_explicit_error_for_global_aggregate(monkeypatch):
    async def scenario():
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            async def allows(self, person, app, action, target=None, generation=None):
                return app == 'anuncios' and action == 'leer' and target == PROJECT
        bridge = PlaneMCP(); bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))
        calls = []
        async def execute(name, args, context):
            calls.append(args)
            return SimpleNamespace()
        monkeypatch.setattr(bridge.server, '_call_authorized', execute)
        with pytest.raises(ToolError, match='indica project_id: tu acceso es por proyecto'):
            await bridge.server.call_tool('get_analysis_accuracy', {'workspace_slug': 'demo'})
        await bridge.server.call_tool('get_analysis_accuracy', {'workspace_slug': 'demo', 'project_id': PROJECT})
        assert calls == [{'workspace_slug': 'demo', 'project_id': PROJECT}]
    asyncio.run(scenario())



def test_returning_member_reconnects_automatically(monkeypatch):
    """A person seeded in advance, from before their first sign-in until they can use a project.

    The person sin_identidad is linked from the start: the portal resolves them before they sign in (200), but without a
    row in `identities` no permission counts. When they sign in and connect Plane, their exceptions count. Each app is
    answered on its own, like the portal: with only MCP, `get_work_item` is still denied because it also needs
    `plane·leer` in the project; with both, it passes. All with the same connection, without reconnecting. It goes
    through `comprobar`, which is what is kept for 15 s; the lists (whoami) read the snapshot without a cache
    (test_oiksys_listings.py).
    """
    async def scenario():
        now, downstream, asked = [0.0], [], []
        grants = {'mcp': False, 'plane': False}

        def response(request):
            if request.url.path.startswith('/internal/identity/'):
                return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON, 'generation': GEN})
            assert request.url.path == '/internal/permisos/v1/comprobar' and request.url.params['persona'] == PERSON
            app = request.url.params['app']
            asked.append((app, request.url.params.get('cliente')))
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                'permitido': grants[app], 'fuente': 'persona' if grants[app] else 'ninguna'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            bridge = PlaneMCP()
            bridge._identity = IdentityClient(http, clock=lambda: now[0])
            bridge._permissions = PermissionClient(http, clock=lambda: now[0])
            call = AgentCall(PLANE, 1, 'connection', 'client')  # the same connection from start to end
            monkeypatch.setattr(bridge, 'current_call', lambda: call)

            async def execute(name, args, context):
                downstream.append(name)
                return SimpleNamespace()
            monkeypatch.setattr(bridge.server, '_call_authorized', execute)
            arguments = {'project_id': PROJECT}
            # 1. Seeded but not signed in yet: the portal resolves them and nothing counts. Denied without asking about
            #   Plane.
            with pytest.raises(ToolError):
                await bridge.server.call_tool('get_work_item', arguments)
            assert asked == [('mcp', None)]
            # 2. They sign in and connect Plane; only MCP. The earlier «no» lasts until the 15 s snapshot; then, MCP
            #   yes, but without plane·leer in the project it is still denied.
            grants['mcp'] = True
            now[0] = 14.9
            with pytest.raises(ToolError):
                await bridge.server.call_tool('get_work_item', arguments)
            assert asked == [('mcp', None)]
            now[0] = 15.0
            with pytest.raises(ToolError):
                await bridge.server.call_tool('get_work_item', arguments)
            assert asked[1:] == [('mcp', None), ('plane', PROJECT)]
            # 3. With plane·leer in their project (what the seed takes from their Plane membership), it passes.
            grants['plane'] = True
            now[0] = 30.0
            await bridge.server.call_tool('get_work_item', arguments)
            assert downstream == ['get_work_item']
            with Session(_engine) as session:
                rows = session.exec(select(ToolAudit).where(ToolAudit.tool == 'get_work_item').order_by(ToolAudit.created_at)).all()
                assert [(r.result, r.person_id) for r in rows] == [
                    ('denied', PERSON), ('denied', PERSON), ('denied', PERSON), ('ok', PERSON)]
                assert {r.plane_user_id for r in rows} == {PLANE}
    asyncio.run(scenario())


def test_missing_identity_link_is_not_cached():
    """Another case (sin_vinculo): a 404 is not kept; as soon as there is a link, it resolves."""
    async def scenario():
        status = [404]

        def response(request):
            if status[0] == 404:
                return httpx.Response(404, json={'error': {'code': 'not_found'}})
            return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON, 'generation': GEN})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            client = IdentityClient(http, clock=lambda: 0.0)
            assert await client.resolve(PLANE) is None
            status[0] = 200
            assert await client.resolve(PLANE) == Person(PERSON, GEN)
    asyncio.run(scenario())


def test_disabled_ad_tools_are_neither_listed_nor_callable(client, monkeypatch):
    from plane_mcp import anuncios
    from plane_mcp.config import get_settings
    from plane_mcp.main import mcp
    from test_oauth import _tokens, _register, _rpc

    class Identity:
        async def resolve(self, value):
            return Person(PERSON, GEN)

    class Permissions:
        async def snapshot(self, person):
            return PermissionSnapshot('"synthetic"', {app: {'leer': '*', 'editar': '*', 'borrar': '*'}
                for app in ('mcp', 'anuncios', 'crm')})

    monkeypatch.setattr(mcp, '_identity', Identity())
    monkeypatch.setattr(mcp, '_permissions', Permissions())
    access = _tokens(client, _register(client), 'synthetic-person')['access_token']
    settings = get_settings()
    ads = anuncios.READS | anuncios.WRITES
    assert ads == set(MODULE_POLICIES)
    for enabled in (set(), {'get_analysis_ad'}, ads):
        monkeypatch.setattr(settings, 'anuncios_tools', ','.join(enabled))
        catalog = _rpc(client, access, 'tools/list').json()['result']['tools']
        assert {tool['name'] for tool in catalog} & ads == enabled

    monkeypatch.setattr(settings, 'anuncios_tools', '')
    async def never_authorize(*args):
        pytest.fail('A disabled tool must stop before resolving the person or calling a service')
    monkeypatch.setattr(mcp, 'principal', never_authorize)
    for name in sorted(ads):
        response = _rpc(client, access, 'tools/call', {'name': name, 'arguments': {}}).json()['result']
        assert response['isError'] and 'Permission denied' in str(response)
