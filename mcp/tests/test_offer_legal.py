"""The MCP copies backend legal text verbatim; it never authors a headline."""
from plane_mcp.tools._offer_display import present


def test_sheet_preserves_its_revision_and_uses_backend_text_without_local_requirements():
    sheet = {'data': {}, 'provenance': {}, 'offer_type': 'vo', 'revision': 7,
             'calculations': {'derived': {}, 'checks': [], 'incomplete': []}}
    legal = {'template_id': 'native-template', 'revision': 2, 'headline': 'Línea nativa “literal”',
             'legal': 'Legal nativo.\nCon su puntuación.', 'missing': [], 'unmet': [], 'checks': []}
    result = present(sheet, legal)
    assert result['headline'] == legal['headline'] and result['legal'] == legal['legal']
    assert result['revision'] == 7 and result['legal_revision'] == 2
    assert result['legal_status'] == 'generado'


def test_provided_legal_update_and_confirmation_use_revision_checked_undo(client, access, offer_plane):
    text = '  Condiciones del servicio. 12 m² ‑ literal.  '
    result = call(client, access, 'update_offer_sheet', fields={'provided_legal': text},
        provenance={'provided_legal': {'source': 'description', 'status': 'doubt'}}, expected_revision=1)
    assert result['result']['data']['provided_legal'] == text
    assert result['result']['revision'] == 2
    result = call(client, access, 'update_offer_sheet', fields={},
        provenance={'provided_legal': {'source': 'description', 'status': 'confirmed'}}, expected_revision=2)
    assert result['result']['revision'] == 3
    assert result['result']['provenance']['provided_legal']['status'] == 'confirmed'
    from test_oauth import _call
    _call(client, access, 'undo_change', {'action_id': result['action_id']})
    assert offer_plane['sheet']['data']['provided_legal'] == text
    assert offer_plane['sheet']['provenance']['provided_legal']['status'] == 'doubt'


def test_check_offer_preserves_provided_legal_warnings_and_forwards_doubt_provenance(client, access, offer_plane, monkeypatch):
    import json
    text = '  TAE: 9,95 %. CO₂ ≤ •.  '
    sources = {'financed_price': {'source': 'manual', 'status': 'doubt'}}
    diagnostics = {'derived': {}, 'incomplete': [], 'checks': [
        {'code': 'provided_legal_mismatch', 'field': 'tae_pct', 'declared': '9.95', 'calculated': '9.10', 'against': 'calculated'},
        {'code': 'unsupported_character', 'field': 'provided_legal', 'declared': '≤', 'calculated': '', 'context': 'CO₂ ≤ •'}],
        'probable_origins': [{'code': 'probable_origin', 'field': 'financed_price', 'affected': ['financed_amount', 'tae_pct']}]}
    original = plane.transport.handler
    def respond(request):
        if request.url.path == PATH + 'offer/check/':
            body = json.loads(request.content)
            assert body['data']['provided_legal'] == text and body['provenance'] == sources
            return httpx.Response(200, json={**body, 'calculations': diagnostics})
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = call(client, access, 'check_offer', offer_type='vo',
        fields={'provided_legal': text, 'financed_price': '28000.00'}, provenance=sources)
    assert result['calculations'] == diagnostics
    assert offer_plane['sheet']['revision'] == 1


import pytest
import httpx
from plane_mcp import plane
from test_offers import offer_plane, access, call, levels, GOLD, PATH, MANUAL
from test_m2_tools import fake


def test_offer_read_retries_once_when_a_save_changes_the_model_before_legal(client, access, offer_plane, monkeypatch):
    offer_plane['sheet']['data']['model'] = 'Risco'
    original = plane.transport.handler
    legal_reads = []
    def respond(request):
        if request.url.path == PATH + 'offer/legal/':
            legal_reads.append(request)
            if len(legal_reads) == 1:
                offer_plane['sheet']['revision'] = 2
                offer_plane['sheet']['data']['model'] = 'Faro'
                offer_plane['legal']['legal'] = 'Legal del Faro.'
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = call(client, access, 'get_offer_sheet')
    assert result['data']['model'] == 'Faro' and result['revision'] == 2
    assert result['legal'] == 'Legal del Faro.' and result['legal_status'] == 'generado'
    assert len(legal_reads) == 2


def test_two_changes_during_offer_read_return_a_clear_error_without_a_mixed_offer(client, access, offer_plane, monkeypatch):
    from test_offers import BASE, error
    original = plane.transport.handler
    def respond(request):
        if request.url.path == PATH + 'offer/legal/':
            offer_plane['sheet']['revision'] += 1
            offer_plane['legal']['legal'] = 'Legal de otra revisión; no publicar.'
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = error(client, access, 'get_offer_sheet', BASE)
    assert 'offer_changed_during_read' in result and 'get_offer_sheet' in result
    assert 'Legal de otra revisión' not in result
    assert [r.url.path for r in offer_plane['requests']] == [PATH + suffix for suffix in
        ('offer/', 'offer/legal/', 'offer/', 'offer/legal/')]


@pytest.mark.parametrize('offer_revision', [None, False, '1'])
def test_missing_or_invalid_legal_offer_revision_never_passes_the_pair_check(client, access, offer_plane, monkeypatch, offer_revision):
    from test_offers import BASE, error
    original = plane.transport.handler
    if offer_revision is False:
        offer_plane['sheet']['revision'] = 0
    def respond(request):
        response = original(request)
        if request.url.path == PATH + 'offer/legal/':
            return httpx.Response(200, json={**response.json(), 'offer_revision': offer_revision})
        return response
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = error(client, access, 'get_offer_sheet', BASE)
    assert 'offer_changed_during_read' in result
    assert len(offer_plane['requests']) == 4


