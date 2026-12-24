"""PDF extraction tool: native preview, consent, CAS and the existing offer undo."""
import copy
import json
import httpx
import pytest
from plane_mcp import plane
from test_oauth import _call
from test_offers import access, offer_plane, BASE, PATH, A, call, error, levels

HASH = 'a' * 64
TOOL = 'extract_offer_from_attachment'


@pytest.fixture
def extracting(offer_plane, monkeypatch):
    original = plane.transport.handler
    offer_plane['pdf_hash'] = HASH
    offer_plane['recognized'] = True

    def respond(request):
        if request.url.path != PATH + 'offer/extract-attachment/':
            return original(request)
        offer_plane['requests'].append(request)
        payload = json.loads(request.content)
        assert payload['attachment_id'] == A and request.method == 'POST'
        if payload.get('expected_attachment_hash', HASH) != offer_plane['pdf_hash']:
            return httpx.Response(409, json={'error': {'code': 'attachment_conflict'}})
        sheet = offer_plane['sheet']
        data = {'lender': 'Volkswagen Bank GmbH S.E.'} if offer_plane['recognized'] else {}
        source = {'source': 'attachment', 'attachment_id': A, 'page': 2, 'quote': 'Volkswagen Bank GmbH S.E.', 'status': 'doubt'}
        if payload['apply'] and data:
            if payload['expected_revision'] != sheet['revision']:
                return httpx.Response(409, json={'error': {'code': 'revision_conflict'}})
            sheet['data'].update(data)
            sheet['provenance']['lender'] = {**source, 'by': 'person-a', 'at': 'synthetic'}
            sheet['revision'] += 1
        return httpx.Response(200, json={'schema_version': 'offer-sheet.v1', 'offer_type': 'vo',
            'recognized': offer_plane['recognized'], 'attachment_id': A, 'attachment_hash': HASH,
            'revision': sheet['revision'], 'data': data, 'provenance': {'lender': source} if data else {},
            'skipped': [], 'ignored': [], 'unparsed': [], 'applied': payload['apply'] and bool(data),
            'result': copy.deepcopy(sheet) if payload['apply'] else None})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return offer_plane


def test_pdf_preview_is_one_read_only_post_and_preserves_native_evidence(client, access, extracting):
    levels(access, 'read')
    value = call(client, access, TOOL, attachment_id=A)
    assert value['provenance']['lender']['page'] == 2 and value['provenance']['lender']['status'] == 'doubt'
    assert not value['applied'] and [r.method for r in extracting['requests']] == ['POST']
    assert _call(client, access, 'list_my_changes')['changes'] == []
    assert 'read' in error(client, access, TOOL, {**BASE, 'attachment_id': A, 'apply': True,
        'expected_revision': 1, 'expected_attachment_hash': HASH})


def test_apply_and_undo_restore_only_imported_fields(client, access, extracting):
    before = copy.deepcopy(extracting['sheet'])
    value = call(client, access, TOOL, attachment_id=A, apply=True, expected_revision=1, expected_attachment_hash=HASH)
    assert value['applied'] and value['undoable'] and value['action_id']
    assert _call(client, access, 'undo_change', {'action_id': value['action_id']})['status'] == 'undone'
    assert extracting['sheet']['data'] == before['data']
    assert extracting['sheet']['provenance'] == before['provenance']


@pytest.mark.parametrize('missing', ['expected_revision', 'expected_attachment_hash'])
def test_pdf_apply_requires_preview_guards(client, access, extracting, missing):
    args = {**BASE, 'attachment_id': A, 'apply': True, 'expected_revision': 1, 'expected_attachment_hash': HASH}
    args.pop(missing)
    assert missing in error(client, access, TOOL, args)
    assert extracting['requests'] == []


def test_changed_pdf_is_not_retried_or_left_undoable(client, access, extracting):
    extracting['pdf_hash'] = 'b' * 64
    assert '409' in error(client, access, TOOL, {**BASE, 'attachment_id': A, 'apply': True,
        'expected_revision': 1, 'expected_attachment_hash': HASH})
    assert extracting['sheet']['revision'] == 1
    changes = _call(client, access, 'list_my_changes')['changes']
    assert changes[0]['status'] == 'failed' and not changes[0]['undoable']


@pytest.mark.parametrize('tool,guards', [
    ('import_offer_from_description', {'expected_description_hash': HASH}),
    (TOOL, {'attachment_id': A, 'expected_attachment_hash': HASH}),
])
def test_stale_import_preview_names_the_matching_tool_after_shared_refactor(client, access, extracting, tool, guards):
    message = error(client, access, tool, {**BASE, **guards, 'apply': True, 'expected_revision': 0})
    assert tool in message and 'apply=false' in message and '409' in message
    assert [request.method for request in extracting['requests']] == ['GET']
    assert _call(client, access, 'list_my_changes')['changes'] == []
