"""A1 wire contract over real OAuth/MCP and a simulated personal Plane API.

Backend authorization, interpretation and token verification belong to A1; these
tests fix forwarding, consent, receipts and local action lifecycle at the boundary.
"""
import json
from copy import deepcopy

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_oauth import _call, _register, _rpc, _tokens


PROJECT = '11111111-1111-4111-8111-111111111111'
SOURCE = '33333333-3333-4333-8333-333333333333'
REQUEST = '44444444-4444-4444-8444-444444444444'
CHANGE = '55555555-5555-4555-8555-555555555555'
UNDO = '66666666-6666-4666-8666-666666666666'
BASE = {'workspace_slug': 'synthetic', 'project_id': PROJECT}
ROOT = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/crm/'
PATH = ROOT + f'sources/{SOURCE}/mapping/'
UNDO_PATH = ROOT + f'changes/{CHANGE}/undo/'
RULES = {'venta': {'fecha': 'fecha_venta', 'estados': ['Vendido'],
    'estados_negativos': ['Perdido'], 'provisional': False}, 'cita': {'campo': 'citas_crudas', 'tipo': 'registrada'}}
ARGS = {**BASE, 'source_id': SOURCE, 'request_id': REQUEST,
    'expected_revision': 0, 'reason': 'mapping_review', 'rules': RULES}
TOKEN = 'native-preview.' + 'a' * 1000
UNDO_TOKEN = 'native-undo.' + 'b' * 1000


@pytest.fixture
def crm(monkeypatch, simulated_plane):
    previous = plane.transport.handler
    state = {'calls': [], 'status': {}, 'receipts': {}, 'lost': set(), 'commits': set()}
    state['source'] = {'id': SOURCE, 'provider': 'walcu', 'external_source_id': 'synthetic',
        'revision': 0, 'generation': 7, 'mapping': {'version': 'ingested.1', 'rules': RULES},
        'base_mapping': {'version': 'ingested.1', 'rules': RULES}, 'manual': False, 'last_change_id': None}
    state['impact'] = {'results': 100000, 'changed': 2000, 'unknown': None,
        'before': {'sale': 0}, 'after': {'sale': 2000},
        'transitions': {'sale': {'unknown:true': 2000, 'unknown:unknown': 98000}},
        'captures': {'batches': 100, 'rows': 500000}}
    state['change'] = {'id': CHANGE, 'source_id': SOURCE, 'revision': 1, 'kind': 'mapping',
        'reason': 'mapping_review', 'actor_id': 'person-a', 'origin': 'mcp',
        'created_at': '2026-10-20T10:00:00Z', 'mapping_version': 'plane.' + REQUEST,
        'undo_of': None, 'impact': state['impact']}

    def respond(request):
        if request.url.path.startswith('/auth/'):
            return previous(request)
        assert request.headers['x-api-key'].startswith('plane_api_')
        assert 'authorization' not in request.headers
        state['calls'].append(request)
        key = request.method, request.url.path
        if key in state['status']:
            return httpx.Response(state['status'][key], json={'code': 'not_found',
                'private': 'private-provider-value', 'credentials': {'password': 'private-credential'}})
        if key in state['receipts']:
            return httpx.Response(200, json=state['receipts'][key])
        if request.method == 'GET' and request.url.path in (ROOT + 'sources/', PATH):
            return httpx.Response(200, json={'schema': 'analysis.crm.mapping.v1',
                'sources': [state['source']], 'can_edit': True, 'csrf_token': 'web-only-csrf'})
        if request.method == 'POST' and request.url.path in (PATH + 'preview/', UNDO_PATH + 'preview/'):
            return httpx.Response(200, json={'source_id': SOURCE, 'impact': state['impact'],
                'expires_in': 300, 'confirm_token': UNDO_TOKEN if '/undo/' in request.url.path else TOKEN})
        if key in (('PUT', PATH), ('POST', UNDO_PATH)):
            body = json.loads(request.content)
            state['commits'].add((request.url.path, body['request_id']))
            if key in state['lost']:
                raise httpx.ReadTimeout('Synthetic lost receipt', request=request)
            change = deepcopy(state['change'])
            if request.method == 'POST':
                change.update(id=UNDO, revision=2, kind='undo', reason='undo', undo_of=CHANGE, mapping_version=None)
            return httpx.Response(200, json={'change': change})
        pytest.fail(f'Unexpected native route: {request.method} {request.url.path}')

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return state


