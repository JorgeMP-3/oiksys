"""OAuth security tests; use pre-existing sessions for rotation, isolation and revocation."""
import json
from plane_mcp.config import get_settings, encrypt
from plane_mcp.models import PendingAuthorization
import asyncio, base64, hashlib, html, re, secrets, socket, threading, time
from urllib.parse import parse_qs, urlsplit
import pytest
from sqlmodel import Session, select
from plane_mcp import clients, tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, OAuthToken, User
BASE='http://localhost:8000'
RESOURCE=BASE+'/mcp'
CLAUDE_CODE_CIMD='https://claude.ai/oauth/client-metadata.json'
CLAUDE_CALLBACK='https://claude.ai/api/mcp/auth_callback'
PASSWORD='unused'
MCP_HEADERS={'Accept':'application/json, text/event-stream','Content-Type':'application/json'}


def _user(client):
    return 'person-a', {}


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge

def _register(client, redirect_uris=(CLAUDE_CALLBACK,), name="Claude") -> str:
    r = client.post("/oauth/register", json={"redirect_uris": list(redirect_uris), "client_name": name})
    assert r.status_code == 201, r.text
    assert r.json()["token_endpoint_auth_method"] == "none"
    return r.json()["client_id"]

def _authorize_params(client_id, challenge, redirect_uri=CLAUDE_CALLBACK, **extra) -> dict:
    return {"response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri,
            "code_challenge": challenge, "code_challenge_method": "S256", "state": "st-123",
            "scope": "plane offline_access", "resource": RESOURCE, **extra}

def _code(client, client_id, email, redirect_uri=CLAUDE_CALLBACK) -> tuple[str, str]:
    verifier, challenge = _pkce()
    # Connect and its assertions are exercised through HTTP in test_without_applications.
    # This fixture represents a legacy OAuth connection, including a key that may only be revoked.
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(get_settings(), 'connect_enabled', True)
        r = client.get('/oauth/authorize', params=_authorize_params(client_id, challenge, redirect_uri), follow_redirects=False)
        assert r.status_code == 302, r.text
    request = parse_qs(urlsplit(r.headers['location']).query)['request'][0]
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request))
        data = json.loads(pending.request_data)
        assert not pending.used and data['state'] == 'st-123'
        pending.used = True
        user = session.get(User, email) or User(id=email)
        session.add(user)
        connection = AgentConnection(user_id=email, client_id=client_id, client_name=data['client_name'],
            levels=json.dumps({a:'write' for a in ('work','structure','analysis')}), allow_delete=False,
            plane_token_id=request, plane_token_encrypted=encrypt('plane_api_' + request))
        session.add(connection)
        session.flush()
        code = tokens.issue_code(session, user=user, connection=connection, redirect_uri=data['redirect_uri'],
                                 code_challenge=data['code_challenge'], resource=RESOURCE, scope=tokens.SCOPE)
        session.commit()
        return code, verifier


def _tokens(client, client_id, email, redirect_uri=CLAUDE_CALLBACK) -> dict:
    code, verifier = _code(client, client_id, email, redirect_uri)
    r = client.post("/oauth/token", data={
        "grant_type": "authorization_code", "code": code, "code_verifier": verifier,
        "client_id": client_id, "redirect_uri": redirect_uri, "resource": RESOURCE})
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    return r.json()

def _rpc(client, token, method, params=None, *, id_=1, version="2025-11-25"):
    headers = {**MCP_HEADERS, "Authorization": f"Bearer {token}"}
    if method != "initialize":
        headers["MCP-Protocol-Version"] = version
    body = {"jsonrpc": "2.0", "id": id_, "method": method}
    if params is not None:
        body["params"] = params
    return client.post("/mcp", headers=headers, json=body)

def _call(client, token, name, arguments=None):
    r = _rpc(client, token, "tools/call", {"name": name, "arguments": arguments or {}})
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert not result.get("isError"), result
    return result["structuredContent"]

