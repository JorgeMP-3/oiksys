"""The tool that compares the analysis* reads through Analysis and through Anuncios.

Both sides are the real connector in process, with fake Plane/Analysis and Anuncios at the HTTP boundary (the doubles of
test_a8_anuncios): the «analysis» side with the switch off and the «anuncios» side with the reads on. The logic of
pages, rounding and exceptions is also tested with simulated sides, page by page.

Each block answers a finding of a review: 1) false `igual`, 2) data in the output, 3) coverage and rules by field, 4)
the tools without a route.
"""
import importlib.util
import re
from datetime import date
from pathlib import Path

import pytest

from plane_mcp.anuncios import ANALYSIS_ONLY, READS, WRITES
from test_a8_anuncios import fake, token, PREFIX, ANALYSIS, PNG  # noqa: F401  fixtures
from test_m3_tools import native, PROJECT, AD  # noqa: F401
from test_oauth import MCP_HEADERS, _rpc

ROOT = Path(__file__).parent.parent
spec = importlib.util.spec_from_file_location('comparar_anuncios', ROOT / 'tools' / 'comparar_anuncios.py')
arnes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(arnes)

PROPOSAL = '99999999-9999-4999-8999-999999999999'
ACCOUNT = '55555555-5555-4555-8555-555555555555'
CONTEXTO = arnes.Contexto('synthetic', PROJECT, AD, desde=date(2026, 10, 3), hasta=date(2026, 11, 1))


def proposal(**extra):
    return {'id': PROPOSAL, 'account_id': ACCOUNT, 'ad_id': AD, 'state': 'proposed', 'rule': 'P2', 'change_bps': -2000,
            'revision': 1, 'generated_on': '2026-11-02', 'created_at': '2026-11-02T06:00:00Z', 'decided_at': None,
            'evidence': {'verdict': 'bad'}, 'decisions': [], **extra}


@pytest.fixture
def lados(client, token, fake):
    headers = {**MCP_HEADERS, 'Authorization': f'Bearer {token}', 'MCP-Protocol-Version': arnes.PROTOCOL}
    posts = []

    def side(names):
        def post(body):
            fake['switch'](*names)  # the same connector, with its side's switch
            posts.append(body)
            return client.post('/mcp', headers=headers, json=body)
        return post
    return arnes.Lado('analysis', side(())), arnes.Lado('anuncios', side(sorted(READS))), posts


@pytest.fixture
def propuestas(native, fake):
    native['routes'][('GET', ANALYSIS + 'proposals/')] = {
        'schema_version': 'analysis.proposals.v1', 'project_id': PROJECT, 'results': [proposal()],
        'next_cursor': None, 'can_decide': True}
    fake['routes'][f'{PREFIX}/{PROJECT}/proposals'] = {
        'schema_version': 'oiksys-ads.propuestas.v1', 'client_id': PROJECT, 'results': [proposal()],
        'next_cursor': None, 'can_decide': True}
    return native['routes'][('GET', ANALYSIS + 'proposals/')], fake['routes'][f'{PREFIX}/{PROJECT}/proposals']


@pytest.fixture
def imagen(monkeypatch, fake):
    from plane_mcp.mcp_server import PlaneMCP

    async def image(self, path):
        return 'image/png', PNG
    monkeypatch.setattr(PlaneMCP, 'image', image)
    fake['routes'][f'{PREFIX}/{PROJECT}/ads/{AD}/images/0/list'] = PNG


class Paginas(arnes.Lado):
    """A simulated side: returns the page of each cursor (None is the first) and notes what was asked."""

    def __init__(self, nombre, paginas):
        super().__init__(nombre, None)
        self.paginas, self.pedidas = paginas, []

    def llamar(self, name, arguments):
        self.pedidas.append(arguments.get('cursor'))
        return self.paginas[arguments.get('cursor')]


def pagina(rows, cursor=None, **extra):
    return {'schema_version': 'x', 'project_id': PROJECT, 'results': rows, 'next_cursor': cursor, **extra}


def leer_y_comparar(name, a, b):
    (left, motivos_a), (right, motivos_b) = a.leer(name, {}), b.leer(name, {})
    parcial = {f'analysis: {m}' for m in motivos_a} | {f'anuncios: {m}' for m in motivos_b}
    return arnes.comparar_lectura(name, left, right, parcial)


