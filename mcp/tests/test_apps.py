"""MCP Apps: the pieces and ads widgets are additions that never change the tool's result."""
import json
import re
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from test_oauth import _tokens, _register, _rpc
from test_m3_tools import native  # noqa: F401 (fixture)
from plane_mcp import apps

PROJECT = '11111111-1111-4111-8111-111111111111'
BUILT = Path('/service/plane_mcp/widgets/piezas.html')  # Only inside the image; tests mount the repo.
DATOS = Path(__file__).resolve().parents[1] / 'web/src/widgets/datos.js'
VITE_WIDGETS = DATOS.parents[2] / 'vite.widgets.config.mjs'
# The widgets the server serves, one per linked tool; the build must make exactly these.
SERVED = sorted({uri.removeprefix('ui://oiksys/').removesuffix('.html') for uri in apps.TOOLS.values()})
DATOS_ANUNCIOS = DATOS.with_name('datos-anuncios.js')
NODE = shutil.which('node')  # The image has no Node: there the widget's own suite (web/widget-test.mjs) covers it.


def _access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def test_only_the_tools_in_apps_tools_link_a_widget(client):
    catalog = {tool['name']: tool for tool in _rpc(client, _access(client), 'tools/list').json()['result']['tools']}
    assert catalog['whats_happening']['_meta'] == {'ui': {'resourceUri': 'ui://oiksys/piezas.html'}}
    assert catalog['get_analysis_wall']['_meta'] == {'ui': {'resourceUri': 'ui://oiksys/anuncios.html'}}
    assert catalog['get_analysis_dealer_results']['_meta'] == {'ui': {'resourceUri': 'ui://oiksys/resultados.html'}}
    linked = {name: tool['_meta']['ui']['resourceUri'] for name, tool in catalog.items() if 'ui' in (tool.get('_meta') or {})}
    assert linked == apps.TOOLS
    assert all(catalog[name]['annotations']['readOnlyHint'] for name in linked)


@pytest.mark.parametrize('name', ['piezas', 'anuncios', 'resultados'])
def test_widget_is_served_with_the_visible_name_and_no_network(client, tmp_path, monkeypatch, name):
    (tmp_path / f'{name}.html').write_text(
        '<!doctype html><html><head><meta name="oiksys-marca" content="__OIKSYS_MARCA__">'
        '<title>Widget · __OIKSYS_MARCA__</title></head><body></body></html>', encoding='utf-8')
    monkeypatch.setattr(apps, 'WIDGETS', tmp_path)
    access = _access(client)
    listed = _rpc(client, access, 'resources/list').json()['result']['resources']
    assert sorted((r['uri'], r['mimeType']) for r in listed) == [
        (uri, 'text/html;profile=mcp-app') for uri in sorted(set(apps.TOOLS.values()))]
    content, = _rpc(client, access, 'resources/read', {'uri': f'ui://oiksys/{name}.html'}).json()['result']['contents']
    assert content['mimeType'] == 'text/html;profile=mcp-app'
    assert content['_meta'] == {'ui': {'prefersBorder': True}}  # no csp: the host's default leaves no network
    assert '__OIKSYS_MARCA__' not in content['text']
    assert content['text'].count('OikSys') == 2


@pytest.mark.parametrize('name', ['piezas', 'anuncios', 'resultados'])
def test_widget_missing_from_the_build_is_an_error_not_an_empty_page(client, tmp_path, monkeypatch, name):
    monkeypatch.setattr(apps, 'WIDGETS', tmp_path)
    response = _rpc(client, _access(client), 'resources/read', {'uri': f'ui://oiksys/{name}.html'}).json()
    assert 'error' in response and 'result' not in response