def test_metadata_advertises_what_claude_and_chatgpt_need(client):
    meta = client.get("/.well-known/oauth-authorization-server").json()
    assert meta["issuer"] == BASE
    assert meta["code_challenge_methods_supported"] == ["S256"]
    assert meta["token_endpoint_auth_methods_supported"] == ["none"]
    assert meta["client_id_metadata_document_supported"] is True
    assert meta["authorization_response_iss_parameter_supported"] is True
    assert meta["registration_endpoint"] == f"{BASE}/oauth/register"
    assert meta["scopes_supported"] == ["plane", "offline_access"]
    for path in ("/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"):
        prm = client.get(path).json()
        assert prm == {
            "resource": RESOURCE, "authorization_servers": [BASE],
            "scopes_supported": ["plane"], "bearer_methods_supported": ["header"],
            "resource_name": "OikSys",
        }

def test_mcp_without_token_is_401_with_resource_metadata(client):
    r = client.post("/mcp", headers=MCP_HEADERS, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 401
    assert f'resource_metadata="{BASE}/.well-known/oauth-protected-resource/mcp"' in r.headers["www-authenticate"]
    r = client.post("/mcp", headers={**MCP_HEADERS, "Authorization": "Bearer plane_at_inventado"},
                    json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 401

def test_unregistered_redirect_is_never_followed(client):
    client_id = _register(client)
    _, challenge = _pkce()
    r = client.get("/oauth/authorize", follow_redirects=False,
                   params=_authorize_params(client_id, challenge, redirect_uri="https://evil.example/cb"))
    assert r.status_code == 400 and "location" not in r.headers
    r = client.get("/oauth/authorize", params=_authorize_params("unknown_client", challenge))
    assert r.status_code == 400


def test_the_error_the_browser_keeps_wears_the_consent_page(client, monkeypatch, tmp_path):
    """Nobody can be sent back to an application that is not known: the page stays, in Spanish and dressed."""
    from plane_mcp import main, pages
    from plane_mcp.config import get_settings

    assets = tmp_path / 'assets'
    assets.mkdir()
    (assets / 'index-abc.css').write_text('.page{}')
    (assets / 'index-abc.js').write_text('1')
    link = '<link rel="stylesheet" crossorigin href="/oauth/connect/assets/index-abc.css">'
    (tmp_path / 'index.html').write_text('<!doctype html><head>' + link + '</head>', 'utf-8')
    monkeypatch.setattr(pages, 'BUILT', tmp_path)
    mounted = next(route.app for route in main.app.routes if getattr(route, 'name', '') == 'connect-assets')
    monkeypatch.setattr(mounted, 'directory', assets)
    monkeypatch.setattr(mounted, 'all_directories', [assets])
    pages.stylesheet.cache_clear()
    try:
        r = client.get('/oauth/authorize')
        assert r.status_code == 400 and r.headers['content-type'] == 'text/html; charset=utf-8'
        for part in ('<html lang="es">', 'name="viewport"', '<title>Conectar asistente</title>', link,
                     '<main class="page"><h1>No se ha podido conectar</h1><p role="alert">Falta el client_id</p>'):
            assert part in r.text
        assert r.headers['x-frame-options'] == 'DENY' and "style-src 'self'" in r.headers['content-security-policy']
        # Its styles are there also without the new consent; the script of that page is not.
        assert not get_settings().connect_enabled
        assert client.get('/oauth/connect/assets/index-abc.css').status_code == 200
        assert client.get('/oauth/connect/assets/index-abc.js').status_code == 404
        # What the request brings is text, never markup.
        assert '<b>' not in client.get('/oauth/authorize', params={'client_id': '<b>x</b>'}).text
    finally:
        pages.stylesheet.cache_clear()


@pytest.mark.parametrize('redirect_uri',[
    'http://localhost:12345/callback#unregistered',
    'http://localhost:12345/callback#',
    'http://user:password@localhost:12345/callback',
    'http://@localhost:12345/callback',
    'http://localhost:70000/callback',
    'http://localhost:invalid/callback',
    'http://localhost:12345/other',
    'http://localhost:12345/callback?unregistered=1',
])
def test_loopback_redirect_exception_changes_only_a_valid_port(client,redirect_uri,monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    client_id=_register(client,redirect_uris=['http://localhost/callback'])
    _,challenge=_pkce()
    response=client.get('/oauth/authorize',params=_authorize_params(client_id,challenge,redirect_uri),follow_redirects=False)
    assert response.status_code==400 and 'location' not in response.headers
    valid=client.get('/oauth/authorize',params=_authorize_params(client_id,challenge,'http://localhost:12345/callback'),follow_redirects=False)
    assert valid.status_code==302

def test_registration_rejects_unsafe_redirects(client):
    for uris in (["http://evil.example/cb"], ["https://ok.example/cb#frag"], [], ["javascript:alert(1)"]):
        r = client.post("/oauth/register", json={"redirect_uris": uris})
        assert r.status_code == 400 and r.json()["error"] in ("invalid_redirect_uri", "invalid_client_metadata")

def test_wrong_verifier_and_reused_code(client):
    email, _ = _user(client)
    client_id = _register(client)
    code, verifier = _code(client, client_id, email)
    base = {"grant_type": "authorization_code", "code": code, "client_id": client_id,
            "redirect_uri": CLAUDE_CALLBACK}
    bad = client.post("/oauth/token", data={**base, "code_verifier": secrets.token_urlsafe(48)})
    assert bad.status_code == 400 and bad.json()["error"] == "invalid_grant"
    good = client.post("/oauth/token", data={**base, "code_verifier": verifier})
    assert good.status_code == 200
    again = client.post("/oauth/token", data={**base, "code_verifier": verifier})
    assert again.json()["error"] == "invalid_grant"
    # Using the code again revokes what was issued with it.
    assert _rpc(client, good.json()["access_token"], "tools/list").status_code == 401

def test_code_is_bound_to_its_client(client):
    email, _ = _user(client)
    client_a, client_b = _register(client), _register(client)
    code, verifier = _code(client, client_a, email)
    r = client.post("/oauth/token", data={"grant_type": "authorization_code", "code": code,
                                          "code_verifier": verifier, "client_id": client_b})
    assert r.json()["error"] == "invalid_grant"

def test_refresh_rotates_and_reuse_revokes_the_whole_connection(client):
    email, _ = _user(client)
    client_id = _register(client)
    first = _tokens(client, client_id, email)
    r = client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": client_id,
                                          "refresh_token": first["refresh_token"]})
    assert r.status_code == 200, r.text
    second = r.json()
    assert second["refresh_token"] != first["refresh_token"]
    assert _rpc(client, second["access_token"], "tools/list").status_code == 200
    # The old refresh appears again: someone else has it. The whole connection falls, the new pair too, and the
    # legitimate client will have to authorize again.
    old = client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": client_id,
                                            "refresh_token": first["refresh_token"]})
    assert old.status_code == 400 and old.json()["error"] == "invalid_grant"
    assert _rpc(client, second["access_token"], "tools/list").status_code == 401
    again = client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": client_id,
                                              "refresh_token": second["refresh_token"]})
    assert again.json()["error"] == "invalid_grant"

