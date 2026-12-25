"""Nexo approval scope and the private HTTP bridge; no Django or live data."""
import copy
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.permissions import LEGACY_APPROVAL_FIELD
from test_nexo_oauth import nexo_enabled, exchange, authorize, SECRET, INTERNAL, RESOURCE, CALLBACK, PERSON
from test_oauth import _register, _pkce, _authorize_params, _rpc

PATH = '/nexo/estudio/format-approvals/'
ITEM = {'project_id': '22222222-2222-4222-8222-222222222222',
        'work_item_id': '33333333-3333-4333-8333-333333333333',
        'execution_id': '44444444-4444-4444-8444-444444444444',
        'expected_review_version': 0, 'expected_issue_revision': '2026-10-21T00:00:00Z',
        'artifact_sha256': 'a' * 64}
BODY = {'workspace': 'demo', 'request_id': '55555555-5555-4555-8555-555555555555', 'items': [ITEM]}


def post(client, pair, body=BODY, origin=INTERNAL, path=PATH):
    return client.post(origin + path, headers={'Authorization': 'Bearer ' + pair['access_token']},
                       json=body, follow_redirects=False)


def approved(client):
    response = exchange(client, scope='nexo nexo.approve offline_access')
    assert response.status_code == 200, response.text
    return response.json()


def test_read_only_token_cannot_approve_when_feature_is_enabled(client, approvals_enabled):
    pair = exchange(client).json()
    response = client.post(INTERNAL + PATH, headers={'Authorization': 'Bearer ' + pair['access_token']}, json={})
    assert response.status_code == 403
    assert response.json() == {'error': {'code': 'insufficient_scope'}}


@pytest.fixture
def approvals_enabled(nexo_enabled, monkeypatch):
    monkeypatch.setenv('OIKSYS_FORMAT_APPROVALS_ENABLED', '1')
    get_settings.cache_clear()
    monkeypatch.setattr(get_settings(), 'nexo_client_secret', SECRET)
    yield
    get_settings.cache_clear()


def test_nexo_can_request_the_distinct_approval_scope_when_enabled(client, approvals_enabled):
    pair = approved(client)
    assert pair['scope'] == 'nexo nexo.approve'
    assert _rpc(client, pair['access_token'], 'tools/list').status_code in (401, 403)
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json()['user']['id'] == PERSON


def test_the_old_name_of_the_flag_is_read_for_one_version_and_said_in_the_log(monkeypatch, caplog):
    monkeypatch.setenv('NEXO_FORMAT_APPROVALS_ENABLED', '1')
    get_settings.cache_clear()
    assert get_settings().nexo_format_approvals_enabled
    assert 'OIKSYS_FORMAT_APPROVALS_ENABLED' in caplog.text
    monkeypatch.setenv('OIKSYS_FORMAT_APPROVALS_ENABLED', '0')
    get_settings.cache_clear()
    assert not get_settings().nexo_format_approvals_enabled
    get_settings.cache_clear()


def test_flag_defaults_off_and_hides_the_scope_and_post(client, nexo_enabled):
    assert not get_settings().nexo_format_approvals_enabled
    for path in ('/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource/nexo'):
        assert 'nexo.approve' not in client.get(path).json()['scopes_supported']
    response, _ = authorize(client, scope='nexo nexo.approve')
    assert parse_qs(urlsplit(response.headers['location']).query)['error'] == ['invalid_scope']
    assert client.post(INTERNAL + PATH, json=BODY).status_code == 404
    assert not nexo_enabled


def test_approval_transport_uses_only_the_server_credential_and_preserves_native_partial_results(
        client, approvals_enabled, monkeypatch):
    pair = approved(client)
    body = copy.deepcopy(BODY)
    body['items'].append({**ITEM, 'execution_id': '66666666-6666-4666-8666-666666666666'})
    result = {'schema_version': 'nexo-format-approvals.v1', 'request_id': body['request_id'], 'results': [
        {'execution_id': ITEM['execution_id'], 'status': 'approved', 'review_version': 1},
        {'execution_id': body['items'][1]['execution_id'], 'status': 'failed',
         'error': {'code': 'author_cannot_approve', 'status': 403}}]}
    requests = []
    def respond(request):
        requests.append(request)
        assert request.url.path == '/auth/mcp/nexo/format-approvals/'
        assert request.headers['authorization'] == 'Bearer ' + get_settings().service_secret
        assert json.loads(request.content) == {**body, 'token_id': 'native-nexo-id', 'token': 'synthetic-native-nexo'}
        return httpx.Response(200, json=result)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = post(client, pair, body)
    assert response.status_code == 200 and response.json() == result
    assert response.headers['cache-control'] == 'no-store' and len(requests) == 1
    assert 'synthetic-native-nexo' not in response.text


