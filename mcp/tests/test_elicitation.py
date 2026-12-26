"""Wire-level confirmation, including the legacy fallback, with a synthetic CRM."""
import json

import pytest
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import ToolAudit
from test_crm_service import crm, providers, MAPPING, KEY, TOKEN
from test_oauth import MCP_HEADERS

pytestmark = pytest.mark.oiksys_guard


def modern(client, token, args, *, response=None, state=None, support=True, name='apply_crm_source_mapping', raw=False):
    params = {'name': name, 'arguments': args, '_meta': {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientCapabilities': {'elicitation': {'form': {}}} if support else {},
        'io.modelcontextprotocol/clientInfo': {'name': 'synthetic', 'version': '1'}}}
    if response is not None:
        params['inputResponses'] = response
        params['requestState'] = state
    headers = {**MCP_HEADERS, 'Authorization': 'Bearer ' + token, 'MCP-Protocol-Version': '2026-07-28',
               'MCP-Method': 'tools/call', 'MCP-Name': name}
    r = client.post('/mcp', headers=headers, json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': params})
    assert r.status_code in ((200, 400) if raw else (200,)), r.text
    return r.json() if raw else r.json()['result']


def audit_mode():
    with Session(_engine) as session:
        records = session.exec(select(ToolAudit).where(ToolAudit.tool == 'apply_crm_source_mapping')).all()
        return records[-1].confirmation_mode


@pytest.mark.parametrize('agent_ack', [{}, {'acknowledge_worker_warning': True}], ids=['sin_ack', 'agente_ack'])
@pytest.mark.parametrize('action,content,applies,expected_mode', [
    ('accept', {'confirm': True}, True, 'elicitation'),
    ('decline', None, False, 'rechazado'),
    ('cancel', None, False, 'rechazado'),
    ('accept', {'confirm': False}, False, 'rechazado'),
])
def test_confirmation_round_trip(client, crm, action, content, applies, expected_mode, agent_ack):
    # With a capable client the agent's own acknowledge_* never replaces the question.
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, **agent_ack}
    first = modern(client, crm['token'], args)
    assert first['resultType'] == 'input_required'
    assert len(first['inputRequests']) == 1
    key = next(iter(first['inputRequests']))
    assert 'crmnav' in first['inputRequests'][key]['params']['message']
    assert not crm['requests']
    answer = {'action': action}
    if content is not None:
        answer['content'] = content
    result = modern(client, crm['token'], args, response={key: answer}, state=first['requestState'])
    assert bool(result.get('isError')) is not applies
    assert bool(crm['requests']) is applies
    if applies:
        assert json.loads(crm['requests'][-1].content)['acknowledge_worker_warning'] is True
    assert audit_mode() == expected_mode


def test_client_without_support_keeps_existing_parameter(client, crm):
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, 'acknowledge_worker_warning': True}
    result = modern(client, crm['token'], args, support=False)
    assert not result.get('isError')
    assert json.loads(crm['requests'][-1].content)['acknowledge_worker_warning'] is True
    assert audit_mode() == 'parametro'


def test_declaration_on_listing_locks_oauth_connection_across_tokens(client, crm):
    from plane_mcp import tokens
    from plane_mcp.models import OAuthToken
    meta = {'io.modelcontextprotocol/protocolVersion': '2026-07-28',
            'io.modelcontextprotocol/clientCapabilities': {'elicitation': {'form': {}}}}
    headers = {**MCP_HEADERS, 'Authorization': 'Bearer ' + crm['token'],
               'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': 'tools/list'}
    response = client.post('/mcp', headers=headers, json={
        'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list', 'params': {'_meta': meta}})
    assert response.status_code == 200 and 'result' in response.json()
    with Session(_engine) as session:
        original = session.get(OAuthToken, tokens.digest(crm['token']))
        pair = tokens.issue_tokens(session, user_id=original.user_id, connection_id=original.connection_id,
            client_id=original.client_id, resource=original.resource, scope=original.scope,
            auth_version=original.auth_version)
        session.commit()
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, 'acknowledge_worker_warning': True}
    result = modern(client, pair.access_token, args, support=False)
    assert result['isError'] and 'elicitation' in json.dumps(result).lower()
    assert not crm['requests']
    assert audit_mode() == 'rechazado'
    first = modern(client, pair.access_token, args)
    assert first['resultType'] == 'input_required'


def test_separate_oauth_connection_keeps_legacy_fallback(client, crm):
    from test_oauth import _tokens
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, 'acknowledge_worker_warning': True}
    assert modern(client, crm['token'], args)['resultType'] == 'input_required'
    with Session(_engine) as session:
        from plane_mcp.models import OAuthToken
        from plane_mcp.tokens import digest
        client_id = session.get(OAuthToken, digest(crm['token'])).client_id
    other = _tokens(client, client_id, 'person-a')['access_token']
    assert not modern(client, other, args, support=False).get('isError')
    assert len(crm['requests']) == 1