def test_revoking_refresh_cuts_the_connection(client):
    email, _ = _user(client)
    client_id = _register(client)
    issued = _tokens(client, client_id, email)
    assert client.post("/oauth/revoke", data={"token": issued["refresh_token"]}).status_code == 200
    assert _rpc(client, issued["access_token"], "tools/list").status_code == 401

def test_token_for_another_resource_is_rejected(client):
    email, _ = _user(client)
    issued = _tokens(client, _register(client), email)
    with Session(_engine) as session:
        row = session.get(OAuthToken, tokens.digest(issued["access_token"]))
        pair = tokens.issue_tokens(session, user_id=row.user_id, connection_id=row.connection_id,
                                   client_id=row.client_id, resource="https://otro.example/mcp",
                                   scope=row.scope, auth_version=row.auth_version)
        session.commit()
    assert _rpc(client, pair.access_token, "tools/list").status_code == 401

@pytest.fixture()
def cimd_document(monkeypatch):
    documents = {CLAUDE_CODE_CIMD: {
        "client_id": CLAUDE_CODE_CIMD, "client_name": "Claude Code",
        "redirect_uris": ["http://localhost/callback", "http://127.0.0.1/callback"],
        "token_endpoint_auth_method": "none",
    }}
    async def fake_fetch(url):
        return documents[url]

    monkeypatch.setattr(clients, "fetch_metadata_document", fake_fetch)
    return documents

