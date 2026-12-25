"""MCP Apps: the client results widget presents get_analysis_dealer_results unchanged."""
import json
import re
import shutil
import subprocess
from pathlib import Path
from uuid import UUID

import pytest

from test_oauth import _tokens, _register, _rpc
from ad_reports import report
from plane_fixture import BASE, PROJECT  # noqa: F401 (fixture)

URI = 'ui://oiksys/resultados.html'
DATA_MODULE = Path(__file__).resolve().parents[1] / 'web/src/widgets/result-data.js'
NODE = shutil.which('node')  # The image has no Node: there web/widget-test.mjs covers it.


def identity(number):
    return str(UUID(int=number))


def _access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def _client_results(report, name='Estudio Brumela', source='manual'):
    def month(key, orders):
        return {'month': key, 'orders': orders, 'metrics': {'from': key + '-01', 'to': key + '-30', 'connector': {'configured': True},
            'groups': [{'account_id': identity(100), 'currency': 'EUR', 'data_origin': 'real',
                        'definition': {'id': identity(200), 'timezone_name': 'Europe/Madrid'},
                        'totals': {'account': {'spend': '1234.50', 'leads': 41, 'cpl': '30.11', 'ctr': '1.00'}},
                        'coverage': {'account': {'requested_days': 30, 'queried_days': 30, 'failed_days': 0,
                                                 'partial_days': 0, 'retained_rows': 0}}}]}}
    report["response"] = {
        'schema': 'oiksys-ads.dealer-results.v1', 'project_id': PROJECT, 'project_name': name,
        'accounts': [{'id': identity(100), 'external_account_id': 'act_1', 'name': 'Cuenta sintética'}],
        'current': month('2026-10', {'pedidos': 8, 'source': source, 'observed_at': '2026-10-14T10:00:00Z'}),
        'previous': month('2026-09', None)}


def test_client_results_link_the_results_widget(client):
    catalog = {tool['name']: tool for tool in _rpc(client, _access(client), 'tools/list').json()['result']['tools']}
    tool = catalog['get_analysis_dealer_results']
    assert 'client orders' in tool['description']
    assert tool['_meta'] == {'ui': {'resourceUri': URI}}
    assert tool['annotations']['readOnlyHint']


def test_the_client_result_is_unchanged_by_the_widget(client, report):
    _client_results(report)
    result = _rpc(client, _access(client), 'tools/call', {'name': 'get_analysis_dealer_results',
                  'arguments': {**BASE, 'month': '2026-10'}}).json()['result']
    assert not result.get('isError') and 'ui' not in (result.get('_meta') or {})
    assert [block['type'] for block in result['content']] == ['text']
    structured = result['structuredContent']
    assert json.loads(result['content'][0]['text']) == structured
    assert structured['project_name'] == 'Estudio Brumela'
    assert structured['current']['orders']['pedidos'] == 8 and structured['previous']['orders'] is None
    assert structured['current']['groups'][0]['totals']['account']['spend'] == '1234.50'


@pytest.mark.skipif(not (NODE and DATA_MODULE.is_file()), reason='needs Node and web/; the image runs web/widget-test.mjs instead')
def test_results_widget_paints_the_real_result_without_ids_or_emails(client, report):
    """The model still gets the native result; the widget names accounts «Cuenta N» and cleans free text."""
    _client_results(report, name=f'Cliente ana@example.test {identity(9)}', source=f'import_{identity(5)}')
    result = _rpc(client, _access(client), 'tools/call', {'name': 'get_analysis_dealer_results',
                  'arguments': {**BASE, 'month': '2026-10'}}).json()['result']
    structured = result['structuredContent']
    assert identity(9) in structured['project_name'] and structured['project_id'] == PROJECT
    script = ("import { results } from %s; let input = '';"
              "process.stdin.on('data', d => input += d).on('end', () => "
              "process.stdout.write(JSON.stringify(results(JSON.parse(input)))));") % json.dumps(DATA_MODULE.as_uri())
    shown = subprocess.run([NODE, '--input-type=module', '-e', script], input=json.dumps(structured),
                           capture_output=True, text=True, timeout=30, check=True).stdout.replace(' ', ' ')
    painted = json.loads(shown)
    assert painted['client'] == 'Cliente … …'
    assert painted['current']['orders'] == {'value': '8', 'source': 'import_… · 14 oct 2026'}
    assert painted['previous']['orders']['value'] == '—'  # no orders is not zero
    account, = painted['accounts']
    assert account['name'] == 'Cuenta 1' and account['notices'] == []
    assert [(f['label'], f['current'], f['previous']) for f in account['rows']] == [
        ('Leads', '41', '41'), ('Gasto', '1234,50 €', '1234,50 €'), ('CPL', '30,11 €', '30,11 €')]
    assert '@' not in shown and not re.search(r'[0-9a-f]{8}-?[0-9a-f]{4}', shown, re.I)
