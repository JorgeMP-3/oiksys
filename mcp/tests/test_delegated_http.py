"""Synthetic HTTP tests for the flag-closed WhatsApp delegation channel."""
import base64
import hashlib
import json
import time
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from sqlmodel import Session

from plane_mcp import delegated_plane, delegation_assertion
from plane_mcp.config import get_settings, encrypt
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, WhatsappPlaneConnection

pytestmark = pytest.mark.oiksys_guard
P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
P2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
ITEM = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'


def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode()


def test_delegated_mcp_http_deny_replay_and_project_scope(client, tmp_path, monkeypatch):
    from plane_mcp.main import mcp
    client.base_url = 'https://localhost:8000'
    from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
    settings = get_settings()
    service = tmp_path / 'service'
    service.write_text('synthetic-delegation-service-token-1234567890')
    service.chmod(0o600)
    monkeypatch.setattr(settings, 'delegated_plane_enabled', True)
    monkeypatch.setattr(settings, 'delegation_pilot_person_id', P1)
    monkeypatch.setattr(settings, 'delegation_service_token_file', str(service))
    key = Ed25519PrivateKey.generate()
    raw_key = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    keyfile = tmp_path / 'keys.json'
    keyfile.write_text(json.dumps({'keys': [{'kid': 'test', 'kty': 'OKP', 'crv': 'Ed25519', 'x': encode(raw_key)}]}))
    monkeypatch.setattr(settings, 'delegation_public_keys_file', str(keyfile))
    async def person(person_id, *, fresh=False):
        assert fresh
        return SimpleNamespace(user_id=P1, member_type='team', plane_user_id=P2, generation=ITEM)
    async def snapshot(person_id):
        return PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}, 'plane': {'leer': '*'}})
    async def registry():
        return RegistrySnapshot(1, frozenset(), {}, frozenset())
    monkeypatch.setattr(mcp, '_identity', SimpleNamespace(person=person))
    monkeypatch.setattr(mcp, '_permissions', SimpleNamespace(snapshot=snapshot, registry=registry))
    monkeypatch.setattr(delegated_plane, 'binding_client', lambda settings: httpx.AsyncClient(
        base_url='https://synthetic.invalid', transport=httpx.MockTransport(lambda req: httpx.Response(200, json={'eligible': True}))))
    from plane_mcp import plane
    native_mode = {'value': 'normal', 'count': 51}
    def native(request):
        assert request.method == 'GET'
        assert request.headers.get('X-Api-Key') == 'synthetic-native-credential'
        if native_mode['value'] == 'states':
            assert request.url.path.endswith('/states/')
            return httpx.Response(200, json=[{'id': str(UUID(int=i + 1)), 'name': 'State', 'group': 'started'}
                                           for i in range(native_mode['count'])])
        assert request.url.path.endswith('/work-items/')
        if native_mode['value'] in ('issues', 'oversized_page'):
            rows = [{'id': str(UUID(int=i + 1)), 'project_id': P1, 'name': 'Synthetic'} for i in range(51)]
            if native_mode['value'] == 'issues':
                return httpx.Response(200, json={'issues': rows})
            return httpx.Response(200, json={'results': rows, 'next_page_results': True, 'next_cursor': 'native-next'})
        return httpx.Response(200, json={'results': [{'id': ITEM, 'project_id': P1,
            'name': 'Synthetic title', 'description': 'hidden'}], 'next_page_results': False})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(native))
    with Session(_engine) as session:
        session.add(AgentConnection(id='synthetic-channel', user_id=P2, person_id=None, plane_generation=None,
            client_id='synthetic', client_name='synthetic', plane_token_encrypted=encrypt('synthetic-native-credential'),
            levels='{"work":"read","structure":"read"}'))
        session.add(WhatsappPlaneConnection(connection_id='synthetic-channel', person_id=P1, plane_generation=ITEM, binding_id=P2, binding_version=1))
        session.commit()
    args = {'workspace_slug': 'synthetic', 'project_id': P1}
    def sign(tool='list_work_items', tool_args=None):
        tool_args = args if tool_args is None else tool_args
        now = int(time.time())
        header = {'alg': 'EdDSA', 'typ': 'oiksys-agent-delegation+jwt', 'kid': 'test'}
        claims = {'iss': 'oiksys-agent-bridge', 'aud': 'oiksys-mcp-agent-delegation-v1', 'sub': P1,
            'binding_id': P2, 'binding_version': 1, 'channel': 'whatsapp', 'message_id': 'synthetic',
            'jti': str(uuid4()), 'iat': now, 'exp': now + 60, 'tool': tool,
            'arguments_sha256': hashlib.sha256(delegation_assertion._arguments(tool_args)).hexdigest()}
        prefix = encode(json.dumps(header).encode()) + '.' + encode(json.dumps(claims).encode())
        return prefix + '.' + encode(key.sign(prefix.encode()))
    def rpc(assertion, args_override=None, tool='list_work_items'):
        return client.post('/mcp', headers={'Authorization': 'Bearer ' + service.read_text(),
            'Oiksys-Delegation': assertion, 'Accept': 'application/json, text/event-stream',
            'MCP-Protocol-Version': '2025-11-25'}, json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
            'params': {'name': tool, 'arguments': args if args_override is None else args_override}})
    base_headers = {'Authorization': 'Bearer ' + service.read_text(),
                    'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25'}
    catalogue = client.post('/mcp', headers=base_headers,
        json={'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'}).json()['result']['tools']
    assert {tool['name'] for tool in catalogue} == delegated_plane.TOOLS
    schemas = {tool['name']: tool['inputSchema'] for tool in catalogue}
    assert schemas['list_work_items']['properties']['assignee']['enum'] == ['me']
    assert 'project_identifier' in schemas['list_work_items']['properties']
    assert 'assignee_ids' not in schemas['filter_work_items']['properties']
    write_args = {'workspace_slug': 'synthetic', 'project_id': P1, 'fields': {'name': 'not written'}}
    write = client.post('/mcp', headers={**base_headers, 'Oiksys-Delegation': sign('create_work_item', write_args)},
        json={'jsonrpc': '2.0', 'id': 3, 'method': 'tools/call',
              'params': {'name': 'create_work_item', 'arguments': write_args}}).json()
    assert 'error' in write or write['result'].get('isError')
    insecure = client.post('http://localhost:8000/mcp', headers={**base_headers, 'Oiksys-Delegation': sign()},
        json={'jsonrpc': '2.0', 'id': 4, 'method': 'tools/list'})
    assert insecure.status_code == 403
    token = sign()
    response = rpc(token)
    assert response.status_code == 200
    result = response.json()['result']
    assert result['structuredContent']['results'][0]['name'] == 'Synthetic title'
    assert 'hidden' not in json.dumps(result)
    # The delegated path must observe the same durable-consent guard as the
    # ordinary MCP door, including when resolving project identifiers.
    from plane_mcp import consent_binding
    checked = []
    async def denied_binding(call):
        checked.append(call.connection_id)
        return False
    with monkeypatch.context() as guard:
        guard.setattr(consent_binding, 'current', denied_binding)
        for denied_args in (args, {'workspace_slug': 'synthetic', 'project_identifier': 'SYN'}):
            denied = rpc(sign(tool_args=denied_args), denied_args).json()
            assert 'error' in denied or denied['result'].get('isError')
    assert checked == ['synthetic-channel', 'synthetic-channel']
    native_mode['value'] = 'states'
    for count in (49, 50, 51):
        native_mode['count'] = count
        states = rpc(sign('list_states', args), tool='list_states').json()['result']['structuredContent']
        assert len(states['results']) == min(count, 50)
        assert states['has_more'] is (count > 50)
        assert (states.get('incomplete') is True) is (count > 50)
        assert 'next_cursor' not in states
    for mode in ('issues', 'oversized_page'):
        native_mode['value'] = mode
        issues = rpc(sign(), tool='list_work_items').json()['result']['structuredContent']
        assert len(issues['results']) == 50
        assert issues['has_more'] is True and issues['incomplete'] is True
        assert 'next_cursor' not in issues
    native_mode['value'] = 'normal'
    replay = rpc(token).json()
    assert 'error' in replay or replay['result'].get('isError')
    altered = rpc(sign(), {'workspace_slug': 'synthetic', 'project_id': P2}).json()
    assert 'error' in altered or altered['result'].get('isError')
    headers = [('Authorization', 'Bearer ' + service.read_text()), ('Accept', 'application/json, text/event-stream'),
               ('Oiksys-Delegation', sign()), ('Oiksys-Delegation', sign())]
    duplicate = client.post('/mcp', headers=headers, json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    assert duplicate.status_code == 403
    missing_args = client.post('/mcp', headers={**base_headers, 'Oiksys-Delegation': sign()},
        json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'list_work_items'}})
    assert missing_args.status_code == 400
    oversized = client.post('/mcp', headers=base_headers, content=b' ' * 65537)
    assert oversized.status_code == 413
    duplicate_body = client.post('/mcp', headers={'Authorization': 'Bearer ' + service.read_text()},
        content=b'{"jsonrpc":"2.0","id":1,"id":2,"method":"tools/list"}')
    assert duplicate_body.status_code == 400
    with Session(_engine) as session:
        from sqlmodel import select
        from plane_mcp.models import DelegatedReadAudit
        reasons = [row.reason for row in session.exec(select(DelegatedReadAudit)).all()]
        assert 'headers' in reasons and 'malformed' in reasons and 'transport' in reasons and 'size' in reasons
    with Session(_engine) as session:
        from datetime import datetime, timezone
        grant = session.get(WhatsappPlaneConnection, P1)
        grant.revoked_at = datetime.now(timezone.utc)
        session.add(grant)
        session.commit()
    revoked = rpc(sign()).json()
    assert 'error' in revoked or revoked['result'].get('isError')
    monkeypatch.setattr(settings, 'delegated_plane_enabled', False)
    assert rpc(sign()).status_code in (401, 403)


def test_service_credential_cannot_overlap_oauth_or_status(tmp_path, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'delegated_plane_enabled', True)
    service, status = tmp_path / 'service', tmp_path / 'status'
    monkeypatch.setattr(settings, 'delegation_service_token_file', str(service))
    monkeypatch.setattr(settings, 'whatsapp_agent_token_file', str(status))
    oauth = 'plane_at_' + 'a' * 40
    service.write_text(oauth)
    service.chmod(0o600)
    assert not delegated_plane.service_token_valid(oauth)
    shared = 'synthetic-shared-status-token-' + 'a' * 32
    service.write_text(shared)
    status.write_text(shared)
    status.chmod(0o600)
    assert not delegated_plane.service_token_valid(shared)
    service.write_text('synthetic-separate-token-' + 'b' * 32)
    assert delegated_plane.service_token_valid(service.read_text())


def test_ordinary_pagination_retains_its_existing_response():
    from plane_mcp.tools._common import page
    rows = [{'id': str(UUID(int=i + 1))} for i in range(51)]
    assert page(rows) == {'results': rows[:50], 'next_cursor': None}
    assert page({'issues': rows}) == {'results': rows[:50], 'next_cursor': None}