def legacy(client, token, method, params):
    from test_oauth import _rpc
    response = _rpc(client, token, method, params)
    assert response.status_code == 200 and 'result' in response.json(), response.text
    return response.json()['result']


LEGACY_INIT = {'protocolVersion': '2025-11-25', 'capabilities': {'elicitation': {}},
               'clientInfo': {'name': 'synthetic', 'version': '1'}}


def pinned(token):
    from plane_mcp import tokens
    from plane_mcp.models import AgentConnection, OAuthToken
    with Session(_engine) as session:
        connection = session.get(AgentConnection, session.get(OAuthToken, tokens.digest(token)).connection_id)
        return bool(connection.elicitation_declared)


MODERN_OFFER_INIT = {**LEGACY_INIT, 'protocolVersion': '2026-07-28', 'capabilities': {'elicitation': {'form': {}}}}


@pytest.mark.parametrize('init', [LEGACY_INIT, MODERN_OFFER_INIT], ids=['initialize_antiguo', 'initialize_ofrece_moderno'])
def test_initialize_never_pins_so_legacy_call_keeps_parameter(client, crm, init):
    # initialize never pins: whatever it offers, it negotiates a protocol that our stateless
    # transport cannot ask with. Covers both sequences.
    assert legacy(client, crm['token'], 'initialize', init)['protocolVersion'] == '2025-11-25'
    assert not pinned(crm['token'])
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    without = legacy(client, crm['token'], 'tools/call', {'name': 'apply_crm_source_mapping', 'arguments': args})
    assert without['isError'] and 'acknowledge_worker_warning' in json.dumps(without)
    assert not crm['requests']
    result = legacy(client, crm['token'], 'tools/call', {'name': 'apply_crm_source_mapping',
        'arguments': {**args, 'acknowledge_worker_warning': True}})
    assert not result.get('isError'), result
    assert json.loads(crm['requests'][-1].content)['acknowledge_worker_warning'] is True
    assert audit_mode() == 'parametro'
    assert not pinned(crm['token'])


def test_modern_pin_cannot_be_lowered_by_legacy_protocol(client, crm):
    # The first request that can really be asked pins; a later legacy call is denied.
    legacy(client, crm['token'], 'initialize', MODERN_OFFER_INIT)
    assert not pinned(crm['token'])
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY, 'acknowledge_worker_warning': True}
    assert modern(client, crm['token'], args)['resultType'] == 'input_required'
    assert pinned(crm['token'])
    legacy(client, crm['token'], 'initialize', LEGACY_INIT)
    result = legacy(client, crm['token'], 'tools/call', {'name': 'apply_crm_source_mapping', 'arguments': args})
    assert result['isError'] and 'elicitation' in json.dumps(result).lower()
    assert not crm['requests']
    assert audit_mode() == 'rechazado'
    assert pinned(crm['token'])


def test_connection_with_elicitation_can_apply_without_warning(client, crm):
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    assert modern(client, crm['token'], args)['resultType'] == 'input_required'
    no_warning = {**args, 'expected': {'client_id': args['client_id'], 'revision': 1}}
    assert not modern(client, crm['token'], no_warning, support=False).get('isError')