# The tool's own words; everything else in a line has to be a field of the tool.
PALABRAS = {'igual', 'difiere', 'parcial', 'error', 'omitida', 'falta', 'anuncio', 'linea', 'excepciones', 'solo',
            'analysis', 'anuncios', 'herramienta', 'elementos', 'tipo', 'cursor', 'sin', 'seguir', 'en', 'repetido',
            'salida', 'recortada', 'baja', 'limite', 'más', 'de', 'páginas', 'http', 'jsonrpc', 'red'}


def palabras(line):
    return set(re.findall(r'[^\W\d][\w]*', line.replace(arnes.CLAVE, ' ')))


# The tools it covers --------------------------------------------------------------------------------------------------

def test_covers_every_routable_read_with_detail_and_a_page_size():
    calls = arnes.llamadas(CONTEXTO)
    assert set(calls) == READS and len(READS) == 22 and len(WRITES) == 9
    assert not set(calls) & WRITES
    sin_anuncio = arnes.llamadas(arnes.Contexto('synthetic', PROJECT))
    assert sin_anuncio['get_analysis_ad'] == sin_anuncio['get_analysis_ad_image'] == 'omitida (falta --anuncio)'
    # The detail where it is accepted (the whole data, without shortened texts) and the page size in the paged ones.
    assert all(calls[name]['detail'] is True for name in arnes.CON_DETALLE if isinstance(calls[name], dict))
    assert all(calls[name]['limit'] == arnes.LIMITE for name in arnes.PAGINADAS)
    assert set(arnes.PAGINADAS) <= READS and arnes.CON_DETALLE <= READS
    with pytest.raises(ValueError):
        arnes.Contexto('synthetic', PROJECT, limite=51)


# 1. No false `igual`: what is missing on one side, or null against absent, is a difference ----------------------------

def test_a_field_on_one_side_only_is_a_difference():
    diff = arnes.comparar({'spend': 5}, {}, 'get_analysis_totals')
    assert arnes.veredicto(diff) == 'difiere spend:solo-analysis'
    diff = arnes.comparar({}, {'spend': 5}, 'get_analysis_totals')
    assert arnes.veredicto(diff) == 'difiere spend:solo-anuncios'


def test_null_against_absent_is_a_difference_and_null_against_a_value_too():
    assert arnes.veredicto(arnes.comparar({'reason': None}, {}, 'get_analysis_accuracy')) == 'difiere reason:solo-analysis'
    assert arnes.veredicto(arnes.comparar({}, {'reason': None}, 'get_analysis_accuracy')) == 'difiere reason:solo-anuncios'
    assert arnes.veredicto(arnes.comparar({'reason': None}, {'reason': 'x'}, 'get_analysis_accuracy')) == 'difiere reason'
    assert arnes.veredicto(arnes.comparar({'reason': None}, {'reason': None}, 'get_analysis_accuracy')) == 'igual'


def test_exceptions_are_explicit_per_tool_and_field_with_a_reason():
    for name, rules in arnes.EXCEPCIONES.items():
        assert name in READS
        for path, (kind, reason) in rules.items():
            assert kind in ('ignorar', 'solo-anuncios') and len(reason) > 30, (name, path)
            # The path only uses fields the tool can name: an exception never names a piece of data.
            assert all(s in arnes.CAMPOS[name] for s in re.split(r'\.|\[\]', path) if s), (name, path)
    # `url` and `evidence_hash` are not ignored in general: only the page's thumbnail, with its reason.
    ignored = {(n, p) for n, rules in arnes.EXCEPCIONES.items() for p in rules}
    assert not [p for _, p in ignored if p.split('.')[-1] in ('url', 'evidence_hash')]
    assert {p for n, p in ignored if 'thumbnail' in p or 'images' in p} == {
        'ad.thumbnail', 'ad.creative.images[].list', 'ad.creative.images[].detail'}


