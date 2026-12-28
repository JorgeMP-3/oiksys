"""Durable consent outbox primitives for the proposed MCP connect contract.

Callers own the transaction: acceptance, completion and terminal events must be
committed with the corresponding OAuth changes. The consent path and worker remain behind the default-off outbox flag.
"""
from datetime import datetime, timezone
import hashlib
import json
import re
import secrets
import time

import httpx
from uuid import uuid4

import jwt
from sqlalchemy import delete, update
from sqlmodel import select

from plane_mcp import tokens
from plane_mcp.config import decrypt, encrypt
from plane_mcp.installation import MCP_ORIGIN
from plane_mcp.models import AgentConnection, ConsentDelivery, ConsentOutbox, ConsentCredential, ConnectConsent, OAuthCode, OAuthToken, PendingAuthorization, PendingConsentCancellation

AREAS = ('plane', 'anuncios', 'crm', 'tableros', 'mcp')
VERSION = re.compile(r'^[A-Za-z0-9._-]{1,64}$')


class Conflict(Exception):
    pass


def _unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate response field')
        result[key] = value
    return result


def _response_json(response):
    return response.json(object_pairs_hook=_unique_pairs)


def canonical_areas(areas, version):
    if not isinstance(version, str) or not VERSION.fullmatch(version) or not isinstance(areas, dict) or set(areas) != set(AREAS):
        raise ValueError('invalid consent')
    for value in areas.values():
        if (not isinstance(value, dict) or set(value) != {'level', 'allow_delete'}
                or value['level'] not in ('none', 'read', 'write')
                or type(value['allow_delete']) is not bool
                or (value['level'] != 'write' and value['allow_delete'])):
            raise ValueError('invalid consent')
    return json.dumps({'areas': areas, 'consent_version': version}, sort_keys=True, separators=(',', ':'), ensure_ascii=True)


def _lock_pending(session, request_hash, now):
    # A no-op UPDATE takes SQLite's write lock before the read and serializes
    # competing decisions. Callers must use the same transaction for OAuth.
    result = session.exec(update(PendingAuthorization).where(
        PendingAuthorization.id == request_hash,
        PendingAuthorization.used.is_(False), PendingAuthorization.expires_at > now,
    ).values(used=False))
    if result.rowcount != 1:
        raise Conflict('request unavailable')


def accept(session, request, csrf, areas, version, now):
    canonical = canonical_areas(areas, version)
    request_hash = tokens.digest(request)
    _lock_pending(session, request_hash, now)
    pending = session.get(PendingAuthorization, request_hash)
    consent = session.get(ConnectConsent, request_hash)
    if (consent is None or consent.expires_at <= now
            or not secrets.compare_digest(consent.csrf_hash, tokens.digest(csrf))):
        raise Conflict('decision unavailable')
    existing = session.get(ConsentDelivery, request_hash)
    if existing:
        # A lost browser or BFF response can only resume the exact immutable
        # decision; the same connection and receipt stay in use.
        if (existing.state != 'accepted' or existing.user_id != consent.user_id
                or existing.areas != canonical or existing.consent_version != version):
            raise Conflict('decision unavailable')
        return existing
    record = ConsentDelivery(request_hash=request_hash, request_encrypted=encrypt(request), user_id=consent.user_id,
        connection_id=str(uuid4()), accepted_at=now, deadline=pending.expires_at,
        consent_version=version, consent_hash=hashlib.sha256(canonical.encode('utf-8')).hexdigest(),
        areas=canonical)
    session.add(record)
    session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash, kind='accepted'))
    pending_cancel = session.get(PendingConsentCancellation, request_hash)
    if pending_cancel:
        session.delete(pending_cancel)
    return record


def prepare_cancellation(session, request, person, deadline):
    request_hash = tokens.digest(request)
    session.add(PendingConsentCancellation(request_hash=request_hash, request_encrypted=encrypt(request),
        user_id=person, deadline=deadline))


