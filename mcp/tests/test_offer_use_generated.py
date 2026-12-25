"""Use native generated literals through MCP confirmation and revisioned undo."""
import copy
import json

import httpx
import pytest

from plane_mcp import confirm, plane
from test_offers import offer_plane, access, BASE, PATH, GOLD, PDF, call, error, levels
from test_oauth import _call, _tokens, _register, _rpc

TOOL = 'use_generated_offer_legal'


@pytest.fixture
def generated(offer_plane):
    offer_plane['legal'].update(generated={**GOLD, 'template_id': 'equipamiento', 'revision': 2,
        'missing': [], 'checks': [], 'unmet': []},
        validity={'valid_until': '2026-12-31', 'expired': False, 'today': '2026-10-21'},
        comparison=None)
    return offer_plane


@pytest.mark.parametrize('prior', [False, True])
def test_preview_apply_and_undo_preserve_literal_and_prior_evidence(client, access, generated, prior):
    if prior:
        generated['sheet']['data']['provided_legal'] = 'Legal aportado anterior.'
        generated['sheet']['provenance']['provided_legal'] = {**PDF, 'by': 'previous-author',
            'at': '2026-10-20T10:00:00Z', 'quote': 'Literal original.'}
    before = copy.deepcopy(generated['sheet'])
    preview = call(client, access, TOOL)
    assert preview['status'] == 'preview'
    assert generated['sheet'] == before
    assert all(r.method == 'GET' for r in generated['requests'])
    assert _call(client, access, 'list_my_changes')['changes'] == []
    assert preview['preview']['before'] == {'provided_legal': before['data'].get('provided_legal'),
        'provenance': before['provenance'].get('provided_legal')}
    for field in ('generated', 'validity', 'comparison'):
        assert preview['preview']['legal'][field] == generated['legal'][field]
    payload = preview['preview']['after']
    assert payload == {'data': {'provided_legal': GOLD['legal']}, 'expected_revision': 1,
        'provenance': {'provided_legal': {'source': 'manual', 'status': 'doubt',
            'note': 'generado desde plantilla «equipamiento» (revisión 2)'}}}
    result = call(client, access, TOOL, confirm_token=preview['confirm_token'])
    assert result['undoable'] and result['result']['revision'] == 2
    patches = [r for r in generated['requests'] if r.method == 'PATCH']
    assert len(patches) == 1 and json.loads(patches[0].content) == payload
    assert generated['sheet']['data']['provided_legal'] == GOLD['legal']
    assert generated['sheet']['provenance']['provided_legal']['status'] == 'doubt'
    assert _call(client, access, 'undo_change', {'action_id': result['action_id']})['status'] == 'undone'
    assert generated['sheet']['data'] == before['data']
    old = before['provenance'].get('provided_legal')
    new = generated['sheet']['provenance'].get('provided_legal')
    if prior:
        assert {k: v for k, v in new.items() if k not in ('by', 'at')} == {k: v for k, v in old.items() if k not in ('by', 'at')}
        assert new['by'] == 'person-a'
    else:
        assert new is None


@pytest.mark.parametrize('change', ['sheet', 'template_revision', 'template_literal', 'expired', 'connection', 'token_expired'])
def test_confirmation_binds_native_revision_template_and_connection(client, access, generated, monkeypatch, change):
    preview = call(client, access, TOOL)
    if change == 'sheet':
        generated['sheet']['revision'] += 1
    elif change == 'template_revision':
        generated['legal']['generated']['revision'] += 1
    elif change == 'template_literal':
        generated['legal']['generated']['legal'] += ' Cambio de plantilla.'
    elif change == 'expired':
        generated['legal']['validity']['expired'] = True
    elif change == 'connection':
        access = _tokens(client, _register(client), 'person-a')['access_token']
    else:
        now = confirm.time.time() + confirm.TTL_SECONDS + 1
        monkeypatch.setattr(confirm.time, 'time', lambda: now)
    message = error(client, access, TOOL, {**BASE, 'confirm_token': preview['confirm_token']})
    assert 'expired or state changed' in message
    assert not [r for r in generated['requests'] if r.method == 'PATCH']
    assert _call(client, access, 'list_my_changes')['changes'] == []