def test_an_exception_only_covers_its_tool_and_its_side():
    # `mode` can be missing in Analysis in the proposals (Anuncios envelope), but not the other way round, nor with
    # another value.
    left, right = {'schema_version': 'a', 'results': []}, {'schema_version': 'b', 'mode': 'ads', 'results': []}
    assert arnes.veredicto(arnes.comparar(left, right, 'list_analysis_proposals')) == 'igual [excepciones: mode, schema_version]'
    assert arnes.veredicto(arnes.comparar(right, left, 'list_analysis_proposals')) == 'difiere mode:solo-analysis [excepciones: schema_version]'
    assert arnes.veredicto(arnes.comparar({'mode': 'x'}, {'mode': 'ads'}, 'list_analysis_proposals')) == 'difiere mode'
    # In a tool without that exception, the same field is a difference.
    assert arnes.veredicto(arnes.comparar({}, {'mode': 'ads'}, 'get_analysis_accuracy')) == 'difiere mode:solo-anuncios'
    # An exception that covers nothing is not announced.
    assert arnes.veredicto(arnes.comparar({'schema_version': 'a'}, {'schema_version': 'a'}, 'list_analysis_proposals')) == 'igual'


def test_cli_exits_1_unless_everything_compared_igual(monkeypatch, tmp_path, capsys):
    credential = tmp_path / 'token'
    credential.write_text('t' * 40)
    args = ['--analysis', 'http://a/mcp', '--anuncios', 'http://b/mcp', '--analysis-token-file', str(credential),
            '--anuncios-token-file', str(credential), '--identidad-sintetica-confirmada', '--workspace', 'synthetic', '--proyecto', PROJECT]
    for line, code in (('igual', 0), ('difiere spend:solo-analysis', 1), ('parcial (x)', 1), ('error analysis: red', 1)):
        monkeypatch.setattr(arnes, 'ejecutar', lambda *a, line=line: [
            ('get_analysis_totals', line), ('create_analysis_comment', 'excluida (escritura)'),
            ('get_analysis_ad', 'omitida (falta --anuncio)'), ('list_analysis_history', 'sin ruta (legado, no se migra)')])
        assert arnes.main(args) == code
        assert 'sin ruta 1' in capsys.readouterr().out


# 2. No data in the output: only known fields are named ----------------------------------------------------------------

def test_dynamic_keys_never_reach_the_output():
    a = {'windows': {'cliente_secreto': {'spend': '1.00'}}, 'facets': {'2026-11-02': 1, PROJECT: 2}}
    b = {'windows': {'cliente_secreto': {'spend': '2.00'}}, 'facets': {'2026-11-02': 2, PROJECT: 2}, 'Toyota VN': 1}
    line = arnes.veredicto(arnes.comparar(a, b, 'get_analysis_heatmap'))
    assert line == 'difiere <clave>:solo-anuncios, facets.<clave>, windows.<clave>.spend'
    for value in ('cliente_secreto', '2026-11-02', PROJECT, 'Toyota'):
        assert value not in line
    # A tool without a list of fields names nothing.
    assert arnes.veredicto(arnes.comparar({'spend': 1}, {'spend': 2}, 'otra')) == 'difiere <clave>'


def test_a_lowercase_data_key_that_looks_like_a_field_is_still_a_clave():
    # The failure found in review: a lower-case key shaped like a field came out as it was.
    a = {'groups': [{'id': 'g', 'cliente_secreto': {'spend': 1}}]}
    b = {'groups': [{'id': 'g', 'cliente_secreto': {'spend': 2}}]}
    assert arnes.veredicto(arnes.comparar(a, b, 'get_analysis_series')) == 'difiere groups[].<clave>.spend'


def test_parcial_reasons_name_only_known_fields():
    a = {'cohorts': [{'id': 'c', 'groups': [{'id': 'g', 'examples': {'items': [], 'next_cursor': 'tok-secreto'}}]}],
         'cliente_x': {'next_cursor': 'otro'}}
    line = arnes.comparar_lectura('get_analysis_creative_patterns', a, a)
    assert line.startswith('parcial (') and 'tok-secreto' not in line and 'cliente_x' not in line
    assert 'cohorts[].groups[].examples.next_cursor' in line and '<clave>.next_cursor' in line
    assert palabras(line) <= arnes.CAMPOS['get_analysis_creative_patterns'] | PALABRAS


# 3. Complete coverage, or `parcial` -----------------------------------------------------------------------------------

