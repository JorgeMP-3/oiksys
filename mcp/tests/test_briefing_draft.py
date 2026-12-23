"""Briefing draft (#1083) is previewed before applying, with CAS and native undo."""
import copy
import json

import httpx
import pytest

from plane_mcp import plane
from test_oauth import _call
from test_offers import access, offer_plane, BASE, PATH, call, error, levels

HASH = 'a' * 64
CONFLICT = {'field': 'monthly_payment', 'stored': None, 'candidates': [
    {'value': '252.10', 'provenance': {'source': 'manual', 'status': 'doubt', 'note': 'Importado de la descripción: «Cuota»'},
     'source': {'kind': 'description'}},
    {'value': '262.10', 'provenance': {'source': 'attachment', 'status': 'doubt', 'attachment_id': 'b' * 32, 'page': 1},
     'source': {'kind': 'attachment', 'attachment_id': 'b' * 32, 'comment_id': 'c' * 32}}]}


@pytest.fixture
def drafting(offer_plane, monkeypatch):
    original = plane.transport.handler
    offer_plane['sources_hash'] = HASH

    def respond(request):
        if request.url.path != PATH + 'offer/briefing-draft/':
            return original(request)
        offer_plane['requests'].append(request)
        body = json.loads(request.content)
        assert set(body) <= {'apply', 'expected_revision', 'expected_sources_hash', 'offer_type'}
        if body.get('expected_sources_hash', offer_plane['sources_hash']) != offer_plane['sources_hash']:
            return httpx.Response(409, json={'error': {'code': 'sources_conflict'}})
        sheet = offer_plane['sheet']
        data = {} if 'brand' in sheet['data'] else {'brand': 'Volkswagen'}
        sources = {key: {'source': 'manual', 'status': 'doubt'} for key in data}
        if body['apply']:
            if body['expected_revision'] != sheet['revision']:
                return httpx.Response(409, json={'error': {'code': 'revision_conflict'}})
            if data:
                sheet['data'] = {**sheet['data'], **data}
                sheet['provenance'].update({key: {**row, 'by': 'person-a', 'at': '2026-10-21T12:00:00Z'}
                                            for key, row in sources.items()})
                sheet['revision'] += 1
        return httpx.Response(200, json={'schema_version': 'briefing-draft.v1', 'offer_type': sheet['offer_type'],
            'revision': sheet['revision'], 'sources_hash': offer_plane['sources_hash'], 'applied': body['apply'] and bool(data),
            'sources': [{'kind': 'description', 'status': 'read', 'fields': ['brand', 'monthly_payment'], 'unparsed': []}],
            'omitted_attachments': 0, 'data': data, 'provenance': sources, 'conflicts': [CONFLICT],
            'merged_data': {**sheet['data'], **data}, 'calculations': sheet['calculations'],
            'briefing': {'briefing_text': 'T-Roc 252,10 €', 'legal': copy.deepcopy(offer_plane['legal']), 'confirmed': False},
            'result': copy.deepcopy(sheet) if body['apply'] else None})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return offer_plane


def preview(client, access):
    return call(client, access, 'prepare_briefing_draft')


def test_preview_with_read_consent_returns_conflicts_and_unconfirmed_literals_without_writing(client, access, drafting):
    levels(access, 'read')
    before = copy.deepcopy(drafting['sheet'])
    value = preview(client, access)
    assert value['conflicts'] == [CONFLICT] and value['data'] == {'brand': 'Volkswagen'}
    assert value['briefing']['confirmed'] is False and value['briefing']['legal']['headline']
    assert drafting['sheet'] == before and not value['applied']
    assert _call(client, access, 'list_my_changes')['changes'] == []
    message = error(client, access, 'prepare_briefing_draft', {**BASE, 'apply': True,
        'expected_revision': value['revision'], 'expected_sources_hash': value['sources_hash']})
    assert 'read' in message and len(drafting['requests']) == 1


def test_apply_records_action_and_undo_restores_the_prefill(client, access, drafting):
    before = copy.deepcopy(drafting['sheet'])
    value = preview(client, access)
    saved = call(client, access, 'prepare_briefing_draft', apply=True,
        expected_revision=value['revision'], expected_sources_hash=value['sources_hash'])
    assert saved['applied'] and saved['undoable'] and saved['result']['data']['brand'] == 'Volkswagen'
    assert saved['result']['provenance']['brand']['status'] == 'doubt'
    assert _call(client, access, 'undo_change', {'action_id': saved['action_id']})['status'] == 'undone'
    assert drafting['sheet']['data'] == before['data'] and drafting['sheet']['provenance'] == before['provenance']


@pytest.mark.parametrize('missing', ['expected_revision', 'expected_sources_hash'])
def test_apply_requires_the_previewed_revision_and_sources(client, access, drafting, missing):
    args = {**BASE, 'apply': True, 'expected_revision': 1, 'expected_sources_hash': HASH}
    del args[missing]
    assert missing in error(client, access, 'prepare_briefing_draft', args)
    assert drafting['requests'] == []


def test_changed_sources_are_not_applied(client, access, drafting):
    value = preview(client, access)
    drafting['sources_hash'] = 'b' * 64
    message = error(client, access, 'prepare_briefing_draft', {**BASE, 'apply': True,
        'expected_revision': value['revision'], 'expected_sources_hash': value['sources_hash']})
    assert '409' in message and 'brand' not in drafting['sheet']['data']
