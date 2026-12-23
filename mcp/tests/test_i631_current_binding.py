"""Per-call binding revalidation with synthetic BFF and connection state."""
import asyncio
from uuid import uuid4

import httpx
from sqlmodel import Session, select

from plane_mcp import consent_binding, consent_proof
from plane_mcp.config import encrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentConnection, ConsentDelivery, ConsentOutbox


def setup(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'connect_outbox_enabled', True)
    monkeypatch.setattr(settings, 'connect_workspace', 'synthetic')
    monkeypatch.setattr(settings, 'oiksys_bff_url', 'http://bff.invalid')
    monkeypatch.setattr(settings, 'oiksys_bff_token', 'synthetic')
    conn, person, plane, receipt = (str(uuid4()) for _ in range(4))
    with Session(_engine) as db:
        db.add(AgentConnection(id=conn, user_id=plane, client_id='agent', client_name='Synthetic',
                               plane_token_encrypted=encrypt('synthetic-token'), plane_token_id=str(uuid4())))
        db.add(ConsentDelivery(request_hash='a' * 64, request_encrypted=encrypt('a' * 43), user_id=person,
            connection_id=conn, accepted_at=100, deadline=1000, consent_version='1', consent_hash='b' * 64,
            areas='{}', state='completed', completed_at=200))
        db.add(ConsentOutbox(receipt_id=receipt, request_hash='a' * 64, kind='accepted', acknowledged=True))
        db.commit()
    return AgentCall(plane, 0, conn, 'agent'), person


def test_legacy_connection_does_not_require_new_binding(monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', False)
    assert asyncio.run(consent_binding.current(AgentCall('legacy', 0, 'absent', 'agent')))


def test_new_binding_requires_current_bff_proof_and_exact_plane_user(monkeypatch):
    call, person = setup(monkeypatch)
    async def proof(_http, **kwargs):
        assert kwargs['person_id'] == person and kwargs['connection_id'] == call.connection_id
        return 'synthetic-proof', call.user_id
    monkeypatch.setattr(consent_proof, 'acquire', proof)
    assert asyncio.run(consent_binding.current(call))
    wrong = AgentCall(str(uuid4()), 0, call.connection_id, 'agent')
    assert not asyncio.run(consent_binding.current(wrong))
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', False)
    assert not asyncio.run(consent_binding.current(call))


def test_terminal_bff_status_revokes_locally_but_unavailable_does_not(monkeypatch):
    call, _ = setup(monkeypatch)
    async def unavailable(*_args, **_kwargs):
        raise consent_proof.InvalidProof('synthetic')
    monkeypatch.setattr(consent_proof, 'acquire', unavailable)
    status = [503]
    def respond(_request):
        return httpx.Response(status[0], json={'status': 'terminal'} if status[0] == 200 else {'error': 'unavailable'})
    monkeypatch.setattr(consent_binding, 'transport', httpx.MockTransport(respond))
    assert not asyncio.run(consent_binding.current(call))
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, 'a' * 64).state == 'completed'
    status[0] = 200
    assert not asyncio.run(consent_binding.current(call))
    with Session(_engine) as db:
        assert db.get(ConsentDelivery, 'a' * 64).state == 'terminal'
        assert db.get(AgentConnection, call.connection_id).plane_token_encrypted == ''
        assert {'revoke_bff', 'revoke_plane'} <= {event.kind for event in db.exec(select(ConsentOutbox)).all()}


def test_dispatch_denies_a_stale_binding_before_panel(monkeypatch):
    import pytest
    from mcp.server.mcpserver.exceptions import ToolError
    from plane_mcp.mcp_server import PlaneMCP
    call, _ = setup(monkeypatch)
    seen = []
    async def stale(_call): return False
    class Identity:
        async def resolve(self, _):
            seen.append('identity')
            return None
    monkeypatch.setattr(consent_binding, 'current', stale)
    bridge = PlaneMCP()
    monkeypatch.setattr(bridge, 'current_call', lambda: call)
    bridge._identity, bridge._permissions = Identity(), object()
    async def scenario():
        with pytest.raises(ToolError, match='Permission denied'):
            await bridge.server.call_tool('whoami', {})
        assert not seen
    asyncio.run(scenario())