def test_follows_every_page_on_both_sides_and_sees_a_difference_on_page_two():
    rows = [{'id': f'r{i}', 'state': 'proposed'} for i in range(3)]
    a = Paginas('analysis', {None: pagina(rows[:2], '2'), '2': pagina(rows[2:])})
    b = Paginas('anuncios', {None: pagina(rows[:1], 'x1'), 'x1': pagina(rows[1:2], 'x2'),
                             'x2': pagina([{**rows[2], 'state': 'dismissed'}])})
    assert leer_y_comparar('list_analysis_proposals', a, b) == 'difiere results[].state'
    assert a.pedidas == [None, '2'] and b.pedidas == [None, 'x1', 'x2']
    # The same rows in pages of another size: igual, because they are compared all together.
    b.paginas['x2'] = pagina(rows[2:])
    assert leer_y_comparar('list_analysis_proposals', a, b) == 'igual'


def test_a_reading_that_cannot_be_completed_is_parcial_never_igual(monkeypatch):
    same = pagina([{'id': 'r'}], 'mismo')
    a = Paginas('analysis', {None: same, 'mismo': same})
    b = Paginas('anuncios', {None: same, 'mismo': same})
    assert leer_y_comparar('list_analysis_proposals', a, b) == 'parcial (analysis: cursor repetido, anuncios: cursor repetido)'
    monkeypatch.setattr(arnes, 'MAX_PAGINAS', 3)
    endless = {None: pagina([{'id': 0}], '1'), **{str(i): pagina([{'id': i}], str(i + 1)) for i in range(1, 9)}}
    a, b = Paginas('analysis', endless), Paginas('anuncios', endless)
    assert leer_y_comparar('list_analysis_proposals', a, b) == 'parcial (analysis: más de 3 páginas, anuncios: más de 3 páginas)'
    assert len(a.pedidas) == 3
    # A page the connector shortened (even the middle one), too.
    pages = {None: pagina([{'id': 1}], '2'), '2': pagina([{'id': 2}], '3', truncated_fields=['results[0].name']),
             '3': pagina([{'id': 3}])}
    assert leer_y_comparar('list_analysis_proposals', Paginas('analysis', pages), Paginas('anuncios', pages)) == (
        'parcial (analysis: salida recortada, baja --limite, anuncios: salida recortada, baja --limite)')
    # And the differences it did see are said all the same, without that making it igual.
    left = {'truncated_fields': ['x'], 'count': 1}
    assert arnes.comparar_lectura('get_analysis_totals', left, {'count': 2}) == (
        'parcial (analysis: salida recortada, baja --limite); difiere count')


def test_only_amounts_are_rounded_everything_else_is_exact():
    a = {'groups': [{'id': 'g', 'totals': {'ad': {'spend': '120.00', 'cpl': '30', 'leads': 4, 'ctr': '1.56',
                                                    'impressions': 9000}}}]}
    rounded = {'groups': [{'id': 'g', 'totals': {'ad': {'spend': 120.004, 'cpl': '30.00', 'leads': 4, 'ctr': '1.56',
                                                          'impressions': 9000}}}]}
    assert arnes.veredicto(arnes.comparar(a, rounded, 'get_analysis_totals')) == 'igual'
    for field, value in (('ctr', '1.560'), ('leads', 4.4), ('impressions', '9000'), ('spend', '120.01'), ('leads', True)):
        other = {'groups': [{'id': 'g', 'totals': {'ad': {**a['groups'][0]['totals']['ad'], field: value}}}]}
        assert arnes.veredicto(arnes.comparar(a, other, 'get_analysis_totals')) == f'difiere groups[].totals.ad.{field}'
    # The other numbers, exact even if they look like amounts in another tool.
    assert arnes.veredicto(arnes.comparar({'change_bps': -2000}, {'change_bps': -2000.4}, 'list_analysis_proposals')) == 'difiere change_bps'
    # Times are compared as an instant.
    assert arnes.veredicto(arnes.comparar({'created_at': '2026-11-02T06:00:00Z'},
                                          {'created_at': '2026-11-02T07:00:00+01:00'}, 'list_analysis_comments')) == 'igual'