def cancel_before_accept(session, request_hash):
    pending = session.get(PendingConsentCancellation, request_hash)
    if not pending:
        return False
    if pending.state == 'pending':
        pending.state = 'cancelling'
        session.add(pending)
        session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash, kind='request_cancel'))
    return True


async def deliver_request_cancel(session_factory, receipt_id, http):
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        if not event or event.kind != 'request_cancel' or event.acknowledged:
            return False
        record = session.get(PendingConsentCancellation, event.request_hash)
        if not record or record.state != 'cancelling' or not record.request_encrypted:
            return False
        request_hash, request = record.request_hash, decrypt(record.request_encrypted)
    try:
        response = await http.post('/internal/mcp-connect/v1/request-cancel', json={'request': request})
        result = _response_json(response)
        if response.status_code == 409 and result == {'error': 'binding_present'}:
            with session_factory() as session:
                pending = session.get(PendingConsentCancellation, request_hash)
                record = session.get(ConsentDelivery, request_hash)
                event = session.get(ConsentOutbox, receipt_id)
                if pending and pending.state == 'cancelling' and record and event:
                    # An acceptance won. Reconcile through its stored connection;
                    # a missing local record remains unresolved, never guessed.
                    terminate(session, request_hash)
                    session.delete(pending); session.delete(event); session.commit()
            return False
        if response.status_code != 200 or result not in ({'status': 'no_binding'}, {'status': 'revoked'}):
            return False
    except (ValueError, OSError, httpx.RequestError):
        return False
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        record = session.get(PendingConsentCancellation, request_hash)
        if not event or not record or record.state != 'cancelling':
            return False
        event.acknowledged = True
        record.state, record.final_result = 'terminal', result['status']
        record.request_encrypted, record.user_id = None, None
        session.add(event); session.add(record); session.commit()
    return True


def complete(session, request_hash, now, commit_authorization):
    _lock_pending(session, request_hash, now)
    record = session.get(ConsentDelivery, request_hash)
    accepted = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
        ConsentOutbox.kind == 'accepted')).first()
    if not record or record.state != 'accepted' or not accepted or not accepted.acknowledged or now >= record.deadline:
        raise Conflict('authorization unavailable')
    # The caller saves the encrypted Plane credential and one-time OAuth result
    # using this very session; any error rolls all writes back together.
    commit_authorization(session, record)
    pending = session.get(PendingAuthorization, request_hash)
    pending.used = True
    record.state = 'completed'
    record.completed_at = now
    session.add(record)
    session.add(pending)
    session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash, kind='completed'))


def terminate(session, request_hash):
    # This write lock also serializes completion and delayed acceptance.
    result = session.exec(update(ConsentDelivery).where(ConsentDelivery.request_hash == request_hash).values(state='terminal', oauth_result_encrypted=None))
    if result.rowcount != 1:
        raise Conflict('connection unavailable')
    record = session.get(ConsentDelivery, request_hash)
    pending = session.get(PendingAuthorization, request_hash)
    if pending:
        pending.used = True
        session.add(pending)
    # Once terminal, no bearer or encrypted native credential remains usable;
    # Plane is revoked by connection ID, so its plaintext is not needed to retry.
    session.exec(update(OAuthToken).where(OAuthToken.connection_id == record.connection_id).values(revoked=True))
    session.exec(update(AgentConnection).where(AgentConnection.id == record.connection_id).values(plane_token_encrypted=''))
    session.exec(update(AgentConnection).where(AgentConnection.id == record.connection_id,
        AgentConnection.revoked_at.is_(None)).values(revoked_at=datetime.now(timezone.utc), ended_by='access'))
    # Terminal state supersedes receipts that have not been acknowledged.
    session.exec(delete(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
        ConsentOutbox.kind.in_(('accepted', 'completed')), ConsentOutbox.acknowledged.is_(False)))
    existing = set(session.exec(select(ConsentOutbox.kind).where(ConsentOutbox.request_hash == request_hash)).all())
    for kind in ('revoke_bff', 'revoke_plane'):
        if kind not in existing:
            session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash, kind=kind))


