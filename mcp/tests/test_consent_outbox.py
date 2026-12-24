"""Synthetic consent outbox transaction and retry cases."""
import asyncio
import json
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlmodel import Session, select

from plane_mcp import consent_outbox as outbox, tokens
from plane_mcp.db import _engine
from plane_mcp.models import ConsentDelivery, ConsentOutbox, ConnectConsent, PendingAuthorization


def setup_request():
    request = 'a' * 43
    csrf = 'synthetic-csrf'
    with Session(_engine) as session:
        session.add(PendingAuthorization(id=tokens.digest(request), request_data='{}', expires_at=2000))
        session.add(ConnectConsent(request_id=tokens.digest(request), user_id=str(uuid4()),
                                   csrf_hash=tokens.digest(csrf), expires_at=2000))
        session.commit()
    areas = {name: {'level': 'write', 'allow_delete': True} for name in outbox.AREAS}
    return request, csrf, areas


def test_acceptance_is_atomic_and_duplicate_or_expired_requests_fail():
    request, csrf, areas = setup_request()
    with Session(_engine) as session:
        record = outbox.accept(session, request, csrf, areas, 'v1', 1000)
        request_hash = record.request_hash
        session.rollback()
    with Session(_engine) as session:
        assert session.get(ConsentDelivery, request_hash) is None
        assert session.exec(select(ConsentOutbox)).all() == []
        record = outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
        session.refresh(record)
        connection_id, consent_hash = record.connection_id, record.consent_hash
    with Session(_engine) as session:
        replay = outbox.accept(session, request, csrf, areas, 'v1', 1001)
        assert replay.connection_id == connection_id
        assert len(session.exec(select(ConsentOutbox)).all()) == 1
    changed = {**areas, 'crm': {'level': 'none', 'allow_delete': False}}
    with Session(_engine) as session:
        with pytest.raises(outbox.Conflict):
            outbox.accept(session, request, csrf, changed, 'v1', 1001)
    with Session(_engine) as session:
        with pytest.raises(outbox.Conflict):
            outbox.accept(session, request, csrf, areas, 'v1', 2000)
    assert len(consent_hash) == 64


def test_completion_requires_ack_and_rolls_back_with_oauth():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
    with Session(_engine) as session:
        with pytest.raises(outbox.Conflict):
            outbox.complete(session, request_hash, 1100, lambda *_: None)
    with Session(_engine) as session:
        event = session.exec(select(ConsentOutbox)).one()
        event.acknowledged = True
        session.add(event)
        session.commit()
    with Session(_engine) as session:
        def failed(*_):
            raise RuntimeError('synthetic OAuth storage failure')
        with pytest.raises(RuntimeError):
            outbox.complete(session, request_hash, 1200, failed)
        session.rollback()
    with Session(_engine) as session:
        assert session.get(ConsentDelivery, request_hash).state == 'accepted'
        outbox.complete(session, request_hash, 1201, lambda *_: None)
        session.commit()
    with Session(_engine) as session:
        assert session.get(ConsentDelivery, request_hash).state == 'completed'
        assert {e.kind for e in session.exec(select(ConsentOutbox)).all()} == {'accepted', 'completed'}
        assert session.get(PendingAuthorization, request_hash).used


def completed_request():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
        accepted = session.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'accepted')).one()
        accepted.acknowledged = True
        accepted_id = accepted.receipt_id
        session.add(accepted)
        session.commit()
        outbox.complete(session, request_hash, 1200, lambda *_: None)
        session.commit()
        completed_id = session.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'completed')).one().receipt_id
    return request_hash, accepted_id, completed_id


def test_termination_supersedes_pending_completion_and_drains_revocations():
    request_hash, accepted_id, completed_id = completed_request()
    with Session(_engine) as session:
        outbox.terminate(session, request_hash)
        session.rollback()
    with Session(_engine) as session:
        assert session.get(ConsentOutbox, completed_id) is not None
        outbox.terminate(session, request_hash)
        session.commit()
        assert session.get(ConsentOutbox, completed_id) is None

    async def revoke(_connection): return True
    def respond(req):
        return httpx.Response(200, json={'status': 'acknowledged' if req.url.path.endswith('/revocation-ack') else 'terminal'})
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url='http://bff.invalid') as http:
            for _ in range(3):
                await outbox.retry_pending(lambda: Session(_engine), http, None, 'test', 1300, revoke, clock=lambda: 1300)
    asyncio.run(run())
    with Session(_engine) as session:
        events = session.exec(select(ConsentOutbox)).all()
        assert not [event for event in events if not event.acknowledged]
        assert {event.kind for event in events} == {'accepted', 'revoke_bff', 'revoke_plane', 'plane_ack_bff'}
        assert session.get(ConsentOutbox, accepted_id).acknowledged


