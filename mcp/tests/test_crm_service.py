"""MCP → CRM with a synthetic service and the real M2 guard."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, OAuthToken, ToolAudit
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
from plane_mcp.tokens import digest
from test_oauth import _call, _register, _rpc, _tokens

pytestmark = pytest.mark.oiksys_guard
PERSON = '22222222-2222-4222-8222-222222222222'
GEN = '33333333-3333-4333-8333-333333333333'
PROJECT = '44444444-4444-4444-8444-444444444444'
CLIENT = 'cl_00000000000000000000000000'
ORIGIN = 'cl_00000000000000000000000001'
KEY = '55555555-5555-4555-8555-555555555555'
SOURCE_ID = '66666666-6666-4666-8666-666666666666'
CHANGE_ID = '77777777-7777-4777-8777-777777777777'
TOKEN = 'opaque-preview-token'
SOURCE = {'provider': 'walcu', 'external_source_id': 'synthetic', 'source_name': 'Fuente demo', 'timezone_name': 'Europe/Madrid'}
EXPECTED = {'client_id': ORIGIN, 'revision': 1}
MAPPING = {'client_id': CLIENT, 'source': SOURCE, 'expected': EXPECTED}
CAPTURE = {'client_id': CLIENT, 'source_id': SOURCE_ID, 'observed_at': '2026-11-02T09:00:00Z',
    'coverage': {'complete': False, 'scope': 'visible_page', 'since': None, 'until': None},
    'rows': [{'crm_lead_id': 'abcdef012345abcdef012345', 'identity_robust': True, 'unit': 'lead', 'lead_date': '2026-11-01', 'sale': False,
        'appointment': None, 'attended': None, 'provisional': False, 'amount': '12.34',
        'ad_id': None, 'leadgen_id': None, 'status_label': 'Contactado', 'campaign_name': None, 'model': None}]}


def rpc(client, token, name, args):
    return _rpc(client, token, 'tools/call', {'name': name, 'arguments': args}).json()['result']


@pytest.fixture
def crm(client, monkeypatch):
    from plane_mcp.main import mcp
    state = {'requests': [], 'used_keys': {}, 'grants': [CLIENT, PROJECT], 'mcp': '*', 'registry': True,
             'person': True, 'status': 200, 'error_code': 'invalid_request', 'impact_extra': {},
             'identity_not_robust': False,
             'sources': [{'source_id': SOURCE_ID, **SOURCE, 'revision': 1, 'secret': 'private-decoy'}]}
    class Identity:
        async def resolve(self, value):
            return Person(PERSON, GEN) if state['person'] else None
    class Permissions:
        async def snapshot(self, person):
            return PermissionSnapshot('"photo"', {'mcp': {'editar': state['mcp']}, 'crm': {'editar': state['grants']}})
        async def registry(self):
            if not state['registry']:
                return None
            return RegistrySnapshot(9, frozenset({CLIENT, ORIGIN}), {PROJECT: ORIGIN}, frozenset())
    def respond(req):
        state['requests'].append(req)
        if state['status'] != 200:
            return httpx.Response(state['status'], json={'error': {'code': state['error_code'], 'detail': 'private-decoy'}})
        body = json.loads(req.content) if req.content else None
        if req.method == 'GET':
            return httpx.Response(200, json={'schema': 'oiksys-crm.fuentes-escritura.v1', 'client_id': CLIENT,
                'sources': state['sources']})
        if state['identity_not_robust'] and req.url.path.startswith('/api/crm/servicio/v1/imports/'):
            return httpx.Response(503, json={'error': {'code': 'identity_not_robust'}})
        operation = 'source_mapping' if '/mapping/' in req.url.path else 'import'
        previous = body['expected']['client_id'] if operation == 'source_mapping' else None
        moved = previous is not None and previous != CLIENT
        previous_capture = 'crmnav' if previous is not None else None
        new_capture = (body.get('capture') or previous_capture or 'manual') if operation == 'source_mapping' else None
        changed_capture = previous_capture is not None and previous_capture != new_capture
        impact = ({'previous_client_id': previous, 'new_client_id': CLIENT, 'existing_batches': 1,
                   'existing_observations': 2, 'existing_results': 3, 'moves_history': moved,
                   'previous_capture': previous_capture, 'new_capture': new_capture,
                   'worker_warning': 'crmnav_requires_reconfiguration' if moved or changed_capture else None} if operation == 'source_mapping' else
                  {'rows': 1, 'new_leads': 1, 'updated_leads': 0, 'unchanged_leads': 0,
                   'older_observations': 0, 'unresolved_identity': 0, 'coverage': CAPTURE['coverage'], 'source_has_worker': False})
        impact.update(state['impact_extra'])
        if req.url.path.endswith('preview'):
            return httpx.Response(200, json={'schema': 'oiksys-crm.preview.v1', 'operation': operation,
                'client_id': CLIENT, **({'source': body['source']} if operation == 'source_mapping' else {'source_id': SOURCE_ID}),
                'expires_in': 300, 'confirm_token': TOKEN, 'impact': impact,
                **({'rows_sha256': 'a' * 64} if operation == 'import' else {}), 'private': 'private-decoy'})
        previous = state['used_keys'].setdefault(operation, req.headers['idempotency-key'])
        if previous != req.headers['idempotency-key']:
            return httpx.Response(409, json={'error': {'code': 'preview_changed'}})
        return httpx.Response(200, json={'schema': 'oiksys-crm.write-receipt.v1', 'operation': operation,
            'client_id': CLIENT, 'source_id': SOURCE_ID, 'change_id': CHANGE_ID, 'request_id': req.headers['idempotency-key'],
            'state': 'applied', 'impact': impact, **({'batch_id': SOURCE_ID} if operation == 'import' else {}),
            'rows': body.get('rows')})
    monkeypatch.setattr(mcp, '_identity', Identity())
    monkeypatch.setattr(mcp, '_permissions', Permissions())
    monkeypatch.setattr(mcp, '_crm_http', httpx.AsyncClient(base_url='http://proxy:8081',
        headers={'Authorization': 'Bearer synthetic-crm-service'}, transport=httpx.MockTransport(respond)))
    state['token'] = _tokens(client, _register(client), 'person-a')['access_token']
    return state


def test_preview_apply_and_replay_preserve_identity_confirmation_and_request(client, crm):
    token = crm['token']
    listing = _call(client, token, 'list_crm_service_sources', {'client_id': CLIENT})
    assert listing['sources'] == [{'source_id': SOURCE_ID, **SOURCE, 'revision': 1}]
    assert listing['complete'] is True and listing['invalid_sources'] == []
    for preview_name, apply_name, args, key in [('preview_crm_source_mapping', 'apply_crm_source_mapping', MAPPING, KEY),
            ('preview_crm_capture', 'apply_crm_capture', CAPTURE, '88888888-8888-4888-8888-888888888888')]:
        preview = _call(client, token, preview_name, args)
        assert preview['confirm_token'] == TOKEN and 'private' not in preview
        apply_args = {**args, 'confirm_token': preview['confirm_token'], 'idempotency_key': key}
        if apply_name == 'apply_crm_source_mapping':
            apply_args['acknowledge_worker_warning'] = True
        first = _call(client, token, apply_name, apply_args)
        assert _call(client, token, apply_name, apply_args) == first
        assert 'rows' not in first
        suffix = '/sources/mapping/' if apply_name == 'apply_crm_source_mapping' else '/imports/'
        matching = [req for req in crm['requests'] if suffix in req.url.path]
        preview_req, apply_req, replay = matching[-3:]
        assert preview_req.headers['x-oiksys-actuante'] == PERSON
        assert apply_req.headers['authorization'] == 'Bearer synthetic-crm-service'
        assert apply_req.headers['idempotency-key'] == key
        expected_body = {**json.loads(preview_req.content), 'confirm_token': TOKEN}
        if apply_name == 'apply_crm_source_mapping':
            expected_body['acknowledge_worker_warning'] = True
        assert json.loads(apply_req.content) == expected_body
        assert replay.content == apply_req.content
        if preview_name == 'preview_crm_capture':
            rows = json.loads(preview_req.content)['rows']
            assert rows[0]['crm_lead_id'] == 'abcdef012345abcdef012345' and rows[0]['amount'] == 12.34
            assert 'lead_ref' not in rows[0] and 'identity_robust' not in rows[0] and 'unit' not in rows[0]
        changed_key = {**apply_args, 'idempotency_key': '99999999-9999-4999-8999-999999999999'}
        error = rpc(client, token, apply_name, changed_key)
        assert error['isError'] and 'preview_changed' in json.dumps(error)
    with Session(_engine) as session:
        audits = session.exec(select(ToolAudit)).all()
        assert all(row.person_id == PERSON and row.permission_etag == '"photo"' and row.registry_revision == 9 for row in audits)
        assert 'abcdef012345abcdef012345' not in str([row.model_dump() for row in audits])
        assert TOKEN not in str([row.model_dump() for row in audits])


def test_guard_checks_both_clients_photo_registry_and_consent_before_network(client, crm):
    token = crm['token']
    crm['grants'] = [CLIENT]
    assert rpc(client, token, 'preview_crm_source_mapping', MAPPING)['isError']
    assert rpc(client, token, 'apply_crm_source_mapping', {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY})['isError']
    crm['grants'] = [CLIENT, PROJECT]
    crm['registry'] = False
    assert rpc(client, token, 'preview_crm_source_mapping', MAPPING)['isError']
    crm['registry'] = True
    crm['mcp'] = None
    assert rpc(client, token, 'preview_crm_source_mapping', MAPPING)['isError']
    crm['mcp'] = '*'
    crm['person'] = False
    assert rpc(client, token, 'preview_crm_source_mapping', MAPPING)['isError']
    crm['person'] = True
    with Session(_engine) as session:
        access = session.get(OAuthToken, digest(token))
        connection = session.get(AgentConnection, access.connection_id)
        connection.levels = json.dumps({'analysis': 'read'})
        session.add(connection); session.commit()
    assert rpc(client, token, 'preview_crm_source_mapping', MAPPING)['isError']
    assert crm['requests'] == []


def test_rejected_input_and_errors_do_not_echo_personal_data(client, crm):
    token = crm['token']
    bad = {**CAPTURE, 'rows': [{**CAPTURE['rows'][0], 'nombre': 'private-decoy'}]}
    result = rpc(client, token, 'preview_crm_capture', bad)
    assert result['isError'] and 'private-decoy' not in json.dumps(result)
    assert not crm['requests']
    crm['status'] = 400
    result = rpc(client, token, 'preview_crm_capture', CAPTURE)
    assert result['isError'] and 'private-decoy' not in json.dumps(result)
    assert 'abcdef012345abcdef012345' not in json.dumps(result)


def test_unknown_identity_stays_null_and_no_raw_fields_are_forwarded(client, crm):
    args = {**CAPTURE, 'rows': [{**CAPTURE['rows'][0], 'crm_lead_id': None, 'amount': None}]}
    _call(client, crm['token'], 'preview_crm_capture', args)
    row = json.loads(crm['requests'][-1].content)['rows'][0]
    assert row['crm_lead_id'] is None and row['amount'] is None
    assert 'lead_ref' not in row
    for patch in ({'crm_lead_id': ''}, {'identity_robust': False}, {'unit': 'cliente'}, {'amount': '1.234'},
                  {'attended': True, 'appointment': None}, {'status_label': 'pass-word:syntheticpassword'}):
        bad = {**CAPTURE, 'rows': [{**CAPTURE['rows'][0], **patch}]}
        assert rpc(client, crm['token'], 'preview_crm_capture', bad)['isError']
    assert len(crm['requests']) == 1


def test_source_id_with_digits_uses_the_id_format_not_text_detectors(client, crm):
    source = {**SOURCE, 'external_source_id': 'walcu-2024-123-456'}
    result = _call(client, crm['token'], 'preview_crm_source_mapping', {**MAPPING, 'source': source})
    assert result['source'] == source


def test_move_preview_exposes_worker_warning(client, crm):
    result = _call(client, crm['token'], 'preview_crm_source_mapping', MAPPING)
    assert result['impact']['worker_warning'] == 'crmnav_requires_reconfiguration'
    assert result['impact']['previous_capture'] == result['impact']['new_capture'] == 'crmnav'
    assert len(result['warnings']) == 1 and 'crmnav' in result['warnings'][0]
    assert 'detenerse' in result['warnings'][0] and 'reconfigure' in result['warnings'][0]


def test_move_with_missing_or_inconsistent_warning_fails_closed():
    from plane_mcp.tools.crm_service import safe_impact
    impact = {'previous_client_id': ORIGIN, 'new_client_id': CLIENT, 'existing_batches': 0,
        'existing_observations': 0, 'existing_results': 0, 'moves_history': True, 'worker_warning': None,
        'previous_capture': 'crmnav', 'new_capture': 'crmnav'}
    with pytest.raises(ValueError):
        safe_impact(impact, 'source_mapping')
    with pytest.raises(ValueError):
        safe_impact({**impact, 'moves_history': False, 'worker_warning': 'crmnav_requires_reconfiguration'}, 'source_mapping')


def test_additional_impact_fields_are_not_reflected(client, crm):
    crm['impact_extra'] = {'unknown': {'name': 'private-decoy', 'message': 'private-message'}}
    preview = _call(client, crm['token'], 'preview_crm_source_mapping', MAPPING)
    assert preview['impact']['worker_warning'] == 'crmnav_requires_reconfiguration'
    assert 'private-decoy' not in json.dumps(preview) and 'private-message' not in json.dumps(preview)
    result = _call(client, crm['token'], 'apply_crm_source_mapping',
        {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, 'acknowledge_worker_warning': True})
    assert 'unknown' not in result['impact'] and 'private-decoy' not in json.dumps(result)
    crm['impact_extra'] = {'coverage': {**CAPTURE['coverage'], 'private': 'private-coverage'}}
    capture = _call(client, crm['token'], 'preview_crm_capture', CAPTURE)
    assert capture['impact']['coverage'] == CAPTURE['coverage']
    assert 'private-coverage' not in json.dumps(capture)


def test_future_observation_is_explained_without_reflecting_error_details(client, crm):
    crm['status'], crm['error_code'] = 400, 'observation_in_future'
    result = rpc(client, crm['token'], 'preview_crm_capture', CAPTURE)
    assert result['isError'] and 'observation_in_future' in json.dumps(result)
    assert 'private-decoy' not in json.dumps(result)


def test_source_is_manual_is_explained_without_private_details(client, crm):
    crm['status'], crm['error_code'] = 409, 'source_is_manual'
    result = rpc(client, crm['token'], 'preview_crm_capture', CAPTURE)
    assert result['isError'] and 'source_is_manual' in json.dumps(result)
    assert 'private-decoy' not in json.dumps(result)


def test_move_requires_explicit_worker_warning_acknowledgement(client, crm):
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    for extra in ({}, {'acknowledge_worker_warning': False}):
        result = rpc(client, crm['token'], 'apply_crm_source_mapping', {**args, **extra})
        assert result['isError'] and 'acknowledge_worker_warning=true' in json.dumps(result)
    assert crm['requests'] == []
    result = _call(client, crm['token'], 'apply_crm_source_mapping', {**args, 'acknowledge_worker_warning': True})
    assert result['state'] == 'applied'
    assert json.loads(crm['requests'][0].content)['acknowledge_worker_warning'] is True


@pytest.mark.parametrize('previous', [None, CLIENT])
def test_non_transfer_needs_no_acknowledgement(client, crm, previous):
    args = {**MAPPING, 'expected': {'client_id': previous, 'revision': 0 if previous is None else 1}}
    preview = _call(client, crm['token'], 'preview_crm_source_mapping', args)
    assert preview['impact']['worker_warning'] is None
    if previous is None:
        assert preview['impact']['previous_capture'] is None and preview['impact']['new_capture'] == 'manual'
        assert len(preview['warnings']) == 1 and 'crmnav' in preview['warnings'][0] and 'rechazará' in preview['warnings'][0]
    else:
        assert preview['warnings'] == []
    assert _call(client, crm['token'], 'apply_crm_source_mapping',
        {**args, 'confirm_token': preview['confirm_token'], 'idempotency_key': KEY})['state'] == 'applied'
    assert 'acknowledge_worker_warning' not in json.loads(crm['requests'][-1].content)


def test_capture_change_shows_warning_requires_ack_and_replays_it(client, crm):
    args = {**MAPPING, 'expected': {'client_id': CLIENT, 'revision': 1}, 'capture': 'manual'}
    preview = _call(client, crm['token'], 'preview_crm_source_mapping', args)
    assert preview['impact']['previous_capture'] == 'crmnav' and preview['impact']['new_capture'] == 'manual'
    assert preview['impact']['moves_history'] is False
    assert preview['impact']['worker_warning'] == 'crmnav_requires_reconfiguration'
    assert preview['warnings'] and 'crmnav' in preview['warnings'][0]
    apply = {**args, 'confirm_token': preview['confirm_token'], 'idempotency_key': KEY}
    before = len(crm['requests'])
    denied = rpc(client, crm['token'], 'apply_crm_source_mapping', apply)
    assert denied['isError'] and 'acknowledge_worker_warning=true' in json.dumps(denied)
    assert len(crm['requests']) == before
    approved = {**apply, 'acknowledge_worker_warning': True}
    assert _call(client, crm['token'], 'apply_crm_source_mapping', approved)['state'] == 'applied'
    assert _call(client, crm['token'], 'apply_crm_source_mapping', approved)['state'] == 'applied'
    first, replay = crm['requests'][-2:]
    assert json.loads(first.content)['capture'] == 'manual'
    assert json.loads(first.content)['acknowledge_worker_warning'] is True
    assert replay.content == first.content


@pytest.mark.parametrize('provider', ['fidelity', 'motorflash'])
def test_non_robust_identity_preview_and_apply_fail_without_sending_apply(client, crm, provider):
    crm['sources'] = [{'source_id': SOURCE_ID, **SOURCE, 'provider': provider, 'capture': 'crmnav', 'revision': 1}]
    crm['identity_not_robust'] = True
    preview = rpc(client, crm['token'], 'preview_crm_capture', CAPTURE)
    assert preview['isError'] and 'identity_not_robust' in json.dumps(preview)
    assert TOKEN not in json.dumps(preview)
    applied = rpc(client, crm['token'], 'apply_crm_capture', {**CAPTURE, 'confirm_token': TOKEN, 'idempotency_key': KEY})
    assert applied['isError'] and 'identity_not_robust' in json.dumps(applied)
    assert not any(req.url.path.endswith('/imports/apply') for req in crm['requests'])


@pytest.mark.parametrize('provider', ['fidelity', 'motorflash'])
def test_explicitly_manual_source_can_still_apply(client, crm, provider):
    crm['sources'] = [{'source_id': SOURCE_ID, **SOURCE, 'provider': provider, 'capture': 'manual', 'revision': 1}]
    result = _call(client, crm['token'], 'apply_crm_capture',
        {**CAPTURE, 'confirm_token': TOKEN, 'idempotency_key': KEY})
    assert result['state'] == 'applied'
    assert any(req.url.path.endswith('/imports/apply') for req in crm['requests'])


@pytest.mark.parametrize('capture', [None, 'crmnav', 'unrecognised'])
def test_walcu_unless_manual_rejects_invalid_technical_identity_before_apply(client, crm, capture):
    crm['sources'] = [{'source_id': SOURCE_ID, **SOURCE, 'capture': capture, 'revision': 1}]
    invalid = {**CAPTURE, 'rows': [{**CAPTURE['rows'][0], 'crm_lead_id': 'not-24-hex'}]}
    result = rpc(client, crm['token'], 'apply_crm_capture', {**invalid, 'confirm_token': TOKEN, 'idempotency_key': KEY})
    assert result['isError'] and 'identity_not_robust' in json.dumps(result)
    assert not any(req.url.path.endswith('/imports/apply') for req in crm['requests'])


def test_replay_fails_closed_if_source_changes_to_crmnav(client, crm):
    crm['sources'] = [{'source_id': SOURCE_ID, **SOURCE, 'provider': 'fidelity', 'capture': 'manual', 'revision': 1}]
    args = {**CAPTURE, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    assert _call(client, crm['token'], 'apply_crm_capture', args)['state'] == 'applied'
    crm['sources'][0]['capture'] = 'crmnav'
    replay = rpc(client, crm['token'], 'apply_crm_capture', args)
    assert replay['isError'] and 'identity_not_robust' in json.dumps(replay)
    assert sum(req.url.path.endswith('/imports/apply') for req in crm['requests']) == 1


def test_apply_tools_request_confirmation_in_the_catalog(client, crm):
    catalog = {tool['name']: tool for tool in _rpc(client, crm['token'], 'tools/list').json()['result']['tools']}
    for name in ('apply_crm_source_mapping', 'apply_crm_capture'):
        annotations = catalog[name]['annotations']
        assert annotations['destructiveHint'] is True
        assert annotations['idempotentHint'] is True
        assert annotations['readOnlyHint'] is False


def test_listing_is_partial_when_a_source_name_or_timezone_is_invalid(client, crm):
    zone_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    name_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    crm['sources'] += [
        {'source_id': zone_id, **SOURCE, 'revision': 2, 'timezone_name': 'sensitive-invalid-zone'},
        {'source_id': name_id, **SOURCE, 'revision': 3, 'source_name': 'secret:private-value'},
    ]
    listing = _call(client, crm['token'], 'list_crm_service_sources', {'client_id': CLIENT})
    assert listing['sources'] == [{'source_id': SOURCE_ID, **SOURCE, 'revision': 1}]
    assert listing['complete'] is False
    assert listing['invalid_sources'] == [
        {'source_id': zone_id, 'reason': 'invalid_source'},
        {'source_id': name_id, 'reason': 'invalid_source'},
    ]
    assert 'sensitive-invalid-zone' not in json.dumps(listing)
    assert 'private-value' not in json.dumps(listing)
    crm['sources'].append({'source_id': 'not-a-uuid', **SOURCE, 'revision': 1})
    assert rpc(client, crm['token'], 'list_crm_service_sources', {'client_id': CLIENT})['isError']


def test_crm_credential_comes_only_from_file_and_is_not_serialized(tmp_path, monkeypatch):
    from plane_mcp.config import Settings
    path = tmp_path / 'synthetic-token'
    path.write_text('synthetic-file-token\n')
    monkeypatch.setenv('PLANE_MCP_OIKSYS_CRM_TOKEN', 'synthetic-env-token')
    monkeypatch.setenv('PLANE_MCP_OIKSYS_CRM_TOKEN_FILE', str(path))
    settings = Settings()
    assert settings.oiksys_crm_token == 'synthetic-file-token'
    assert 'synthetic-file-token' not in repr(settings)
    assert 'synthetic-file-token' not in str(settings.model_dump())
    monkeypatch.delenv('PLANE_MCP_OIKSYS_CRM_TOKEN_FILE')
    assert Settings().oiksys_crm_token == ''
