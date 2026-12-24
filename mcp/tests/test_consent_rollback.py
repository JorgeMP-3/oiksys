"""The CLI uses the product outbox and emits counts only."""
import asyncio
import sqlite3
import time
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import consent_outbox, consent_rollback, plane_credentials, tokens
from plane_mcp.db import _engine
from plane_mcp.models import ConsentDelivery, ConsentOutbox, ConnectConsent, PendingAuthorization, PendingConsentCancellation


def seed(completed):
    request = str(uuid4()); csrf = 'synthetic'; now = int(time.time())
    with Session(_engine) as db:
        db.add(PendingAuthorization(id=tokens.digest(request), request_data='{}', expires_at=now + 100))
        db.add(ConnectConsent(request_id=tokens.digest(request), user_id=str(uuid4()), csrf_hash=tokens.digest(csrf), expires_at=now + 100))
        db.commit()
        areas = {name: {'level': 'read', 'allow_delete': False} for name in consent_outbox.AREAS}
        record = consent_outbox.accept(db, request, csrf, areas, 'v1', now); db.commit()
        request_hash = record.request_hash
        if completed:
            event = db.exec(select(ConsentOutbox).where(ConsentOutbox.kind == 'accepted', ConsentOutbox.request_hash == request_hash)).one()
            event.acknowledged = True; db.add(event); db.commit()
            consent_outbox.complete(db, request_hash, now, lambda *_: None); db.commit()
        else:
            record = db.get(ConsentDelivery, request_hash); record.deadline = now - 1; db.add(record); db.commit()
    return request_hash


def configure(monkeypatch):
    settings = SimpleNamespace(principal_mode='person', connect_enabled=True, connect_outbox_enabled=True,
        consent_areas_v2_enabled=True, plane_credential_client_enabled=True, connect_workspace='synthetic',
        connect_receipt_signing_key_file='missing', oiksys_bff_token='synthetic-secret',
        oiksys_bff_url='http://bff.invalid', connect_receipt_kid='test')
    monkeypatch.setattr(consent_rollback, 'get_settings', lambda: settings)
    monkeypatch.setattr(consent_worker := consent_rollback.consent_worker, '_signing_key', lambda _path: None)
    original = httpx.AsyncClient
    def client(*_args, **_kwargs):
        def response(req):
            if req.url.path.endswith('/request-cancel'):
                raise httpx.ReadTimeout('synthetic unavailable', request=req)
            return httpx.Response(200, json={'status': 'acknowledged' if req.url.path.endswith('/revocation-ack') else 'terminal'})
        return original(base_url='http://bff.invalid', transport=httpx.MockTransport(response))
    monkeypatch.setattr(consent_rollback.httpx, 'AsyncClient', client)
    return settings


def test_plane_unavailable_keeps_revocations_then_drains(monkeypatch, capsys):
    configure(monkeypatch)
    completed, expired = seed(True), seed(False)
    async def unavailable(*_args, **_kwargs): raise plane_credentials.CredentialUnavailable('synthetic')
    monkeypatch.setattr(plane_credentials, 'revoke', unavailable)
    assert consent_rollback.main([]) == 75
    output = capsys.readouterr().out
    assert 'revoke_plane=2' in output and 'accepted=0' in output and 'completed=0' in output
    assert completed not in output and expired not in output and 'synthetic-secret' not in output
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, completed).state == 'terminal'
        assert db.get(ConsentDelivery, expired).state == 'terminal'
    async def available(*_args, **_kwargs): return None
    monkeypatch.setattr(plane_credentials, 'revoke', available)
    assert consent_rollback.main([]) == 0
    assert 'revoke_plane=0' in capsys.readouterr().out


def test_unexpired_acceptance_is_terminated_and_revocation_trio_drained(monkeypatch, capsys):
    configure(monkeypatch)
    request_hash = seed(False)
    with Session(_engine) as db:
        delivery = db.get(ConsentDelivery, request_hash)
        delivery.deadline = int(time.time()) + 900
        db.add(delivery); db.commit()
    async def available(*_args, **_kwargs): return None
    monkeypatch.setattr(plane_credentials, 'revoke', available)
    assert consent_rollback.main([]) == 0
    output = capsys.readouterr().out
    assert 'accepted=0' in output and 'terminated=1' in output and 'timed_out=0' in output
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, request_hash).state == 'terminal'
        events = db.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
            ConsentOutbox.kind.in_(('revoke_bff', 'revoke_plane', 'plane_ack_bff')))).all()
        assert {event.kind for event in events if event.acknowledged} == {'revoke_bff', 'revoke_plane', 'plane_ack_bff'}