def test_inflight_completion_is_not_acknowledged_after_termination():
    request_hash, _, completed_id = completed_request()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    def respond(_req):
        with Session(_engine) as session:
            outbox.terminate(session, request_hash)
            session.commit()
        return httpx.Response(200, json={'status': 'completed'})
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url='http://bff.invalid') as http:
            assert not await outbox.deliver(lambda: Session(_engine), completed_id, http, key, 'test', 1300)
    asyncio.run(run())
    with Session(_engine) as session:
        assert session.get(ConsentOutbox, completed_id) is None
        assert session.get(ConsentDelivery, request_hash).state == 'terminal'


def termination_before_orm_ack_commit(request_hash):
    class RacingSession(Session):
        def commit(self):
            if any(isinstance(obj, ConsentOutbox) and obj.acknowledged for obj in self.dirty):
                with Session(_engine) as other:
                    outbox.terminate(other, request_hash)
                    other.commit()
            return super().commit()
    return lambda: RacingSession(_engine)


def test_completion_ack_serializes_with_termination_at_commit():
    request_hash, _, completed_id = completed_request()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    async def run():
        transport = httpx.MockTransport(lambda _req: httpx.Response(200, json={'status': 'completed'}))
        async with httpx.AsyncClient(transport=transport, base_url='http://bff.invalid') as http:
            return await outbox.deliver(termination_before_orm_ack_commit(request_hash), completed_id, http, key, 'test', 1300)
    assert asyncio.run(run())
    with Session(_engine) as session:
        assert session.get(ConsentOutbox, completed_id).acknowledged


def test_reconcile_acceptance_ack_serializes_with_termination_at_commit():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
        receipt_id = session.exec(select(ConsentOutbox)).one().receipt_id
    async def run():
        transport = httpx.MockTransport(lambda _req: httpx.Response(200, json={'status': 'accepted'}))
        async with httpx.AsyncClient(transport=transport, base_url='http://bff.invalid') as http:
            return await outbox.reconcile_acceptance(termination_before_orm_ack_commit(request_hash), receipt_id, http)
    assert asyncio.run(run())
    with Session(_engine) as session:
        assert session.get(ConsentOutbox, receipt_id).acknowledged


def test_termination_keeps_acknowledged_acceptance():
    request_hash, accepted_id, _ = completed_request()
    with Session(_engine) as session:
        outbox.terminate(session, request_hash)
        session.commit()
    with Session(_engine) as session:
        assert session.get(ConsentOutbox, accepted_id).acknowledged


def test_lost_ack_reuses_semantic_receipt_and_terminal_blocks_delivery():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    seen = []
    def respond(req):
        claims = jwt.decode(json.loads(req.content)['receipt'], key.public_key(), algorithms=['RS256'],
                            audience='oiksys-bff-mcp-consent', options={'verify_exp': False})
        seen.append(claims)
        if len(seen) == 1:
            raise httpx.ReadTimeout('synthetic lost response', request=req)
        return httpx.Response(200, json={'status': 'accepted'})
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
        receipt_id = session.exec(select(ConsentOutbox)).one().receipt_id
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url='http://bff.invalid') as http:
            assert not await outbox.deliver(lambda: Session(_engine), receipt_id, http, key, 'test', 1010)
            assert await outbox.deliver(lambda: Session(_engine), receipt_id, http, key, 'test', 1400)
            with Session(_engine) as session:
                outbox.terminate(session, request_hash)
                session.commit()
            assert not await outbox.deliver(lambda: Session(_engine), receipt_id, http, key, 'test', 1401)
    asyncio.run(run())
    assert {k: v for k, v in seen[0].items() if k not in ('iat', 'exp')} == {k: v for k, v in seen[1].items() if k not in ('iat', 'exp')}
    with Session(_engine) as session:
        assert session.get(ConsentDelivery, request_hash).state == 'terminal'
        assert {e.kind for e in session.exec(select(ConsentOutbox)).all()} == {'accepted', 'revoke_bff', 'revoke_plane'}


def test_deadline_revokes_only_uncompleted_acceptance():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
    with Session(_engine) as session:
        assert outbox.expire_pending(session, 1999) == 0
        assert outbox.expire_pending(session, 2000) == 1
        session.commit()
    with Session(_engine) as session:
        assert session.get(ConsentDelivery, request_hash).state == 'terminal'
        assert {e.kind for e in session.exec(select(ConsentOutbox)).all()} == {'revoke_bff', 'revoke_plane'}
        assert outbox.expire_pending(session, 3000) == 0


