"""Description import is previewed before applying, with CAS and native undo."""
import copy
import json
from hashlib import sha256

import httpx
import pytest

from plane_mcp import plane
from test_oauth import _call
from test_offers import access, offer_plane, BASE, PATH, call, error, levels


@pytest.fixture
def importing(offer_plane, monkeypatch):
    original = plane.transport.handler
    offer_plane['description'] = 'Marca: Volkswagen\nCuota: 252,10 €/mes'
    offer_plane['import_failure'] = None

    def respond(request):
        if request.url.path != PATH + 'offer/import-description/':
            return original(request)
        offer_plane['requests'].append(request)
        assert request.method == 'POST'
        body = json.loads(request.content)
        fingerprint = sha256(offer_plane['description'].encode()).hexdigest()
        if body.get('expected_description_hash', fingerprint) != fingerprint:
            return httpx.Response(409, json={'error': {'code': 'description_conflict'}})
        sheet = offer_plane['sheet']
        data = {key: value for key, value in {'brand': 'Volkswagen', 'monthly_payment': '252.10'}.items()
                if key not in sheet['data'] or key in body.get('overwrite', [])}
        sources = {key: {'source': 'manual', 'status': 'doubt', 'note': 'Importado de la descripción: «línea»'} for key in data}
        merged = {**sheet['data'], **data}
        if body['apply']:
            if body['expected_revision'] != sheet['revision']:
                return httpx.Response(409, json={'error': {'code': 'revision_conflict'}})
            if offer_plane['import_failure'] == 409:
                return httpx.Response(409, json={'error': {'code': 'revision_conflict'}})
            if data:
                sheet['data'] = merged
                sheet['provenance'].update({key: {**source, 'by': 'person-a', 'at': '2026-10-16T12:00:00Z'}
                                             for key, source in sources.items()})
                sheet['revision'] += 1
            if offer_plane['import_failure'] == 'timeout':
                raise httpx.ReadTimeout('Response lost after import committed', request=request)
        return httpx.Response(200, json={'schema_version': 'offer-sheet.v1', 'offer_type': sheet['offer_type'],
            'revision': sheet['revision'], 'description_hash': fingerprint, 'applied': body['apply'] and bool(data),
            'data': data, 'provenance': sources, 'merged_data': merged, 'calculations': sheet['calculations'],
            'unparsed': [{'line': 'TIN: ilegible', 'reason': 'invalid_value'}],
            'ignored': [{'line': 'Vendedor: nadie', 'reason': 'unknown_label'}],
            'skipped': sorted({'brand', 'monthly_payment'} - data.keys()),
            'result': copy.deepcopy(sheet) if body['apply'] else None})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return offer_plane


def preview(client, access, **kwargs):
    return call(client, access, 'import_offer_from_description', **kwargs)


def apply(client, access, value, **kwargs):
    return call(client, access, 'import_offer_from_description', apply=True,
                expected_revision=value['revision'], expected_description_hash=value['description_hash'], **kwargs)


def test_preview_is_read_only_shows_native_doubts_and_never_imports_protected_fields(client, access, importing):
    levels(access, 'read')
    before = copy.deepcopy(importing['sheet'])
    value = preview(client, access)
    assert value['data'] == {'brand': 'Volkswagen'} and value['skipped'] == ['monthly_payment']
    assert value['provenance']['brand']['status'] == 'doubt'
    assert value['unparsed'][0]['line'] == 'TIN: ilegible' and value['ignored'][0]['line'] == 'Vendedor: nadie'
    assert importing['sheet'] == before and not value['applied']
    assert _call(client, access, 'list_my_changes')['changes'] == []
    assert [r.method for r in importing['requests']] == ['POST']
    message = error(client, access, 'import_offer_from_description', {**BASE, 'apply': True,
        'expected_revision': value['revision'], 'expected_description_hash': value['description_hash']})
    assert 'read' in message and len(importing['requests']) == 1


def test_apply_records_action_and_undo_restores_values_sources_at_expected_revision(client, access, importing):
    before = copy.deepcopy(importing['sheet'])
    value = preview(client, access, overwrite=['monthly_payment'])
    saved = apply(client, access, value, overwrite=['monthly_payment'])
    assert saved['applied'] and saved['action_id'] and saved['undoable']
    assert saved['result']['data']['brand'] == 'Volkswagen' and saved['result']['revision'] == 2
    assert saved['result']['provenance']['monthly_payment']['status'] == 'doubt'
    assert _call(client, access, 'undo_change', {'action_id': saved['action_id']})['status'] == 'undone'
    assert importing['sheet']['data'] == before['data'] and importing['sheet']['provenance'] == before['provenance']
    assert importing['sheet']['revision'] == 3


@pytest.mark.parametrize('missing', ['expected_revision', 'expected_description_hash'])
def test_apply_requires_preview_revision_and_description_fingerprint(client, access, importing, missing):
    args = {**BASE, 'apply': True, 'expected_revision': 1, 'expected_description_hash': sha256(importing['description'].encode()).hexdigest()}
    del args[missing]
    assert missing in error(client, access, 'import_offer_from_description', args)
    assert importing['requests'] == []


@pytest.mark.parametrize('changed', ['revision', 'description'])
def test_changed_preview_is_not_applied_or_retried(client, access, importing, changed):
    value = preview(client, access)
    if changed == 'revision':
        importing['sheet']['revision'] += 1
    else:
        importing['description'] += '\nModelo: cambiado'
    message = error(client, access, 'import_offer_from_description', {**BASE, 'apply': True,
        'expected_revision': value['revision'], 'expected_description_hash': value['description_hash']})
    assert '409' in message and 'brand' not in importing['sheet']['data']
    changes = _call(client, access, 'list_my_changes')['changes']
    assert not changes or changes[0]['status'] == 'failed' and not changes[0]['undoable']


def test_all_fields_protected_is_logged_as_noop_without_undo(client, access, importing):
    importing['sheet']['data']['brand'] = 'Original'
    value = preview(client, access)
    saved = apply(client, access, value)
    assert not saved['applied'] and not saved['undoable'] and saved['revision'] == 1
    assert importing['sheet']['data']['brand'] == 'Original'


def test_lost_import_reply_remains_pending_without_retrying_committed_write(client, access, importing):
    value = preview(client, access)
    importing['import_failure'] = 'timeout'
    error(client, access, 'import_offer_from_description', {**BASE, 'apply': True,
        'expected_revision': value['revision'], 'expected_description_hash': value['description_hash']})
    assert importing['sheet']['revision'] == 2 and importing['sheet']['data']['brand'] == 'Volkswagen'
    assert _call(client, access, 'list_my_changes')['changes'][0]['status'] == 'pending'
    assert len([r for r in importing['requests'] if r.method == 'POST']) == 2  # preview + one apply


def test_preview_exception_cannot_be_used_to_apply_with_read_consent(fake):
    import asyncio
    from mcp.server.mcpserver.exceptions import ToolError
    for payload in ({'apply': True}, {}, {'apply': 0}):
        with pytest.raises(ToolError, match='limited'):
            asyncio.run(fake.bridge.api(PATH + 'offer/import-description/', method='POST', area='work',
                                       read_only_post=True, json=payload))
    assert fake.requests == []


from test_m2_tools import fake