def signed_receipt(record, event, key, kid, now):
    if event.request_hash != record.request_hash or event.kind not in ('accepted', 'completed'):
        raise ValueError('invalid event')
    claims = {'iss': MCP_ORIGIN, 'aud': 'oiksys-bff-mcp-consent',
        'receipt_id': event.receipt_id, 'request': decrypt(record.request_encrypted),
        'connection_id': record.connection_id, 'decision': event.kind,
        'accepted_at': record.accepted_at, 'iat': now, 'exp': now + 300}
    if event.kind == 'accepted':
        claims.update(consent_version=record.consent_version, consent_hash=record.consent_hash)
    else:
        if record.completed_at is None:
            raise ValueError('completion unavailable')
        claims['completed_at'] = record.completed_at
    return jwt.encode(claims, key, algorithm='RS256', headers={'typ': 'oiksys.mcp-consent-receipt.v1+jwt', 'kid': kid})


def _ack_nonterminal(session, request_hash, receipt_id):
    # Claim SQLite's writer before ACK so termination cannot delete the row
    # between the state check and the update.
    claimed = session.exec(update(ConsentDelivery).where(
        ConsentDelivery.request_hash == request_hash,
        ConsentDelivery.state != 'terminal',
    ).values(state=ConsentDelivery.state))
    if claimed.rowcount != 1:
        return False
    result = session.exec(update(ConsentOutbox).where(
        ConsentOutbox.receipt_id == receipt_id,
        ConsentOutbox.acknowledged.is_(False),
    ).values(acknowledged=True))
    return result.rowcount == 1


async def deliver(session_factory, receipt_id, http, key, kid, now):
    """Attempt one BFF event; callers retry after restart until acknowledged.

    `http` is an already authenticated internal BFF client. Never hold a DB
    transaction across a network call. Terminal state wins over late replies.
    """
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        if not event or event.acknowledged or event.kind not in ('accepted', 'completed', 'revoke_bff', 'plane_ack_bff'):
            return False
        record = session.get(ConsentDelivery, event.request_hash)
        if not record or (record.state == 'terminal' and event.kind not in ('revoke_bff', 'plane_ack_bff')):
            return False
        kind = event.kind
        if kind in ('revoke_bff', 'plane_ack_bff') and record.state != 'terminal':
            return False
        request_hash = event.request_hash
        request = decrypt(record.request_encrypted)
        if kind in ('accepted', 'completed') and now >= record.accepted_at + 86400:
            terminate(session, request_hash)
            session.commit()
            return False
        if kind == 'revoke_bff':
            path = '/internal/mcp-connect/v1/revoke'
            body = {'request': request, 'connection_id': record.connection_id}
            expected = 'terminal'
        elif kind == 'plane_ack_bff':
            plane_event = session.get(ConsentOutbox, event.related_id) if event.related_id else None
            if not plane_event or plane_event.kind != 'revoke_plane' or not plane_event.acknowledged or plane_event.plane_ack_at is None or not plane_event.ack_summary:
                return False
            path = '/internal/mcp-connect/v1/revocation-ack'
            body = {'connection_id': record.connection_id, 'revocation_id': plane_event.receipt_id,
                    'plane_ack_at': plane_event.plane_ack_at, 'ack_summary': plane_event.ack_summary}
            expected = 'acknowledged'
        else:
            if key is None:
                return False
            path = '/internal/mcp-connect/v1/' + ('consent-receipts' if kind == 'accepted' else 'authorization-complete')
            body = {'receipt': signed_receipt(record, event, key, kid, now)}
            expected = 'accepted' if kind == 'accepted' else 'completed'
    try:
        response = await http.post(path, json=body)
        value = _response_json(response)
        if kind == 'revoke_bff' and response.status_code == 409 and value == {'error': 'request_finalized'}:
            resolved = await http.post('/internal/mcp-connect/v1/request-cancel', json={'request': request})
            outcome = _response_json(resolved)
            if resolved.status_code != 200 or outcome not in ({'status': 'no_binding'}, {'status': 'revoked'}):
                return False
            with session_factory() as session:
                claimed = session.exec(update(ConsentDelivery).where(ConsentDelivery.request_hash == request_hash,
                    ConsentDelivery.state == 'terminal').values(state='terminal'))
                if claimed.rowcount != 1:
                    return False
                current = session.get(ConsentDelivery, request_hash)
                accepted = session.exec(select(ConsentOutbox.receipt_id).where(
                    ConsentOutbox.request_hash == request_hash, ConsentOutbox.kind.in_(('accepted', 'completed')),
                    ConsentOutbox.acknowledged.is_(True))).first()
                oauth = session.exec(select(OAuthCode.code_hash).where(OAuthCode.connection_id == current.connection_id)).first()
                if (current.completed_at is not None or accepted or oauth
                        or session.get(ConsentCredential, current.connection_id)
                        or session.get(AgentConnection, current.connection_id)):
                    # BFF's final result contradicts durable local evidence.
                    # Keep the native revocation pending for reconciliation.
                    return False
                # These are obsolete pre-acceptance messages, not Plane ACKs.
                for old in session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
                        ConsentOutbox.acknowledged.is_(False))).all():
                    session.delete(old)
                session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash,
                    kind='request_finalized_' + outcome['status'], acknowledged=True))
                current.request_encrypted = None
                current.revocations_done_at = now
                session.add(current); session.commit()
            return True
        if response.status_code != 200 or value != {'status': expected}:
            return False
    except (ValueError, OSError, httpx.RequestError):
        return False
    with session_factory() as session:
        if kind in ('accepted', 'completed'):
            if not _ack_nonterminal(session, request_hash, receipt_id):
                return False
            session.commit()
            return True
        event = session.get(ConsentOutbox, receipt_id)
        record = session.get(ConsentDelivery, request_hash)
        if not event or not record or (record.state == 'terminal' and kind not in ('revoke_bff', 'plane_ack_bff')):
            return False
        event.acknowledged = True
        session.add(event)
        if record.state == 'terminal' and kind in ('revoke_bff', 'plane_ack_bff'):
            session.flush()
            required = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
                ConsentOutbox.kind.in_(('revoke_bff', 'revoke_plane', 'plane_ack_bff')))).all()
            if {item.kind for item in required if item.acknowledged} == {'revoke_bff', 'revoke_plane', 'plane_ack_bff'}:
                record.request_encrypted = None
                if record.revocations_done_at is None:
                    record.revocations_done_at = now
                session.add(record)
        session.commit()
    return True


