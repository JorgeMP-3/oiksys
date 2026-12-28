"""Synthetic v2 ceilings, additive backfill and the v1 capability guard."""
import asyncio
import json
from itertools import product

import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session

from plane_mcp import consent_v2_backfill as migration, permissions, capabilities
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import AgentConnection
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import PermissionSnapshot

pytestmark = pytest.mark.oiksys_guard

CALL = AgentCall('11111111-1111-4111-8111-111111111111', 1, 'synthetic', 'agent')
PERSON = '55555555-5555-4555-8555-555555555555'
GEN = '66666666-6666-4666-8666-666666666666'
CLIENT = 'cl_' + '1' * 26


def connection(levels):
    return AgentConnection(id=CALL.connection_id, user_id=CALL.user_id, client_id='agent',
                           client_name='Synthetic', levels=levels, allow_delete=True)


@pytest.mark.parametrize('area', ['plane', 'anuncios', 'crm', 'tableros', 'context', 'mcp'])
def test_each_v2_ceiling_denies_only_its_own_area(area, monkeypatch):
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
    selected = {key: 'write' for key in ('plane', 'anuncios', 'crm', 'tableros', 'context', 'mcp')}
    selected[area] = 'none'
    with Session(_engine) as db:
        db.add(connection(json.dumps(selected)))
        db.commit()
        consent = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
        aliases = {'plane': 'work', 'anuncios': 'analysis', 'crm': 'crm', 'tableros': 'tableros', 'context': 'context', 'mcp': 'mcp'}
        for key, name in aliases.items():
            if key == area:
                with pytest.raises(permissions.PermissionDenied):
                    permissions.check(consent, name, 'read')
            else:
                permissions.check(consent, name, 'write')
        with pytest.raises(permissions.PermissionDenied):
            permissions.check(consent, 'unknown', 'read')


def test_missing_or_invalid_v2_areas_deny_and_flag_off_is_legacy(monkeypatch):
    with Session(_engine) as db:
        db.add(connection('{"work":"write","structure":"read","analysis":"write","crm":"bogus"}'))
        db.commit()
        monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', False)
        old = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
        assert old.levels == {'work': 'write', 'structure': 'read', 'analysis': 'write'}
        monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
        new = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
        for area in ('mcp', 'crm', 'tableros'):
            with pytest.raises(permissions.PermissionDenied):
                permissions.check(new, area, 'read')
        permissions.check(new, 'analysis', 'write')
        row = db.get(AgentConnection, CALL.connection_id)
        row.levels = '{}'
        db.add(row); db.flush()
        missing = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
        for area in ('work', 'structure', 'analysis', 'mcp', 'crm', 'tableros'):
            with pytest.raises(permissions.PermissionDenied):
                permissions.check(missing, area, 'read')


def test_backfill_matches_legacy_or_the_approved_plane_minimum(monkeypatch):
    levels = ('none', 'read', 'write')
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', False)
    with Session(_engine) as db:
        row = connection('{}')
        db.add(row)
        db.commit()
        for work, structure, analysis in product(levels, repeat=3):
            raw = json.dumps({'work': work, 'structure': structure, 'analysis': analysis})
            row.levels = raw
            db.add(row)
            db.flush()
            monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', False)
            before = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
            migrated = migration.migrate_levels(raw)
            values = json.loads(migrated)
            assert all(values[k] == v for k, v in json.loads(raw).items())
            assert values['crm'] == analysis and values['mcp'] == 'write' and values['tableros'] == 'none'
            assert migration.migrate_levels(migrated) == migrated
            row.levels = migrated
            db.add(row)
            db.flush()
            monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
            after = permissions.effective_permissions(db, CALL.user_id, CALL.connection_id)
            assert after.extra['crm'] == before.levels['analysis']
            assert after.extra['mcp'] == 'write' and after.extra['tableros'] == 'none'
            assert after.levels['analysis'] == before.levels['analysis']
            expected = min(work, structure, key=levels.index)
            assert after.levels['work'] == after.levels['structure'] == expected
            if work == structure:
                assert after.levels['work'] == before.levels['work']
    explicit = {'work': 'write', 'structure': 'write', 'analysis': 'write',
                'crm': 'none', 'mcp': 'read', 'tableros': 'read'}
    result = json.loads(migration.migrate_levels(json.dumps(explicit)))
    assert all(result[k] == v for k, v in explicit.items())
    assert json.loads(migration.migrate_levels(None)) == {
        'plane': 'write', 'anuncios': 'write', 'crm': 'write', 'mcp': 'write', 'tableros': 'none'}


