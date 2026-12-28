"""Tests of the consent contract with synthetic identities."""
import json, secrets, time
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4
import jwt, pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from plane_mcp import connect, tokens
from plane_mcp.config import get_settings
from test_connect import connect_fixture  # noqa: F401
from test_oauth import _register, _authorize_params, _pkce
from test_nexo_oauth import nexo_enabled, authorize as authorize_nexo

H = lambda: {'Origin': tokens.issuer()}

def post(client, value):
    return client.post('/oauth/connect/receive', json={'assertion': value}, headers=H()).status_code

def test_times_key_id_and_type(client, connect_fixture):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    now = int(time.time())
    assert post(client, sign(iat=now-120, nbf=now-120, exp=now-60)) == 400        # expired
    assert post(client, sign(iat=now+30, nbf=now+30, exp=now+60)) == 400          # in the future
    assert post(client, sign(iat=now, nbf=now+1)) == 400                           # nbf != iat
    assert post(client, sign(extra='x')) == 400                                    # an extra claim
    assert post(client, sign(sub='no-uuid')) == 400
    for generation in ('no-uuid', None, 7):
        assert post(client, sign(agents_generation=generation)) == 400             # no generation that can be compared
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    claims = {'iss': 'https://oiksys.example', 'aud': 'oiksys-mcp-connect', 'sub': str(uuid4()), 'agents_generation': str(uuid4()), 'request': request,
              'iat': now, 'nbf': now, 'exp': now + 60, 'jti': str(uuid4())}
    assert post(client, jwt.encode(claims, other, algorithm='RS256', headers={'typ': 'oiksys.mcp-connect.v1+jwt', 'kid': 'sintetica'})) == 400
    assert post(client, jwt.encode(claims, other, algorithm='RS256', headers={'typ': 'oiksys.mcp-connect.v1+jwt', 'kid': 'otra'})) == 400

def test_identity_type_is_rejected(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    # An identity.v1 token (a different typ) with the same key does not work.
    tok = sign()
    header, payload, sig = tok.split('.')
    import base64
    h = json.loads(base64.urlsafe_b64decode(header + '=='))
    h['typ'] = 'oiksys.identity.v1+jwt'
    bad = base64.urlsafe_b64encode(json.dumps(h).encode()).rstrip(b'=').decode() + '.' + payload + '.' + sig
    assert post(client, bad) == 400

def test_cookie_and_origin(client, connect_fixture):
    request, sign = connect_fixture
    assert post(client, sign()) == 403                                             # no cookie
    client.cookies.set('__Host-mcp-connect', secrets.token_urlsafe(32), path='/')
    assert post(client, sign()) == 400                                             # a cookie from another request
    client.cookies.set('__Host-mcp-connect', request, path='/')
    assert client.post('/oauth/connect/receive', json={'assertion': sign()}, headers={'Origin': 'https://evil.invalid'}).status_code == 403
    assert client.post('/oauth/connect/receive?assertion=' + sign(), json={}, headers=H()).status_code == 400
    a = sign()
    assert post(client, a) == 200
    assert post(client, sign()) == 400                                             # a second assertion, the same request

def test_disabled_returns_404(client):
    assert not get_settings().connect_enabled
    assert client.get('/oauth/connect/receive').status_code == 404
    assert client.post('/oauth/connect/receive', json={}).status_code == 404
    assert client.post('/oauth/connect/consent', data={}).status_code == 404
    assert client.get('/oauth/connect/assets/x.js').status_code == 404

def test_enabled_authorization_redirects_to_shell(client, monkeypatch, tmp_path):
    s = get_settings()
    monkeypatch.setattr(s, 'connect_enabled', True)
    cid = _register(client)
    _, challenge = _pkce()
    r = client.get('/oauth/authorize', params=_authorize_params(cid, challenge), follow_redirects=False)
    assert r.status_code == 302, r.text
    loc = urlsplit(r.headers['location'])
    assert (loc.scheme, loc.netloc, loc.path) == ('https', 'oiksys.example', '/auth/mcp/connect')
    q = parse_qs(loc.query)
    assert list(q) == ['request'] and len(q['request'][0]) == 43
    assert 'st-123' not in r.headers['location'] and challenge not in r.headers['location']
    sc = r.headers['set-cookie']
    assert '__Host-mcp-connect=' in sc and 'HttpOnly' in sc and 'Path=/' in sc and 'Domain' not in sc and 'lax' in sc.lower()
    assert r.headers.get('cache-control', '').startswith('no-store')


def test_enabled_first_party_stays_in_plane(client, nexo_enabled, monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    response, _ = authorize_nexo(client)
    assert response.status_code == 302
    target = urlsplit(response.headers['location'])
    assert target.path == '/auth/mcp/connect/'
    assert target.netloc == urlsplit(get_settings().plane_public_url).netloc
    assert any(call.url.path == '/auth/mcp/nexo/requests/' for call in nexo_enabled)
    assert '__Host-mcp-connect=' not in response.headers.get('set-cookie', '')


def test_replay_skips_bff(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    client.cookies.set('__Host-mcp-connect', request, path='/')
    calls = []
    async def allowed(user):
        calls.append(user)
        return object()
    monkeypatch.setattr(connect, 'permitted', allowed)
    token = sign()
    assert post(client, token) == 200
    assert post(client, token) == 400
    assert len(calls) == 1