def _whats_happening(client, monkeypatch, item):
    from plane_mcp import plane
    original = plane.transport
    started = item['state']['id']

    def respond(request):
        path = request.url.path
        if path.endswith('/states/'):
            return httpx.Response(200, json=[{'id': started, 'group': 'started'}])
        if path.endswith('/work-items/'):
            assert request.url.params['expand'] == 'state,assignees'
            return httpx.Response(200, json={'results': [item]})
        if path.endswith(('/activities/', '/comments/')):
            return httpx.Response(200, json={'results': []})
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return _rpc(client, _access(client), 'tools/call', {'name': 'whats_happening',
                'arguments': {'workspace_slug': 'demo', 'project_id': PROJECT}}).json()['result']


def test_the_tool_result_is_unchanged_by_the_widget(client, simulated_plane, monkeypatch):
    item = {'id': str(uuid4()), 'name': 'Creatividad VN', 'sequence_id': 12,
            'state': {'id': str(uuid4()), 'name': 'En diseño', 'group': 'started', 'color': '#3366ff'},
            'assignees': [{'id': str(uuid4()), 'display_name': 'ana', 'email': 'ana@example.test'}]}
    result = _whats_happening(client, monkeypatch, item)
    assert not result.get('isError') and 'ui' not in (result.get('_meta') or {})
    assert [block['type'] for block in result['content']] == ['text']
    row, = result['structuredContent']['results']
    assert row['state']['name'] == 'En diseño' and row['assignees'][0]['display_name'] == 'ana'


@pytest.mark.skipif(not (NODE and DATOS.is_file()), reason='needs Node and web/; the image runs web/widget-test.mjs instead')
def test_widget_never_paints_an_email_or_uuid_used_as_a_name(client, simulated_plane, monkeypatch):
    """The model still gets the native names; the widget's single cleaner (datos.js `visible`) hides them."""
    hidden = str(uuid4())
    item = {'id': str(uuid4()), 'name': f'Enviar a ana@example.test el {hidden}', 'sequence_id': 12,
            'state': {'id': str(uuid4()), 'name': hidden, 'group': 'started', 'color': '#3366ff'},
            'assignees': [{'id': str(uuid4()), 'display_name': 'ana@example.test'},
                          {'id': str(uuid4()), 'display_name': hidden.upper()},
                          {'id': str(uuid4()), 'display_name': f'id_{hidden}'},
                          {'id': str(uuid4()), 'display_name': f'x{hidden}y'},
                          {'id': str(uuid4()), 'display_name': f'{hidden.replace("-", "")}_n'},
                          {'id': str(uuid4()), 'display_name': 'Luis Sintético'}]}
    structured = _whats_happening(client, monkeypatch, item)['structuredContent']
    assert structured['results'][0]['assignees'][0]['display_name'] == 'ana@example.test'
    script = ("import { piezas } from %s; let entrada = '';"
              "process.stdin.on('data', d => entrada += d).on('end', () => "
              "process.stdout.write(JSON.stringify(piezas(JSON.parse(entrada)))));") % json.dumps(DATOS.as_uri())
    shown = subprocess.run([NODE, '--input-type=module', '-e', script], input=json.dumps(structured),
                           capture_output=True, text=True, timeout=30, check=True).stdout
    row, = json.loads(shown)['filas']
    assert (row['nombre'], row['estado']) == ('Enviar a … el …', None)
    assert row['responsables'] == ['id_…', 'x…y', '…_n', 'Luis Sintético']  # a UUID glued to `_` or a letter too
    assert '@' not in shown and not re.search(r'[0-9a-f]{8}-?[0-9a-f]{4}', shown, re.I)


@pytest.mark.skipif(not VITE_WIDGETS.is_file(), reason='needs web/')
def test_the_build_makes_exactly_the_widgets_the_server_serves():
    block = re.search(r'export const WIDGETS = \{(.*?)\};', VITE_WIDGETS.read_text(encoding='utf-8'), re.S).group(1)
    assert sorted(re.findall(r'^\s*(\w+):', block, re.M)) == SERVED


