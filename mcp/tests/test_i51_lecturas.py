"""Reads of projects and campaigns served by Anuncios, with synthetic HTTP sources."""
import pytest

from plane_mcp import anuncios
from test_a8_anuncios import CLIENT, fake, token, call_error, PREFIX, ANALYSIS, ACCOUNT, DEFINITION
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _call


@pytest.mark.parametrize('name,args,suffix', [
    ('get_analysis_dealer_results', {'month': '2026-10'}, 'dealer-results'),
    ('get_analysis_crm_gap_alert', {'from_date': '2026-10-01', 'to_date': '2026-10-31'}, 'crm/gap-alert'),
])
def test_switch_and_permission(client, token, native, fake, name, args, suffix):
    assert name in anuncios.parse_tools(name)
    _call(client, token, name, {**BASE, **args})
    assert native['calls'][-1].url.path == ANALYSIS + suffix + '/'
    assert not fake['calls']
    fake['switch'](name)
    fake['status'] = 403
    assert 'refused' in call_error(client, token, name, {**BASE, **args})
    assert fake['calls'][-1].url.path == f'{PREFIX}/{CLIENT}/{suffix}'
    assert fake['calls'][-1].headers['x-oiksys-actuante']


def test_dealer_translates_ad_totals_without_inventing_other_levels(client, token, fake):
    fake['switch']('get_analysis_dealer_results')
    group = {'account_ids': [ACCOUNT], 'currency': 'EUR', 'definition_id': DEFINITION,
             'data_origin': 'real', 'period': {'from': '2026-10-01', 'to': '2026-10-31'},
             'current': {'spend': '12.00', 'leads': 3, 'cpl': '4.00', 'ctr': '1.00'},
             'coverage': {'requested_days': 31, 'days_with_rows': 30, 'failed_days': 0}}
    block = {'month': '2026-10', 'from': '2026-10-01', 'to': '2026-10-31',
             'orders': None, 'periods': [{'account_id': ACCOUNT, 'timezone': 'Europe/Madrid'}], 'groups': [group]}
    fake['routes'][f'{PREFIX}/{PROJECT}/dealer-results'] = {
        'schema': 'oiksys-ads.dealer-results.v1', 'client_id': PROJECT, 'name': 'Sintético',
        'accounts': [], 'orders_status': 'unavailable', 'current': block, 'previous': block}
    result = _call(client, token, 'get_analysis_dealer_results', {**BASE, 'month': '2026-10'})
    assert result['orders_status'] == 'unavailable' and result['current']['orders'] is None
    totals = result['current']['groups'][0]['totals']
    assert totals['ad']['spend'] == '12.00'
    # Anuncios only adds up ads: it does not publish campaign/account totals, connector or reconciliation.
    assert totals['campaign'] is None and totals['account'] is None
    assert 'connector' not in result and 'reconciliation' not in result['current']['groups'][0]
    assert dict(fake['calls'][-1].url.params) == {'month': '2026-10'}
    detail = _call(client, token, 'get_analysis_dealer_results', {**BASE, 'detail': True})
    assert detail['current']['metrics']['groups'][0]['totals']['campaign'] is None


def test_gap_alert_keeps_source_status_and_window(client, token, fake):
    fake['switch']('get_analysis_crm_gap_alert')
    value = {'schema': 'oiksys-ads.crm-gap-alert.v1', 'client_id': PROJECT, 'status': 'not_calculable',
             'reason': 'no_crm_connected', 'project': None, 'lines': [], 'thresholds': {'absolute': 3}}
    fake['routes'][f'{PREFIX}/{PROJECT}/crm/gap-alert'] = value
    args = {**BASE, 'from_date': '2026-10-01', 'to_date': '2026-10-31'}
    assert _call(client, token, 'get_analysis_crm_gap_alert', args) == value
    assert dict(fake['calls'][-1].url.params) == {'from': '2026-10-01', 'to': '2026-10-31'}
