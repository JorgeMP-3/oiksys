"""The OAuth request must attempt revocation in Plane before returning."""
import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane, revocations
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import RESOURCE, _register, _rpc, _tokens


@pytest.fixture(autouse=True)
def disable_periodic_retry(monkeypatch):
    # A background retry must not satisfy a check for delivery in the request itself.
    async def idle(stop):
        await stop.wait()

    monkeypatch.setattr(revocations, 'run', idle)


def test_revoke_returns_503_and_retains_pending_credential_until_plane_confirms(client, simulated_plane, monkeypatch):
    pair = _tokens(client, _register(client), 'person-a')
    original = plane.transport

    def unavailable(request):
        if request.url.path.endswith('/revoke/'):
            return httpx.Response(503, json={'secret': 'untrusted failure'})
        return original.handle_request(request)

    data = {'token': pair['refresh_token']}
    with monkeypatch.context() as patch:
        patch.setattr(plane, 'transport', httpx.MockTransport(unavailable))
        response = client.post('/oauth/revoke', data=data)
    assert response.status_code == 503 and 'pending' in response.text
    assert 'untrusted failure' not in response.text
    assert _rpc(client, pair['access_token'], 'tools/list').status_code == 401
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        assert connection.revoked_at and connection.plane_token_encrypted
        native_id = connection.plane_token_id

    assert client.post('/oauth/revoke', data=data).status_code == 200
    assert simulated_plane['revoked'] == [native_id]
    with Session(_engine) as session:
        assert session.exec(select(AgentConnection)).one().plane_token_encrypted == ''


def test_refresh_replay_revokes_the_plane_credential_in_the_same_request(client, simulated_plane):
    client_id = _register(client)
    pair = _tokens(client, client_id, 'person-a')
    with Session(_engine) as session:
        native_id = session.exec(select(AgentConnection)).one().plane_token_id
    data = {'grant_type': 'refresh_token', 'client_id': client_id,
            'refresh_token': pair['refresh_token'], 'resource': RESOURCE}
    assert client.post('/oauth/token', data=data).status_code == 200
    assert not simulated_plane['revoked']
    replay = client.post('/oauth/token', data=data)
    assert replay.status_code == 400 and replay.json()['error'] == 'invalid_grant'
    assert simulated_plane['revoked'] == [native_id]