async def reconcile_acceptance(session_factory, receipt_id, http):
    """Recover an acceptance acknowledgement lost after the BFF committed it."""
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        if not event or event.kind != 'accepted' or event.acknowledged:
            return False
        record = session.get(ConsentDelivery, event.request_hash)
        if not record or record.state == 'terminal':
            return False
        request_hash = event.request_hash
        body = {'request': decrypt(record.request_encrypted), 'connection_id': record.connection_id,
                'receipt_id': receipt_id}
    try:
        response = await http.post('/internal/mcp-connect/v1/consent-status', json=body)
        if response.status_code != 200:
            return False
        value = _response_json(response)
        if value not in ({'status': 'accepted'}, {'status': 'pending'}, {'status': 'terminal'}):
            return False
    except (ValueError, OSError, httpx.RequestError):
        return False
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        record = session.get(ConsentDelivery, request_hash)
        if not event or not record or record.state == 'terminal':
            return False
        if value['status'] == 'terminal':
            terminate(session, request_hash)
            session.commit()
            return False
        if value['status'] != 'accepted':
            return False
        if not _ack_nonterminal(session, request_hash, receipt_id):
            return False
        session.commit()
        return True


def expire_pending(session, now):
    """Terminate only authorizations that missed their completion deadline.

    Caller commits the resulting terminal and both revoke events atomically.
    A completed authorization is never revoked merely for browser expiry.
    """
    # Claim the SQLite writer before looking at completion state, so this cannot
    # race with complete() between its deadline check and commit.
    session.exec(update(ConsentDelivery).where(
        ConsentDelivery.state == 'accepted', ConsentDelivery.deadline <= now,
    ).values(state='accepted'))
    unaccepted = session.exec(select(PendingConsentCancellation.request_hash).where(
        PendingConsentCancellation.deadline <= now, PendingConsentCancellation.state == 'pending')).all()
    for request_hash in unaccepted:
        cancel_before_accept(session, request_hash)
    expired = session.exec(select(ConsentDelivery.request_hash).where(
        ConsentDelivery.state == 'accepted', ConsentDelivery.deadline <= now,
    )).all()
    for request_hash in expired:
        terminate(session, request_hash)
    return len(expired) + len(unaccepted)


