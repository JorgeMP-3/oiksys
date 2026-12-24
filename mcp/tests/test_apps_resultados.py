"""MCP Apps (oiksys-mcp#25, corte 3): the client results widget presents get_analysis_dealer_results unchanged."""
import json
import re
import shutil
import subprocess
from pathlib import Path
from uuid import UUID

import pytest

from test_oauth import _tokens, _register, _rpc
from test_m3_tools import native, BASE, PROJECT  # noqa: F401 (fixture)

URI = 'ui://oiksys/resultados.html'
DATOS = Path(__file__).resolve().parents[1] / 'web/src/widgets/resultados.js'
NODE = shutil.which('node')  # The image has no Node: there web/widget-test.mjs covers it.
PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/dealer-results/'


def identity(number):
    return str(UUID(int=number))


def _access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def _dealer(native, name='Concesionario Sintético', source='manual'):
    def month(key, orders):
        return {'month': key, 'orders': orders, 'metrics': {'from': key + '-01', 'to': key + '-30', 'connector': {'configured': True},
            'groups': [{'account_id': identity(100), 'currency': 'EUR', 'data_origin': 'real',
                        'definition': {'id': identity(200), 'timezone_name': 'Europe/Madrid'},
                        'totals': {'account': {'spend': '1234.50', 'leads': 41, 'cpl': '30.11', 'ctr': '1.00'}},
                        'coverage': {'account': {'requested_days': 30, 'queried_days': 30, 'failed_days': 0,
                                                 'partial_days': 0, 'retained_rows': 0}}}]}}
    native['routes'][('GET', PATH)] = {
        'schema': 'analysis.dealer.v2', 'project_id': PROJECT, 'project_name': name,
        'accounts': [{'id': identity(100), 'external_account_id': 'act_1', 'name': 'Cuenta sintética'}],
        'current': month('2026-10', {'pedidos': 8, 'source': source, 'observed_at': '2026-10-14T10:00:00Z'}),
        'previous': month('2026-09', None)}


def test_dealer_results_links_the_results_widget(client):
    catalog = {tool['name']: tool for tool in _rpc(client, _access(client), 'tools/list').json()['result']['tools']}
    tool = catalog['get_analysis_dealer_results']
    assert tool['_meta'] == {'ui': {'resourceUri': URI}}
    assert tool['annotations']['readOnlyHint']


def test_the_dealer_result_is_unchanged_by_the_widget(client, native):
    _dealer(native)
    result = _rpc(client, _access(client), 'tools/call', {'name': 'get_analysis_dealer_results',
                  'arguments': {**BASE, 'month': '2026-10'}}).json()['result']
    assert not result.get('isError') and 'ui' not in (result.get('_meta') or {})
    assert [block['type'] for block in result['content']] == ['text']
    structured = result['structuredContent']
    assert json.loads(result['content'][0]['text']) == structured
    assert structured['current']['orders']['pedidos'] == 8 and structured['previous']['orders'] is None
    assert structured['current']['groups'][0]['totals']['account']['spend'] == '1234.50'


@pytest.mark.skipif(not (NODE and DATOS.is_file()), reason='needs Node and web/; the image runs web/widget-test.mjs instead')
def test_results_widget_paints_the_real_result_without_ids_or_emails(client, native):
    """The model still gets the native result; the widget names accounts «Cuenta N» and cleans free text."""
    _dealer(native, name=f'Cliente ana@example.test {identity(9)}', source=f'import_{identity(5)}')
    result = _rpc(client, _access(client), 'tools/call', {'name': 'get_analysis_dealer_results',
                  'arguments': {**BASE, 'month': '2026-10'}}).json()['result']
    structured = result['structuredContent']
    assert identity(9) in structured['project_name'] and structured['project_id'] == PROJECT
    script = ("import { resultados } from %s; let entrada = '';"
              "process.stdin.on('data', d => entrada += d).on('end', () => "
              "process.stdout.write(JSON.stringify(resultados(JSON.parse(entrada)))));") % json.dumps(DATOS.as_uri())
    shown = subprocess.run([NODE, '--input-type=module', '-e', script], input=json.dumps(structured),
                           capture_output=True, text=True, timeout=30, check=True).stdout.replace(' ', ' ')
    painted = json.loads(shown)
    assert painted['cliente'] == 'Cliente … …'
    assert painted['actual']['pedidos'] == {'valor': '8', 'fuente': 'import_… · 14 oct 2026'}
    assert painted['anterior']['pedidos']['valor'] == '—'  # no orders is not zero
    cuenta, = painted['cuentas']
    assert cuenta['nombre'] == 'Cuenta 1' and cuenta['avisos'] == []
    assert [(f['etiqueta'], f['actual'], f['anterior']) for f in cuenta['filas']] == [
        ('Leads', '41', '41'), ('Gasto', '1234,50 €', '1234,50 €'), ('CPL', '30,11 €', '30,11 €')]
    assert '@' not in shown and not re.search(r'[0-9a-f]{8}-?[0-9a-f]{4}', shown, re.I)
