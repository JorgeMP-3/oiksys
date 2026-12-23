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
    state = {'requests': [], 'status': 201, 'body': ok()}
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
    call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert seen[0].check_hostname
    assert seen[0].verify_mode == ssl.CERT_REQUIRED
    assert seen[0].minimum_version >= ssl.TLSVersion.TLSv1_3


def test_closed_flag_never_reads_credentials_or_calls_plane(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'plane_credential_client_enabled', False)
    monkeypatch.setattr(settings, 'plane_credential_token_file', '/missing/synthetic')
    with pytest.raises(credentials.CredentialUnavailable, match='disabled'):
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))


def test_issue_and_idempotent_renewal_use_exact_service_route(service):
    result = call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert result.token == TOKEN and TOKEN not in repr(result)
    [request] = service['requests']
    assert request.url == 'https://192.0.2.56:8443/api/v1/workspaces/synthetic/mcp-credentials/'
    assert request.headers['x-service-principal'] == 'oiksys-mcp-credential'
    assert request.headers['x-service-token'] == SECRET
    assert json.loads(request.content) == {'proof': PROOF}
    service['status'], service['body'] = 200, {**ok(), 'status': 'reused'}
    result = call(credentials.issue('synthetic', CONNECTION, USER, PROOF,
                                    renewal_id=RENEWAL, expected_token_id=TOKEN_ID))
    assert result.status == 'reused'
    assert json.loads(service['requests'][-1].content) == {'proof': PROOF, 'renewal_id': RENEWAL,
                                                             'expected_token_id': TOKEN_ID}


@pytest.mark.parametrize('change', [
    {'connection_id': USER}, {'plane_user_id': CONNECTION}, {'token_id': 'not-a-uuid'},
    {'expired_at': '2000-01-01T00:00:00Z'}, {'expired_at': '2100-01-01T00:00:00'},
    {'status': 'reused'}, {'schema': 'unknown'}, {'token': ''}, {'other': 'field'},
])
def test_invalid_response_fails_closed_without_secret_in_error(service, change):
    service['body'] = {**ok(), **change}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert all(value not in str(error.value) for value in (SECRET, TOKEN, PROOF))


def test_network_errors_and_redirects_never_expose_bodies_or_follow(service, monkeypatch):
    service['status'], service['body'] = 409, {'error': TOKEN}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert TOKEN not in str(error.value)
    def down(_): raise httpx.ConnectError(PROOF)
    monkeypatch.setattr(credentials, 'transport', httpx.MockTransport(down))
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert PROOF not in str(error.value)


def test_known_error_codes_are_safe_and_unknown_remote_text_is_not_exposed(service):
    service['status'] = 409
    service['body'] = {'schema': credentials.SCHEMA, 'error': 'link_changed'}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert error.value.code == 'link_changed'
    service['body']['error'] = TOKEN
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))
    assert error.value.code == 'unavailable' and TOKEN not in str(error.value)


@pytest.mark.parametrize('body', [b'{"schema":"a","schema":"b"}', b'x' * 9000])
def test_oversized_or_duplicate_response_fails_closed(service, monkeypatch, body):
    monkeypatch.setattr(credentials, 'transport', httpx.MockTransport(lambda _: httpx.Response(200, content=body)))
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF))


def test_revoke_is_idempotent_and_never_accepts_two_targets(service):
    service['status'], service['body'] = 200, {'schema': credentials.SCHEMA, 'status': 'revoked'}
    call(credentials.revoke('synthetic', connection_id=CONNECTION))
    request = service['requests'][-1]
    assert request.method == 'DELETE' and request.url.path.endswith('/by-connection/' + CONNECTION + '/')
    call(credentials.revoke('synthetic', token_id=TOKEN_ID))
    assert service['requests'][-1].url.path.endswith('/' + TOKEN_ID + '/')
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.revoke('synthetic', connection_id=CONNECTION, token_id=TOKEN_ID))


def test_status_uses_fresh_proof_and_exposes_no_token(service):
    service['status'], service['body'] = 200, {'schema': credentials.SCHEMA, 'status': 'expired',
        'connection_id': CONNECTION, 'token_id': TOKEN_ID}
    assert call(credentials.status('synthetic', CONNECTION, PROOF))['status'] == 'expired'
    assert json.loads(service['requests'][-1].content) == {'proof': PROOF}
    service['body'] = {'schema': credentials.SCHEMA, 'status': 'unknown', 'connection_id': CONNECTION, 'renewal_id': RENEWAL}
    assert call(credentials.status('synthetic', CONNECTION, PROOF, renewal_id=RENEWAL))['status'] == 'unknown'
    assert json.loads(service['requests'][-1].content) == {'proof': PROOF, 'renewal_id': RENEWAL}
    service['body']['token'] = TOKEN
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.status('synthetic', CONNECTION, PROOF, renewal_id=RENEWAL))


def test_renewed_response_and_terminal_operation_code(service):
    service['status'], service['body'] = 200, {**ok(), 'status': 'renewed'}
    assert call(credentials.issue('synthetic', CONNECTION, USER, PROOF,
        renewal_id=RENEWAL, expected_token_id=TOKEN_ID)).status == 'renewed'
    service['status'], service['body'] = 409, {'schema': credentials.SCHEMA, 'error': 'operation_terminal'}
    with pytest.raises(credentials.CredentialUnavailable) as error:
        call(credentials.issue('synthetic', CONNECTION, USER, PROOF,
            renewal_id=RENEWAL, expected_token_id=TOKEN_ID))
    assert error.value.code == 'operation_terminal'


def test_bad_input_never_reaches_plane(service):
    for workspace, connection, renewal, expected in [('..', CONNECTION, None, None),
            ('synthetic', 'bad', None, None), ('synthetic', CONNECTION, RENEWAL, None)]:
        with pytest.raises(credentials.CredentialUnavailable):
            call(credentials.issue(workspace, connection, USER, PROOF, renewal_id=renewal, expected_token_id=expected))
    with pytest.raises(credentials.CredentialUnavailable):
        call(credentials.issue('synthetic', CONNECTION, USER, 'not a compact JWT'))
    assert service['requests'] == []