@pytest.mark.parametrize('tool', ['get_offer_sheet', 'get_offer_legal'])
def test_equipment_offer_text_survives_the_mcp_protocol_under_read_consent(client, access, offer_plane, tool):
    levels(access, 'read')
    offer_plane['attachment_pages'] = True
    result = call(client, access, tool)
    assert result['headline'] == GOLD['headline']
    assert result['legal'] == GOLD['legal']
    assert result['legal_status'] == 'generado'
    assert result['missing'] == result['unmet'] == result['checks'] == []
    if tool == 'get_offer_legal':
        assert [(r.method, r.url.path) for r in offer_plane['requests']] == [('GET', PATH + 'offer/legal/')]
        assert result['schema_version'] == 'offer-legal.v1'
        assert result['offer_revision'] == offer_plane['sheet']['revision']
        assert not {'data', 'attachments', 'fields', 'calculations'} & result.keys()


@pytest.mark.parametrize('tool', ['get_offer_sheet', 'get_offer_legal'])
@pytest.mark.parametrize('problem,status', [
    ('missing', 'faltan_datos'), ('condition', 'condicion_no_cumplida'),
    ('template_missing', 'sin_plantilla'), ('template_ambiguous', 'sin_plantilla'),
    ('offer_missing', 'faltan_datos'), ('mismatch', 'descuadre')])
def test_backend_absences_conditions_and_bad_tae_are_preserved(client, access, offer_plane, tool, problem, status):
    native = offer_plane['legal']
    if problem == 'mismatch':
        native['legal'] = GOLD['legal'].replace('TAE: 9,10 %.', 'TAE: 9,01 %.')
        native['checks'] = [{'field': 'tae_pct', 'code': 'mismatch', 'declared': '9.01', 'calculated': '9.10'}]
        # The sheet's calculations deliberately differ: the legal endpoint owns these checks.
        assert offer_plane['sheet']['calculations']['checks'] == []
    else:
        native.update(headline='', legal='', template_id=None, revision=0)
        if problem == 'missing':
            native['missing'] = ['opening_fee_financed', 'engine']
        elif problem == 'condition':
            native['unmet'] = [{'template_id': 'equipamiento', 'template_name': 'Equipamiento',
                'field': 'opening_fee_financed', 'equals': False,
                'message': 'Esta plantilla requiere comisión de apertura no financiada.'}]
        else:
            native['error'] = problem
    result = call(client, access, tool)
    assert result['legal_status'] == status
    for key in ('headline', 'legal', 'missing', 'unmet', 'checks'):
        assert result[key] == native[key]
    if problem == 'mismatch':
        assert 'TAE: 9,01 %.' in result['legal']
    if native.get('error'):
        assert result['error' if tool == 'get_offer_legal' else 'legal_error'] == native['error']


def test_new_legal_fields_keep_sources_and_revision_checked_undo(client, access, offer_plane):
    fields = {'engine': 'Eléctrico de dos velocidades', 'bonus_by': 'Proveedor Ejemplo',
              'optional_services': 'no se detallan servicios opcionales'}
    result = call(client, access, 'update_offer_sheet', fields=fields,
        provenance={field: MANUAL for field in fields}, expected_revision=1)
    assert {key: result['result']['data'][key] for key in fields} == fields
    from test_oauth import _call
    _call(client, access, 'undo_change', {'action_id': result['action_id']})
    assert not fields.keys() & offer_plane['sheet']['data'].keys()


def test_exported_pack_helper_matches_both_tools_and_preserves_schema_versions(fake):
    import asyncio
    from plane_mcp.tools import offers
    from test_offers import BASE, CALCULATIONS
    fake.records[PATH + 'offer/'] = {'schema_version': 'offer-sheet.v1', 'data': {},
        'provenance': {}, 'revision': 7, 'calculations': CALCULATIONS}
    fake.records[PATH + 'offer/legal/'] = {**GOLD, 'template_id': 'equipamiento', 'revision': 2,
        'offer_revision': 7, 'missing': [], 'unmet': [], 'checks': []}
    fake.collections[PATH + 'attachments/'] = []
    offers.register(fake.registry, fake.bridge)
    result = asyncio.run(offers.read_offer_for_pieces(fake.bridge, **BASE))
    assert asyncio.run(fake.registry.functions['get_offer_sheet'](**BASE)) == result
    assert result['schema_version'] == 'offer-sheet.v1'
    assert result['legal_schema_version'] == 'offer-legal.v1'
    assert result['revision'] == 7 and result['legal_revision'] == 2
    legal = asyncio.run(fake.registry.functions['get_offer_legal'](**BASE))
    assert legal['schema_version'] == 'offer-legal.v1'
    assert legal['revision'] == 2 and legal['template_id'] == 'equipamiento'
    for field in ('headline', 'legal', 'legal_status', 'missing', 'unmet', 'checks'):
        assert legal[field] == result[field]


@pytest.mark.parametrize('tool', ['get_offer_sheet', 'get_offer_legal'])
@pytest.mark.parametrize('expired', [True, False, None])
def test_native_validity_and_comparison_survive_both_reads(client, access, offer_plane, tool, expired):
    validity = {'valid_until': None if expired is None else '2026-10-21',
                'expired': expired, 'today': '2026-10-21'}
    comparison = {'identical': False, 'fields': [
        {'field': 'tae_pct', 'provided': '9.95', 'generated': '9.10', 'status': 'mismatch'},
        {'field': 'power_kw', 'provided': '110', 'generated': '110', 'status': 'match'}]}
    offer_plane['legal'].update(validity=validity, comparison=comparison)
    result = call(client, access, tool)
    assert result['validity'] == validity
    assert result['comparison'] == comparison
    offer_plane['legal']['comparison'] = None
    assert call(client, access, tool)['comparison'] is None