@pytest.mark.skipif(not BUILT.is_file(), reason='built widget exists only inside the image')
@pytest.mark.parametrize('name', SERVED)
def test_built_widget_is_one_self_contained_document(name):
    built = BUILT.with_name(f'{name}.html')
    # Without it the server answers «Widget unavailable»: an image built from an older tree than the one mounted.
    assert built.is_file(), f'the image lacks widgets/{name}.html: build it from the commit under test'
    html = built.read_text(encoding='utf-8')
    assert html.startswith('<!doctype html>') and html.count('__OIKSYS_MARCA__') == 2
    assert not re.search(r'<(script|link|img|iframe)\b[^>]*\b(src|href)=', html, re.I)
    assert '<script type="module">' in html and '<style>' in html
    assert len(html) < 1_000_000


def _node(module, function, value):
    script = ("import { %s } from %s; let entrada = '';"
              "process.stdin.on('data', d => entrada += d).on('end', () => "
              "process.stdout.write(JSON.stringify(%s(JSON.parse(entrada)))));") % (function, json.dumps(module.as_uri()), function)
    return subprocess.run([NODE, '--input-type=module', '-e', script], input=json.dumps(value),
                          capture_output=True, text=True, timeout=30, check=True).stdout


def _wall(client, native, rows):
    from test_m3_tools import BASE, PROJECT
    page = {'schema': 'analysis.wall.v1', 'project_id': PROJECT, 'project_name': 'Norte Sintética', 'count': len(rows),
            'next_cursor': None, 'periods': [], 'results': rows, 'totals': []}
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/')] = page
    return _rpc(client, _access(client), 'tools/call', {'name': 'get_analysis_wall', 'arguments': BASE}).json()['result']


def _wall_row(name):
    metric = {'currency': 'EUR', 'definition_id': str(uuid4()), 'data_origin': 'real',
              'period': {'from': '2026-10-01', 'to': '2026-10-14', 'timezone': 'Europe/Madrid'},
              'current': {'spend': '1234.50', 'leads': 40, 'cpl': '30.86'}, 'change': {'cpl_percent': -12.5}}
    return {'id': str(uuid4()), 'name': name, 'account_id': str(uuid4()), 'effective_status': 'ACTIVE',
            'metrics': [metric], 'verdict': {'class': 'good', 'source': 'jev'}}


def test_the_wall_result_is_unchanged_by_the_widget(client, native):
    result = _wall(client, native, [_wall_row('08/10 CUPRA Formentor')])
    assert not result.get('isError') and 'ui' not in (result.get('_meta') or {})
    assert [block['type'] for block in result['content']] == ['text']
    assert json.loads(result['content'][0]['text']) == result['structuredContent']
    row, = result['structuredContent']['results']
    assert (row['name'], row['spend'], row['leads'], row['cpl'], row['verdict']) == ('08/10 CUPRA Formentor', '1234.50', 40, '30.86', 'good')


@pytest.mark.skipif(not (NODE and DATOS_ANUNCIOS.is_file()), reason='needs Node and web/; the image runs web/widget-test.mjs instead')
def test_ads_widget_paints_the_wall_figures_and_never_an_email_or_uuid(client, native):
    hidden = str(uuid4())
    structured = _wall(client, native, [_wall_row('08/10 CUPRA Formentor'), _wall_row(f'Para ana@example.test {hidden}'),
                                        _wall_row(hidden.upper())])['structuredContent']
    assert structured['results'][1]['name'].startswith('Para ana@example.test')
    shown = _node(DATOS_ANUNCIOS, 'anuncios', structured).replace('\u00a0', ' ')
    painted = json.loads(shown)
    assert [row['nombre'] for row in painted['filas']] == ['08/10 CUPRA Formentor', 'Para … …', 'Sin nombre']
    assert painted['filas'][0]['grupos'] == [{'gasto': '1235 €', 'leads': '40', 'cpl': '30,86 €'}]
    assert painted['filas'][0]['veredicto'] == {'nombre': 'Bien', 'tono': 'good'}
    assert (painted['cliente'], painted['ventana'], painted['hayMas']) == ('Norte Sintética', '1 oct 2026 – 14 oct 2026', False)
    assert '@' not in shown and not re.search(r'[0-9a-f]{8}-?[0-9a-f]{4}', shown, re.I)