def test_mcp_and_crm_ceilings_deny_before_panel(monkeypatch):
    async def scenario():
        settings = get_settings()
        monkeypatch.setattr(settings, 'consent_areas_v2_enabled', True)
        monkeypatch.setattr(settings, 'oiksys_crm_providers', '{"crm-north": {"manual_only": true}}')
        bridge = PlaneMCP()
        monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
        called = []
        async def panel(*_):
            called.append(True)
            raise AssertionError('panel must not be reached')
        monkeypatch.setattr(bridge, 'authorize_crm', panel)
        with Session(_engine) as db:
            row = connection(json.dumps({'work': 'write', 'analysis': 'write', 'mcp': 'none', 'crm': 'write'}))
            db.add(row); db.commit()
        with pytest.raises(ToolError):
            await bridge.server.call_tool('list_crm_service_sources', {'client_id': CLIENT})
        assert not called
        class Identity:
            async def resolve(self, _):
                called.append(True)
                raise AssertionError('panel must not be reached')
        bridge._identity, bridge._permissions = Identity(), object()
        assert await bridge.server.list_tools() == []
        assert not called
        with Session(_engine) as db:
            row = db.get(AgentConnection, CALL.connection_id)
            row.levels = json.dumps({'work': 'write', 'analysis': 'write', 'mcp': 'write', 'crm': 'none'})
            db.add(row); db.commit()
        with pytest.raises(ToolError):
            await bridge.server.call_tool('list_crm_service_sources', {'client_id': CLIENT})
        assert not called
    asyncio.run(scenario())


def test_v1_plane_capabilities_require_work_even_with_analysis_write(monkeypatch):
    async def scenario():
        settings = get_settings()
        monkeypatch.setattr(settings, 'consent_areas_v2_enabled', False)
        monkeypatch.setattr(settings, 'capability_tools', '1')
        with Session(_engine) as db:
            db.add(connection('{"work":"none","structure":"write","analysis":"write"}'))
            db.commit()
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Panel:
            async def snapshot(self, _):
                return PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}, 'plane': {'leer': '*'}})
        class Catalog:
            async def available(self, _):
                values = []
                for key, twin in capabilities.twins().items():
                    name, version = key.rsplit('@', 1)
                    values.append({**twin['meta'], 'id': name, 'version': version, 'metodo': 'GET',
                                   'ruta': twin['ruta'], 'descripcion': 'Synthetic',
                                   'alcance': {'todos': True, 'clientes': []}})
                return values
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions, bridge._capabilities = Identity(), Panel(), Catalog()
        monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
        invoked = []
        async def invoke(*args):
            invoked.append(True)
            return {}
        monkeypatch.setattr(capabilities, 'invoke', invoke)
        for name, args in [('cap_plane.encargos_v1', {'client_id': CLIENT}),
                           ('cap_plane.encargo_v1', {'client_id': CLIENT, 'work_item_id': GEN})]:
            with pytest.raises(ToolError):
                await bridge.server.call_tool(name, args)
        assert not invoked
    asyncio.run(scenario())


def test_backfill_is_idempotent_reversible_and_preserves_explicit_levels(tmp_path):
    import sqlite3
    path, backup, second = tmp_path / 'synthetic.sqlite', tmp_path / 'backup.sqlite', tmp_path / 'second.sqlite'
    original = '{"work":"write","structure":"read","analysis":"none","mcp":"read"}'
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE agentconnection (id TEXT PRIMARY KEY, client_id TEXT, levels TEXT)')
        db.execute('INSERT INTO agentconnection VALUES (?, ?, ?)', ('a', 'synthetic', original))
        db.execute('INSERT INTO agentconnection VALUES (?, ?, ?)', ('b', 'synthetic', None))
    assert migration.apply(path, backup) == 2
    with sqlite3.connect(path) as db:
        rows = db.execute('SELECT id, levels FROM agentconnection ORDER BY id').fetchall()
    first = json.loads(rows[0][1])
    assert first['mcp'] == 'read' and first['crm'] == 'none' and first['tableros'] == 'none'
    assert json.loads(rows[1][1])['mcp'] == 'write'
    assert migration.apply(path, second) == 0
    assert migration.restore(path, backup) == 2
    with sqlite3.connect(path) as db:
        assert db.execute('SELECT levels FROM agentconnection ORDER BY id').fetchall() == [(original,), (None,)]


def test_crm_event_uses_the_crm_ceiling_only_in_v2(monkeypatch):
    from types import SimpleNamespace
    from plane_mcp import events
    class Registry:
        def allows(self, scope, client): return scope == '*' and client == CLIENT
    photo = SimpleNamespace(scopes={'crm': {'leer': '*'}})
    notice = SimpleNamespace(app='crm', client_id=CLIENT)
    levels = {'analysis': 'read', 'crm': 'none'}
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', False)
    assert events.allowed(notice, photo, Registry(), levels)
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
    assert not events.allowed(notice, photo, Registry(), levels)
    levels = {'analysis': 'none', 'crm': 'read'}
    assert events.allowed(notice, photo, Registry(), levels)


def test_v1_has_no_boards_tool_or_capability_twin():
    from plane_mcp.oiksys_tool_policies import POLICIES
    assert all(app != 'tableros' for app, _ in POLICIES.values())
    assert all(twin['meta']['dueno'] != 'tableros'
               and not any(p.startswith('tableros:') for p in twin['meta']['permisos'])
               for twin in capabilities.twins().values())