def test_url_and_evidence_hash_are_compared_except_the_ad_thumbnail():
    assert arnes.veredicto(arnes.comparar({'evidence_hash': 'a' * 64}, {'evidence_hash': 'b' * 64},
                                          'get_analysis_creative_patterns')) == 'difiere evidence_hash'
    wall = {'results': [{'id': AD, 'thumbnail': {'url': '/a'}}]}
    assert arnes.veredicto(arnes.comparar(wall, {'results': [{'id': AD, 'thumbnail': {'url': '/b'}}]},
                                          'get_analysis_wall')) == 'difiere results[].thumbnail.url'
    ad = {'ad': {'id': AD, 'thumbnail': {'url': '/a', 'reason': 'served_by_plane'},
                 'creative': {'images': [{'index': 0, 'list': {'url': '/a'}, 'detail': None}], 'image_count': 1}}}
    ours = {'ad': {'id': AD, 'thumbnail': {'url': None, 'reason': 'served_by_anuncios'},
                   'creative': {'images': [{'index': 0}], 'image_count': 1}}}
    assert arnes.veredicto(arnes.comparar(ad, ours, 'get_analysis_ad')) == (
        'igual [excepciones: ad.creative.images[].detail, ad.creative.images[].list, ad.thumbnail]')
    ours['ad']['creative']['image_count'] = 2
    assert arnes.veredicto(arnes.comparar(ad, ours, 'get_analysis_ad')).startswith('difiere ad.creative.image_count')


def test_lists_without_identity_are_multisets():
    a = {'reasons': [{'code': 'x', 'n': 1}, {'code': 'y', 'n': 2}], 'not_measured': ['b', 'a', 'a']}
    b = {'reasons': [{'n': 2, 'code': 'y'}, {'code': 'x', 'n': 1}], 'not_measured': ['a', 'b', 'a']}
    assert arnes.veredicto(arnes.comparar(a, b, 'get_analysis_accuracy')) == 'igual'
    b['not_measured'] = ['a', 'b', 'b']  # mismos valores, otras repeticiones
    assert arnes.veredicto(arnes.comparar(a, b, 'get_analysis_accuracy')) == 'difiere not_measured[]:elementos'
    # Amounts are also rounded inside a list without identity.
    cells = {'cells': [{'hour': 1, 'weekday': 0, 'spend': '1.00'}, {'hour': 1, 'weekday': 1, 'spend': '2.00'}]}
    other = {'cells': [{'hour': 1, 'weekday': 1, 'spend': 2}, {'hour': 1, 'weekday': 0, 'spend': 1.001}]}
    assert arnes.veredicto(arnes.comparar(cells, other, 'get_analysis_heatmap')) == 'igual'
    # With an identity, the order does not count and the missing elements do.
    rows = {'results': [{'id': 1, 'state': 'a'}, {'id': 2, 'state': 'b'}]}
    assert arnes.veredicto(arnes.comparar(rows, {'results': rows['results'][::-1]}, 'list_analysis_proposals')) == 'igual'
    assert arnes.veredicto(arnes.comparar(rows, {'results': rows['results'][:1]}, 'list_analysis_proposals')) == 'difiere results[]:elementos'


def test_type_differences():
    diff = arnes.comparar({'a': [1, 2], 'b': [{'x': 1}], 'c': {'d': 1}}, {'a': [1], 'b': [{'x': 1}, {'x': 2}], 'c': 'd'})
    assert diff.rutas == {'<clave>[]:elementos', '<clave>:tipo'}


# Through both real connectors -----------------------------------------------------------------------------------------

def test_full_run_never_writes_and_never_prints_data(lados, native, fake, propuestas, imagen):
    analysis, anuncios, posts = lados
    lines = arnes.ejecutar(analysis, anuncios, CONTEXTO)
    result = dict(lines)
    assert [name for name, _ in lines] == sorted(READS) + sorted(WRITES) + sorted(ANALYSIS_ONLY) + sorted(arnes.SIN_RUTA)
    # The same proposals: igual, with the two exceptions of the Anuncios envelope named.
    assert result['list_analysis_proposals'] == 'igual [excepciones: mode, schema_version]'
    assert result['get_analysis_ad_image'] == 'igual'  # the same bytes and type
    # The fake Anuncios does not serve the wall: an error on the Anuncios side, never an empty «igual».
    assert result['get_analysis_wall'] == 'error anuncios: herramienta'
    assert result['get_analysis_creative_patterns'] == 'omitida (falta --linea)'
    assert all(result[name] == 'excluida (escritura)' for name in WRITES)
    assert all(result[name] == 'excluida (Meta)' for name in ANALYSIS_ONLY)
    assert all(result[name].startswith('sin ruta (') for name in arnes.SIN_RUTA)
    # No call writes: only tools/list and tools/call of reads, and both fakes only receive GET.
    assert {body['method'] for body in posts} == {'tools/list', 'tools/call'}
    assert {body['params']['name'] for body in posts if body['method'] == 'tools/call'} <= READS
    assert {request.method for request in fake['calls']} == {'GET'}
    assert {request.method for request in native['calls']} == {'GET'}
    # No data: no UUID of clients or ads, no values; each name in the output is a known field or <clave>.
    text = '\n'.join(f'{n}: {line}' for n, line in lines)
    for value in (PROJECT, AD, PROPOSAL, ACCOUNT, 'P2', '-2000', 'synthetic'):
        assert value not in text
    for name, line in lines:
        if name in READS:
            assert palabras(line) <= arnes.CAMPOS[name] | PALABRAS, (name, line)


