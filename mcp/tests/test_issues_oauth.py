"""Issues trusts native identity eligibility, never MCP or the panel's authority."""
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from test_oauth import BASE, _pkce, _rpc, _register, _tokens, _authorize_params
from test_nexo_oauth import nexo_enabled

INTERNAL = 'http://plane-mcp:8000'
CALLBACK = 'https://oiksys.example/issues/auth/callback'
RESOURCE = BASE + '/nexo/issues'
SECRET = 'synthetic-issues-secret-at-least-32-characters'
PERSON = '11111111-1111-4111-8111-111111111111'
IDENTITY = {'schema_version': 'nexo-issues-me.v1', 'user': {
    'id': PERSON, 'email': 'person@example.test', 'email_verified': True}}


@pytest.fixture
def issues_enabled(monkeypatch):
    monkeypatch.setattr(get_settings(), 'issues_client_secret', SECRET)
    original, pending, calls = plane.transport, {}, []

    def respond(request):
        calls.append(request)
        if request.url.path == '/auth/mcp/nexo/issues/requests/':
            assert request.headers['authorization'] == 'Bearer ' + get_settings().service_secret
            data = json.loads(request.content)
            reference = 'synthetic-issues-' + data['state']
            pending[reference] = data
            return httpx.Response(201, json={'request': reference})
        if request.url.path == '/auth/mcp/exchange/':
            data = json.loads(request.content)
            if data['code'] in pending:
                assert pending.pop(data['code'])['state'] == data['state']
                return httpx.Response(200, json={'user_id': PERSON, 'token': 'synthetic-native-issues',
                    'token_id': 'native-issues-id', 'purpose': 'nexo_issues', 'levels': {}, 'allow_delete': False})
        if request.url.path == '/auth/mcp/nexo/issues/me/':
            assert json.loads(request.content) == {'token_id': 'native-issues-id', 'token': 'synthetic-native-issues'}
            return httpx.Response(200, json=IDENTITY)
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return calls


def exchange(client, *, before_token=None):
    verifier, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False, params={
        'response_type': 'code', 'client_id': 'nexo-issues', 'redirect_uri': CALLBACK,
        'code_challenge': challenge, 'code_challenge_method': 'S256',
        'scope': 'nexo.issues.identity offline_access', 'resource': RESOURCE, 'state': 'issues-browser-state'})
    assert response.status_code == 302, response.text
    reference = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    response = client.get('/oauth/callback', follow_redirects=False, params={
        'state': client.cookies.get('plane_mcp_state'), 'code': reference})
    assert response.status_code == 303, response.text
    query = parse_qs(urlsplit(response.headers['location']).query)
    assert query['iss'] == [BASE] and query['state'] == ['issues-browser-state']
    if before_token:
        before_token()
    return client.post(INTERNAL + '/oauth/token', auth=('nexo-issues', SECRET), data={
        'grant_type': 'authorization_code', 'code': query['code'][0], 'code_verifier': verifier,
        'redirect_uri': CALLBACK, 'resource': RESOURCE})


