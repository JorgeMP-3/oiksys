"""Financial tool consent and revocation at the public MCP/OAuth boundary."""
import json
import uuid

import pytest

from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import _tokens, _register, _rpc, _call, RESOURCE


def test_failed_native_revocation_is_pending_and_retryable(client, simulated_plane, monkeypatch):
    import httpx
    from plane_mcp import plane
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


def test_reduced_reconnect_revokes_only_previous_credentials_of_that_client(client, simulated_plane, monkeypatch):
    import httpx
    from plane_mcp import plane
    client_id = _register(client)
    old = _tokens(client, client_id, "person-a")
    other = _tokens(client, _register(client), "person-a")
    original = plane.transport
    def reduced(request):
        response = original.handle_request(request)
        if request.url.path.endswith("/exchange/"):
            value = response.json()
            value["levels"]["analysis"] = "read"
            return httpx.Response(200, json=value)
        return response
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(reduced))
    new = _tokens(client, client_id, "person-a")
    assert _rpc(client, old["access_token"], "tools/list").status_code == 401
    assert _rpc(client, other["access_token"], "tools/list").status_code == 200
    assert _rpc(client, new["access_token"], "tools/list").status_code == 200
    with Session(_engine) as session:
        previous = session.exec(select(AgentConnection).where(AgentConnection.revoked_at.is_not(None))).one()
        assert previous.plane_token_id in simulated_plane["revoked"]
    denied = _rpc(client, new["access_token"], "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        "workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": "pause_ad", "target": {"kind": "ad", "id": str(uuid.uuid4())}, "parameters": {}}})
    assert denied.json()["result"]["isError"] is True


def test_refresh_replay_also_revokes_the_native_plane_credential(client, simulated_plane):
    client_id = _register(client)
    pair = _tokens(client, client_id, "person-a")
    with Session(_engine) as session:
        native = session.exec(select(AgentConnection)).first().plane_token_id
    data = {"grant_type": "refresh_token", "client_id": client_id,
            "refresh_token": pair["refresh_token"], "resource": RESOURCE}
    assert client.post("/oauth/token", data=data).status_code == 200
    assert client.post("/oauth/token", data=data).status_code == 400
    assert native in simulated_plane["revoked"]


def test_meta_preview_uses_the_personal_v1_route_and_closed_parameters(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    project, account, ad, request = [str(uuid.uuid4()) for _ in range(4)]
    args = {"workspace_slug": "demo", "project_id": project, "request_id": request,
            "account_id": account, "action": "pause_ad", "target": {"kind": "ad", "id": ad}, "parameters": {}}
    _call(client, access, "preview_analysis_meta_write", args)
    sent = [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
    assert len(sent) == 1
    assert sent[0].url.path == f"/api/v1/workspaces/demo/projects/{project}/analysis/meta/write-previews/"
    assert sent[0].headers.get("X-Api-Key") and not sent[0].headers.get("X-Service-Token")
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write",
        "arguments": {**args, "parameters": {"extra_params": {"status": "ACTIVE"}}}})
    assert denied.json()["result"]["isError"] is True
    assert len([request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]) == 1


@pytest.mark.parametrize("action", ["pause_campaign", "enable_campaign", "pause_adset", "enable_adset",
    "pause_ad", "enable_ad", "set_campaign_budget", "set_adset_budget"])
def test_c1_actions_keep_their_typed_target_and_integer_budget(client, simulated_plane, action):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    kind = action.split("_")[1]
    args = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": action,
        "target": {"kind": kind, "id": str(uuid.uuid4()) if kind == "ad" else "456"},
        "parameters": {"budget_type": "daily", "amount": 2400} if action.startswith("set_") else {}}
    _call(client, access, "preview_analysis_meta_write", args)
    sent = [r for r in simulated_plane["requests"] if "/analysis/meta/" in r.url.path]
    assert len(sent) == 1 and json.loads(sent[0].content) == {key: value for key, value in args.items()
                                                             if key not in ("workspace_slug", "project_id")}


@pytest.mark.parametrize("parameters", [
    {"budget_type": "lifetime", "amount": 2400}, {"budget_type": "daily", "amount": True},
    {"budget_type": "daily", "amount": 24.0}, {"budget_type": "daily", "amount": "2400"},
    {"budget_type": "daily", "amount": 0}, {"budget_type": "daily", "amount": 2**63},
    {"budget_type": "daily", "amount": 2400, "extra_params": {}}, {}])
def test_invalid_c1_money_never_reaches_plane(client, simulated_plane, parameters):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    args = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": "set_campaign_budget",
        "target": {"kind": "campaign", "id": "456"}, "parameters": parameters}
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": args})
    assert denied.json()["result"]["isError"] is True
    assert not any("/analysis/meta/" in r.url.path for r in simulated_plane["requests"])
