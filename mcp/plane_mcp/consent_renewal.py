"""Durable single-operation renewal for Plane credentials issued by connect."""
import time
from uuid import uuid4

import httpx
from sqlalchemy import update
from sqlmodel import Session, select

from plane_mcp import consent_outbox, consent_proof, plane_credentials
from plane_mcp.config import decrypt, encrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConsentCredential, ConsentDelivery


class RenewalUnavailable(Exception):
    pass


def _locked(session, connection_id):
    # Serialize operation allocation and terminal state with SQLite's writer.
    claimed = session.exec(update(ConsentCredential).where(ConsentCredential.connection_id == connection_id)
                           .values(connection_id=connection_id))
    if claimed.rowcount != 1:
        return None, None, None
    state = session.get(ConsentCredential, connection_id)
    connection = session.get(AgentConnection, connection_id)
    delivery = session.exec(select(ConsentDelivery).where(ConsentDelivery.connection_id == connection_id)).first()
    if not connection or connection.revoked_at is not None or not delivery or delivery.state != 'completed':
        raise RenewalUnavailable('credential unavailable')
    return state, connection, delivery


async def ensure(connection_id, *, clock=time.time):
    """Ensure a current credential, preserving operation identity across retries.

    Old connections have no ConsentCredential row and retain their existing
    provider behavior. Network failures never clear or replace a pending ID.
    """
    settings = get_settings()
    if not settings.connect_outbox_enabled:
        return
    with Session(_engine) as session:
        state, connection, delivery = _locked(session, connection_id)
        if state is None:
            return
        now = int(clock())
        if state.renewal_id is None and state.expires_at > now + 300:
            session.commit()
            return
        if state.renewal_id is None:
            state.renewal_id = str(uuid4())
            state.expected_token_id = connection.plane_token_id
            state.base_token_id = connection.plane_token_id
            session.add(state)
        if not state.expected_token_id or not state.base_token_id:
            raise RenewalUnavailable('credential unavailable')
        renewal_id, expected_id, base_id = state.renewal_id, state.expected_token_id, state.base_token_id
        try:
            request = decrypt(delivery.request_encrypted)
        except Exception:
            raise RenewalUnavailable('credential unavailable') from None
        person, plane_user = delivery.user_id, connection.user_id
        session.commit()  # pending ID and expected token are durable before I/O
    try:
        headers = {'Authorization': 'Bearer ' + settings.oiksys_bff_token}
        async with httpx.AsyncClient(base_url=settings.oiksys_bff_url, headers=headers, trust_env=False,
                                     follow_redirects=False, timeout=10) as http:
            async def proof():
                value, user = await consent_proof.acquire(http, request=request, connection_id=connection_id,
                    person_id=person, workspace=settings.connect_workspace, clock=clock)
                if user != plane_user:
                    raise RenewalUnavailable('credential unavailable')
                return value
            try:
                credential = await plane_credentials.issue(settings.connect_workspace, connection_id, plane_user,
                    await proof(), renewal_id=renewal_id, expected_token_id=expected_id)
            except plane_credentials.CredentialUnavailable as error:
                if error.code != 'operation_terminal':
                    if error.code == 'connection_conflict':
                        with Session(_engine) as session:
                            _, _, current = _locked(session, connection_id)
                            if current:
                                consent_outbox.terminate(session, current.request_hash)
                                session.commit()
                    raise RenewalUnavailable('credential unavailable') from None
                # A terminal old result is never replayed. Recovery needs both
                # known operation state and a fresh, naturally expired current
                # token; unknown, active, revoked or unavailable is not absence.
                operation = await plane_credentials.status(settings.connect_workspace, connection_id,
                    await proof(), renewal_id=renewal_id)
                current = await plane_credentials.status(settings.connect_workspace, connection_id, await proof())
                if operation['status'] not in ('expired', 'superseded') or current['status'] != 'expired':
                    raise RenewalUnavailable('credential unavailable')
                with Session(_engine) as session:
                    state, connection, _ = _locked(session, connection_id)
                    if (state is None or state.renewal_id != renewal_id
                            or connection.plane_token_id != base_id):
                        raise RenewalUnavailable('credential unavailable')
                    state.renewal_id = str(uuid4())
                    state.expected_token_id = current['token_id']
                    state.base_token_id = connection.plane_token_id
                    session.add(state)
                    session.commit()
                # The new operation is durable; next call resumes with this ID.
                raise RenewalUnavailable('credential recovery pending') from None
        with Session(_engine) as session:
            state, connection, _ = _locked(session, connection_id)
            if state is None:
                raise RenewalUnavailable('credential unavailable')
            if state.renewal_id is None and connection.plane_token_id == credential.token_id:
                return  # another retry stored the same operation outcome
            if (state.renewal_id != renewal_id or state.expected_token_id != expected_id
                    or state.base_token_id != base_id or connection.plane_token_id != base_id):
                raise RenewalUnavailable('credential unavailable')
            connection.plane_token_encrypted = encrypt(credential.token)
            connection.plane_token_id = credential.token_id
            state.expires_at = int(credential.expired_at.timestamp())
            state.renewal_id = state.expected_token_id = state.base_token_id = None
            session.add(connection)
            session.add(state)
            session.commit()
    except (OSError, ValueError, TypeError, httpx.HTTPError, consent_proof.InvalidProof,
            plane_credentials.CredentialUnavailable):
        raise RenewalUnavailable('credential unavailable') from None
