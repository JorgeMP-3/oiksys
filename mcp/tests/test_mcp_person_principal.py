import asyncio
import pytest
from types import SimpleNamespace

from sqlmodel import Session
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentConnection
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person, PersonProfile

PERSON = '22222222-2222-4222-8222-222222222222'
PLANE = '11111111-1111-4111-8111-111111111111'
GEN = '33333333-3333-4333-8333-333333333333'
AGENTS = '55555555-5555-4555-8555-555555555555'


def test_principal_switch_and_connection_ceiling(monkeypatch, caplog):
    import json
    from plane_mcp import mcp_server
    mode = ['plane']
    original = mcp_server.get_settings()
    monkeypatch.setattr(mcp_server, 'get_settings', lambda: SimpleNamespace(principal_mode=mode[0]))
    legacy = Person(PERSON, GEN)
    profile = PersonProfile(PERSON, 'team', 'Synthetic', None, None, AGENTS)
    class Identity:
        async def resolve(self, value):
            return legacy if value == PLANE else None
        async def person(self, value):
            return profile if value == PERSON else None
    bridge = object.__new__(PlaneMCP)
    bridge._identity = Identity()
    bridge._principal_counts = {'match': 0, 'mismatch': 0, 'unresolved': 0}
    call = AgentCall(user_id=PLANE, auth_version=0, connection_id='synthetic', client_id='synthetic', person_id=PERSON)
    with Session(_engine) as session:
        session.add(AgentConnection(id='synthetic', user_id=PLANE, person_id=PERSON, agents_generation=AGENTS,
            plane_generation=GEN,
            client_id='synthetic', client_name='Synthetic', allow_delete=False,
            levels=json.dumps({'plane': 'none', 'anuncios': 'read', 'crm': 'none', 'tableros': 'none', 'mcp': 'read'})))
        session.commit()
    assert asyncio.run(bridge.principal(call)) == legacy
    mode[0] = 'shadow'
    assert asyncio.run(bridge.principal(call)) == legacy
    assert bridge._principal_counts == {'match': 1, 'mismatch': 0, 'unresolved': 0}
    assert PERSON not in caplog.text and PLANE not in caplog.text
    mode[0] = 'person'
    assert asyncio.run(bridge.principal(call)) == profile
    assert bridge.connection_allows(call, 'anuncios', 'leer')
    assert not bridge.connection_allows(call, 'anuncios', 'editar')
    assert not bridge.connection_allows(call, 'crm', 'leer')
    assert not bridge.connection_allows(call, 'plane', 'leer')
    # Old connections continue to use the existing Plane bridge.
    old = AgentCall(user_id=PLANE, auth_version=0, connection_id='old', client_id='synthetic')
    assert asyncio.run(bridge.principal(old)) == legacy
    mode[0] = 'plane'
    assert asyncio.run(bridge.principal(call)) == legacy
    with Session(_engine) as session:
        connection = session.get(AgentConnection, 'synthetic')
        connection.plane_generation = '44444444-4444-4444-8444-444444444444'
        session.add(connection)
        session.commit()
    assert asyncio.run(bridge.principal(call)) is None


def test_whoami_uses_oiksys_without_plane(monkeypatch):
    from plane_mcp.oiksys_permissions import PermissionSnapshot
    from plane_mcp.tools import context
    monkeypatch.setattr(context, 'get_settings', lambda: SimpleNamespace(principal_mode='person'))
    profile = PersonProfile(PERSON, 'team', 'Synthetic', None, None, AGENTS)
    class FakeServer:
        def __init__(self):
            self.tools = {}
        def tool(self, **kwargs):
            def register(fn):
                self.tools[fn.__name__] = fn
                return fn
            return register
    class Identity:
        async def person(self, person):
            return profile if person == PERSON else None
    class Permissions:
        async def snapshot(self, person):
            return PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}, 'anuncios': {'leer': frozenset({'cl_00000000000000000000000001'})}}, 'synthetic-role')
    class Bridge:
        _identity = Identity()
        _permissions, _requests = Permissions(), None
        def current_call(self):
            return SimpleNamespace(person_id=PERSON)
        async def principal(self, call):
            return profile
        async def api(self, *args, **kwargs):
            raise AssertionError('Plane must not be called for an unlinked person')
    server = FakeServer()
    context.register(server, Bridge())
    result = asyncio.run(server.tools['whoami']())
    assert result == {'user_id': PERSON, 'display_name': 'Synthetic', 'member_type': 'team',
                      'role': 'synthetic-role', 'permissions': {'mcp': {'leer': '*'},
                      'anuncios': {'leer': ['cl_00000000000000000000000001']}}}


def test_principal_columns_preserve_existing_rows_and_are_idempotent():
    from sqlalchemy import create_engine
    from plane_mcp.migrations import principal_columns
    engine = create_engine('sqlite:///:memory:')
    with engine.begin() as db:
        for table in ('agentconnection', 'oauthtoken', 'agentaction'):
            db.exec_driver_sql(f'CREATE TABLE {table} (id TEXT PRIMARY KEY)')
            db.exec_driver_sql(f"INSERT INTO {table} (id) VALUES ('synthetic')")
    principal_columns(engine)
    principal_columns(engine)
    with engine.connect() as db:
        for table in ('agentconnection', 'oauthtoken', 'agentaction'):
            assert db.exec_driver_sql(f'SELECT id, person_id FROM {table}').one() == ('synthetic', None)
        assert 'plane_generation' in {row[1] for row in db.exec_driver_sql('PRAGMA table_info(agentconnection)')}


