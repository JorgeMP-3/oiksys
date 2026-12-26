"""Offer tools through MCP OAuth, consent, native HTTP and durable action undo."""
import copy
import json
from pathlib import Path

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection, OAuthToken
from plane_mcp.tokens import digest
from test_oauth import _tokens, _register, _rpc, _call
from test_m2_tools import fake

P = '11111111-1111-4111-8111-111111111111'
I = '33333333-3333-4333-8333-333333333333'
A = '44444444-4444-4444-8444-444444444444'
BASE = {'workspace_slug': 'demo', 'project_id': P, 'work_item_id': I}
PATH = f'/api/v1/workspaces/demo/projects/{P}/work-items/{I}/'
SHEET_DATA = {'financed_price': '23500.00', 'down_payment': '3500.00', 'term_months': 60,
        'monthly_payment': '242.21', 'final_payment': '12000.00', 'tin_pct': '8.00',
        'tae_pct': '9.10', 'opening_fee_pct': '2.50', 'opening_fee_financed': False,
        'valid_until': '2026-12-31'}
GOLD = json.loads((Path(__file__).parent / 'fixtures/offer-legal.json').read_text())
HEADLINE = GOLD['headline']
MANUAL = {'source': 'manual', 'status': 'confirmed'}
PDF = {'source': 'attachment', 'attachment_id': A, 'page': 1, 'status': 'confirmed'}
CALCULATIONS = {'derived': {'financed_amount': '20000.00', 'tae_pct': '9.10'}, 'checks': [], 'incomplete': []}


@pytest.fixture
def offer_plane(monkeypatch, simulated_plane):
    original = plane.transport.handler
    state = {'sheet': {'schema_version': 'offer-sheet.v1', 'piece_type': 'vo', 'offer_type': 'vo',
        'can_edit': True, 'data': copy.deepcopy(SHEET_DATA), 'provenance': {}, 'revision': 1,
        'calculations': copy.deepcopy(CALCULATIONS)}, 'requests': [], 'failure': None,
        'race': False, 'attachment_pages': False,
        'legal': {**GOLD, 'template_id': 'equipamiento', 'revision': 2, 'missing': [], 'unmet': [], 'checks': []}}

    def respond(request):
        if not request.url.path.startswith(PATH):
            return original(request)
        assert request.headers['x-api-key'].startswith('plane_api_')
        assert 'authorization' not in request.headers
        state['requests'].append(request)
        if request.url.path.endswith('/attachments/'):
            rows = [{'id': A, 'attributes': {'name': 'Presupuesto Risco.pdf'}, 'is_uploaded': True,
                     'asset': 'private/file/path'}]
            if state['attachment_pages']:
                second = bool(request.url.params.get('cursor'))
                return httpx.Response(200, json={'results': rows if not second else [
                    {'id': I, 'attributes': {'name': 'Ficha.pdf'}, 'is_uploaded': True}],
                    'next_cursor': 'second' if not second else None, 'next_page_results': not second})
            return httpx.Response(200, json=rows)
        if request.url.path.endswith('/offer/check/'):
            body = json.loads(request.content)
            assert body['data']['tae_pct'] == '9.01'
            # Native calculations are opaque to the MCP, even if a provider uses
            # extra result keys. This response models a real regression.
            return httpx.Response(200, json={'schema_version': 'offer-sheet.v1', **body,
                'calculations': {**CALCULATIONS, 'checks': [
                    {'code': 'mismatch', 'field': 'tae_pct', 'declared': '9.01', 'calculated': '9.10'}]}})
        if request.url.path == PATH + 'offer/legal/':
            assert request.method == 'GET'
            return httpx.Response(200, json={**state['legal'], 'offer_revision': state['sheet']['revision']})
        assert request.url.path == PATH + 'offer/'
        if request.method == 'GET':
            return httpx.Response(200, json=state['sheet'])
        assert request.method == 'PATCH'
        body = json.loads(request.content)
        if state['race']:
            state['sheet']['revision'] += 1
            state['race'] = False
        if state['failure'] == 'timeout':
            raise httpx.ReadTimeout('Synthetic lost reply', request=request)
        if state['failure']:
            return httpx.Response(state['failure'], json={'error': 'synthetic rejection'})
        if body['expected_revision'] != state['sheet']['revision']:
            return httpx.Response(409, json={'error': {'code': 'revision_conflict'}, 'revision': state['sheet']['revision']})
        for key, value in body.get('data', {}).items():
            if value is None:
                state['sheet']['data'].pop(key, None)
                state['sheet']['provenance'].pop(key, None)
            else:
                state['sheet']['data'][key] = value
        for key, value in body.get('provenance', {}).items():
            assert value is None or not {'by', 'at'} & value.keys()
            if value is None:
                state['sheet']['provenance'].pop(key, None)
            else:
                state['sheet']['provenance'][key] = {**value, 'by': 'person-a', 'at': '2026-10-16T11:00:00Z'}
        state['sheet']['offer_type'] = body.get('offer_type', state['sheet']['offer_type'])
        state['sheet']['revision'] += 1
        return httpx.Response(200, json=state['sheet'])

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return state


