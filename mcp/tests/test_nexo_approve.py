"""Nexo approval scope and the private HTTP bridge; no Django or live data."""
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.permissions import LEGACY_APPROVAL_FIELD
from test_nexo_oauth import nexo_enabled, exchange, authorize, SECRET, INTERNAL, RESOURCE, CALLBACK, PERSON
from test_oauth import _register, _pkce, _authorize_params

PATH = '/nexo/estudio/format-approvals/'


@pytest.fixture
def approvals_enabled(nexo_enabled, monkeypatch):
    monkeypatch.setenv('OIKSYS_FORMAT_APPROVALS_ENABLED', '1')
    get_settings.cache_clear()
    monkeypatch.setattr(get_settings(), 'nexo_client_secret', SECRET)
    yield
    get_settings.cache_clear()


def test_the_old_name_of_the_flag_is_read_for_one_version_and_said_in_the_log(monkeypatch, caplog):
    monkeypatch.setenv('NEXO_FORMAT_APPROVALS_ENABLED', '1')
    get_settings.cache_clear()
    assert get_settings().nexo_format_approvals_enabled
    assert 'OIKSYS_FORMAT_APPROVALS_ENABLED' in caplog.text
    monkeypatch.setenv('OIKSYS_FORMAT_APPROVALS_ENABLED', '0')
    get_settings.cache_clear()
    assert not get_settings().nexo_format_approvals_enabled
    get_settings.cache_clear()


def test_retired_scope_and_write_stay_off(client, nexo_enabled, approvals_enabled):
    for path in ('/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource/nexo'):
        assert 'nexo.approve' not in client.get(path).json()['scopes_supported']
    response, _ = authorize(client, scope='nexo nexo.approve')
    assert parse_qs(urlsplit(response.headers['location']).query)['error'] == ['invalid_scope']
    assert client.post(INTERNAL + PATH).status_code == 410
    assert not nexo_enabled


def previous_login(client):
    """Simulate a saved connection from the version that could approve."""
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    pair = exchange(client).json()
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({**json.loads(connection.levels), LEGACY_APPROVAL_FIELD: 'approve'})
        session.commit()
    return pair


def test_reauthorizing_read_only_revokes_an_earlier_connection(client, approvals_enabled, simulated_plane):
    pair = previous_login(client)
    assert exchange(client).status_code == 200
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}, headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401
    assert 'native-nexo-id' in simulated_plane['revoked']


@pytest.mark.parametrize('interruption', ['abandoned', 'missing_secret', 'wrong_secret',
    'wrong_verifier', 'wrong_redirect', 'wrong_resource', 'native_denial'])
def test_unconfirmed_read_authorization_preserves_existing_connection(
        client, approvals_enabled, simulated_plane, monkeypatch, interruption):
    pair = previous_login(client)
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
    pair = previous_login(client)
    original = plane.transport
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(503, json={'error': 'unavailable'})
        if request.url.path == '/auth/mcp/revoke/' else original.handler(request)))
    response = exchange(client)
    assert response.status_code == 503 and response.json()['error'] == 'server_error'
    assert 'access_token' not in response.json()
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}, headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401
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


@pytest.mark.parametrize('requested,unexpected', [('nexo', 'approve')])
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