def test_sqlite_writer_lock_obeys_whole_command_budget(monkeypatch, capsys):
    configure(monkeypatch)
    seed(True)
    with sqlite3.connect(_engine.url.database) as writer:
        writer.execute('BEGIN IMMEDIATE')
        start = time.monotonic()
        assert consent_rollback.main(['--timeout', '1']) == 75
        assert time.monotonic() - start < 1.8
        assert 'timed_out=1' in capsys.readouterr().out
        writer.rollback()


def test_blocking_key_loader_cannot_report_drained_after_deadline(monkeypatch, capsys):
    configure(monkeypatch)
    def slow_key(_path):
        time.sleep(1.2)
        return None
    monkeypatch.setattr(consent_rollback.consent_worker, '_signing_key', slow_key)
    assert consent_rollback.main(['--timeout', '1']) == 75
    assert 'timed_out=1' in capsys.readouterr().out


def test_final_counts_past_deadline_cannot_report_drained(monkeypatch, capsys):
    configure(monkeypatch)
    original_counts = consent_rollback.counts
    def slow_counts(now):
        result = original_counts(now)
        time.sleep(1.2)
        return result
    monkeypatch.setattr(consent_rollback, 'counts', slow_counts)
    assert consent_rollback.main(['--timeout', '1']) == 75
    assert 'timed_out=1' in capsys.readouterr().out


def test_quiescence_waits_for_latest_handoff_and_clock_skew(monkeypatch, capsys):
    configure(monkeypatch)
    now = int(time.time())
    with Session(_engine) as db:
        db.add(PendingAuthorization(id=tokens.digest('handoff-one'), request_data='{}', expires_at=now + 5))
        db.add(PendingAuthorization(id=tokens.digest('handoff-two'), request_data='{}', expires_at=now + 10))
        db.commit()
    clock = SimpleNamespace(wall=float(now), mono=0, waits=[])
    def sleep(seconds):
        clock.waits.append(seconds); clock.wall += seconds; clock.mono += seconds
    monkeypatch.setattr(consent_rollback, 'time', SimpleNamespace(
        time=lambda: clock.wall, monotonic=lambda: clock.mono, sleep=sleep))
    assert consent_rollback.main(['--quiesce']) == 0
    assert clock.waits == [40]
    assert capsys.readouterr().out.strip() == 'handoffs=0 timed_out=0'


def test_quiescence_no_handoffs_needs_no_wait(monkeypatch, capsys):
    configure(monkeypatch)
    monkeypatch.setattr(consent_rollback.time, 'sleep', lambda _seconds: pytest.fail('unexpected wait'))
    assert consent_rollback.main(['--quiesce']) == 0
    assert capsys.readouterr().out.strip() == 'handoffs=0 timed_out=0'


def test_quiescence_refuses_deadline_beyond_oauth_ttl(monkeypatch, capsys):
    configure(monkeypatch)
    with Session(_engine) as db:
        db.add(PendingAuthorization(id=tokens.digest('unexpected-handoff'), request_data='{}',
                                    expires_at=int(time.time()) + 1000))
        db.commit()
    monkeypatch.setattr(consent_rollback.time, 'sleep', lambda _seconds: pytest.fail('unexpected wait'))
    assert consent_rollback.main(['--quiesce']) == 75
    assert capsys.readouterr().out.strip() == 'handoffs=1 timed_out=1'


def test_request_cancel_without_plane_obligation_does_not_hold_gate(monkeypatch, capsys):
    configure(monkeypatch)
    request = str(uuid4()); now = int(time.time())
    with Session(_engine) as db:
        consent_outbox.prepare_cancellation(db, request, str(uuid4()), now + 900)
        consent_outbox.cancel_before_accept(db, tokens.digest(request))
        db.commit()
    assert consent_rollback.main([]) == 0
    assert 'request_cancel=1' in capsys.readouterr().out


def test_retry_timeout_and_wrong_mode_never_report_drained(monkeypatch, capsys):
    settings = configure(monkeypatch)
    async def stalled(_settings): await asyncio.sleep(10)
    monkeypatch.setattr(consent_rollback, 'retry', stalled)
    assert consent_rollback.main(['--timeout', '1']) == 75
    assert 'timed_out=1' in capsys.readouterr().out
    settings.principal_mode = 'plane'
    assert consent_rollback.main([]) == 1
    assert capsys.readouterr().out.strip() == 'drain_error=1'
