"""Checks the base revision had and this pull request removes, on behaviour that is still alive.

The bodies come from mcp/tests/test_meta_write.py and test_i538_link_undo.py at c6f70c3; the two about ad links now go
through Anuncios instead of Analysis. Copy the file into mcp/tests/ to run it. They pass at e8ac617.
"""
import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import anuncios, plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from plane_fixture import native, ITEM, AD, EXECUTION, BASE  # noqa: F401 (fixture)
from test_anuncios_links import links  # noqa: F401 (fixture)
from test_anuncios_reads import fake, token  # noqa: F401 (fixtures)
from test_oauth import _call, _rpc, _register, _tokens, RESOURCE


def test_failed_native_revocation_is_pending_and_retryable(client, simulated_plane, monkeypatch):
    pair = _tokens(client, _register(client), "person-a")
    original = plane.transport
    def unavailable(request):
        if request.url.path.endswith("/revoke/"):
            return httpx.Response(503, json={"secret": "untrusted failure"})
        return original.handle_request(request)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(unavailable))
    response = client.post("/oauth/revoke", data={"token": pair["refresh_token"]})
    assert response.status_code == 503 and "pending" in response.text
    assert "untrusted failure" not in response.text
    assert _rpc(client, pair["access_token"], "tools/list").status_code == 401
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).first()
        assert connection.revoked_at and connection.plane_token_encrypted
    monkeypatch.setattr(plane, "transport", original)
    assert client.post("/oauth/revoke", data={"token": pair["refresh_token"]}).status_code == 200
    with Session(_engine) as session:
        assert session.exec(select(AgentConnection)).first().plane_token_encrypted == ""


def test_refresh_replay_also_revokes_the_native_plane_credential(client, simulated_plane):
    client_id = _register(client)
    pair = _tokens(client, client_id, "person-a")
    with Session(_engine) as session:
        native_id = session.exec(select(AgentConnection)).first().plane_token_id
    data = {"grant_type": "refresh_token", "client_id": client_id, "refresh_token": pair["refresh_token"], "resource": RESOURCE}
    assert client.post("/oauth/token", data=data).status_code == 200
    assert client.post("/oauth/token", data=data).status_code == 400
    assert native_id in simulated_plane["revoked"]


def linked(client, token, fake, links):
    fake['switch']('get_analysis_ad_link', 'link_analysis_ad'); links['work'] = None
    return _call(client, token, 'link_analysis_ad', {**BASE, 'ad_id': AD, 'work_item_id': ITEM, 'expected_revision': 2, 'request_id': EXECUTION})


@pytest.mark.parametrize('changed', ['revision', 'target'])
def test_later_mapping_changes_block_undo_before_a_delete(client, token, fake, links, changed):
    added = linked(client, token, fake, links)
    if changed == 'revision': links['revision'] += 1
    else: links['work'] = EXECUTION
    result = _rpc(client, token, 'tools/call', {'name': 'undo_change', 'arguments': {'action_id': added['action_id']}}).json()['result']
    assert result['isError'] and '409' in str(result)
    assert not any(r.method == 'DELETE' for r in links['calls'])


@pytest.mark.parametrize('failure,status', [('timeout', 'undoing'), ('500', 'undoing'), ('409', 'applied')])
def test_uncertain_undo_is_not_reopened_for_a_blind_retry(client, token, fake, links, monkeypatch, failure, status):
    added = linked(client, token, fake, links)
    original = anuncios.transport.handler
    def respond(request):
        if request.method == 'DELETE':
            if failure == 'timeout': raise httpx.ReadTimeout('Synthetic lost response', request=request)
            return httpx.Response(int(failure), json={'error': {'code': 'conflict'}})
        return original(request)
    monkeypatch.setattr(anuncios, 'transport', httpx.MockTransport(respond))
    result = _rpc(client, token, 'tools/call', {'name': 'undo_change', 'arguments': {'action_id': added['action_id']}}).json()['result']
    assert result['isError']
    assert _call(client, token, 'list_my_changes')['changes'][0]['status'] == status