def token(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


def rejected(client, access, name, args):
    value = _rpc(client, access, 'tools/call', {'name': name, 'arguments': args}).json()['result']
    assert value['isError'] is True
    return value


def changes(client, access):
    return _call(client, access, 'list_my_changes')['changes']


def apply(client, access):
    return _call(client, access, 'update_crm_mapping', {**ARGS, 'confirm_token': TOKEN})


def test_catalog_is_typed_and_undo_confirmation_is_optional_for_existing_tools(client, crm):
    access = token(client)
    catalog = {tool['name']: tool for tool in _rpc(client, access, 'tools/list').json()['result']['tools']}
    assert {'get_crm_mapping', 'preview_crm_mapping', 'update_crm_mapping'} <= catalog.keys()
    assert catalog['get_crm_mapping']['annotations']['readOnlyHint'] is True
    assert catalog['preview_crm_mapping']['annotations']['readOnlyHint'] is True
    assert catalog['update_crm_mapping']['annotations']['readOnlyHint'] is False
    assert catalog['update_crm_mapping']['annotations']['idempotentHint'] is True
    assert 'confirm_token' in catalog['update_crm_mapping']['inputSchema']['required']
    assert catalog['undo_change']['inputSchema']['required'] == ['action_id']
    for name in ('get_crm_mapping', 'preview_crm_mapping', 'update_crm_mapping'):
        assert catalog[name]['outputSchema']['type'] == 'object'
    assert not crm['calls']


@pytest.mark.parametrize('scoped', [False, True])
def test_get_discovers_sources_and_keeps_effective_base_rules_and_authority_without_csrf(client, crm, scoped):
    access = token(client)
    # The 100-entry native grammar must not be compacted to 50 statuses or 600 chars.
    crm['source']['mapping']['rules'] = {'venta': {'estados': ['state-' + str(i) + 'x' * 240 for i in range(100)]}}
    value = _call(client, access, 'get_crm_mapping', {**BASE, **({'source_id': SOURCE} if scoped else {})})
    assert value['sources'] == [crm['source']]
    assert value['can_edit'] is True and 'csrf_token' not in value
    assert crm['calls'][-1].url.path == (PATH if scoped else ROOT + 'sources/')
    assert [r.method for r in crm['calls']] == ['GET'] and not changes(client, access)


def test_preview_and_confirm_round_trip_the_exact_native_command_and_full_impact(client, crm):
    access = token(client)
    value = _call(client, access, 'preview_crm_mapping', ARGS)
    assert value == {'source_id': SOURCE, 'impact': crm['impact'], 'expires_in': 300, 'confirm_token': TOKEN}
    assert not changes(client, access) and not crm['commits']
    result = apply(client, access)
    assert result['undoable'] is True and result['result']['change']['id'] == CHANGE
    preview, confirmed = crm['calls']
    assert (preview.method, preview.url.path) == ('POST', PATH + 'preview/')
    assert (confirmed.method, confirmed.url.path) == ('PUT', PATH)
    payload = {k: ARGS[k] for k in ('request_id', 'expected_revision', 'reason', 'rules')}
    assert json.loads(preview.content) == payload
    assert json.loads(confirmed.content) == {**payload, 'confirm_token': TOKEN}
    logged = changes(client, access)[0]
    assert logged['id'] == result['action_id'] and logged['entity_id'] == SOURCE
    assert logged['area'] == 'analysis' and logged['status'] == 'applied' and logged['undoable'] is True
    with Session(_engine) as session:
        action = session.get(AgentAction, result['action_id'])
        assert TOKEN not in action.undo_data and 'rules' not in action.undo_data
        assert action.undo_kind == 'crm_mapping'


@pytest.mark.parametrize('rules', [{}, {'venta': {}}, {'cita': {'modo': 'sin_medir'}}])
def test_empty_and_partial_rules_are_not_expanded_or_reinterpreted(client, crm, rules):
    access = token(client)
    _call(client, access, 'preview_crm_mapping', {**ARGS, 'rules': rules})
    assert json.loads(crm['calls'][0].content)['rules'] == rules


def test_undo_requires_preview_then_native_confirmation_and_preserves_history(client, crm):
    access = token(client)
    changed = apply(client, access)
    value = _call(client, access, 'undo_change', {'action_id': changed['action_id']})
    assert value['status'] == 'preview' and value['impact'] == crm['impact'] and value['confirm_token'] == UNDO_TOKEN
    assert changes(client, access)[0]['status'] == 'applied' and len(crm['commits']) == 1
    preview = crm['calls'][-1]
    body = json.loads(preview.content)
    assert body['reason'] == 'undo' and body['expected_revision'] == 1
    assert set(body) == {'request_id', 'expected_revision', 'reason'}
    assert (preview.method, preview.url.path) == ('POST', UNDO_PATH + 'preview/')
    # Repeated previews keep the UUID; the native backend binds the exact command.
    _call(client, access, 'undo_change', {'action_id': changed['action_id']})
    assert json.loads(crm['calls'][-1].content) == body
    done = _call(client, access, 'undo_change', {'action_id': changed['action_id'], 'confirm_token': value['confirm_token']})
    assert done == {'status': 'undone', 'action_id': changed['action_id']}
    confirmed = crm['calls'][-1]
    assert (confirmed.method, confirmed.url.path) == ('POST', UNDO_PATH)
    assert json.loads(confirmed.content) == {**body, 'confirm_token': UNDO_TOKEN}
    assert changes(client, access)[0]['undone'] is True and changes(client, access)[0]['undoable'] is False
    count = len(crm['calls'])
    assert _call(client, access, 'undo_change', {'action_id': changed['action_id']})['status'] == 'already_undone'
    assert len(crm['calls']) == count


def test_personal_connection_boundary_prevents_another_connection_from_undoing(client, crm):
    access = token(client)
    changed = apply(client, access)
    other = token(client)
    count = len(crm['calls'])
    rejected(client, other, 'undo_change', {'action_id': changed['action_id']})
    assert len(crm['calls']) == count and not changes(client, other)


@pytest.mark.parametrize('name,args,level', [
    ('get_crm_mapping', BASE, 'none'),
    ('preview_crm_mapping', ARGS, 'read'),
    ('update_crm_mapping', {**ARGS, 'confirm_token': TOKEN}, 'read'),
])
def test_live_analysis_consent_is_checked_before_native_http_or_action(client, crm, name, args, level):
    access = token(client)
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'analysis': level})
        session.add(connection)
        session.commit()
    rejected(client, access, name, args)
    assert not crm['calls'] and not changes(client, access)


