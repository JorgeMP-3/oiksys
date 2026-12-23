"""Revalidate new connections against their durable BFF binding per tool call."""
import json

import httpx
from sqlmodel import Session, select

from plane_mcp import consent_outbox, consent_proof
from plane_mcp.config import decrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.models import ConsentDelivery, ConsentOutbox

transport = None  # Only synthetic tests replace this.


async def current(call):
    """Old connections retain v1 behavior; new ones fail closed without BFF."""
    if not call:
        return False
    with Session(_engine) as session:
        record = session.exec(select(ConsentDelivery).where(ConsentDelivery.connection_id == call.connection_id)).first()
        if record is None:
            return True
        if not get_settings().connect_outbox_enabled or record.state != 'completed':
            return False
        receipt = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == record.request_hash,
            ConsentOutbox.kind == 'accepted')).first()
        if not receipt:
            return False
        try:
            request = decrypt(record.request_encrypted)
        except Exception:
            return False
        request_hash, person, receipt_id = record.request_hash, record.user_id, receipt.receipt_id
    settings = get_settings()
    try:
        async with httpx.AsyncClient(base_url=settings.oiksys_bff_url, transport=transport, trust_env=False,
                follow_redirects=False, timeout=10,
                headers={'Authorization': 'Bearer ' + settings.oiksys_bff_token}) as http:
            try:
                _proof, plane_user = await consent_proof.acquire(http, request=request,
                    connection_id=call.connection_id, person_id=person, workspace=settings.connect_workspace)
                return plane_user == call.user_id
            except consent_proof.InvalidProof:
                # Status can positively attest terminal state; unavailability or
                # an unknown response never means absence or authorizes access.
                response = await http.post('/internal/mcp-connect/v1/consent-status',
                    json={'request': request, 'connection_id': call.connection_id, 'receipt_id': receipt_id})
                if response.status_code == 200 and len(response.content) <= 1024:
                    value = json.loads(response.content)
                    if value == {'status': 'terminal'}:
                        with Session(_engine) as session:
                            current = session.get(ConsentDelivery, request_hash)
                            if current and current.state != 'terminal':
                                consent_outbox.terminate(session, request_hash)
                                session.commit()
                return False
    except (httpx.HTTPError, OSError, ValueError, TypeError):
        return False