@pytest.mark.parametrize('change', [
    {'token': 'forged'}, {'token_id': 'forged'}, {'user_id': PERSON}, {'view_as': PERSON},
    {'scope': 'nexo.approve'}, {'items': []}, {'items': [ITEM] * 21},
    {'items': [ITEM, ITEM]}, {'request_id': 'not-a-uuid'},
    {'items': [{**ITEM, 'expected_review_version': True}]},
    {'items': [{**ITEM, 'levels': {LEGACY_APPROVAL_FIELD: 'approve'}}]},
])
def test_approval_body_cannot_inject_identity_or_expand_the_explicit_batch(client, approvals_enabled, monkeypatch, change):
    pair = approved(client)
    def forbidden(request):
        pytest.fail('invalid public approval body reached Plane')
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(forbidden))
    assert post(client, pair, {**BODY, **change}).status_code == 400


def test_only_the_exact_internal_post_route_accepts_bearers(client, approvals_enabled):
    pair = approved(client)
    assert post(client, pair, origin='http://localhost:8000').status_code == 401
    assert client.post(INTERNAL + PATH, json=BODY).status_code == 401
    for path in (PATH[:-1], PATH + '/', PATH + '?user_id=' + PERSON):
        response = post(client, pair, path=path)
        assert response.status_code in (400, 404) and 'location' not in response.headers
    assert client.get(INTERNAL + PATH, follow_redirects=False).status_code == 404


def test_flag_can_disable_an_already_issued_approval_token_without_removing_read_access(
        client, approvals_enabled, monkeypatch):
    pair = approved(client)
    monkeypatch.setattr(get_settings(), 'nexo_format_approvals_enabled', False)
    assert post(client, pair).status_code == 404
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert response.status_code == 400 and response.json()['error'] == 'invalid_scope'
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
        headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 200


def test_refresh_preserves_approval_but_cannot_upgrade_a_read_grant(client, approvals_enabled):
    read = exchange(client).json()
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': read['refresh_token'],
        'scope': 'nexo nexo.approve', 'resource': RESOURCE})
    assert response.status_code == 400 and response.json()['error'] == 'invalid_scope'
    pair = approved(client)
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert response.status_code == 200 and response.json()['scope'] == 'nexo nexo.approve'
    assert response.json()['refresh_token'] != pair['refresh_token']


def test_native_approval_withdrawal_blocks_refresh_and_revokes_the_connection(client, approvals_enabled, monkeypatch):
    pair = approved(client)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(200, json={'user_id': PERSON, 'can_approve': False})))
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert response.status_code == 400 and response.json()['error'] == 'invalid_grant'
    assert post(client, pair).status_code == 401


def test_reauthorizing_read_only_revokes_an_earlier_approval_connection(client, approvals_enabled, simulated_plane):
    pair = approved(client)
    assert exchange(client).status_code == 200
    assert post(client, pair).status_code == 401
    assert 'native-nexo-id' in simulated_plane['revoked']


@pytest.mark.parametrize('interruption', ['abandoned', 'missing_secret', 'wrong_secret',
    'wrong_verifier', 'wrong_redirect', 'wrong_resource', 'native_denial'])
