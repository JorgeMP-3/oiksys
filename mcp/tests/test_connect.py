"""Synthetic flow of the bridge; it never uses a real session or connector."""
import json
import secrets
import time
from contextlib import asynccontextmanager
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlmodel import Session

from plane_mcp import connect, tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import OAuthClient, PendingAuthorization
from plane_mcp.oiksys_permissions import PermissionSnapshot


ALLOWED = PermissionSnapshot('"synthetic"', {'mcp': {'leer': '*'}})
AGENTS = '55555555-5555-4555-8555-555555555555'  # the generation of a person's agents


def portal_says(monkeypatch, profile):
    """What the portal answers when it is asked who somebody is: `profile(person)`, awaited on every request."""
    class Identity:
        async def current(self, person, *, fresh=False):
            return await profile(person)
        person = current

    @asynccontextmanager
    async def portal():
        yield Identity()
    monkeypatch.setattr(connect, 'portal', portal)


@pytest.fixture
def connect_fixture(monkeypatch, tmp_path):
    settings = get_settings()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
    jwk['kid'] = 'sintetica'
    keys = tmp_path / 'keys.json'
    keys.write_text(json.dumps({'keys': [jwk]}))
    monkeypatch.setattr(settings, 'connect_enabled', True)
    monkeypatch.setattr(settings, 'connect_bff_keys_file', str(keys))
    async def allowed(_):
        return ALLOWED
    monkeypatch.setattr(connect, 'permitted', allowed)
    request = secrets.token_urlsafe(32)
    data = {'client_name': 'Asistente sintético', 'client_host': 'client.invalid', 'verified': False,
            'redirect_uri': 'https://client.invalid/callback', 'state': 'estado'}
    with Session(_engine) as db:
        db.add(PendingAuthorization(id=tokens.digest(request), request_data=json.dumps(data), expires_at=int(time.time()) + 900))
        db.add(OAuthClient(client_id='synthetic-client', kind='dcr', client_name='Synthetic', redirect_uris='[]'))
        db.commit()
    def sign(**changes):
        now = int(time.time())
        claims = {'iss': 'https://oiksys.example', 'aud': 'oiksys-mcp-connect', 'sub': str(uuid4()),
                  'agents_generation': AGENTS, 'request': request,
                  'iat': now, 'nbf': now, 'exp': now + 60, 'jti': str(uuid4()), **changes}
        return jwt.encode(claims, key, algorithm='RS256', headers={'typ': 'oiksys.mcp-connect.v1+jwt', 'kid': 'sintetica'})
    return request, sign


def test_assertion_csrf_and_one_use(client, connect_fixture):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    assertion = sign()
    response = client.post('/oauth/connect/receive', json={'assertion': assertion}, headers=headers)
    assert response.status_code == 200
    assert response.headers['cache-control'] == 'no-store'
    assert response.json()['client_name'] == 'Asistente sintético'
    assert response.json()['person'] is None  # nobody has said the name: the page does not invent one
    assert client.post('/oauth/connect/receive', json={'assertion': assertion}, headers=headers).status_code == 400
    assert client.post('/oauth/connect/consent', data={'csrf': 'invalid', 'decision': 'deny'}, headers=headers).status_code == 403
    assert client.post('/oauth/connect/consent', data={'csrf': response.json()['csrf'], 'decision': 'deny'}).status_code == 403
    denied = client.post('/oauth/connect/consent', data={'csrf': response.json()['csrf'], 'decision': 'deny'}, headers=headers)
    assert denied.status_code == 200
    assert denied.headers['refresh'].startswith('0;url=https://client.invalid/callback?')
    assert client.post('/oauth/connect/consent', data={'csrf': response.json()['csrf'], 'decision': 'deny'}, headers=headers).status_code == 403


