"""A3 defensive guarantees through public handlers; every credential is synthetic."""
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from test_nexo_oauth import (CALLBACK, INTERNAL, PERSON, RESOURCE, SECRET, authorize,
                             exchange, nexo_enabled)


@pytest.mark.parametrize('purpose', ['mcp', 'nexo_issues', None])
def test_a3_callback_refuses_native_credential_from_another_purpose(client, nexo_enabled, monkeypatch, purpose):
    response, _ = authorize(client)
    reference = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    original, revoked = plane.transport, []

    def respond(request):
        if request.url.path == '/auth/mcp/revoke/':
            revoked.append(json.loads(request.content)['token_id'])
        result = original.handler(request)
        if request.url.path == '/auth/mcp/exchange/':
            value = result.json()
            value['purpose'] = purpose
            return httpx.Response(200, json=value)
        return result

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get('/oauth/callback', params={
        'state': client.cookies.get('plane_mcp_state'), 'code': reference}, follow_redirects=False)
    assert response.status_code == 400 and 'location' not in response.headers
    assert revoked == ['native-nexo-id']
    assert 'synthetic-native-nexo' not in response.text


def test_a3_refresh_rejects_a_different_native_user_even_with_success_status(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    original = plane.transport

    def respond(request):
        if request.url.path == '/auth/mcp/nexo/check/':
            return httpx.Response(200, json={'user_id': '22222222-2222-4222-8222-222222222222'})
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert response.status_code == 400 and response.json()['error'] == 'invalid_grant'
    assert 'access_token' not in response.json()
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 401


@pytest.mark.parametrize('name', ['me', 'notificaciones', 'avisos', 'estudio-aporta-ia'])
def test_a3_browser_headers_never_replace_the_server_credential(client, nexo_enabled, monkeypatch, name):
    pair = exchange(client).json()
    original, sent = plane.transport, []

    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/':
            data = json.loads(request.content)
            sent.append((data, dict(request.headers)))
            if name == 'me':
                return original.handler(request)
            return httpx.Response(200, json={'schema_version': 'nexo-' + name + '.v1', 'workspace_slug': 'demo'})
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/' + name, params={'workspace': 'demo'}, headers={
        'Authorization': 'Bearer ' + pair['access_token'],
        'X-User-Id': '22222222-2222-4222-8222-222222222222',
        'X-Api-Key': 'synthetic-foreign-credential', 'Cookie': 'sessionid=synthetic-other-person'})
    assert response.status_code == 200
    data, headers = sent[0]
    assert data == {'token_id': 'native-nexo-id', 'token': 'synthetic-native-nexo',
                    'section': name, 'workspace': 'demo', 'params': {}}
    assert all(key not in headers for key in ('x-user-id', 'x-api-key', 'cookie'))
    if name == 'me':
        assert response.json()['user']['id'] == PERSON


def test_a3_forwarded_host_cannot_make_a_public_request_internal(client, nexo_enabled):
    pair = exchange(client).json()
    before = len(nexo_enabled)
    response = client.get('/nexo/me', params={'workspace': 'demo'}, headers={
        'Authorization': 'Bearer ' + pair['access_token'],
        'X-Forwarded-Host': 'plane-mcp:8000', 'Forwarded': 'host=plane-mcp:8000'})
    assert response.status_code == 401 and len(nexo_enabled) == before