def test_revoked_write_consent_blocks_even_undo_preview_before_native_http(client, crm):
    access = token(client)
    changed = apply(client, access)
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'analysis': 'read'})
        session.add(connection)
        session.commit()
    rejected(client, access, 'undo_change', {'action_id': changed['action_id']})
    assert len(crm['calls']) == 1 and changes(client, access)[0]['status'] == 'applied'


@pytest.mark.parametrize('status', [401, 403, 409, 429])
def test_native_revocation_scope_or_stale_preview_errors_never_fallback_to_service_identity(client, crm, status):
    access = token(client)
    crm['status'][('PUT', PATH)] = status
    error = rejected(client, access, 'update_crm_mapping', {**ARGS, 'confirm_token': TOKEN})
    assert [r.method for r in crm['calls']] == ['PUT'] and not crm['commits']
    logged = changes(client, access)[0]
    assert logged['status'] == 'failed' and logged['undoable'] is False
    assert 'private-provider-value' not in str(error) + str(logged)
    assert 'private-credential' not in str(error) + str(logged)


@pytest.mark.parametrize('name,args,key', [
    ('get_crm_mapping', {**BASE, 'source_id': SOURCE}, ('GET', PATH)),
    ('preview_crm_mapping', ARGS, ('POST', PATH + 'preview/')),
    ('update_crm_mapping', {**ARGS, 'confirm_token': TOKEN}, ('PUT', PATH)),
])
def test_disabled_flag_or_hidden_source_returns_non_error_unavailable(client, crm, name, args, key):
    access = token(client)
    crm['status'][key] = 404
    result = _call(client, access, name, args)
    assert result['status'] == 'unavailable' and 'confirm_token' not in result
    assert not crm['commits']
    assert all(row['status'] != 'pending' and not row['undoable'] for row in changes(client, access))


@pytest.mark.parametrize('stage,status', [('preview', 404), ('confirm', 404), ('preview', 409), ('confirm', 403), ('confirm', 409)])
def test_native_undo_rechecks_current_authority_and_conflicts_preserving_applied_action(client, crm, stage, status):
    access = token(client)
    changed = apply(client, access)
    crm['status'][('POST', UNDO_PATH + ('preview/' if stage == 'preview' else ''))] = status
    args = {'action_id': changed['action_id'], **({'confirm_token': UNDO_TOKEN} if stage == 'confirm' else {})}
    if status == 404:
        assert _call(client, access, 'undo_change', args)['status'] == 'unavailable'
    else:
        rejected(client, access, 'undo_change', args)
    assert changes(client, access)[0]['status'] == 'applied' and len(crm['commits']) == 1