def test_bad_assertions_and_unavailable_permissions_fail_closed(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    for value in (sign(aud='other'), sign(iss='https://wrong.invalid'), sign(request=secrets.token_urlsafe(32)), sign(exp=int(time.time()) + 61), 'broken'):
        assert client.post('/oauth/connect/receive', json={'assertion': value}, headers=headers).status_code == 400
    async def unavailable(_):
        return None
    monkeypatch.setattr(connect, 'permitted', unavailable)
    assert client.post('/oauth/connect/receive', json={'assertion': sign()}, headers=headers).status_code == 503


def test_accept_fails_closed_until_plane_provider_exists(client, connect_fixture):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    response = client.post('/oauth/connect/receive', json={'assertion': sign()}, headers=headers)
    data = {area: 'write' for area in connect.AREAS} | {'context': 'read'}
    data.update(csrf=response.json()['csrf'], decision='allow')
    assert client.post('/oauth/connect/consent', data=data, headers=headers).status_code == 503
    with Session(_engine) as db:
        assert not db.get(PendingAuthorization, tokens.digest(request)).used


@pytest.mark.parametrize('outbox_enabled', [False, True])
def test_person_connection_without_plane_survives_switch_and_never_uses_bridge(client, connect_fixture, monkeypatch, outbox_enabled):
    import base64
    import hashlib
    from urllib.parse import parse_qs, urlsplit
    from plane_mcp.identity import AgentCall
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.models import AgentConnection, OAuthToken
    from plane_mcp.oiksys_identity import PersonProfile
    request, sign = connect_fixture
    settings = get_settings()
    monkeypatch.setattr(settings, 'principal_mode', 'person')
    monkeypatch.setattr(settings, 'connect_outbox_enabled', outbox_enabled)
    verifier = 's' * 64
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    with Session(_engine) as db:
        pending = db.get(PendingAuthorization, tokens.digest(request))
        data = json.loads(pending.request_data)
        data.update(client_id='synthetic-client', code_challenge=challenge)
        pending.request_data = json.dumps(data)
        db.add(pending)
        db.commit()
    person_id = str(uuid4())
    async def profile(person):
        return PersonProfile(person, 'team', 'Synthetic', None, None, AGENTS)
    portal_says(monkeypatch, profile)
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    response = client.post('/oauth/connect/receive', json={'assertion': sign(sub=person_id)}, headers=headers)
    form = {area: 'read' for area in connect.AREAS}
    form.update(csrf=response.json()['csrf'], decision='allow')
    accepted = client.post('/oauth/connect/consent', data=form, headers=headers)
    assert accepted.status_code == 200
    code = parse_qs(urlsplit(accepted.headers['refresh'].removeprefix('0;url=')).query)['code'][0]
    token = client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': 'synthetic-client',
        'redirect_uri': data['redirect_uri'], 'code': code, 'code_verifier': verifier, 'resource': tokens.resource_url()})
    assert token.status_code == 200, token.text
    with Session(_engine) as db:
        access = tokens.verify_access(db, token.json()['access_token'])
        connection = db.get(AgentConnection, access.connection_id)
        assert access.person_id == person_id and connection.person_id == person_id
        assert connection.user_id == 'person:' + person_id
        assert json.loads(connection.levels)['plane'] == 'none'
        assert not connection.plane_token_encrypted
    class Identity:
        async def person(self, person):
            return await profile(person)
        async def resolve(self, plane):
            assert not plane.startswith('person:'), 'unlinked subject must never reach the Plane bridge'
    bridge = object.__new__(PlaneMCP)
    bridge._identity = Identity()
    bridge._principal_counts = {'match': 0, 'mismatch': 0, 'unresolved': 0}
    call = AgentCall(user_id=access.user_id, person_id=person_id, connection_id=access.connection_id,
                     auth_version=access.auth_version, client_id=access.client_id)
    import asyncio
    assert asyncio.run(bridge.principal(call)).user_id == person_id
    monkeypatch.setattr(settings, 'principal_mode', 'plane')
    assert asyncio.run(bridge.principal(call)) is None
    with Session(_engine) as db:
        assert db.get(AgentConnection, access.connection_id).revoked_at is None
        assert db.get(OAuthToken, tokens.digest(token.json()['access_token'])).revoked is False
    monkeypatch.setattr(settings, 'principal_mode', 'person')
    assert asyncio.run(bridge.principal(call)).user_id == person_id


def test_consent_page_lets_the_browser_say_its_origin(client, connect_fixture, monkeypatch, tmp_path):
    # With no-referrer a browser sends `Origin: null` with the form and nobody could accept (mcp/web/browser-test.mjs).
    (tmp_path / 'index.html').write_text('<!doctype html>')
    monkeypatch.setattr(connect, 'BUILT', tmp_path)
    page = client.get('/oauth/connect/receive')
    assert page.status_code == 200 and page.headers['referrer-policy'] == 'same-origin'
    assert client.post('/oauth/connect/receive', json={}).headers['referrer-policy'] == 'no-referrer'