@pytest.fixture
def access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def call(client, access, name, **fields):
    return _call(client, access, name, {**BASE, **fields})


def error(client, access, name, arguments):
    result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': arguments}).json()['result']
    assert result.get('isError'), result
    return str(result)


def write(client, access, **extra):
    return call(client, access, 'update_offer_sheet', fields={'monthly_payment': '253.10'},
                provenance={'monthly_payment': PDF}, expected_revision=1, **extra)


def levels(access, level):
    with Session(_engine) as session:
        connection = session.get(AgentConnection, session.get(OAuthToken, digest(access)).connection_id)
        connection.levels = json.dumps({'work': level})
        session.add(connection)
        session.commit()


def test_get_equipment_offer_literals_headline_doubts_and_attachments(client, access, offer_plane):
    offer_plane['sheet']['provenance'] = {'model': {**PDF, 'status': 'doubt', 'quote': 'Risco?',
        'by': 'person-a', 'at': '2026-10-16T10:00:00Z'}}
    offer_plane['sheet']['data']['model'] = 'Risco'
    result = call(client, access, 'get_offer_sheet')
    assert result['headline'] == HEADLINE and result['headline_reason'] is None
    assert result['fields']['monthly_payment'] == {'value': '242.21', 'display': '242,21 €/mes', 'provenance': None}
    assert result['fields']['tin_pct']['display'] == '8,00 %'
    assert set(result['fields']) == set(offer_plane['sheet']['data'])
    assert result['fields']['valid_until']['display'] == '31/12/2026'
    assert result['doubt_fields'][0]['field'] == 'model'
    assert result['doubt_fields'][0]['provenance']['quote'] == 'Risco?'
    assert result['calculations'] == CALCULATIONS and result['calculation_display']['tae_pct'] == '9,10 %'
    assert result['attachments'] == [{'id': A, 'name': 'Presupuesto Risco.pdf'}]
    assert result['legal'] == GOLD['legal'] and result['legal_status'] == 'generado'
    assert result['revision'] == 1 and result['legal_revision'] == 2
    assert [(r.method, r.url.path) for r in offer_plane['requests']] == [('GET', PATH + 'offer/'), ('GET', PATH + 'offer/legal/'), ('GET', PATH + 'attachments/')]


def test_doubt_metadata_does_not_replace_the_backends_published_text(client, access, offer_plane):
    offer_plane['sheet']['provenance']['monthly_payment'] = {**PDF, 'status': 'doubt'}
    result = call(client, access, 'get_offer_sheet')
    assert result['headline'] == HEADLINE and result['legal'] == GOLD['legal']
    assert result['doubt_fields'][0]['field'] == 'monthly_payment'


def test_renting_uses_only_the_supplied_terms(client, access, offer_plane):
    offer_plane['sheet'].update(offer_type='renting', data={'monthly_payment': '100.00'})
    offer_plane['legal'].update(headline='Alquiler de equipo: 100 €/mes', legal='Incluye mantenimiento.')
    result = call(client, access, 'get_offer_sheet')
    assert result['headline'] == 'Alquiler de equipo: 100 €/mes'
    assert result['legal'] == 'Incluye mantenimiento.'