def test_plane_ack_is_persisted_only_after_confirmed_revocation():
    import hashlib
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        outbox.accept(session, request, csrf, areas, 'v1', 1000)
        session.commit()
        outbox.terminate(session, request_hash)
        session.commit()
        event = session.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'revoke_plane')).one()
        receipt_id = event.receipt_id
    async def no_ack(_):
        return False
    async def ack(_):
        return True
    async def run():
        factory = lambda: Session(_engine)
        assert not await outbox.deliver_revocation_plane(factory, receipt_id, no_ack, lambda: 1500)
        assert await outbox.deliver_revocation_plane(factory, receipt_id, ack, lambda: 1600)
        assert not await outbox.deliver_revocation_plane(factory, receipt_id, ack, lambda: 1700)
    asyncio.run(run())
    with Session(_engine) as session:
        event = session.get(ConsentOutbox, receipt_id)
        assert event.acknowledged and event.plane_ack_at == 1600
        assert event.ack_summary == hashlib.sha256(b'{"schema":"oiksys-plane-mcp-credential.v1","status":"revoked"}').hexdigest()


def test_plane_ack_outbox_retries_the_same_event_after_lost_bff_response():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    seen = []
    with Session(_engine) as session:
        record = outbox.accept(session, request, csrf, areas, 'v1', 1000)
        connection_id = record.connection_id
        session.commit()
        outbox.terminate(session, request_hash)
        session.commit()
        plane_event_id = session.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'revoke_plane')).one().receipt_id
    async def revoke(conn):
        assert conn == connection_id
        return True
    def respond(req):
        assert req.url.path == '/internal/mcp-connect/v1/revocation-ack'
        seen.append(json.loads(req.content))
        if len(seen) == 1:
            raise httpx.ReadTimeout('lost acknowledgement', request=req)
        return httpx.Response(200, json={'status': 'acknowledged'})
    async def run():
        factory = lambda: Session(_engine)
        assert await outbox.deliver_revocation_plane(factory, plane_event_id, revoke, lambda: 1500)
        with Session(_engine) as session:
            event = session.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'plane_ack_bff')).one()
            event_id = event.receipt_id
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url='http://bff.invalid') as http:
            assert not await outbox.deliver(factory, event_id, http, None, None, 1600)
            assert await outbox.deliver(factory, event_id, http, None, None, 1700)
        assert seen[0] == seen[1]
        assert seen[0]['revocation_id'] == plane_event_id
        assert seen[0]['plane_ack_at'] == 1500
    asyncio.run(run())


def test_terminal_data_is_scrubbed_only_after_both_revocations_and_retention():
    request, csrf, areas = setup_request()
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        record = outbox.accept(session, request, csrf, areas, 'v1', 1000)
        connection_id = record.connection_id
        session.commit()
        outbox.terminate(session, request_hash)
        session.commit()
        events = {event.kind: event.receipt_id for event in session.exec(select(ConsentOutbox)).all()}
    async def revoke(_connection): return True
    def respond(req):
        return httpx.Response(200, json={'status': 'acknowledged' if req.url.path.endswith('revocation-ack') else 'terminal'})
    async def run():
        factory = lambda: Session(_engine)
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url='http://bff.invalid') as http:
            assert await outbox.deliver(factory, events['revoke_bff'], http, None, None, 1200)
            assert await outbox.deliver_revocation_plane(factory, events['revoke_plane'], revoke, lambda: 1300)
            with Session(_engine) as db:
                ack = db.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'plane_ack_bff')).one()
                ack_id = ack.receipt_id
            assert await outbox.deliver(factory, ack_id, http, None, None, 1400)
    asyncio.run(run())
    with Session(_engine) as db:
        record = db.get(ConsentDelivery, request_hash)
        assert record.request_encrypted is None and record.user_id is not None
        assert record.revocations_done_at == 1400
        assert outbox.scrub_terminal(db, 1400 + 30 * 86400 - 1) == 0
        assert outbox.scrub_terminal(db, 1400 + 30 * 86400) == 1
        db.commit()
    with Session(_engine) as db:
        record = db.get(ConsentDelivery, request_hash)
        assert record.user_id is None and record.areas is None and record.connection_id == connection_id
        assert {event.receipt_id for event in db.exec(select(ConsentOutbox)).all()} >= set(events.values())
