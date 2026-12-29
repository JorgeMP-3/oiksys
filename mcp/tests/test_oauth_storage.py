"""An invented connector with very few places, using the real SQLite transactions."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from sqlmodel import Session, select

from plane_mcp import oauth, oauth_storage as storage
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConnectAssertion, ConnectConsent, OAuthClient, PendingAuthorization, RateBucket
from plane_mcp.pages import DOOR_FULL
from test_oauth import _authorize_params, _pkce, _register, cimd_document  # noqa: F401

BACK = 'https://program.invalid/back'
BODY = {'client_name': 'Reader', 'redirect_uris': [BACK]}


def start(client, program, **extra):
    return client.get('/oauth/authorize', params=_authorize_params(program, _pkce()[1], BACK, **extra),
                      follow_redirects=False)


def test_yesterdays_registration_survives_cleanup_and_another_registration(client, monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    program = _register(client, [BACK])
    with Session(_engine) as db:
        db.get(OAuthClient, program).created_at = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()
    storage.sweep()
    _register(client, [BACK])
    assert start(client, program).status_code == 302


def test_a_full_door_replaces_only_the_oldest_unprotected_program(client, monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    monkeypatch.setattr(storage, 'MAX_CLIENTS', 4)
    connected = _register(client, [BACK])
    with Session(_engine) as db:
        db.add(AgentConnection(user_id='person', client_id=connected, client_name='Reader'))
        db.commit()
    halfway, newer, oldest, recent = [_register(client, [BACK]) for _ in range(4)]
    assert start(client, halfway).status_code == 302
    with Session(_engine) as db:
        for program, hours in [(connected, 6), (halfway, 5), (newer, 2), (oldest, 3)]:
            db.get(OAuthClient, program).created_at = datetime.now(timezone.utc) - timedelta(hours=hours)
        db.commit()
        previous = db.get(OAuthClient, oldest)
    storage.sweep()
    with Session(_engine) as db:
        assert db.get(OAuthClient, oldest)  # No eviction until the next registration.
    incoming = _register(client, [BACK])
    with Session(_engine) as db:
        assert set(db.exec(select(OAuthClient.client_id))) == {connected, halfway, newer, recent, incoming}
    page = start(client, oldest)
    assert page.status_code == 400 and 'location' not in page.headers and oldest not in page.text
    assert 'quita la conexión con OikSys y vuelve a añadirla' in page.text
    # The identifier may also disappear between resolution and acquiring the writer lock.
    assert oauth._start('192.0.2.1', previous, 'not-used', '{}').body == page.content
    assert start(client, newer).status_code == 302
    assert client.post('/oauth/register', json=BODY).status_code == 503


def test_an_upgrade_keeps_the_newest_registrations_up_to_the_limit(client, monkeypatch):
    programs = [_register(client, [BACK]) for _ in range(4)]
    with Session(_engine) as db:
        for i, program in enumerate(programs):
            db.get(OAuthClient, program).created_at = datetime.now(timezone.utc) - timedelta(days=i + 1)
        db.commit()
    monkeypatch.setattr(storage, 'MAX_CLIENTS', 2)
    monkeypatch.setattr(storage, 'BATCH', 1)
    assert storage.sweep() and storage.sweep() and not storage.sweep()
    with Session(_engine) as db:
        assert set(db.exec(select(OAuthClient.client_id))) == set(programs[:2])


def test_used_and_abandoned_starts_expire_without_a_new_visitor(client, monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    monkeypatch.setattr(storage, 'BATCH', 2)
    program = _register(client, [BACK])
    assert start(client, program).status_code == 302
    past = int(time.time()) - 1
    with Session(_engine) as db:
        for i in range(5):  # an upgrade may have more rows than fit in one cleanup transaction
            db.add(PendingAuthorization(id=str(i), used=bool(i % 2), expires_at=past, request_data='{}'))
        db.add(ConnectConsent(request_id='0', user_id='person', csrf_hash='expired', expires_at=past))
        db.add(ConnectAssertion(jti='expired', expires_at=past))
        db.add(ConnectAssertion(jti='live', expires_at=past + 600))
        db.add(RateBucket(id='oauth-register-ip:old:0', expires_at=past))
        db.commit()
    assert storage.sweep() and storage.sweep() and not storage.sweep()
    with Session(_engine) as db:
        active, = db.exec(select(PendingAuthorization)).all()
        assert json.loads(active.request_data)['client_id'] == program
        assert db.get(ConnectConsent, '0') is None
        assert db.get(ConnectAssertion, 'expired') is None and db.get(ConnectAssertion, 'live')
        assert db.get(RateBucket, 'oauth-register-ip:old:0') is None


def test_the_last_place_is_shared_across_addresses_and_workers(client, monkeypatch):
    monkeypatch.setattr(storage, 'MAX_CLIENTS', 1)
    monkeypatch.setattr(storage, 'MAX_REQUESTS', 1)
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda i: oauth._register(BODY, f'192.0.2.{i}').status_code, range(4)))
        assert sorted(results) == [201, 503, 503, 503]
        with Session(_engine) as db:
            program, = db.exec(select(OAuthClient)).all()
        results = list(pool.map(lambda i: oauth._start(f'192.0.2.{i}', program, str(i), '{}'), range(4)))
        assert sorted(r.status_code if r else 302 for r in results) == [302, 503, 503, 503]
    with Session(_engine) as db:
        pending, = db.exec(select(PendingAuthorization)).all()
        pending.expires_at = int(time.time()) - 1
        db.commit()
    assert start(client, program.client_id).status_code == 302
    with Session(_engine) as db:
        row, = db.exec(select(PendingAuthorization)).all()
        assert row.expires_at > time.time()


def test_even_invalid_registrations_leave_only_a_bounded_number_of_counters(client, monkeypatch):
    monkeypatch.setattr(storage, 'MAX_ADDRESSES', 2)
    monkeypatch.setattr(get_settings(), 'limit_oauth_register_h', 2)
    for i in range(8):
        result = oauth._register({}, f'192.0.2.{i}')
        assert result.status_code == (400 if i < 2 else 503)
    assert oauth._register(BODY, '192.0.2.0').status_code == 201
    assert oauth._register(BODY, '192.0.2.0').status_code == 429
    with Session(_engine) as db:
        rows = db.exec(select(RateBucket)).all()
        assert len(rows) == 2
        rows[0].expires_at = 0
        db.commit()
    assert oauth._register(BODY, '192.0.2.8').status_code == 201


def test_a_document_and_a_registration_use_the_same_space(client, monkeypatch, cimd_document):
    monkeypatch.setattr(storage, 'MAX_CLIENTS', 1)
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    program = _register(client, [BACK])
    url = 'https://program.invalid/metadata'
    cimd_document[url] = {'client_id': url, **BODY}
    answer = start(client, url)
    assert answer.status_code == 503 and DOOR_FULL in answer.text
    with Session(_engine) as db:
        db.get(OAuthClient, program).created_at = datetime.now(timezone.utc) - timedelta(hours=2)
        db.commit()
    assert start(client, url).status_code == 302  # capacity is not remembered as a bad document
    assert client.post('/oauth/register', json=BODY).status_code == 503
    with Session(_engine) as db:
        db.get(OAuthClient, url).fetched_at = datetime.now(timezone.utc) - timedelta(days=2)
        db.commit()
    assert start(client, url).status_code == 302  # refreshing one does not require another place


@pytest.mark.parametrize('padding', ['🌳', '\x01'])
def test_byte_limits_apply_after_utf8_and_json_escaping(client, monkeypatch, padding):
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    long = BACK + padding * 2000
    assert client.post('/oauth/register', json={'redirect_uris': [long] * 10}).status_code == 400
    program = _register(client, [BACK])
    monkeypatch.setattr(storage, 'REQUEST_BYTES', 3000)
    assert start(client, program, state=padding * 2000).status_code == 400
    with Session(_engine) as db:
        assert len(db.exec(select(OAuthClient)).all()) == 1
        assert db.exec(select(PendingAuthorization)).all() == []
