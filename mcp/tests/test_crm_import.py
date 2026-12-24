"""OAuth/MCP replay and durable action state with a simulated personal Plane API."""
import json
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import UUID
import httpx
import pytest
from sqlmodel import Session, select
from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, CrmImportClaim, AgentConnection
from plane_mcp.tools._crm_import import hashed, IMPACT_KEYS
from test_oauth import _call, _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
SOURCE = '33333333-3333-4333-8333-333333333333'
REQUEST = '44444444-4444-4444-8444-444444444444'
IMPORT = '55555555-5555-4555-8555-555555555555'
BATCH = '66666666-6666-4666-8666-666666666666'
UNDO = '77777777-7777-4777-8777-777777777777'
ROOT = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/crm/imports/'
TOKEN = 'native-import-confirm.' + 'a' * 600
UNDO_TOKEN = 'native-undo-confirm.' + 'b' * 600
ARGS = {'workspace_slug': 'synthetic', 'project_id': PROJECT, 'request_id': REQUEST,
    'source': {'provider': 'walcu', 'external_source_id': 'manual-synthetic', 'timezone_name': 'Europe/Madrid'},
    'observed_at': '2026-09-06T12:00:00+00:00', 'coverage': {'complete': False, 'scope': 'visible_page',
        'since': '2026-09-01', 'until': '2026-09-30'}, 'mapping': {'version': 'manual.v1', 'rules': {}},
    'rows': [{'crm': 'walcu', 'crm_lead_id': 'lead-decoy', 'estado_crudo': 'Nuevo'}]}


def access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def rejected(client, token, name, args):
    value = _rpc(client, token, 'tools/call', {'name': name, 'arguments': args}).json()['result']
    assert value['isError'] is True
    return value


def changes(client, token):
    return _call(client, token, 'list_my_changes')['changes']


@pytest.fixture
def crm(monkeypatch, simulated_plane):
    previous = plane.transport.handler
    state = {'calls': [], 'status': None, 'lost': False, 'malformed': False, 'published': set(), 'receipt': None}
    effect = dict.fromkeys(IMPACT_KEYS, 0)
    effect.update(rows=1, created_results=1, coverage=ARGS['coverage'], observed_at=ARGS['observed_at'],
        source_has_worker=False, warning=None)

    def respond(request):
        if request.url.path.startswith('/auth/'):
            return previous(request)
        assert request.headers['x-api-key'].startswith('plane_api_')
        state['calls'].append(request)
        if state['status']:
            return httpx.Response(state['status'], json={'code': 'crm_preview_changed', 'private': 'do-not-echo'})
        body = json.loads(request.content)
        is_undo = '/undo/' in request.url.path
        if request.url.path.endswith('preview/'):
            return httpx.Response(200, json={'schema': 'analysis.crm.import-preview.v1', 'expires_in': 300,
                **({'import_id': IMPORT, 'impact': {'withdrawn_rows': 1, 'restored_results': 0, 'removed_results': 1}}
                   if is_undo else {'source_has_worker': False, 'valid': True, 'impact': effect}),
                'confirm_token': UNDO_TOKEN if is_undo else TOKEN})
        if is_undo:
            row = {**state['receipt']['change'], 'id': UNDO, 'request_id': body['request_id'],
                'kind': 'undo', 'state': 'withdrawn', 'generation': 2, 'undo_of': IMPORT,
                'impact': {'withdrawn_rows': 1, 'restored_results': 0, 'removed_results': 1}}
            value = {'schema': 'analysis.crm.import-receipt.v1', 'change': row}
        else:
            row = {'id': IMPORT, 'import_id': IMPORT, 'batch_id': BATCH, 'source_id': SOURCE,
                'source': body['source'], 'project_id': PROJECT, 'actor_id': 'person-a', 'request_id': body['request_id'],
                'origin': 'mcp_manual', 'kind': 'import', 'state': 'published', 'generation': 1,
                'undo_of': None, 'impact': effect, 'payload_hash': hashed({k: v for k, v in body.items() if k != 'confirm_token'})}
            value = {'schema': 'analysis.crm.import-receipt.v1', 'change': row}
            state['published'].add(body['request_id'])
            state['receipt'] = value
        if state['lost']:
            raise httpx.ReadTimeout('Synthetic lost response', request=request)
        if state['malformed']:
            value = deepcopy(value); value['change']['actor_id'] = 'other-person'
        return httpx.Response(200, json=value)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return state


