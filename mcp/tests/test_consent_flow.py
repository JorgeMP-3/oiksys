"""Synthetic browser consent, durable outbox and simulated Plane credential."""
import json
from datetime import datetime, timezone, timedelta
import secrets
import time
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from sqlmodel import Session, select

from plane_mcp import connect, consent_outbox, consent_proof, consent_worker, plane_credentials, tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from test_connect import AGENTS, ALLOWED
from plane_mcp.models import AgentConnection, ConsentDelivery, ConsentOutbox, ConnectConsent, OAuthClient, OAuthCode, PendingAuthorization


@pytest.fixture
def flow(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'connect_enabled', True)
    monkeypatch.setattr(settings, 'connect_outbox_enabled', True)
    monkeypatch.setattr(settings, 'consent_areas_v2_enabled', True)
    monkeypatch.setattr(settings, 'connect_workspace', 'synthetic')
    monkeypatch.setattr(settings, 'connect_receipt_kid', 'synthetic')
    monkeypatch.setattr(settings, 'connect_receipt_signing_key_file', '/synthetic/not-read')
    monkeypatch.setattr(settings, 'oiksys_bff_url', 'http://bff.invalid')
    monkeypatch.setattr(settings, 'oiksys_bff_token', 'synthetic-only')
    monkeypatch.setattr(consent_worker, '_signing_key', lambda _: object())
    request, csrf, person, plane = secrets.token_urlsafe(32), 'synthetic-csrf', str(uuid4()), str(uuid4())
    data = {'client_id': 'agent', 'client_name': 'Synthetic', 'redirect_uri': 'https://client.invalid/callback',
            'state': 'synthetic-state', 'code_challenge': 'a' * 43}
    with Session(_engine) as db:
        db.add(PendingAuthorization(id=tokens.digest(request), request_data=json.dumps(data), expires_at=int(time.time()) + 900))
        db.add(ConnectConsent(request_id=tokens.digest(request), user_id=person, agents_generation=AGENTS,
                              csrf_hash=tokens.digest(csrf), expires_at=int(time.time()) + 900))
        db.add(OAuthClient(client_id='agent', kind='dcr', client_name='Synthetic', redirect_uris='[]'))
        db.commit()
    async def deliver(factory, receipt_id, *_):
        with factory() as db:
            event = db.get(ConsentOutbox, receipt_id)
            event.acknowledged = True
            db.add(event); db.commit()
        return True
    async def proof(_http, **kwargs):
        assert kwargs['person_id'] == person and kwargs['workspace'] == 'synthetic'
        return 'synthetic.proof.value', plane
    calls = []
    async def issue(workspace, connection_id, expected_user, signed):
        assert workspace == 'synthetic' and expected_user == plane and signed == 'synthetic.proof.value'
        calls.append(connection_id)
        return SimpleNamespace(token='synthetic-plane-credential', token_id=str(uuid4()),
                               expired_at=datetime.now(timezone.utc) + timedelta(days=30))
    monkeypatch.setattr(consent_outbox, 'deliver', deliver)
    monkeypatch.setattr(consent_proof, 'acquire', proof)
    monkeypatch.setattr(plane_credentials, 'issue', issue)
    async def permitted(_):
        return ALLOWED
    monkeypatch.setattr(connect, 'permitted', permitted)
    form = {'csrf': csrf, 'decision': 'allow', 'plane': 'read', 'anuncios': 'none',
            'crm': 'write', 'tableros': 'none', 'context': 'none', 'mcp': 'write', 'allow_delete': 'yes'}
    return request, form, person, plane, calls, issue


def post(client, request, form):
    client.cookies.set('__Host-mcp-connect', request, path='/')
    return client.post('/oauth/connect/consent', data=form, headers={'Origin': tokens.issuer()}, follow_redirects=False)


def test_consent_commits_oauth_and_outbox_once_and_recovers_the_same_result(client, flow):
    request, form, person, plane, calls, _ = flow
    response = post(client, request, form)
    assert response.status_code == 303
    first = parse_qs(urlsplit(response.headers['location']).query)['code'][0]
    repeated = post(client, request, form)
    assert repeated.status_code == 303
    assert parse_qs(urlsplit(repeated.headers['location']).query)['code'] == [first]
    assert len(calls) == 1
    with Session(_engine) as db:
        record = db.get(ConsentDelivery, tokens.digest(request))
        assert record.user_id == person and record.state == 'completed'
        connection = db.get(AgentConnection, record.connection_id)
        assert connection.user_id == plane and connection.plane_token_encrypted != 'synthetic-plane-credential'
        levels = json.loads(connection.levels)
        assert levels['work'] == levels['structure'] == levels['plane'] == 'read'
        assert levels['analysis'] == levels['anuncios'] == 'none' and levels['crm'] == 'write'
        assert levels['mcp'] == 'write'
        assert {e.kind for e in db.exec(select(ConsentOutbox)).all()} == {'accepted', 'completed'}
        code = db.get(OAuthCode, tokens.digest(first))
        assert code and code.connection_id == record.connection_id
        tokens.revoke_connection_tokens(db, record.connection_id)
        db.commit()
    with Session(_engine) as db:
        record = db.get(ConsentDelivery, tokens.digest(request))
        assert record.state == 'terminal' and record.oauth_result_encrypted is None
        assert db.get(AgentConnection, record.connection_id).plane_token_encrypted == ''
        assert {'revoke_bff', 'revoke_plane'} <= {e.kind for e in db.exec(select(ConsentOutbox)).all()}
    assert post(client, request, form).status_code == 403