def test_unconfirmed_read_authorization_preserves_existing_approval(
        client, approvals_enabled, simulated_plane, monkeypatch, interruption):
    pair = approved(client)
    bearer = {'Authorization': 'Bearer ' + pair['access_token']}
    response, verifier = authorize(client, scope='nexo', state='unsolicited-read-link')
    reference = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    callback = client.get('/oauth/callback', follow_redirects=False, params={
        'state': client.cookies.get('plane_mcp_state'), 'code': reference})
    assert callback.status_code == 303
    query = parse_qs(urlsplit(callback.headers['location']).query)
    assert query['state'] == ['unsolicited-read-link']
    assert callback.headers['location'].startswith(CALLBACK + '?')
    assert simulated_plane['revoked'] == []
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}, headers=bearer).status_code == 200
    if interruption == 'abandoned':
        return
    data = dict(grant_type='authorization_code', code=query['code'][0], code_verifier=verifier,
                redirect_uri=CALLBACK, resource=RESOURCE, client_id='nexo')
    auth = ('nexo', SECRET)
    if interruption == 'missing_secret':
        auth = None
    elif interruption == 'wrong_secret':
        auth = ('nexo', 'incorrect-synthetic-secret')
    elif interruption == 'wrong_verifier':
        data['code_verifier'] = 'x' * 43
    elif interruption == 'wrong_redirect':
        data['redirect_uri'] = CALLBACK + '/other'
    elif interruption == 'wrong_resource':
        data['resource'] = RESOURCE + '/other'
    else:
        original = plane.transport
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
            httpx.Response(403, json={'error': 'invalid_token'})
            if request.url.path == '/auth/mcp/nexo/check/' else original.handler(request)))
    rejected = client.post(INTERNAL + '/oauth/token', auth=auth, data=data)
    assert rejected.status_code in (400, 401)
    if interruption != 'native_denial':
        assert simulated_plane['revoked'] == []
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}, headers=bearer).status_code == 200


def test_confirmed_read_reconnect_keeps_failed_native_revocation_pending(
        client, approvals_enabled, simulated_plane, monkeypatch):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    pair = approved(client)
    original = plane.transport
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(503, json={'error': 'unavailable'})
        if request.url.path == '/auth/mcp/revoke/' else original.handler(request)))
    response = exchange(client)
    assert response.status_code == 503 and response.json()['error'] == 'server_error'
    assert 'access_token' not in response.json()
    assert post(client, pair).status_code == 401
    with Session(_engine) as session:
        connections = session.exec(select(AgentConnection)).all()
        assert len(connections) == 2
        assert all(row.revoked_at and row.plane_token_encrypted for row in connections)


def test_dcr_cannot_request_approval_even_with_nexo_name_and_redirect(client, approvals_enabled, nexo_enabled):
    cid = _register(client, redirect_uris=[CALLBACK], name='Nexo')
    _, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False, params=_authorize_params(
        cid, challenge, CALLBACK, scope='plane nexo.approve'))
    assert response.status_code == 400 and 'location' not in response.headers
    assert not any(request.url.path.endswith('/requests/') for request in nexo_enabled)


@pytest.mark.parametrize('requested,unexpected', [('nexo', 'approve'), ('nexo nexo.approve', 'write')])
def test_exchange_rejects_native_levels_that_do_not_match_the_exact_requested_scope(
        client, approvals_enabled, monkeypatch, requested, unexpected):
    response, _ = authorize(client, scope=requested)
    reference = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    original = plane.transport
    def respond(request):
        response = original.handler(request)
        if request.url.path == '/auth/mcp/exchange/':
            value = response.json()
            value['levels'][LEGACY_APPROVAL_FIELD] = unexpected
            return httpx.Response(200, json=value)
        return response
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get('/oauth/callback', follow_redirects=False, params={
        'state': client.cookies.get('plane_mcp_state'), 'code': reference})
    assert response.status_code == 400 and 'location' not in response.headers


@pytest.mark.parametrize('status,code', [(400, 'invalid_request'), (401, 'invalid_token'),
    (403, 'insufficient_scope'), (404, 'not_found'), (429, 'rate_limited'), (500, 'section_unavailable')])
def test_approval_errors_are_closed_and_do_not_echo_native_secrets(client, approvals_enabled, monkeypatch, status, code):
    pair = approved(client)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(status, json={'error': SECRET + ' synthetic-native-nexo'})))
    response = post(client, pair)
    assert response.status_code == (503 if status == 500 else status)
    assert response.json() == {'error': {'code': code}}


def test_approval_timeout_does_not_retry_an_unknown_write_outcome(client, approvals_enabled, monkeypatch):
    pair = approved(client)
    requests = []
    def timeout(request):
        requests.append(request)
        raise httpx.ReadTimeout('synthetic-native-nexo')
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(timeout))
    response = post(client, pair)
    assert response.status_code == 503 and len(requests) == 1
    assert 'synthetic-native-nexo' not in response.text