@pytest.mark.parametrize('email_verified', [True, False])
def test_issues_login_preserves_the_native_verification_value(client, issues_enabled, monkeypatch, email_verified):
    monkeypatch.setitem(IDENTITY['user'], 'email_verified', email_verified)
    response = exchange(client)
    assert response.status_code == 200, response.text
    pair = response.json()
    assert pair['scope'] == 'nexo.issues.identity'
    response = client.get(INTERNAL + '/nexo/issues/me', headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json() == IDENTITY
    assert response.headers['cache-control'] == 'no-store'
    rotated = client.post(INTERNAL + '/oauth/token', auth=('nexo-issues', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert rotated.status_code == 200 and rotated.json()['scope'] == 'nexo.issues.identity'
    response = client.get(INTERNAL + '/nexo/issues/me', headers={
        'Authorization': 'Bearer ' + rotated.json()['access_token']})
    assert response.status_code == 200 and response.json() == IDENTITY
    assert _rpc(client, rotated.json()['access_token'], 'tools/list').status_code in (401, 403)


def test_issues_and_panel_tokens_are_not_interchangeable(client, issues_enabled, nexo_enabled):
    from test_nexo_oauth import exchange as panel_exchange
    pair = exchange(client).json()
    panel = panel_exchange(client).json()
    mcp = _tokens(client, _register(client), 'person-a')
    for token in (mcp['access_token'], panel['access_token']):
        assert client.get(INTERNAL + '/nexo/issues/me', headers={'Authorization': 'Bearer ' + token}).status_code == 401
    for section in ('me', 'hoy', 'resultados', 'estudio', 'paid', 'recepcion', 'notificaciones', 'avisos'):
        assert client.get(INTERNAL + '/nexo/' + section, params={'workspace': 'demo'},
            headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401


@pytest.mark.parametrize('change', [
    {'resource': BASE + '/mcp'}, {'scope': 'nexo'}, {'scope': 'nexo.issues.identity nexo.approve'},
    {'scope': 'plane'}, {'code_challenge_method': 'plain'},
    {'redirect_uri': CALLBACK + '/'}, {'redirect_uri': CALLBACK + '?next=https://evil.test'},
    {'redirect_uri': 'http://127.0.0.1:9876/issues/auth/callback'},
])
def test_fixed_issues_authorization_cannot_expand_or_redirect(client, issues_enabled, change):
    _, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False, params={
        'response_type': 'code', 'client_id': 'nexo-issues', 'redirect_uri': CALLBACK,
        'code_challenge': challenge, 'code_challenge_method': 'S256',
        'scope': 'nexo.issues.identity offline_access', 'resource': RESOURCE, **change})
    assert response.status_code in (302, 400)
    if response.status_code == 302:
        assert 'error=' in response.headers['location'] and response.headers['location'].startswith(CALLBACK + '?')
    assert issues_enabled == []


def test_dcr_same_name_and_callback_has_consent_and_no_issues_scope(client, issues_enabled, monkeypatch):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    cid = _register(client, redirect_uris=[CALLBACK], name='Nexo Issues')
    _, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False,
        params=_authorize_params(cid, challenge, CALLBACK, purpose='nexo_issues', verified='true'))
    assert response.status_code == 302
    assert [r.url.path for r in issues_enabled] == []
    response = client.get('/oauth/authorize', follow_redirects=False,
        params=_authorize_params(cid, challenge, CALLBACK, scope='nexo.issues.identity'))
    assert response.status_code == 400
    assert not issues_enabled


@pytest.mark.parametrize('origin,auth,form', [
    (INTERNAL, None, {'client_id': 'nexo-issues'}),
    (INTERNAL, ('nexo-issues', 'wrong-synthetic-secret'), {}),
    (BASE, ('nexo-issues', SECRET), {}),
    (INTERNAL, ('nexo-issues', SECRET), {'client_id': 'nexo'}),
    (INTERNAL, ('nexo', SECRET), {'client_id': 'nexo-issues'}),
])
def test_basic_and_internal_host_required_for_token_and_revoke(client, issues_enabled, origin, auth, form):
    for path, data in (('/oauth/token', {'grant_type': 'refresh_token', 'refresh_token': 'invented', 'resource': RESOURCE}),
                       ('/oauth/revoke', {'token': 'invented'})):
        response = client.post(origin + path, auth=auth, data={**data, **form})
        assert response.status_code == 401 and response.json()['error'] == 'invalid_client'


def test_rotation_reuse_and_revocation_are_bound_to_issues(client, issues_enabled, simulated_plane):
    pair = exchange(client).json()
    def refresh(value, **extra):
        return client.post(INTERNAL + '/oauth/token', auth=('nexo-issues', SECRET), data={
            'grant_type': 'refresh_token', 'refresh_token': value, 'resource': RESOURCE, **extra})
    assert refresh(pair['refresh_token'], scope='nexo').status_code == 400
    assert refresh(pair['refresh_token'], resource=BASE + '/nexo').status_code == 400
    rotated = refresh(pair['refresh_token'])
    assert rotated.status_code == 200 and rotated.json()['refresh_token'] != pair['refresh_token']
    assert refresh(pair['refresh_token']).json()['error'] == 'invalid_grant'
    assert refresh(rotated.json()['refresh_token']).status_code == 400
    pair = exchange(client).json()
    assert client.post(INTERNAL + '/oauth/revoke', data={'token': pair['refresh_token']}).status_code == 401
    assert client.post(INTERNAL + '/oauth/revoke', auth=('nexo-issues', SECRET),
        data={'token': pair['refresh_token']}).status_code == 200
    assert 'native-issues-id' in simulated_plane['revoked']
    assert client.get(INTERNAL + '/nexo/issues/me', headers={
        'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401


@pytest.mark.parametrize('field,value', [(None, 403), ('email_verified', 'true'), ('email_verified', 1),
    ('email_verified', None),
    ('id', '22222222-2222-4222-8222-222222222222'), ('email', '')])
def test_native_identity_is_checked_at_exchange_refresh_and_each_read(client, issues_enabled, monkeypatch, field, value):
    original = plane.transport
    def deny():
        def respond(request):
            if request.url.path == '/auth/mcp/nexo/issues/me/':
                if field is None:
                    return httpx.Response(value, json={'error': {'code': 'invalid_token'}})
                return httpx.Response(200, json={**IDENTITY, 'user': {**IDENTITY['user'], field: value}})
            return original.handler(request)
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    assert exchange(client, before_token=deny).json()['error'] == 'invalid_grant'
    monkeypatch.setattr(plane, 'transport', original)
    pair = exchange(client).json()
    deny()
    assert client.post(INTERNAL + '/oauth/token', auth=('nexo-issues', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE}).json()['error'] == 'invalid_grant'
    monkeypatch.setattr(plane, 'transport', original)
    pair = exchange(client).json()
    deny()
    assert client.get(INTERNAL + '/nexo/issues/me', headers={
        'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401


def test_identity_never_accepts_public_host_cookies_query_selectors_or_redirects(client, issues_enabled):
    pair = exchange(client).json()
    headers = {'Authorization': 'Bearer ' + pair['access_token']}
    assert client.get('/nexo/issues/me', headers=headers).status_code == 401
    assert client.get(INTERNAL + '/nexo/issues/me').status_code == 401
    assert client.get(INTERNAL + '/nexo/issues/me?user_id=' + PERSON, headers=headers).status_code == 400
    for suffix in ('/', '////'):
        response = client.get(INTERNAL + '/nexo/issues/me' + suffix, headers=headers, follow_redirects=False)
        assert response.status_code == 404 and 'location' not in response.headers
    assert client.post(INTERNAL + '/nexo/issues/me', headers=headers).status_code == 404
