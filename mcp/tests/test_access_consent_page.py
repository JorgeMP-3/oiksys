"""What the page where a person says yes is told about who asks.

Anybody may register a program with any name and any https address, so the page has to receive where the access goes
and whether anybody backs the name. Only invented data.
"""
import json

import pytest
from sqlmodel import Session

from plane_mcp import clients, tokens
from plane_mcp.db import _engine
from plane_mcp.models import PendingAuthorization
from test_connect import connect_fixture  # noqa: F401 (fixture)
from test_oauth import _authorize_params, _pkce, _register

ELSEWHERE = 'https://otro-sitio.invalid/callback'
DOCUMENT = 'https://asistente.invalid/client.json'


def page(client, sign, client_id, redirect):
    _, challenge = _pkce()
    started = client.get('/oauth/authorize', params=_authorize_params(client_id, challenge, redirect), follow_redirects=False)
    assert started.status_code == 302, started.text
    request = started.headers['location'].split('request=')[1]
    with Session(_engine) as db:
        assert db.get(PendingAuthorization, tokens.digest(request)) is not None
    client.cookies.clear()
    client.cookies.set('__Host-mcp-connect', request, path='/')
    answer = client.post('/oauth/connect/receive', json={'assertion': sign(request=request)},
                         headers={'Origin': tokens.issuer()})
    assert answer.status_code == 200, answer.text
    return {key: answer.json()[key] for key in ('client_name', 'client_host', 'verified')}


def test_the_page_is_told_where_the_access_goes(client, connect_fixture):  # noqa: F811
    _, sign = connect_fixture
    cid = _register(client, (ELSEWHERE,), 'Asistente de la empresa')
    assert page(client, sign, cid, ELSEWHERE) == {
        'client_name': 'Asistente de la empresa', 'client_host': 'otro-sitio.invalid', 'verified': False}


def test_a_program_backed_by_its_site_is_verified(client, connect_fixture, monkeypatch):  # noqa: F811
    _, sign = connect_fixture

    async def document(url):
        return {'client_id': url, 'client_name': 'Asistente', 'redirect_uris': ['http://localhost/callback']}
    monkeypatch.setattr(clients, 'fetch_metadata_document', document)
    assert page(client, sign, DOCUMENT, 'http://localhost:4567/callback') == {
        'client_name': 'Asistente', 'client_host': 'asistente.invalid', 'verified': True}


@pytest.mark.parametrize('host', ['otro-sitio.invalid\\.claude.ai', 'cl\u0430ude.ai', 'claude%2eai', 'claude.ai otro.invalid'])
def test_an_address_the_browser_reads_as_another_is_refused(client, host):
    """The page would show one host and the person would go to another."""
    answer = client.post('/oauth/register', json={'redirect_uris': [f'https://{host}/callback'], 'client_name': 'Claude'})
    assert answer.status_code == 400 and answer.json()['error'] == 'invalid_redirect_uri', json.dumps(answer.json())
    with pytest.raises(clients.ClientError), Session(_engine) as db:
        clients.cached_client(db, f'https://{host}/client.json', cimd_enabled=True)


@pytest.mark.parametrize('host', ['asistente.invalid', 'asistente.invalid:8443', 'xn--clude-5ve.ai', '192.0.2.7', '[2001:db8::7]'])
def test_ordinary_addresses_still_register(client, host):
    _register(client, (f'https://{host}/callback',), 'Asistente')