async def deliver_revocation_plane(session_factory, receipt_id, revoke_plane, clock):
    """Retry an idempotent Plane revocation without holding the SQLite lock."""
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        if not event or event.kind != 'revoke_plane' or event.acknowledged:
            return False
        record = session.get(ConsentDelivery, event.request_hash)
        if not record or record.state != 'terminal':
            return False
        request_hash, connection_id = record.request_hash, record.connection_id
    try:
        # A caller must return True only after validating Plane's successful
        # idempotent response, never for a timeout or unknown state.
        if await revoke_plane(connection_id) is not True:
            return False
    except Exception:
        return False
    with session_factory() as session:
        event = session.get(ConsentOutbox, receipt_id)
        record = session.get(ConsentDelivery, request_hash)
        if not event or not record or record.state != 'terminal' or record.connection_id != connection_id:
            return False
        ack_at = int(clock())
        summary = hashlib.sha256(b'{\"schema\":\"oiksys-plane-mcp-credential.v1\",\"status\":\"revoked\"}').hexdigest()
        claimed = session.exec(update(ConsentOutbox).where(ConsentOutbox.receipt_id == receipt_id,
            ConsentOutbox.acknowledged.is_(False)).values(acknowledged=True, plane_ack_at=ack_at, ack_summary=summary))
        if claimed.rowcount == 1:
            # Committed atomically with the Plane result, so a restart cannot
            # lose the need to tell BFF that revocation finished.
            session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash,
                                      kind='plane_ack_bff', related_id=receipt_id))
        session.commit()
    return True


def scrub_terminal(session, now):
    """Retain minimal non-reusable IDs after acknowledged revocation + 30 days."""
    return session.exec(update(ConsentDelivery).where(ConsentDelivery.state == 'terminal',
        ConsentDelivery.revocations_done_at.is_not(None),
        ConsentDelivery.revocations_done_at <= now - 30 * 86400,
        ConsentDelivery.user_id.is_not(None)).values(request_encrypted=None, user_id=None,
            accepted_at=None, deadline=None, consent_version=None, consent_hash=None,
            areas=None, completed_at=None, oauth_result_encrypted=None)).rowcount


async def retry_pending(session_factory, http, key, kid, now, revoke_plane, *, clock=time.time):
    """Run one restart-safe delivery pass; callers schedule repeated passes.

    The worker invokes this only when the consent outbox flag is enabled.
    """
    with session_factory() as session:
        expire_pending(session, now)
        scrub_terminal(session, now)
        session.commit()
        events = session.exec(select(ConsentOutbox).where(ConsentOutbox.acknowledged.is_(False))).all()
        pending = [(event.receipt_id, event.kind) for event in events]
    priority = {'request_cancel': 0, 'revoke_bff': 0, 'revoke_plane': 1, 'plane_ack_bff': 2, 'accepted': 3, 'completed': 4}
    for receipt_id, kind in sorted(pending, key=lambda event: priority.get(event[1], 4)):
        if kind == 'request_cancel':
            await deliver_request_cancel(session_factory, receipt_id, http)
        elif kind == 'revoke_plane':
            await deliver_revocation_plane(session_factory, receipt_id, revoke_plane, clock)
        elif kind in ('revoke_bff', 'plane_ack_bff', 'accepted', 'completed'):
            await deliver(session_factory, receipt_id, http, key, kid, now)