def test_difiere_names_the_fields_not_the_values(lados, propuestas):
    _, ours = propuestas
    ours['results'] = [proposal(change_bps=-1500, evidence={'verdict': 'good'})]
    analysis, anuncios, _ = lados
    [(name, line)] = [item for item in arnes.ejecutar(analysis, anuncios, CONTEXTO) if item[0] == 'list_analysis_proposals']
    assert line == 'difiere results[].change_bps, results[].evidence.verdict [excepciones: mode, schema_version]'
    assert '1500' not in line and 'good' not in line


def test_through_the_mcp_a_cursor_that_never_ends_is_parcial(lados, propuestas):
    # Both fakes always return the same page with a cursor: the tool follows it and does not take the read as good.
    for route in propuestas:
        route['next_cursor'] = '1'
    analysis, anuncios, posts = lados
    [(_, line)] = [item for item in arnes.ejecutar(analysis, anuncios, CONTEXTO) if item[0] == 'list_analysis_proposals']
    assert line == 'parcial (analysis: cursor repetido, anuncios: cursor repetido) [excepciones: mode, schema_version]'
    pages = [body['params']['arguments'] for body in posts
             if body['method'] == 'tools/call' and body['params']['name'] == 'list_analysis_proposals']
    assert [args.get('cursor') for args in pages] == [None, '1', None, '1']


def test_error_when_anuncios_is_down(lados, fake, propuestas):
    fake['status'] = 503
    analysis, anuncios, _ = lados
    result = dict(arnes.ejecutar(analysis, anuncios, CONTEXTO))
    assert result['list_analysis_proposals'] == 'error anuncios: herramienta'
    # With Anuncios down no read is igual or difiere: all are an error on its side.
    compared = [line for line in result.values() if not line.startswith(('excluida', 'omitida', 'sin ruta'))]
    assert len(compared) == len(READS) - 1 and all(line.startswith('error ') and 'anuncios: herramienta' in line for line in compared)


def test_refuses_a_tool_that_is_not_announced_read_only():
    sent = []

    class Response:
        status_code = 200

        def __init__(self, body):
            self.body = body

        def json(self):
            return self.body

    def post(body):
        sent.append(body['method'])
        return Response({'jsonrpc': '2.0', 'id': body['id'], 'result': {'tools': [
            {'name': 'list_analysis_proposals', 'annotations': {'readOnlyHint': False}}]}})
    side = arnes.Lado('anuncios', post)
    for name in ('list_analysis_proposals', 'create_analysis_comment'):
        with pytest.raises(arnes.ErrorLado):
            side.llamar(name, {})
    assert sent == ['tools/list']  # never a tools/call


# 4. The tools without a route and the runbook -------------------------------------------------------------------------

def test_every_analysis_tool_is_compared_excluded_or_has_a_destination(client, token):
    tools = _rpc(client, token, 'tools/list', {}).json()['result']['tools']
    analysis_tools = {t['name'] for t in tools if 'analysis' in t['name'] or t['name'] == 'get_winning_ads'}
    groups = (READS, WRITES, ANALYSIS_ONLY, frozenset(arnes.SIN_RUTA))
    assert sum(map(len, groups)) == len(analysis_tools) == 34
    assert frozenset().union(*groups) == analysis_tools
    assert not arnes.SIN_RUTA