def test_cimd_document_must_match_its_url(client, cimd_document):
    # Its own URL: Claude Code's document is already in another test's cache.
    url = "https://chatgpt.example/oauth/client-metadata.json"
    cimd_document[url] = {"client_id": "https://evil.example/meta", "client_name": "Falso",
                          "redirect_uris": [CLAUDE_CALLBACK]}
    _, challenge = _pkce()
    r = client.get("/oauth/authorize", params=_authorize_params(url, challenge))
    # A single message for the outside, whatever the reason.
    assert r.status_code == 400 and "No se ha podido verificar" in r.text

def test_cimd_refuses_private_hosts():
    with pytest.raises(clients.ClientError):
        asyncio.run(clients.fetch_metadata_document("https://127.0.0.1/meta"))

def test_cimd_download_has_a_wall_clock_deadline(monkeypatch):
    server, port = _drip_server()
    real_download = clients._download

    async def local_ip(host, port):
        return "127.0.0.1"

    monkeypatch.setattr(clients, "_resolve_public", local_ip)
    monkeypatch.setattr(clients, "_download", lambda scheme, *rest: real_download("http", *rest))
    monkeypatch.setattr(clients, "CIMD_DEADLINE_SECONDS", 1.0)
    started = time.monotonic()
    with pytest.raises(clients.ClientError, match="Tiempo agotado"):
        asyncio.run(clients.fetch_metadata_document(f"https://drip.example:{port}/meta.json"))
    assert time.monotonic() - started < 3
    server.close()

def test_cimd_slow_dns_is_cut_and_never_blocks_more_than_its_pool(monkeypatch):
    monkeypatch.setattr(clients, "_getaddrinfo", lambda host, port: time.sleep(2) or [])
    monkeypatch.setattr(clients, "CIMD_DEADLINE_SECONDS", 0.3)
    started = time.monotonic()
    with pytest.raises(clients.ClientError, match="Tiempo agotado"):
        asyncio.run(clients.fetch_metadata_document("https://slow-dns.example/meta.json"))
    assert time.monotonic() - started < 1.5

def test_cimd_failures_are_remembered_but_busy_is_not(client, monkeypatch):
    calls = []

    async def failing(url):
        calls.append(url)
        raise clients.ClientError("No es JSON")

    monkeypatch.setattr(clients, "fetch_metadata_document", failing)
    _, challenge = _pkce()
    url = "https://broken.example/oauth/meta.json"
    params = _authorize_params(url, challenge, redirect_uri=CLAUDE_CALLBACK)
    for _ in range(3):
        assert client.get("/oauth/authorize", params=params).status_code == 400
    assert calls == [url]

    async def busy(url):
        calls.append(url)
        raise clients.ClientBusy("Demasiadas descargas a la vez")

    monkeypatch.setattr(clients, "fetch_metadata_document", busy)
    other = "https://busy.example/oauth/meta.json"
    for _ in range(2):
        client.get("/oauth/authorize", params={**params, "client_id": other})
    assert calls.count(other) == 2

def test_unused_clients_are_purged_after_30_days(client):
    from datetime import datetime, timedelta, timezone

    from plane_mcp.models import OAuthClient

    email, _ = _user(client)
    used, unused = _register(client), _register(client)
    _tokens(client, used, email)
    old = datetime.now(timezone.utc) - timedelta(days=31)
    with Session(_engine) as session:
        for client_id in (used, unused):
            row = session.get(OAuthClient, client_id)
            row.created_at = old
            session.add(row)
        session.commit()
    _register(client)  # any new registration does the cleaning
    with Session(_engine) as session:
        assert session.get(OAuthClient, used) is not None
        assert session.get(OAuthClient, unused) is None