def test_renting_terms_round_trip_through_mcp_without_rates_or_rounding_price_per_km(client, access, offer_plane):
    fields = {'monthly_payment': '678.22', 'down_payment': '0.00', 'term_months': 48,
        'registration_date': '2025-03-14', 'mileage_km': 12000, 'annual_km': 10000,
        'vat_included': False, 'included_services': 'Mantenimiento',
        'excess_km_price': '0.0456', 'excess_km_terms': 'Según contrato'}
    written = call(client, access, 'update_offer_sheet', fields=fields,
        provenance={field: MANUAL for field in fields}, expected_revision=1, offer_type='renting')
    assert written['undoable']
    offer_plane['sheet']['calculations'] = {'derived': {'rental_total': '32554.56', 'total_km': '40000', 'cost_per_km': '0.8139'}, 'checks': [], 'incomplete': []}
    offer_plane['legal'].update(headline='', legal='', error='template_missing')
    result = call(client, access, 'get_offer_sheet')
    assert result['fields']['registration_date']['display'] == '14/03/2025'
    assert result['fields']['mileage_km']['display'] == '12.000 km'
    assert result['fields']['excess_km_price']['display'] == '0,0456 €/km'
    assert result['fields']['vat_included']['display'] == 'No'
    assert 'tin_pct' not in result['fields'] and 'tae_pct' not in result['fields']
    assert result['calculation_display'] == {'rental_total': '32.554,56 €', 'total_km': '40.000 km', 'cost_per_km': '0,8139 €/km'}
    assert result['legal_status'] == 'sin_plantilla' and result['legal'] == ''
    error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'vat_included': 'false'},
        'provenance': {'vat_included': MANUAL}, 'expected_revision': 2})


def test_attachment_pages_are_followed_in_one_tool_call(client, access, offer_plane):
    offer_plane['attachment_pages'] = True
    result = call(client, access, 'get_offer_sheet')
    assert [row['name'] for row in result['attachments']] == ['Presupuesto Risco.pdf', 'Ficha.pdf']


def test_update_provenance_returns_native_checks_and_revision_checked_undo(client, access, offer_plane):
    old = {**PDF, 'status': 'doubt', 'by': 'someone', 'at': '2026-10-15T11:00:00Z'}
    offer_plane['sheet']['provenance']['monthly_payment'] = old
    offer_plane['sheet']['calculations']['checks'] = [{'code': 'mismatch', 'field': 'tae_pct', 'declared': '9.01', 'calculated': '9.10'}]
    result = write(client, access)
    assert result['undoable'] and result['action_id']
    assert result['result']['provenance']['monthly_payment']['attachment_id'] == A
    assert result['result']['calculations']['checks'][0]['field'] == 'tae_pct'
    assert _call(client, access, 'undo_change', {'action_id': result['action_id']})['status'] == 'undone'
    sheet = offer_plane['sheet']
    assert sheet['data']['monthly_payment'] == '242.21' and sheet['revision'] == 3
    assert sheet['provenance']['monthly_payment']['status'] == 'doubt'
    assert sheet['provenance']['monthly_payment']['by'] == 'person-a'  # undo has its own audit
    patches = [json.loads(r.content) for r in offer_plane['requests'] if r.method == 'PATCH']
    assert [body['expected_revision'] for body in patches] == [1, 2]
    assert _call(client, access, 'undo_change', {'action_id': result['action_id']})['status'] == 'already_undone'


def test_first_write_undo_clears_fields_but_keeps_versioned_empty_sheet(client, access, offer_plane):
    offer_plane['sheet'].update(data={}, provenance={}, revision=0)
    result = call(client, access, 'update_offer_sheet', fields={'brand': 'Aldora'}, provenance={'brand': MANUAL}, expected_revision=0)
    assert result['result']['offer_type'] == 'vo'
    _call(client, access, 'undo_change', {'action_id': result['action_id']})
    assert offer_plane['sheet']['data'] == {} and offer_plane['sheet']['provenance'] == {}
    assert offer_plane['sheet']['revision'] == 2 and offer_plane['sheet']['offer_type'] == 'vo'


def test_partial_delete_and_web_source_can_be_undone(client, access, offer_plane):
    result = call(client, access, 'update_offer_sheet', fields={'valid_until': None, 'model': 'Risco'},
        provenance={'model': {'source': 'url', 'url': 'https://example.org/ficha', 'status': 'doubt'}}, expected_revision=1)
    assert 'valid_until' not in offer_plane['sheet']['data']
    assert offer_plane['sheet']['provenance']['model']['status'] == 'doubt'
    _call(client, access, 'undo_change', {'action_id': result['action_id']})
    assert offer_plane['sheet']['data']['valid_until'] == '2026-12-31'
    assert 'model' not in offer_plane['sheet']['data']