def test_runbook_names_who_authorizes_and_where_each_unrouted_tool_goes():
    text = (ROOT / 'docs' / 'runbooks' / 'comparar-analysis-anuncios.md').read_text(encoding='utf-8')
    expected = {}
    assert set(expected) == set(arnes.SIN_RUTA)
    for name, where in expected.items():
        [row] = [line for line in text.splitlines() if f'`{name}`' in line and line.startswith('|')]
        assert where in row and where in arnes.SIN_RUTA[name]
    assert 'Whoever administers the installation authorizes the live read' in text
    assert 'synthetic person' in text and 'its own state volume' in text


# The command line -----------------------------------------------------------------------------------------------------

def test_cli_refuses_the_same_mcp_twice_and_bad_windows(tmp_path, capsys):
    credential = tmp_path / 'token'
    credential.write_text('t' * 40)
    base = ['--analysis-token-file', str(credential), '--anuncios-token-file', str(credential),
            '--identidad-sintetica-confirmada', '--workspace', 'synthetic', '--proyecto', PROJECT]
    with pytest.raises(SystemExit) as exc:
        arnes.main(['--analysis', 'http://jaula:8000/mcp', '--anuncios', 'http://jaula:8000/mcp/', *base])
    assert exc.value.code == 2
    for extra in (['--desde', '2026-11-02', '--hasta', '2026-11-01'], ['--limite', '0']):
        with pytest.raises(SystemExit) as exc:
            arnes.main(['--analysis', 'http://a/mcp', '--anuncios', 'http://b/mcp', *base, *extra])
        assert exc.value.code == 2
    credential.write_text('con espacios')
    with pytest.raises(SystemExit):
        arnes.main(['--analysis', 'http://a/mcp', '--anuncios', 'http://b/mcp', *base])
    assert 't' * 40 not in capsys.readouterr().err


def test_sin_datos_nunca_es_igual_ni_oculta_una_diferencia():
    empty = {'results': []}
    assert arnes.comparar_lectura('list_analysis_proposals', empty, empty) == 'sin datos'
    assert arnes.comparar_lectura('list_analysis_proposals', empty, {'results': [{'id': AD}]}).startswith('difiere')
    assert arnes.comparar_lectura('list_analysis_proposals', empty, empty, {'cursor sin seguir'}).startswith('parcial')
    assert arnes.comparar_lectura('get_analysis_crm_gap_alert', {'status': 'not_calculable'},
                                  {'status': 'not_calculable'}) == 'sin datos'


def test_cli_needs_synthetic_confirmation(tmp_path):
    token = tmp_path / 'token'
    token.write_text('t' * 40)
    with pytest.raises(SystemExit):
        arnes.main(['--analysis', 'http://a/mcp', '--anuncios', 'http://b/mcp', '--analysis-token-file', str(token),
                    '--anuncios-token-file', str(token), '--workspace', 'synthetic', '--proyecto', PROJECT])


@pytest.mark.parametrize('name,first,second,field', [
    ('get_analysis_dealer_results', {'current': {'orders': {'pedidos': 1}}},
                                    {'current': {'orders': {'pedidos': 2}}}, 'pedidos'),
    ('get_analysis_crm_gap_alert', {'status': 'clear'}, {'status': 'alert'}, 'status'),
    ('get_analysis_ad_link', {'current_revision': 1}, {'current_revision': 2}, 'current_revision'),
])
def test_new_readings_report_field_differences(name, first, second, field):
    assert field in arnes.comparar_lectura(name, first, second)
    assert arnes.comparar_lectura(name, first, second).startswith('difiere')


def test_new_link_writes_are_excluded():
    assert {'link_analysis_ad', 'unlink_analysis_ad', 'update_analysis_verdict_settings'} <= WRITES
    assert not {'link_analysis_ad', 'unlink_analysis_ad'} & arnes.llamadas(CONTEXTO).keys()


def test_paginacion_incompleta_no_da_igual():
    for value in ({'results': [], 'has_more': True}, {'results': None},
                  {'results': [], 'next_cursor': 'second'}):
        pages = {None: value, 'second': {'results': [], 'nested': {'next_cursor': 'hidden'}}}
        result = leer_y_comparar('list_analysis_proposals', Paginas('analysis', pages), Paginas('anuncios', pages))
        assert result.startswith('parcial')