def _drip_server():
    """A server that sends the answer byte by byte, never finishing in time."""
    server = socket.socket()
    server.bind(("127.0.0.1", 0))
    server.listen()

    def serve():
        conn, _ = server.accept()
        with conn:
            try:
                conn.recv(4096)
                for byte in b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n" * 50:
                    conn.send(bytes([byte]))
                    time.sleep(0.05)
            except OSError:
                pass

    threading.Thread(target=serve, daemon=True).start()
    return server, server.getsockname()[1]


def test_cimd_completes_oauth_without_dcr(client,cimd_document):
    issued=_tokens(client,CLAUDE_CODE_CIMD,'person-a',redirect_uri='http://localhost:12345/callback')
    response = _rpc(client, issued['access_token'], 'initialize', {
        'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': {'name': 'test', 'version': '0'}})
    assert response.status_code == 200
    result = response.json()['result']
    assert result['serverInfo']['name'] == 'OikSys'
    assert result['serverInfo']['title'] == 'OikSys'
    assert result['instructions'].startswith('"¿Qué tengo hoy?", what became of what you prepared: my_home. ')
    assert 'list_projects' not in result['instructions']
    assert issued['scope'] == 'plane'  # OAuth wire name only.


def test_agent_cannot_fall_back_to_plane_or_use_its_callback(client, simulated_plane, monkeypatch):
    params = _authorize_params(_register(client), _pkce()[1])
    assert client.get('/oauth/authorize', params=params, follow_redirects=False).status_code == 503
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    response = client.get('/oauth/authorize', params=params, follow_redirects=False)
    state = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    for cookie in ('', state):
        client.cookies.set('plane_mcp_state', cookie, path='/oauth/callback')
        response = client.get('/oauth/callback', params={'code': 'obsolete', 'state': state}, follow_redirects=False)
        assert response.status_code == 400
    assert simulated_plane['requests'] == []


def test_authorize_and_token_refuse_other_resources(client):
    client_id=_register(client)
    _,challenge=_pkce()
    response=client.get('/oauth/authorize',params=_authorize_params(client_id,challenge,resource='https://other.example/mcp'),follow_redirects=False)
    assert response.status_code==400
    response=client.post('/oauth/token',data={'client_id':client_id,'grant_type':'refresh_token','refresh_token':'unused','resource':'https://other.example/mcp'})
    assert response.status_code==400 and response.json()['error']=='invalid_target'


def test_native_token_is_encrypted_and_client_tokens_are_hashes(client,simulated_plane):
    issued=_tokens(client,_register(client),'person-a')
    with Session(_engine) as session:
        connection=session.exec(select(AgentConnection)).one()
        token=session.get(OAuthToken,tokens.digest(issued['access_token']))
        assert token and issued['access_token'] not in str(token.model_dump())
        native='plane_api_'+connection.plane_token_id
        assert native not in str(connection.model_dump())
        from plane_mcp.config import decrypt
        assert decrypt(connection.plane_token_encrypted)==native


def test_untrusted_loopback_program_has_a_name_but_is_marked_unverified(client,monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    client_id=_register(client,redirect_uris=['http://localhost/callback'],name='Codex')
    _,challenge=_pkce()
    response=client.get('/oauth/authorize',params=_authorize_params(client_id,challenge,redirect_uri='http://localhost:5555/callback'),follow_redirects=False)
    assert response.status_code==302
    with Session(_engine) as session:
        identity=json.loads(session.exec(select(PendingAuthorization)).one().request_data)
    assert identity['client_host']=='localhost' and identity['verified'] is False
    assert identity['client_name']=='Codex'


@pytest.mark.oiksys_guard
def test_existing_oauth_connection_cannot_use_its_old_plane_key(client, simulated_plane):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        assert session.exec(select(AgentConnection)).one().plane_token_encrypted
    for name in ('list_projects', 'list_work_items', 'get_work_item', 'create_work_item'):
        result = _rpc(client, access, 'tools/call', {'name': name, 'arguments': {}})
        assert result.status_code == 200 and result.json()['result']['isError']
    assert simulated_plane['requests'] == []
