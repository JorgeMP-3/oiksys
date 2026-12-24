"""Remaining Ads reads use the panel-scoped service and keep their existing envelopes."""
import asyncio

import pytest

from plane_mcp import anuncios
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person
from test_a8_anuncios import CLIENT, PREFIX, fake, token
from test_m3_tools import BASE, PROJECT, AD, native
from test_oauth import _call, _rpc

WINDOW = {'from': '2026-10-01', 'to': '2026-10-02'}


def test_winning_ads_switch_preserves_policy_and_exposes_callable_image(client, token, native, fake):
    native_path = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/winning-ads/'
    native['routes'][('GET', native_path)] = {'schema': 'analysis.winning-ads.v1', 'cohorts': []}
    assert _call(client, token, 'get_winning_ads', BASE)['cohorts'] == []
    fake['switch']('get_winning_ads')
    fake['routes'][f'{PREFIX}/{CLIENT}/winning-ads'] = {
        'schema': 'analysis.winning-ads.v1', 'project_id': PROJECT, 'policy': {'version': 'synthetic'},
        'cohorts': [{'winners': [{'id': AD, 'creative_attribution': 'unconfirmed', 'media': [
            {'index': 1, 'format': 'square', 'image': {'href': '/private/path', 'variant': 'detail'},
             'visual': {'state': 'unavailable'}}]}], 'losers': [], 'insufficient': {'count': 1}}],
        'availability': {'numeric': 'partial', 'visual': 'unavailable'}, 'more': False}
    for ref in (PROJECT, CLIENT):
        before = len(native['calls'])
        result = _call(client, token, 'get_winning_ads', {**BASE, 'project_id': ref, 'brand': 'brumela'})
        assert len(native['calls']) == before
        assert result['project_id'] == ref and result['policy']['version'] == 'synthetic'
        assert result['availability']['numeric'] == 'partial'
        image = result['cohorts'][0]['winners'][0]['media'][0]['image']
        assert image == {'tool': 'get_analysis_ad_image', 'arguments': {'workspace_slug': 'synthetic',
                         'project_id': ref, 'ad_id': AD, 'index': 1, 'variant': 'detail'}}
        request = fake['calls'][-1]
        assert request.url.path == f'{PREFIX}/{CLIENT}/winning-ads'
        assert dict(request.url.params) == {'format': 'all', 'period': 'last_30_closed_days', 'brand': 'brumela'}


def test_campaign_history_routes_and_rejects_unsupported_filters(client, token, native, fake):
    native_path = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/history/'
    native['routes'][('GET', native_path)] = {'schema': 'analysis.legacy.v1', 'project_id': PROJECT, 'groups': []}
    args = {**BASE, 'filters': WINDOW, 'detail': True}
    assert _call(client, token, 'list_analysis_history', args)['schema'] == 'analysis.legacy.v1'
    fake['switch']('list_analysis_history')
    fake['routes'][f'{PREFIX}/{CLIENT}/history'] = {
        'schema': 'oiksys-ads.history.v1', 'client_id': PROJECT, 'mode': 'ads', **WINDOW,
        'kind': 'legacy_campaign_unattributed', 'groups': [{'coverage': {'kind': 'saved_rows_only'},
            'series': [{'date': WINDOW['from'], 'metrics': {'spend': None, 'rows': 0}}]}], 'unresolved_rows': 0}
    for ref in (PROJECT, CLIENT):
        result = _call(client, token, 'list_analysis_history', {**args, 'project_id': ref})
        assert result['project_id'] == ref and result['schema'] == 'oiksys-ads.history.v1'
        assert result['groups'][0]['series'][0]['metrics']['spend'] is None
        assert fake['calls'][-1].url.path == f'{PREFIX}/{CLIENT}/history'
        assert dict(fake['calls'][-1].url.params) == WINDOW
    count = len(fake['calls'])
    result = _rpc(client, token, 'tools/call', {'name': 'list_analysis_history',
        'arguments': {**args, 'filters': {**WINDOW, 'data_origin': 'real'}}}).json()
    assert result.get('result', {}).get('isError') and len(fake['calls']) == count


@pytest.mark.parametrize('name,extra', [('get_winning_ads', {}), ('list_analysis_history', {'filters': WINDOW})])
def test_unknown_client_is_denied_before_ads(client, token, fake, name, extra):
    fake['switch'](name)
    for ref in ('cl_00000000000000000000000009', '33333333-3333-4333-8333-333333333333'):
        result = _rpc(client, token, 'tools/call', {'name': name,
            'arguments': {**BASE, 'project_id': ref, **extra}}).json()
        assert result.get('result', {}).get('isError') or 'error' in result
        assert fake['calls'] == []


@pytest.mark.oiksys_guard
@pytest.mark.parametrize('name', ['get_winning_ads', 'list_analysis_history'])
def test_panel_guard_checks_client_and_never_accepts_cl_in_analysis(monkeypatch, name):
    async def run():
        class Identity:
            async def resolve(self, _): return Person(PROJECT, PROJECT)
        class Permissions:
            granted = False
            async def allows(self, person, app, action, target, **kwargs):
                return self.granted and (app, action, target) == ('anuncios', 'leer', CLIENT)
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        call = AgentCall(PROJECT, 1, 'connection', 'client')
        monkeypatch.setattr(anuncios, 'enabled', lambda tool: tool == name)
        assert not (await bridge.authorize(call, name, {'project_id': CLIENT}))[1]
        bridge._permissions.granted = True
        assert (await bridge.authorize(call, name, {'project_id': CLIENT}))[1]
        assert not (await bridge.authorize(call, name, {'project_id': 'cl_00000000000000000000000002'}))[1]
        class NoPerson:
            async def resolve(self, _): return None
        bridge._identity = NoPerson()
        assert not (await bridge.authorize(call, name, {'project_id': CLIENT}))[1]
        bridge._identity = Identity()
        monkeypatch.setattr(anuncios, 'enabled', lambda _: False)
        assert not (await bridge.authorize(call, name, {'project_id': CLIENT}))[1]
    asyncio.run(run())
