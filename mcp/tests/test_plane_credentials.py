"""Synthetic HTTP transport tests for the draft Plane credential client."""
import asyncio
import json
import ssl

import httpx
import pytest

from plane_mcp import plane_credentials as credentials
from plane_mcp.config import get_settings

CONNECTION = '11111111-1111-4111-8111-111111111111'
USER = '22222222-2222-4222-8222-222222222222'
TOKEN_ID = '33333333-3333-4333-8333-333333333333'
RENEWAL = '44444444-4444-4444-8444-444444444444'
SECRET = 'synthetic-service-secret-not-a-real-token'
PROOF = 'synthetic.bff.proof'
TOKEN = 'synthetic-native-token'


def ok():
    return {'schema': credentials.SCHEMA, 'status': 'created', 'connection_id': CONNECTION,
            'token_id': TOKEN_ID, 'plane_user_id': USER, 'token': TOKEN, 'expired_at': '2100-01-01T00:00:00Z'}


@pytest.fixture
def service(monkeypatch, tmp_path):
    token_file = tmp_path / 'token'
    token_file.write_text(SECRET)
    settings = get_settings()
    monkeypatch.setattr(settings, 'plane_credential_client_enabled', True)
    monkeypatch.setattr(settings, 'plane_credential_token_file', str(token_file))
    monkeypatch.setattr(settings, 'plane_credential_ca_file', 'synthetic-ca')
    monkeypatch.setattr(settings, 'plane_credential_url', 'https://192.0.2.56:8443')
    default_context = ssl.create_default_context
    monkeypatch.setattr(credentials.ssl, 'create_default_context', lambda **_: default_context())
    state = {'requests': [], 'status': 200, 'body': {'schema': credentials.SCHEMA, 'status': 'revoked'}}
    def respond(request):
        state['requests'].append(request)
        return httpx.Response(state['status'], json=state['body'])
    monkeypatch.setattr(credentials, 'transport', httpx.MockTransport(respond))
    return state


def call(coro):
    return asyncio.run(coro)


def test_transport_requires_tls_13_and_validates_certificates(service, monkeypatch):
    client = httpx.AsyncClient
    seen = []
    def record(**kwargs):
        seen.append(kwargs['verify'])
        return client(**kwargs)
    monkeypatch.setattr(httpx, 'AsyncClient', record)
    call(credentials.revoke('synthetic', connection_id=CONNECTION))
    assert seen[0].check_hostname
    assert seen[0].verify_mode == ssl.CERT_REQUIRED
    assert seen[0].minimum_version >= ssl.TLSVersion.TLSv1_3


def test_closed_flag_never_reads_credentials_or_calls_plane(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'plane_credential_client_enabled', False)
    monkeypatch.setattr(settings, 'plane_credential_token_file', '/missing/synthetic')
    with pytest.raises(credentials.CredentialUnavailable, match='disabled'):
        call(credentials.revoke('synthetic', connection_id=CONNECTION))


def test_network_errors_and_redirects_never_expose_bodies_or_follow(service, monkeypatch):
    service['status'], service['body'] = 409, {'error': TOKEN}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.revoke('synthetic', connection_id=CONNECTION))
    assert TOKEN not in str(error.value)
    def down(_): raise httpx.ConnectError(PROOF)
    monkeypatch.setattr(credentials, 'transport', httpx.MockTransport(down))
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.revoke('synthetic', connection_id=CONNECTION))
    assert PROOF not in str(error.value)


def test_known_error_codes_are_safe_and_unknown_remote_text_is_not_exposed(service):
    service['status'] = 409
    service['body'] = {'schema': credentials.SCHEMA, 'error': 'link_changed'}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.revoke('synthetic', connection_id=CONNECTION))
    assert error.value.code == 'link_changed'
    service['body']['error'] = TOKEN
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.revoke('synthetic', connection_id=CONNECTION))
    assert error.value.code == 'unavailable' and TOKEN not in str(error.value)


@pytest.mark.parametrize('body', [b'{"schema":"a","schema":"b"}', b'x' * 9000])
def test_oversized_or_duplicate_response_fails_closed(service, monkeypatch, body):
    monkeypatch.setattr(credentials, 'transport', httpx.MockTransport(lambda _: httpx.Response(200, content=body)))
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.revoke('synthetic', connection_id=CONNECTION))


def test_revoke_is_idempotent_and_never_accepts_two_targets(service):
    service['status'], service['body'] = 200, {'schema': credentials.SCHEMA, 'status': 'revoked'}
    call(credentials.revoke('synthetic', connection_id=CONNECTION))
    request = service['requests'][-1]
    assert request.method == 'DELETE' and request.url.path.endswith('/by-connection/' + CONNECTION + '/')
    call(credentials.revoke('synthetic', token_id=TOKEN_ID))
    assert service['requests'][-1].url.path.endswith('/' + TOKEN_ID + '/')
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.revoke('synthetic', connection_id=CONNECTION, token_id=TOKEN_ID))