def test_new_connection_consent_reconnect_only_revokes_when_reduced():
    import json
    from plane_mcp.revocations import reduce_consent
    levels = {'plane': 'none', 'anuncios': 'read', 'crm': 'read', 'tableros': 'none', 'mcp': 'read'}
    with Session(_engine) as session:
        session.add(AgentConnection(id='old-new', user_id='person:' + PERSON, person_id=PERSON,
            client_id='synthetic-client', client_name='Synthetic', levels=json.dumps(levels), allow_delete=False))
        session.commit()
        assert reduce_consent(session, 'person:' + PERSON, 'synthetic-client', levels, False, exclude_connection_id='new') == []
        reduced = dict(levels, crm='none')
        assert reduce_consent(session, 'person:' + PERSON, 'synthetic-client', reduced, False, exclude_connection_id='new') == ['old-new']


@pytest.mark.oiksys_guard
def test_unlinked_person_panel_and_connection_ceilings(monkeypatch):
    import json
    from plane_mcp import mcp_server
    from plane_mcp.oiksys_tool_policies import POLICIES
    monkeypatch.setattr(mcp_server, 'get_settings', lambda: SimpleNamespace(principal_mode='person'))
    profile = PersonProfile(PERSON, 'team', 'Synthetic', None, None, AGENTS)
    grants = {'anuncios': True, 'crm': True}
    class Identity:
        async def person(self, value):
            return profile if value == PERSON else None
    class Permissions:
        async def allows(self, person, app, action, target=None, generation=None):
            assert person == PERSON
            return grants.get(app, False)
    bridge = object.__new__(PlaneMCP)
    bridge._identity, bridge._permissions = Identity(), Permissions()
    bridge._principal_counts = {'match': 0, 'mismatch': 0, 'unresolved': 0}
    call = AgentCall(user_id='person:' + PERSON, auth_version=0, connection_id='unlinked', client_id='synthetic', person_id=PERSON)
    with Session(_engine) as session:
        session.add(AgentConnection(id='unlinked', user_id=call.user_id, person_id=PERSON, agents_generation=AGENTS,
            client_id='synthetic', client_name='Synthetic', levels=json.dumps(
                {'plane': 'none', 'anuncios': 'read', 'crm': 'read', 'tableros': 'none', 'mcp': 'read'})))
        session.commit()
    assert asyncio.run(bridge.authorize(call, 'get_analysis_totals', {'project_id': PLANE}))[1]
    assert asyncio.run(bridge.authorize(call, 'get_analysis_dealer_results', {'project_id': PLANE}))[1]
    assert not asyncio.run(bridge.authorize(call, 'get_work_item', {'project_id': PLANE}))[1]
    grants['crm'] = False
    assert not asyncio.run(bridge.authorize(call, 'get_analysis_dealer_results', {'project_id': PLANE}))[1]


def test_whoami_includes_optional_linked_plane_context(monkeypatch):
    from plane_mcp.oiksys_permissions import PermissionSnapshot
    from plane_mcp.tools import context
    monkeypatch.setattr(context, 'get_settings', lambda: SimpleNamespace(principal_mode='person'))
    profile = PersonProfile(PERSON, 'team', 'Synthetic', PLANE, GEN, AGENTS)
    class FakeServer:
        def __init__(self): self.tools = {}
        def tool(self, **kwargs):
            def register(fn): self.tools[fn.__name__] = fn; return fn
            return register
    class Identity:
        async def person(self, person): return profile
    class Permissions:
        async def snapshot(self, person): return PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}}, None)
    class Bridge:
        _identity, _permissions, _requests = Identity(), Permissions(), None
        def current_call(self): return SimpleNamespace(person_id=PERSON)
        async def principal(self, call): return profile
        async def api(self, path, **kwargs):
            assert path == '/api/v1/users/me/context/' and kwargs == {'area': 'work'}
            return {'workspaces': [], 'id': PLANE}
    server = FakeServer()
    context.register(server, Bridge())
    result = asyncio.run(server.tools['whoami']())
    assert result['user_id'] == PERSON and result['plane']['workspaces'] == []


def test_plane_link_change_denies_before_native_call(monkeypatch):
    from plane_mcp import mcp_server
    from mcp.server.mcpserver.exceptions import ToolError
    monkeypatch.setattr(mcp_server, 'get_settings', lambda: SimpleNamespace(principal_mode='person'))
    call = AgentCall(PLANE, 0, 'linked', 'synthetic', person_id=PERSON)
    profile = [PersonProfile(PERSON, 'team', 'Synthetic', PLANE, GEN, AGENTS)]
    bridge = object.__new__(PlaneMCP)
    async def principal(_): return profile[0]
    bridge.principal = principal
    bridge.check = lambda *args: call
    calls = []
    async def native(*args, **kwargs): calls.append(args); return {'ok': True}
    monkeypatch.setattr(mcp_server, 'call_api', native)
    with Session(_engine) as session:
        session.add(AgentConnection(id='linked', user_id=PLANE, person_id=PERSON, plane_generation=GEN,
            client_id='synthetic', client_name='Synthetic', plane_token_encrypted='synthetic'))
        session.commit()
    assert asyncio.run(bridge.api('/api/v1/users/me/', area='work')) == {'ok': True}
    profile[0] = PersonProfile(PERSON, 'team', 'Synthetic', PLANE, '44444444-4444-4444-8444-444444444444')
    with pytest.raises(ToolError, match='Connect Plane'):
        asyncio.run(bridge.api('/api/v1/users/me/', area='work'))
    profile[0] = PersonProfile(PERSON, 'team', 'Synthetic', None, None, AGENTS)
    with pytest.raises(ToolError, match='Connect Plane'):
        asyncio.run(bridge.api('/api/v1/users/me/', area='work'))
    assert len(calls) == 1