@pytest.mark.parametrize('provenance', [{}, {'monthly_payment': None},
    {'monthly_payment': {'source': 'attachment', 'attachment_id': A, 'status': 'confirmed'}},
    {'monthly_payment': {'source': 'attachment', 'page': 1, 'status': 'doubt'}},
    {'monthly_payment': {'source': 'url', 'status': 'doubt'}},
    {'monthly_payment': {'source': 'manual'}}])
def test_import_without_explicit_complete_provenance_is_rejected_before_http(client, access, offer_plane, provenance):
    message = error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'monthly_payment': '253.10'},
        'provenance': provenance, 'expected_revision': 1})
    assert 'monthly_payment' in message and offer_plane['requests'] == []
    assert _call(client, access, 'list_my_changes')['changes'] == []


def test_pdf_quote_without_page_is_accepted(client, access, offer_plane):
    source = {key: val for key, val in PDF.items() if key != 'page'}
    result = call(client, access, 'update_offer_sheet', fields={'model': 'Risco'},
                  provenance={'model': {**source, 'quote': 'Modelo: Risco'}}, expected_revision=1)
    assert result['undoable']


@pytest.mark.parametrize('race', [False, True])
def test_revision_conflict_never_retries_or_offers_undo(client, access, offer_plane, race):
    offer_plane['race'] = race
    if not race:
        offer_plane['sheet']['revision'] = 2
    message = error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'model': 'Risco'},
        'provenance': {'model': MANUAL}, 'expected_revision': 1})
    assert '409' in message
    patches = [r for r in offer_plane['requests'] if r.method == 'PATCH']
    assert len(patches) == int(race)
    changes = _call(client, access, 'list_my_changes')['changes']
    assert not changes or changes[0]['status'] == 'failed' and not changes[0]['undoable']


@pytest.mark.parametrize('race', [False, True])
def test_undo_protects_later_revisions_including_race_after_get(client, access, offer_plane, race):
    result = write(client, access)
    if race:
        offer_plane['race'] = True
    else:
        offer_plane['sheet']['revision'] += 1
    message = error(client, access, 'undo_change', {'action_id': result['action_id']})
    assert '409' in message and offer_plane['sheet']['data']['monthly_payment'] == '253.10'
    assert _call(client, access, 'list_my_changes')['changes'][0]['status'] == 'applied'


@pytest.mark.parametrize('failure', ['timeout', 500])
def test_uncertain_undo_is_left_for_reconciliation(client, access, offer_plane, failure):
    result = write(client, access)
    offer_plane['failure'] = failure
    error(client, access, 'undo_change', {'action_id': result['action_id']})
    assert _call(client, access, 'list_my_changes')['changes'][0]['status'] == 'undoing'


def test_check_is_read_only_native_post_with_bad_tae_and_no_action(client, access, offer_plane):
    levels(access, 'read')
    before = copy.deepcopy(offer_plane['sheet'])
    result = call(client, access, 'check_offer', fields={**SHEET_DATA, 'tae_pct': '9.01'})
    assert result['calculations']['checks'] == [{'code': 'mismatch', 'field': 'tae_pct', 'declared': '9.01', 'calculated': '9.10'}]
    assert offer_plane['sheet'] == before
    assert json.loads(offer_plane['requests'][-1].content)['data']['tae_pct'] == '9.01'
    assert _call(client, access, 'list_my_changes')['changes'] == []
    # Read consent does not permit actual mutations.
    error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'model': 'Risco'},
        'provenance': {'model': MANUAL}, 'expected_revision': 1})
    assert [r.method for r in offer_plane['requests']] == ['GET', 'POST']


@pytest.mark.parametrize('tool,extra', [('get_offer_sheet', {}), ('get_offer_legal', {}), ('check_offer', {'fields': SHEET_DATA, 'offer_type': 'vo'})])
def test_no_work_consent_denies_reads_before_native_http(client, access, offer_plane, tool, extra):
    levels(access, 'none')
    error(client, access, tool, {**BASE, **extra})
    assert offer_plane['requests'] == []