@pytest.mark.parametrize('key,value', [
    ('rules', None), ('rules', {'credentials': {'password': 'not-accepted'}}),
    ('rules', {'venta': {'fecha': 'email'}}), ('rules', {'cita': {'tipo': 'asistida'}}),
    ('rules', {'venta': {'provisional': 'false'}}), ('rules', {'venta': {'estados': ['x'] * 101}}),
    ('reason', 'Customer Name notes'), ('reason', 'undo'),
    ('expected_revision', True), ('expected_revision', -1), ('expected_revision', '0'),
    ('source_id', '../not-a-source'), ('project_id', 'x' * 36),
    ('request_id', 'x' * 36), ('confirm_token', ''), ('confirm_token', 'x' * 16001),
])
def test_closed_arguments_reject_credentials_arbitrary_fields_and_invalid_tokens_before_http(client, crm, key, value):
    access = token(client)
    rejected(client, access, 'update_crm_mapping', {**ARGS, 'confirm_token': TOKEN, key: value})
    assert not crm['calls'] and not changes(client, access)


@pytest.mark.parametrize('field,value', [('id', 'invalid'), ('source_id', PROJECT), ('revision', True),
    ('revision', 2), ('kind', 'undo'), ('origin', 'web'), ('actor_id', 'other-person')])
def test_unverifiable_write_receipt_stays_pending_without_undo(client, crm, field, value):
    access = token(client)
    crm['change'][field] = value
    rejected(client, access, 'update_crm_mapping', {**ARGS, 'confirm_token': TOKEN})
    logged = changes(client, access)[0]
    assert logged['status'] == 'pending' and logged['undoable'] is False
    rejected(client, access, 'undo_change', {'action_id': logged['id']})
    assert len(crm['calls']) == 1


def test_retry_after_lost_update_receipt_keeps_same_native_uuid_payload_and_token(client, crm):
    access = token(client)
    crm['lost'].add(('PUT', PATH))
    rejected(client, access, 'update_crm_mapping', {**ARGS, 'confirm_token': TOKEN})
    assert changes(client, access)[0]['status'] == 'pending'
    crm['lost'].clear()
    result = apply(client, access)
    assert result['undoable'] is True and len(crm['commits']) == 1
    assert crm['calls'][0].content == crm['calls'][1].content
    assert json.loads(crm['calls'][1].content)['request_id'] == REQUEST


@pytest.mark.parametrize('fault', ['lost', 'invalid', 'server'])
def test_uncertain_undo_never_reports_success_or_automatically_retries(client, crm, fault):
    access = token(client)
    changed = apply(client, access)
    if fault == 'lost':
        crm['lost'].add(('POST', UNDO_PATH))
    elif fault == 'invalid':
        crm['receipts'][('POST', UNDO_PATH)] = {'change': {**crm['change'], 'kind': 'undo'}}
    else:
        crm['status'][('POST', UNDO_PATH)] = 503
    rejected(client, access, 'undo_change', {'action_id': changed['action_id'], 'confirm_token': UNDO_TOKEN})
    assert changes(client, access)[0]['status'] == 'undoing'
    assert changes(client, access)[0]['undone'] is False
    count = len(crm['calls'])
    rejected(client, access, 'undo_change', {'action_id': changed['action_id'], 'confirm_token': 'different-token'})
    assert len(crm['calls']) == count
    # The caller can explicitly replay the exact command; there is no auto retry
    # or newly generated UUID, and the native backend owns its idempotency.
    crm['lost'].clear()
    crm['status'].clear()
    crm['receipts'].clear()
    _call(client, access, 'undo_change', {'action_id': changed['action_id'], 'confirm_token': UNDO_TOKEN})
    assert crm['calls'][-1].content == crm['calls'][-2].content
    assert changes(client, access)[0]['status'] == 'undone'


def test_model_aliases_source_name_and_literal_origin_round_trip_through_personal_preview_and_confirm(client, crm):
    rich = {**deepcopy(RULES), 'fuente': {'nombre': 'Norte Castellón'}, 'informe': {
        'modelos': [{'campo': 'modelo', 'operador': 'igual', 'valor': 'M3', 'destino': 'Modelo 3'}],
        'canales': [{'campo': 'origen_crudo.fuente', 'operador': 'igual', 'valor': 'Campaña pagada', 'destino': 'rrss'}]}}
    args = {**ARGS, 'rules': rich}
    access = token(client)
    value = _call(client, access, 'preview_crm_mapping', args)
    assert value['impact'] == crm['impact']
    assert json.loads(crm['calls'][-1].content)['rules'] == rich
    _call(client, access, 'update_crm_mapping', {**args, 'confirm_token': TOKEN})
    assert json.loads(crm['calls'][-1].content)['rules'] == rich
    assert 'confirm_token' in json.loads(crm['calls'][-1].content)
