"""Deliver native revocation; an unacknowledged key stays durably pending."""
import asyncio
import logging
import json

from sqlmodel import Session, select
from sqlalchemy import and_, or_

from plane_mcp import plane, tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, ConsentCredential, ConsentDelivery, ConsentOutbox
from plane_mcp.permissions import AREAS, LEGACY_APPROVAL_FIELD, LEVELS, effective_permissions

logger = logging.getLogger(__name__)


def reduce_consent(session, user_id, client_id, levels, allow_delete, *, exclude_connection_id,
                   person_id=None, verified_plane=False):
    """A reduced reconnect invalidates prior credentials of this person/client."""
    affected = []
    identity = (or_(AgentConnection.person_id == person_id,
                    and_(AgentConnection.person_id.is_(None), AgentConnection.user_id == user_id))
                if person_id and verified_plane else AgentConnection.person_id == person_id
                if person_id else AgentConnection.user_id == user_id)
    for connection in session.exec(select(AgentConnection).where(
            identity, AgentConnection.client_id == client_id,
            AgentConnection.id != exclude_connection_id,
            AgentConnection.revoked_at.is_(None))).all():
        if client_id == 'nexo':
            # Nexo's approval capability is not a general MCP write level.
            previous = json.loads(connection.levels or '{}')
            reduced = previous.get(LEGACY_APPROVAL_FIELD) == 'approve' and levels.get(LEGACY_APPROVAL_FIELD) != 'approve'
            deletes_reduced = connection.allow_delete and not allow_delete
        else:
            previous = effective_permissions(session, user_id, connection.id)
            if 'mcp' in levels:
                # New consent has explicit OikSys areas. Compare like with like;
                # the legacy analysis area covered both Anuncios and CRM.
                try:
                    old = json.loads(connection.levels or '{}')
                except (TypeError, ValueError):
                    old = {}
                if (connection.person_id or session.get(ConsentCredential, connection.id)) and isinstance(old, dict):
                    prior = {area: old.get(area, 'write') for area in ('plane', 'anuncios', 'crm', 'tableros', 'mcp')}
                else:
                    prior = {'plane': max((previous.levels['work'], previous.levels['structure']), key=LEVELS.index),
                             'anuncios': previous.levels['analysis'], 'crm': previous.levels['analysis'],
                             'tableros': 'none', 'mcp': 'write'}
                reduced = any(prior[area] not in LEVELS or levels.get(area) not in LEVELS
                              or LEVELS.index(levels[area]) < LEVELS.index(prior[area]) for area in prior)
            else:
                reduced = any(LEVELS.index(levels.get(area, "none")) < LEVELS.index(previous.levels[area])
                              for area in AREAS)
            deletes_reduced = previous.allow_delete and not allow_delete
        if reduced or deletes_reduced:
            tokens.revoke_connection_tokens(session, connection.id, 'person')  # they have just allowed it less
            affected.append(connection.id)
    affected.extend(row.id for row in session.exec(select(AgentConnection).where(
        identity, AgentConnection.client_id == client_id,
        AgentConnection.revoked_at.is_not(None), AgentConnection.plane_token_encrypted != "")).all())
    return list(set(affected))


async def deliver_pending(connection_ids=None):
    # revoked_at + the still-encrypted credential is the existing durable pending
    # marker. Clear it only after Plane acknowledges; never restore local access.
    with Session(_engine) as session:
        query = select(AgentConnection).where(AgentConnection.revoked_at.is_not(None),
                                               AgentConnection.plane_token_encrypted != "")
        if connection_ids is not None:
            query = query.where(AgentConnection.id.in_(connection_ids))
        pending = [(row.id, row.plane_token_id) for row in session.exec(query.limit(10)).all()]
    # New-provider credentials are erased locally on revocation; their durable
    # Plane outbox acknowledgement, not the erased ciphertext, is the barrier.
    with Session(_engine) as session:
        native = select(ConsentOutbox.receipt_id).join(
            ConsentDelivery, ConsentOutbox.request_hash == ConsentDelivery.request_hash
        ).where(ConsentOutbox.kind == 'revoke_plane', ConsentOutbox.acknowledged.is_(False))
        if connection_ids is not None:
            native = native.where(ConsentDelivery.connection_id.in_(connection_ids))
        native_pending = session.exec(native.limit(1)).first() is not None
    delivered = not native_pending
    for connection_id, native_id in pending:
        try:
            acknowledgement = await plane.service_call("revoke", {"token_id": native_id})
            if acknowledgement != {"status": "revoked"}:
                raise ValueError("native_revocation_not_acknowledged")
        except Exception:
            logger.warning("native_revocation_pending")
            delivered = False
            continue
        with Session(_engine) as session:
            row = session.get(AgentConnection, connection_id)
            if row is not None and row.revoked_at is not None and row.plane_token_id == native_id:
                row.plane_token_encrypted = ""
                session.add(row)
                session.commit()
    with Session(_engine) as session:
        remaining = session.exec(query.limit(1)).first() is not None
    return delivered and not remaining


async def run(stop):
    while not stop.is_set():
        await deliver_pending()
        try:
            await asyncio.wait_for(stop.wait(), 30)
        except asyncio.TimeoutError:
            pass
