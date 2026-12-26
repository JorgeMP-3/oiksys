"""Synthetic loss, retry, late recovery and revocation for Plane renewal."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlmodel import Session, select

from plane_mcp import consent_outbox, consent_proof, consent_renewal, plane_credentials
from plane_mcp.config import encrypt, decrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConsentCredential, ConsentDelivery, ConsentOutbox


@pytest.fixture
def renewal(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'connect_outbox_enabled', True)
    monkeypatch.setattr(settings, 'connect_workspace', 'synthetic')
    monkeypatch.setattr(settings, 'oiksys_bff_url', 'http://bff.invalid')
    monkeypatch.setattr(settings, 'oiksys_bff_token', 'synthetic')
    conn, person, plane, token = (str(uuid4()) for _ in range(4))
    request_hash = 'a' * 64
    with Session(_engine) as session:
        session.add(AgentConnection(id=conn, user_id=plane, client_id='agent', client_name='Synthetic',
                                    plane_token_encrypted=encrypt('old-synthetic'), plane_token_id=token))
        session.add(ConsentDelivery(request_hash=request_hash, request_encrypted=encrypt('a' * 43), user_id=person,
            connection_id=conn, accepted_at=100, deadline=1000, consent_version='1',
            consent_hash='b' * 64, areas='{}', state='completed', completed_at=200))
        session.add(ConsentCredential(connection_id=conn, expires_at=1000))
        session.commit()
    async def proof(_http, **kwargs):
        assert kwargs['connection_id'] == conn and kwargs['person_id'] == person
        return 'synthetic.proof.value', plane
    monkeypatch.setattr(consent_proof, 'acquire', proof)
    return conn, token, request_hash


def result(conn, token):
    return SimpleNamespace(connection_id=conn, token_id=token, token='new-synthetic',
                           expired_at=datetime.fromtimestamp(5000, timezone.utc))


def test_person_call_stops_before_plane_when_renewal_is_unavailable(renewal, monkeypatch):
    from plane_mcp import plane
    conn, _, _ = renewal
    calls = []
    async def unavailable(connection_id):
        calls.append(connection_id)
        raise consent_renewal.RenewalUnavailable()
    monkeypatch.setattr(consent_renewal, 'ensure', unavailable)
    async def scenario():
        with pytest.raises(plane.PlaneError) as error:
            await plane.call_api(SimpleNamespace(connection_id=conn), 'GET', '/api/v1/synthetic/')
        assert error.value.status_code == 503
    asyncio.run(scenario())
    assert calls == [conn]


def test_lost_renewal_response_reuses_durable_operation(renewal, monkeypatch):
    conn, old, _ = renewal
    replacement = str(uuid4())
    attempts = []
    async def issue(_workspace, connection, _person, _proof, *, renewal_id, expected_token_id):
        attempts.append((renewal_id, expected_token_id))
        if len(attempts) == 1:
            raise plane_credentials.CredentialUnavailable('synthetic loss')
        return result(connection, replacement)
    monkeypatch.setattr(plane_credentials, 'issue', issue)
    async def scenario():
        with pytest.raises(consent_renewal.RenewalUnavailable):
            await consent_renewal.ensure(conn, clock=lambda: 1100)
        with Session(_engine) as db:
            pending = db.get(ConsentCredential, conn)
            assert pending.renewal_id == attempts[0][0] and pending.expected_token_id == old
        await consent_renewal.ensure(conn, clock=lambda: 1101)
    asyncio.run(scenario())
    assert attempts[0] == attempts[1] and attempts[0][1] == old
    with Session(_engine) as db:
        state, connection = db.get(ConsentCredential, conn), db.get(AgentConnection, conn)
        assert state.renewal_id is None and state.expires_at == 5000
        assert connection.plane_token_id == replacement and decrypt(connection.plane_token_encrypted) == 'new-synthetic'


def test_late_expiry_recovers_only_after_known_status(renewal, monkeypatch):
    conn, _, _ = renewal
    current, replacement = str(uuid4()), str(uuid4())
    attempts, statuses = [], []
    async def issue(_workspace, connection, _person, _proof, *, renewal_id, expected_token_id):
        attempts.append((renewal_id, expected_token_id))
        if len(attempts) == 1:
            raise plane_credentials.CredentialUnavailable('terminal', code='operation_terminal')
        return result(connection, replacement)
    async def status(_workspace, _connection, _proof, *, renewal_id=None):
        statuses.append(renewal_id)
        return {'status': 'expired', 'token_id': current}
    monkeypatch.setattr(plane_credentials, 'issue', issue)
    monkeypatch.setattr(plane_credentials, 'status', status)
    async def scenario():
        with pytest.raises(consent_renewal.RenewalUnavailable):
            await consent_renewal.ensure(conn, clock=lambda: 1100)
        with Session(_engine) as db:
            pending = db.get(ConsentCredential, conn)
            assert pending.renewal_id != attempts[0][0] and pending.expected_token_id == current
        await consent_renewal.ensure(conn, clock=lambda: 1101)
    asyncio.run(scenario())
    assert len(statuses) == 2 and attempts[1][1] == current
    with Session(_engine) as db:
        assert db.get(AgentConnection, conn).plane_token_id == replacement


def test_revocation_wins_a_late_renewal_response(renewal, monkeypatch):
    conn, old, request_hash = renewal
    async def issue(_workspace, connection, _person, _proof, **_):
        with Session(_engine) as db:
            consent_outbox.terminate(db, request_hash)
            db.commit()
        return result(connection, str(uuid4()))
    monkeypatch.setattr(plane_credentials, 'issue', issue)
    async def scenario():
        with pytest.raises(consent_renewal.RenewalUnavailable):
            await consent_renewal.ensure(conn, clock=lambda: 1100)
    asyncio.run(scenario())
    with Session(_engine) as db:
        connection = db.get(AgentConnection, conn)
        assert connection.revoked_at is not None and connection.plane_token_id == old
        assert connection.plane_token_encrypted == ''
        assert {'revoke_bff', 'revoke_plane'} <= {event.kind for event in db.exec(select(ConsentOutbox)).all()}
