"""An access that ends while somebody is connecting an agent connects nothing: neither with the page already open, nor with
the assertion already signed (oiksys.mcp-connect.v1). Whatever ends it, the connector sees the same: another generation.
What each act does in the portal is in tests/agents-consent.test.mjs. Invented people."""
import base64
import hashlib
import json
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

import pytest
from sqlmodel import Session, select

from plane_mcp import connect, tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConnectConsent, OAuthCode, OAuthToken, PendingAuthorization
from test_agent_connections import FIRST, LEVELS, MARTA, SECOND, portal, whoami  # noqa: F401 (fixture)
from test_connect import connect_fixture  # noqa: F401 (fixture)

pytestmark = pytest.mark.oiksys_guard
HEADERS = {'Origin': tokens.issuer()}
CALLBACK = 'http://127.0.0.1/callback'


@pytest.fixture
def connecting(client, portal, connect_fixture):  # noqa: F811
    """A person of the team who has just asked to connect their agent."""
    request, sign = connect_fixture
    verifier = 's' * 64
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    with Session(_engine) as db:
        pending = db.get(PendingAuthorization, tokens.digest(request))
        pending.request_data = json.dumps({**json.loads(pending.request_data), 'client_id': 'synthetic-client',
                                           'code_challenge': challenge, 'redirect_uri': CALLBACK})
        db.commit()
    client.cookies.set('__Host-mcp-connect', request, path='/')

    def receive(assertion):
        return client.post('/oauth/connect/receive', json={'assertion': assertion}, headers=HEADERS)

    def accept(page):
        return client.post('/oauth/connect/consent', data={**LEVELS, 'csrf': page.json()['csrf'], 'decision': 'allow'},
                           headers=HEADERS)

    def exchange(accepted):
        code = parse_qs(urlsplit(accepted.headers['refresh'].removeprefix('0;url=')).query)['code'][0]
        return client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': 'synthetic-client', 'code': code,
            'redirect_uri': CALLBACK, 'code_verifier': verifier, 'resource': tokens.resource_url()})
    return SimpleNamespace(sign=lambda: sign(sub=MARTA, agents_generation=portal.people[MARTA]), receive=receive,
                           accept=accept, exchange=exchange)


def everything(*tables):
    with Session(_engine) as db:
        return [row for table in tables for row in db.exec(select(table)).all()]


def test_an_ordinary_consent_connects_and_says_whose_account_it_is(client, portal, connecting):  # noqa: F811
    page = connecting.receive(connecting.sign())
    assert (page.status_code, page.json()['person']) == (200, 'Marta')
    given = connecting.exchange(connecting.accept(page))
    assert given.status_code == 200, given.text
    assert whoami(client, SimpleNamespace(access_token=given.json()['access_token'])).status_code == 200
    assert [one.agents_generation for one in everything(AgentConnection)] == [FIRST]


def test_the_page_was_open_and_the_access_ended(client, portal, connecting):  # noqa: F811
    page = connecting.receive(connecting.sign())
    portal.people[MARTA] = SECOND  # removed and active again before they press «Conectar»
    refused = connecting.accept(page)
    assert refused.status_code == 400 and 'Tu acceso ha cambiado' in refused.text
    assert everything(AgentConnection, OAuthCode, OAuthToken) == []


def test_the_assertion_was_signed_and_the_access_ended(client, portal, connecting):  # noqa: F811
    signed = connecting.sign()
    portal.people[MARTA] = SECOND
    assert connecting.receive(signed).status_code == 400
    assert everything(ConnectConsent, AgentConnection) == []
    # Signed again after it, as the portal does for whoever comes in again, it does connect.
    assert connecting.exchange(connecting.accept(connecting.receive(connecting.sign()))).status_code == 200


def test_the_access_ends_between_the_last_check_and_what_is_written(client, portal, connecting, monkeypatch):  # noqa: F811
    page, asked = connecting.receive(connecting.sign()), connect.may_connect

    async def and_then_it_ends(person):
        answer = await asked(person)
        portal.people[MARTA] = SECOND
        return answer
    monkeypatch.setattr(connect, 'may_connect', and_then_it_ends)
    accepted = connecting.accept(page)
    # Too late to refuse it. The connection is born with the generation of before: it is over already.
    assert accepted.status_code == 200 and [one.agents_generation for one in everything(AgentConnection)] == [FIRST]
    given = connecting.exchange(accepted)
    assert (given.status_code, given.json()['error']) == (400, 'invalid_grant')
    assert everything(OAuthToken) == []


def test_a_page_from_before_the_generations_connects_nothing(client, portal, connecting):  # noqa: F811
    page = connecting.receive(connecting.sign())
    with Session(_engine) as db:
        db.exec(select(ConnectConsent)).one().agents_generation = None
        db.commit()
    assert connecting.accept(page).status_code == 400
    assert everything(AgentConnection) == []