def apply(client, token, **changes):
    return _call(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN, **changes})


def test_catalog_closed_bounded_preview_has_no_action_or_write_and_exact_body(client, crm):
    token = access(client)
    tools = {v['name']: v for v in _rpc(client, token, 'tools/list').json()['result']['tools']}
    assert tools['preview_crm_import']['annotations']['readOnlyHint'] is True
    assert tools['apply_crm_import']['annotations']['idempotentHint'] is True
    schema = tools['apply_crm_import']['inputSchema']
    assert 'confirm_token' in schema['required']
    assert schema['properties']['rows']['maxItems'] == 1000
    preview = _call(client, token, 'preview_crm_import', ARGS)
    assert preview['confirm_token'] == TOKEN and preview['impact']['created_results'] == 1
    assert changes(client, token) == [] and not crm['published']
    forwarded = json.loads(crm['calls'][0].content)
    assert forwarded['capture_complete'] is False and forwarded['rows'] == ARGS['rows']
    assert forwarded['mapping']['rules'] == {}


def test_exact_replay_has_one_action_and_logs_only_hashes_and_receipt_ids(client, crm):
    token = access(client)
    result = apply(client, token)
    again = apply(client, token)
    assert again == result and result['undoable'] is True
    assert len(changes(client, token)) == 1 and crm['published'] == {REQUEST}
    with Session(_engine) as session:
        action = session.get(AgentAction, result['action_id'])
        assert action.undo_kind == 'crm_import' and action.status == 'applied'
        serialized = str(action.model_dump()) + str(session.exec(select(CrmImportClaim)).all())
        assert TOKEN not in serialized and 'lead-decoy' not in serialized and 'estado_crudo' not in serialized


@pytest.mark.parametrize('failure', ['lost', 'malformed', 'server'])
def test_uncertain_import_and_failed_replay_stay_pending_until_exact_reconciliation(client, crm, failure):
    token = access(client)
    if failure == 'server': crm['status'] = 503
    else: crm[failure] = True
    rejected(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN})
    original = changes(client, token)[0]
    assert original['status'] == 'pending' and original['undoable'] is False
    crm.update(lost=False, malformed=False, status=409)
    rejected(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN})
    assert changes(client, token)[0]['status'] == 'pending'
    crm['status'] = None
    confirmed = apply(client, token)
    assert confirmed['action_id'] == original['id']
    assert len(changes(client, token)) == 1 and changes(client, token)[0]['status'] == 'applied'


@pytest.mark.parametrize('status', [400, 403, 404, 409, 422])
def test_fresh_native_rejection_marks_failed_and_clears_undo(client, crm, status):
    token = access(client); crm['status'] = status
    rejected(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN})
    logged = changes(client, token)[0]
    assert logged['status'] == 'failed' and logged['undoable'] is False
    with Session(_engine) as session:
        row = session.get(AgentAction, logged['id'])
        assert row.undo_data is None and row.undo_kind is None and 'do-not-echo' not in row.error


def test_conflicting_retry_arguments_and_token_rejected_before_native_io(client, crm):
    token = access(client); result = apply(client, token)
    count = len(crm['calls'])
    for patch in ({'confirm_token': TOKEN + 'other'}, {'rows': [{'crm': 'walcu', 'estado_crudo': 'Changed'}]}):
        rejected(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN, **patch})
    assert len(crm['calls']) == count and changes(client, token)[0]['id'] == result['action_id']