def test_lost_plane_response_reuses_the_accepted_connection(client, flow, monkeypatch):
    request, form, _, _, calls, issue = flow
    attempts = []
    async def unreliable(*args):
        attempts.append(args[1])
        if len(attempts) == 1:
            raise plane_credentials.CredentialUnavailable('synthetic lost response')
        return await issue(*args)
    monkeypatch.setattr(plane_credentials, 'issue', unreliable)
    assert post(client, request, form).status_code == 503
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, tokens.digest(request)).state == 'accepted'
        assert db.exec(select(OAuthCode)).all() == []
    assert post(client, request, form).status_code == 303
    assert len(attempts) == 2 and attempts[0] == attempts[1] == calls[0]
    with Session(_engine) as db:
        assert len([e for e in db.exec(select(ConsentOutbox)).all() if e.kind == 'accepted']) == 1


def test_cancellation_racing_plane_issue_never_completes_oauth(client, flow, monkeypatch):
    request, form, _, _, _, issue = flow
    async def cancelled(*args):
        result = await issue(*args)
        with Session(_engine) as db:
            consent_outbox.terminate(db, tokens.digest(request))
            db.commit()
        return result
    monkeypatch.setattr(plane_credentials, 'issue', cancelled)
    assert post(client, request, form).status_code == 503
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, tokens.digest(request)).state == 'terminal'
        assert db.exec(select(OAuthCode)).all() == []
        assert {'revoke_bff', 'revoke_plane'} <= {e.kind for e in db.exec(select(ConsentOutbox)).all()}


def test_person_mode_binds_the_current_plane_generation(client, flow, monkeypatch):
    from test_connect import portal_says
    request, form, person, plane, _, _ = flow
    monkeypatch.setattr(get_settings(), 'principal_mode', 'person')
    async def profile(value):
        assert value == person
        return SimpleNamespace(member_type='team', plane_user_id=plane, generation='generation-synthetic', agents_generation=AGENTS)
    portal_says(monkeypatch, profile)
    assert post(client, request, form).status_code == 303
    with Session(_engine) as db:
        record = db.get(ConsentDelivery, tokens.digest(request))
        connection = db.get(AgentConnection, record.connection_id)
        assert connection.person_id == person
        assert connection.plane_generation == 'generation-synthetic'
        assert connection.agents_generation == AGENTS


@pytest.mark.parametrize('ends', ['before the credential of Plane', 'while Plane answers'])
def test_with_plane_an_access_that_ends_half_way_leaves_nothing_valid(client, flow, monkeypatch, ends):
    from test_connect import portal_says
    request, form, _, plane, calls, issue = flow
    monkeypatch.setattr(get_settings(), 'principal_mode', 'person')
    now, asked = [AGENTS], []
    async def profile(_):
        asked.append(now[0])
        if ends.startswith('before') and len(asked) == 1:
            now[0] = str(uuid4())  # just after the consent has checked it
            return SimpleNamespace(member_type='team', plane_user_id=plane, generation='generation-synthetic', agents_generation=AGENTS)
        return SimpleNamespace(member_type='team', plane_user_id=plane, generation='generation-synthetic', agents_generation=now[0])
    async def ending(*args):
        now[0] = str(uuid4())
        return await issue(*args)
    portal_says(monkeypatch, profile)
    if ends.startswith('while'):
        monkeypatch.setattr(plane_credentials, 'issue', ending)
    answer = post(client, request, form)
    with Session(_engine) as db:
        kept = [connection.agents_generation for connection in db.exec(select(AgentConnection)).all()]
        codes = db.exec(select(OAuthCode)).all()
    if ends.startswith('before'):
        assert (answer.status_code, calls, kept, codes) == (503, [], [], [])
    else:
        # It is born with the one of before, which is not valid any more: its code gives no token.
        assert (answer.status_code, kept) == (303, [AGENTS]) and now[0] != AGENTS


def test_person_mode_rejects_mismatched_plane_profile(client, flow, monkeypatch):
    from test_connect import portal_says
    request, form, _, _, calls, _ = flow
    monkeypatch.setattr(get_settings(), 'principal_mode', 'person')
    async def profile(_):
        return SimpleNamespace(member_type='team', plane_user_id=str(uuid4()), generation='generation-synthetic', agents_generation=AGENTS)
    portal_says(monkeypatch, profile)
    assert post(client, request, form).status_code == 503
    assert calls == []