def test_manual_source_warning_also_requires_confirmation(client, crm):
    args = {**MAPPING, 'expected': {'client_id': None, 'revision': 0}, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    first = modern(client, crm['token'], args)
    assert first['resultType'] == 'input_required'
    key = next(iter(first['inputRequests']))
    assert 'manual' in first['inputRequests'][key]['params']['message']
    assert not crm['requests']
    result = modern(client, crm['token'], args, state=first['requestState'],
                    response={key: {'action': 'decline'}})
    assert result['isError'] and not crm['requests']
    assert audit_mode() == 'rechazado'


def test_delete_also_asks_before_writing(client, simulated_plane, monkeypatch):
    from plane_mcp.main import mcp
    from plane_mcp.models import AgentConnection, OAuthToken
    from plane_mcp.oiksys_identity import Person
    from plane_mcp.tokens import digest
    from test_oauth import _call, _register, _tokens
    from test_oiksys_tool_guard import PERSON, GEN, PROJECT

    class Identity:
        async def resolve(self, value):
            return Person(PERSON, GEN)
    class Permissions:
        async def allows(self, *args, **kwargs):
            return True
    monkeypatch.setattr(mcp, '_identity', Identity())
    monkeypatch.setattr(mcp, '_permissions', Permissions())
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        access = session.get(OAuthToken, digest(token))
        connection = session.get(AgentConnection, access.connection_id)
        connection.allow_delete = True
        session.add(connection)
        session.commit()
    common = {'workspace_slug': 'demo', 'project_id': PROJECT}
    created = _call(client, token, 'create_work_item', {**common, 'fields': {'name': 'synthetic'}})
    args = {**common, 'work_item_id': created['result']['id']}
    preview = _call(client, token, 'delete_work_item', args)
    args['confirm_token'] = preview['confirm_token']
    first = modern(client, token, args, name='delete_work_item')
    assert first['resultType'] == 'input_required'
    assert not any(r.method == 'DELETE' for r in simulated_plane['requests'])
    denied = modern(client, token, args, name='delete_work_item', support=False)
    assert denied['isError'] and 'elicitation' in json.dumps(denied).lower()
    assert not any(r.method == 'DELETE' for r in simulated_plane['requests'])
    key = next(iter(first['inputRequests']))
    result = modern(client, token, args, name='delete_work_item', state=first['requestState'],
                    response={key: {'action': 'accept', 'content': {'confirm': True}}})
    assert not result.get('isError')
    assert sum(r.method == 'DELETE' for r in simulated_plane['requests']) == 1
    with Session(_engine) as session:
        rows = session.exec(select(ToolAudit).where(ToolAudit.tool == 'delete_work_item')).all()
        assert rows[-1].confirmation_mode == 'elicitation'


def test_existing_audit_table_gets_mode_column_without_losing_rows(tmp_path):
    from sqlmodel import create_engine
    from plane_mcp.migrations import audit_confirmation_column
    engine = create_engine('sqlite:///' + str(tmp_path / 'old.sqlite3'))
    with engine.begin() as connection:
        connection.exec_driver_sql('CREATE TABLE toolaudit (id TEXT PRIMARY KEY)')
        connection.exec_driver_sql("INSERT INTO toolaudit (id) VALUES ('before')")
    audit_confirmation_column(engine)
    audit_confirmation_column(engine)
    with engine.connect() as connection:
        assert connection.exec_driver_sql('SELECT id, confirmation_mode FROM toolaudit').all() == [('before', None)]


def test_existing_connection_table_gets_capability_column_without_losing_rows(tmp_path):
    from sqlmodel import create_engine
    from plane_mcp.migrations import connection_elicitation_column
    engine = create_engine('sqlite:///' + str(tmp_path / 'old.sqlite3'))
    with engine.begin() as connection:
        connection.exec_driver_sql('CREATE TABLE agentconnection (id TEXT PRIMARY KEY)')
        connection.exec_driver_sql("INSERT INTO agentconnection (id) VALUES ('before')")
    connection_elicitation_column(engine)
    connection_elicitation_column(engine)
    with engine.begin() as connection:
        assert connection.exec_driver_sql('SELECT id, elicitation_declared FROM agentconnection').all() == [('before', None)]
        connection.exec_driver_sql('UPDATE agentconnection SET elicitation_declared = 1')
    connection_elicitation_column(engine)
    with engine.connect() as connection:
        assert connection.exec_driver_sql('SELECT elicitation_declared FROM agentconnection').scalar() == 1


def test_legacy_transport_without_backchannel_uses_parameter():
    from types import SimpleNamespace
    from plane_mcp.elicitation import capable
    caps = SimpleNamespace(elicitation=SimpleNamespace(form={}, url=None))
    ctx = SimpleNamespace(client_capabilities=caps, protocol_version='2025-11-25',
                          session=SimpleNamespace(can_send_request=False))
    assert not capable(ctx)


def test_new_crmnav_source_does_not_show_manual_warning():
    from plane_mcp.elicitation import warning
    args = {**MAPPING, 'expected': {'client_id': None, 'revision': 0}, 'capture': 'crmnav'}
    assert warning('apply_crm_source_mapping', args) is None


def test_confirmation_is_bound_to_arguments_and_requires_state(client, crm):
    args = {**MAPPING, 'confirm_token': TOKEN, 'idempotency_key': KEY}
    first = modern(client, crm['token'], args)
    key = next(iter(first['inputRequests']))
    answer = {key: {'action': 'accept', 'content': {'confirm': True}}}
    changed = {**args, 'confirm_token': 'another-preview-token'}
    response = modern(client, crm['token'], changed, response=answer, state=first['requestState'], raw=True)
    assert response.get('error', {}).get('code') == -32602
    assert not crm['requests']
    fresh = modern(client, crm['token'], args, response=answer, state=None)
    assert fresh['resultType'] == 'input_required'
    assert not crm['requests']
