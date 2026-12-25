"""Synthetic coverage for Ads client IDs and the legacy project alias."""
import asyncio
from types import SimpleNamespace

import pytest
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import anuncios
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import RegistrySnapshot
from test_anuncios_reads import fake, token, PREFIX, PROJECT, anuncios_wall
from test_anuncios_multi_client import anuncios_joint_wall
from test_oauth import _call, _rpc

CL = 'cl_00000000000000000000000001'
OTHER = 'cl_00000000000000000000000002'
UNKNOWN = 'cl_00000000000000000000000003'
OLD = '22222222-2222-4222-8222-222222222222'
UNLINKED = '33333333-3333-4333-8333-333333333333'


def registry():
    return RegistrySnapshot(1, frozenset({CL, OTHER}), {PROJECT: CL, OLD: CL}, frozenset(), {CL: PROJECT})


def test_client_resolution_and_joint_requests_deny_unknown_stale_and_duplicates():
    async def run():
        bridge = SimpleNamespace(registry_for_listing=lambda: asyncio.sleep(0, result=registry()))
        assert await anuncios._registry_clients(bridge, [CL, OTHER]) == [CL, OTHER]
        assert await anuncios._registry_clients(bridge, [PROJECT]) == [CL]
        for values in ([UNKNOWN], [UNLINKED], [OLD], [CL, PROJECT], ['not-an-id']):
            with pytest.raises(ToolError):
                await anuncios._registry_clients(bridge, values)
        bridge.registry_for_listing = lambda: asyncio.sleep(0, result=None)
        with pytest.raises(ToolError):
            await anuncios._registry_clients(bridge, [CL])
    asyncio.run(run())


def test_public_schema_keeps_project_names_and_accepts_client_ids():
    tools = {t.name: t for t in asyncio.run(MCPServer.list_tools(PlaneMCP().server))}
    single = tools['get_analysis_wall'].input_schema
    joint = tools['get_analysis_workspace_wall'].input_schema
    assert 'project_id' in single['properties'] and 'client_id' not in single['properties']
    assert single['properties']['project_id']['minLength'] <= len(CL)
    assert 'cl_' in single['properties']['project_id']['description']
    assert 'project_ids' in joint['properties'] and 'client_ids' not in joint['properties']


def test_wall_uses_registry_id_for_both_input_forms(client, token, fake, monkeypatch):
    async def snapshot(self): return registry()
    monkeypatch.setattr(PlaneMCP, 'registry_for_listing', snapshot)
    fake['switch']('get_analysis_wall')
    fake['routes'][f'{PREFIX}/{CL}/ads'] = anuncios_wall()
    for value in (CL, PROJECT):
        fake['calls'].clear()
        result = _call(client, token, 'get_analysis_wall', {'workspace_slug': 'synthetic', 'project_id': value})
        assert result['results']
        assert [call.url.path for call in fake['calls']] == [f'{PREFIX}/{CL}/ads']
    fake['calls'].clear()
    result = _rpc(client, token, 'tools/call', {'name': 'get_analysis_wall',
        'arguments': {'workspace_slug': 'synthetic', 'project_id': UNKNOWN}}).json()
    assert result.get('result', {}).get('isError') or 'error' in result
    assert fake['calls'] == []


def test_joint_wall_forwards_only_registry_ids(client, token, fake, monkeypatch):
    async def snapshot(self): return registry()
    monkeypatch.setattr(PlaneMCP, 'registry_for_listing', snapshot)
    fake['switch']('get_analysis_workspace_wall')
    fake['routes']['/api/anuncios/servicio/v1/wall'] = anuncios_joint_wall()
    _call(client, token, 'get_analysis_workspace_wall',
          {'workspace_slug': 'synthetic', 'project_ids': [PROJECT, OTHER]})
    assert fake['calls'][0].url.params.get_list('client_id') == [CL, OTHER]
    fake['calls'].clear()
    result = _rpc(client, token, 'tools/call', {'name': 'get_analysis_workspace_wall',
        'arguments': {'workspace_slug': 'synthetic', 'project_ids': [CL, UNKNOWN]}}).json()
    assert result.get('result', {}).get('isError') or 'error' in result
    assert fake['calls'] == []


@pytest.mark.oiksys_guard
def test_guard_accepts_cl_only_for_enabled_ads_reads(monkeypatch):
    async def run():
        class Identity:
            async def resolve(self, _): return Person(PROJECT, OLD)
        class Permissions:
            async def allows(self, person, app, action, target, **kwargs):
                return target == CL
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(anuncios, 'enabled', lambda name: name == 'get_analysis_wall')
        call = AgentCall(PROJECT, 1, 'connection', 'client')
        assert (await bridge.authorize(call, 'get_analysis_wall', {'project_id': CL}))[1]
        assert not (await bridge.authorize(call, 'get_work_item', {'project_id': CL}))[1]
    asyncio.run(run())