def test_schema_exposes_decimal_strings_forbids_unknown_and_server_owned_provenance(client, access, offer_plane):
    catalog = {row['name']: row for row in _rpc(client, access, 'tools/list').json()['result']['tools']}
    assert catalog['get_offer_sheet']['annotations']['readOnlyHint']
    assert catalog['get_offer_legal']['annotations']['readOnlyHint']
    assert catalog['check_offer']['annotations']['readOnlyHint']
    assert not catalog['update_offer_sheet']['annotations']['readOnlyHint']
    for fields, source in [({'monthly_payment': 252.1}, PDF), ({'invented': 'x'}, PDF),
                            ({'monthly_payment': '242.21'}, {**PDF, 'by': 'forged'})]:
        error(client, access, 'update_offer_sheet', {**BASE, 'fields': fields,
            'provenance': {'monthly_payment': source}, 'expected_revision': 1})
    assert offer_plane['requests'] == []


def test_read_only_post_exception_cannot_be_used_for_mutations(fake):
    import asyncio
    from mcp.server.mcpserver.exceptions import ToolError
    for method, path, area in [('POST', PATH, 'work'), ('PATCH', PATH + 'offer/check/', 'work'),
                               ('POST', PATH + 'offer/check/', 'analysis')]:
        with pytest.raises(ToolError, match='limited'):
            asyncio.run(fake.bridge.api(path, method=method, area=area, read_only_post=True))
    assert fake.requests == []


@pytest.mark.parametrize('failure,status', [('timeout', 'pending'), (500, 'pending'), (400, 'failed')])
def test_uncertain_writes_remain_pending_and_validation_failure_has_no_undo(client, access, offer_plane, failure, status):
    offer_plane['failure'] = failure
    error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'model': 'Risco'},
        'provenance': {'model': MANUAL}, 'expected_revision': 1})
    changes = _call(client, access, 'list_my_changes')['changes']
    assert len(changes) == 1 and changes[0]['status'] == status and not changes[0]['undoable']
    assert len([r for r in offer_plane['requests'] if r.method == 'PATCH']) == 1


def test_first_video_sheet_needs_an_explicit_offer_type(client, access, offer_plane):
    offer_plane['sheet'].update(offer_type='', piece_type='video', revision=0, data={}, provenance={})
    message = error(client, access, 'update_offer_sheet', {**BASE, 'fields': {'brand': 'Aldora'},
        'provenance': {'brand': MANUAL}, 'expected_revision': 0})
    assert 'offer_type' in message and not any(r.method == 'PATCH' for r in offer_plane['requests'])
    result = call(client, access, 'update_offer_sheet', fields={'brand': 'Aldora'},
        provenance={'brand': MANUAL}, expected_revision=0, offer_type='renting')
    assert result['result']['offer_type'] == 'renting'


@pytest.mark.parametrize('tool,endpoint', [('get_offer_sheet', 'offer/'), ('get_offer_legal', 'offer/legal/')])
def test_native_permission_denial_is_preserved(client, access, offer_plane, monkeypatch, tool, endpoint):
    original = plane.transport.handler
    def denied(request):
        if request.url.path == PATH + endpoint:
            return httpx.Response(403, json={'secret': 'never disclosed'})
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(denied))
    message = error(client, access, tool, BASE)
    assert '403' in message and 'never disclosed' not in message
    assert offer_plane['requests'] == []


def test_another_connection_cannot_undo_an_offer_write(client, access, offer_plane):
    result = write(client, access)
    other = _tokens(client, _register(client), 'person-a')['access_token']
    error(client, other, 'undo_change', {'action_id': result['action_id']})
    assert len([r for r in offer_plane['requests'] if r.method == 'PATCH']) == 1


def test_type_only_update_and_undo_preserve_all_values(client, access, offer_plane):
    data = copy.deepcopy(offer_plane['sheet']['data'])
    result = call(client, access, 'update_offer_sheet', fields={}, provenance={}, expected_revision=1, offer_type='approved')
    assert result['result']['offer_type'] == 'approved'
    _call(client, access, 'undo_change', {'action_id': result['action_id']})
    assert offer_plane['sheet']['offer_type'] == 'vo' and offer_plane['sheet']['data'] == data