def test_token_is_single_use_even_if_native_write_is_rejected(client, access, generated):
    preview = call(client, access, TOOL)
    generated['failure'] = 400
    error(client, access, TOOL, {**BASE, 'confirm_token': preview['confirm_token']})
    generated['failure'] = None
    assert 'already used' in error(client, access, TOOL, {**BASE, 'confirm_token': preview['confirm_token']})
    assert len([r for r in generated['requests'] if r.method == 'PATCH']) == 1


@pytest.mark.parametrize('stage', ['preview', 'apply', 'undo'])
def test_write_consent_is_checked_at_every_stage(client, access, generated, stage):
    args = BASE
    tool = TOOL
    if stage != 'preview':
        preview = call(client, access, TOOL)
        args = {**BASE, 'confirm_token': preview['confirm_token']}
        if stage == 'undo':
            result = call(client, access, TOOL, confirm_token=preview['confirm_token'])
            tool, args = 'undo_change', {'action_id': result['action_id']}
    requests = len(generated['requests'])
    levels(access, 'read')
    error(client, access, tool, args)
    assert len(generated['requests']) == requests


@pytest.mark.parametrize('unavailable', ['empty', 'read_only', 'unknown_permission', 'native_denied'])
def test_no_generated_literal_or_native_edit_permission_prevents_preview(client, access, generated, monkeypatch, unavailable):
    if unavailable == 'empty':
        generated['legal']['generated']['legal'] = ''
    elif unavailable == 'read_only':
        generated['sheet']['can_edit'] = False
    elif unavailable == 'unknown_permission':
        del generated['sheet']['can_edit']
    else:
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(403)))
    error(client, access, TOOL, BASE)
    assert not [r for r in generated['requests'] if r.method == 'PATCH']
    assert _call(client, access, 'list_my_changes')['changes'] == []


@pytest.mark.parametrize('failure,status', [(409, 'failed'), (403, 'failed'), (400, 'failed'), (500, 'pending'), ('timeout', 'pending')])
def test_apply_errors_close_definitive_rejections_locally_without_retry(client, access, generated, failure, status):
    preview = call(client, access, TOOL)
    generated['failure'] = failure
    error(client, access, TOOL, {**BASE, 'confirm_token': preview['confirm_token']})
    changes = _call(client, access, 'list_my_changes')['changes']
    assert len(changes) == 1 and changes[0]['status'] == status and not changes[0]['undoable']
    assert len([r for r in generated['requests'] if r.method == 'PATCH']) == 1


def test_native_revision_race_is_failed_and_undo_preserves_later_edits(client, access, generated):
    preview = call(client, access, TOOL)
    generated['race'] = True
    assert '409' in error(client, access, TOOL, {**BASE, 'confirm_token': preview['confirm_token']})
    assert _call(client, access, 'list_my_changes')['changes'][0]['status'] == 'failed'
    preview = call(client, access, TOOL)
    result = call(client, access, TOOL, confirm_token=preview['confirm_token'])
    generated['sheet']['revision'] += 1
    assert '409' in error(client, access, 'undo_change', {'action_id': result['action_id']})
    assert generated['sheet']['data']['provided_legal'] == GOLD['legal']


def test_catalog_advertises_write_and_bounded_confirmation_without_agent_authored_text(client, access):
    tool = next(t for t in _rpc(client, access, 'tools/list').json()['result']['tools'] if t['name'] == TOOL)
    assert not tool['annotations']['readOnlyHint']
    assert set(tool['inputSchema']['properties']) == {*BASE, 'confirm_token'}
    assert tool['inputSchema']['properties']['confirm_token']['anyOf'][0]['maxLength'] == 200