def test_undo_preview_confirmation_conflict_uncertainty_and_exact_replay(client, crm):
    token = access(client); result = apply(client, token)
    command = {'action_id': result['action_id']}
    preview = _call(client, token, 'undo_change', command)
    assert preview['status'] == 'preview' and changes(client, token)[0]['status'] == 'applied'
    confirmed = {**command, 'confirm_token': preview['confirm_token']}
    crm['status'] = 409
    rejected(client, token, 'undo_change', confirmed)
    assert changes(client, token)[0]['status'] == 'applied'
    crm.update(status=None, lost=True)
    rejected(client, token, 'undo_change', confirmed)
    assert changes(client, token)[0]['status'] == 'undoing'
    crm.update(lost=False, status=409)
    rejected(client, token, 'undo_change', confirmed)
    assert changes(client, token)[0]['status'] == 'undoing'
    crm['status'] = None
    undone = _call(client, token, 'undo_change', confirmed)
    assert undone['status'] == 'undone'
    assert _call(client, token, 'undo_change', command)['status'] == 'already_undone'


def test_invalid_undo_receipt_stays_undoing_and_different_token_does_not_retry(client, crm):
    token = access(client); result = apply(client, token)
    command = {'action_id': result['action_id']}
    _call(client, token, 'undo_change', command)
    crm['malformed'] = True
    rejected(client, token, 'undo_change', {**command, 'confirm_token': UNDO_TOKEN})
    assert changes(client, token)[0]['status'] == 'undoing'
    count = len(crm['calls'])
    rejected(client, token, 'undo_change', {**command, 'confirm_token': 'another-token'})
    assert len(crm['calls']) == count


def test_write_consent_and_connection_ownership_checked_before_every_call(client, crm):
    token = access(client); result = apply(client, token)
    second = access(client)
    rejected(client, second, 'undo_change', {'action_id': result['action_id']})
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).first()
        connection.levels = json.dumps({'analysis': 'read'}); session.add(connection); session.commit()
    count = len(crm['calls'])
    rejected(client, token, 'preview_crm_import', ARGS)
    rejected(client, token, 'apply_crm_import', {**ARGS, 'confirm_token': TOKEN})
    assert len(crm['calls']) == count


def test_validation_rejects_extra_keys_and_oversize_without_echoing_contact_value(client, crm):
    token = access(client)
    result = rejected(client, token, 'preview_crm_import', {**ARGS,
        'rows': [{'crm': 'walcu', 'estado_crudo': 'Nuevo', 'email': 'private@example.invalid'}]})
    assert 'private@example.invalid' not in json.dumps(result)
    rejected(client, token, 'preview_crm_import', {**ARGS, 'rows': ARGS['rows'] * 1001})
    rejected(client, token, 'preview_crm_import', {**ARGS,
        'rows': [{'crm': 'walcu', 'estado_crudo': 'x' * 1024, 'modelo': 'x' * 1024} for _ in range(600)]})
    assert not crm['calls'] and changes(client, token) == []


@pytest.mark.parametrize('first_status', [409, 429])
def test_overlapping_refusal_cannot_close_a_shared_uncertain_import(client, crm, monkeypatch, first_status):
    token = access(client)
    native = plane.transport.handler
    entered, overlapping, first_returned = (threading.Event() for _ in range(3))
    attempts = 0

    async def respond(request):
        nonlocal attempts
        if request.url.path != ROOT:
            return native(request)
        attempts += 1
        if attempts == 1:
            entered.set()
            assert await asyncio.to_thread(overlapping.wait, 20)
            return httpx.Response(first_status)
        overlapping.set()
        assert await asyncio.to_thread(first_returned.wait, 20)
        native(request)  # native commit, then response loss
        raise httpx.ReadTimeout('Synthetic lost response', request=request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = {'name': 'apply_crm_import', 'arguments': {**ARGS, 'confirm_token': TOKEN}}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(_rpc, client, token, 'tools/call', args)
        assert entered.wait(20)
        second = pool.submit(_rpc, client, token, 'tools/call', args)
        try:
            assert first.result(timeout=30).json()['result']['isError']
        finally:
            first_returned.set()
        assert second.result(timeout=30).json()['result']['isError']
    logged = changes(client, token)
    assert len(logged) == 1 and logged[0]['status'] == 'pending'
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(native))
    assert apply(client, token)['action_id'] == logged[0]['id']
    assert changes(client, token)[0]['status'] == 'applied'
