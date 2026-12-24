"""MCP client calls over HTTP to the disposable Django instance (no MockTransport)."""
import json
import os
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from sqlmodel import Session, select

pytestmark = pytest.mark.skipif(os.environ.get("PLANE_MCP_REAL_PLANE") != "1", reason="owned Plane HTTP harness required")


class RealPlane(SimpleNamespace):
    def __repr__(self):
        return "RealPlane(synthetic HTTP fixture)"


@pytest.fixture
def real_plane(monkeypatch, client, request):
    from plane_mcp import plane, tokens
    from plane_mcp.config import encrypt
    from plane_mcp.db import _engine
    from plane_mcp.models import User, OAuthClient, AgentConnection, AgentPolicy, AgentAction
    fixture = json.loads(Path("/fixture.json").read_text())
    identity = fixture["identities"][request.param] if hasattr(request, "param") else fixture
    monkeypatch.setattr(plane, "transport", None)
    with Session(_engine) as session:
        session.add(User(id=identity["user_id"]))
        session.add(OAuthClient(client_id="real-plane-check", kind="dcr", client_name="Codex synthetic HTTP", redirect_uris="[]"))
        session.add(AgentPolicy(user_id=identity["user_id"], allow_delete=True))
        connection = AgentConnection(user_id=identity["user_id"], client_id="real-plane-check", client_name="Codex synthetic HTTP",
            plane_token_encrypted=encrypt(identity["native_token"]), plane_token_id=identity["native_token_id"])
        session.add(connection)
        session.commit()
        pair = tokens.issue_tokens(session, user_id=identity["user_id"], connection_id=connection.id,
            client_id=connection.client_id, resource="http://localhost:8000/mcp", scope=tokens.SCOPE, auth_version=0)
        session.commit()
    headers = {"Authorization": "Bearer " + pair.access_token, "MCP-Protocol-Version": "2025-11-25",
               "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    sequence = 0

    def call(tool_name, *, expect_error=False, **arguments):
        nonlocal sequence
        sequence += 1
        response = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": sequence,
            "method": "tools/call", "params": {"name": tool_name, "arguments": arguments}})
        assert response.status_code == 200, response.text
        result = response.json()["result"]
        if expect_error:
            assert result.get("isError") is True, result
            return result
        assert not result.get("isError"), result
        return result["structuredContent"]

    return RealPlane(fixture=fixture, identity=identity, call=call)


def test_mcp_client_creates_page_view_accepts_intake_and_confirms_delete(real_plane):
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    fixture, call = real_plane.fixture, real_plane.call
    common = {key: fixture[key] for key in ("workspace_slug", "project_id")}
    page = call("create_page", **common, fields={"name": "HTTP page", "description_html": "<p>Real Django content</p>", "access": 1})
    assert page["undoable"] is False
    read = call("get_page", **common, page_id=page["result"]["id"], detail=True)
    assert read["description_html"] == "<p>Real Django content</p>"
    assert read["access"] == 1
    view = call("create_view", **common, fields={"name": "HTTP view", "filters": {"priority": ["high"]}})
    assert view["undoable"] is True
    intake = call("create_intake_item", **common, fields={"name": "HTTP intake", "priority": "high"})
    item_id = intake["result"]["issue"]
    accepted = call("accept_intake_item", **common, work_item_id=item_id)
    assert accepted["result"]["status"] == 1
    target = {**common, "work_item_id": fixture["work_item_id"]}
    preview = call("delete_work_item", **target)
    assert preview["status"] == "preview"
    with Session(_engine) as session:
        assert len(session.exec(select(AgentAction)).all()) == 4
    deleted = call("delete_work_item", **target, confirm_token=preview["confirm_token"])
    with Session(_engine) as session:
        rows = session.exec(select(AgentAction)).all()
        assert len(rows) == 5 and all(row.status == "applied" for row in rows)
        assert any(row.id == deleted["action_id"] and row.tool == "delete_work_item" for row in rows)


@pytest.mark.parametrize("real_plane", ["workspace_only", "outsider", "revoked_guest"], indirect=True)
@pytest.mark.parametrize("tool", ["list_work_item_attachments", "get_work_item_attachment", "delete_work_item_attachment"])
def test_foreign_attachments_are_denied_over_real_http(real_plane, tool):
    from plane_mcp.config import get_settings
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    fixture = real_plane.fixture
    args = {key: fixture[key] for key in ("workspace_slug", "project_id")}
    args["work_item_id"] = fixture["attachment_work_item_id"]
    # The #525 overlay also protects the native attachment list, including pending
    # assets. The owner control below proves the real attachment exists.
    path = f'/api/v1/workspaces/{args["workspace_slug"]}/projects/{args["project_id"]}/work-items/{args["work_item_id"]}/'
    headers = {"X-Api-Key": real_plane.identity["native_token"]}
    with httpx.Client(base_url=get_settings().plane_base_url) as native:
        response = native.get(path + "attachments/", headers=headers)
        assert response.status_code in (403, 404) and "Private client brief.txt" not in response.text
        assert native.get(path, headers=headers).status_code in (403, 404)
    if tool != "list_work_item_attachments":
        args["attachment_id"] = fixture["attachment_id"]
    denied = real_plane.call(tool, **args, expect_error=True)
    assert "Private client brief.txt" not in json.dumps(denied)
    assert fixture["attachment_id"] not in json.dumps(denied)
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


def test_authorized_attachment_reads_and_preview_over_real_http(real_plane):
    fixture, call = real_plane.fixture, real_plane.call
    args = {key: fixture[key] for key in ("workspace_slug", "project_id")}
    args["work_item_id"] = fixture["attachment_work_item_id"]
    listed = call("list_work_item_attachments", **args)
    assert next(row for row in listed["results"] if row["id"] == fixture["attachment_id"])["name"] == "Private client brief.txt"
    args["attachment_id"] = fixture["attachment_id"]
    read = call("get_work_item_attachment", **args)
    assert read["name"] == "Private client brief.txt" and read["size"] == 123
    preview = call("delete_work_item_attachment", **args)
    assert preview["status"] == "preview" and preview["preview"]["target"]["id"] == fixture["attachment_id"]


def test_estimate_point_creation_invalidates_delete_token_over_real_http(real_plane):
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    args = {key: real_plane.fixture[key] for key in ("workspace_slug", "project_id")}
    call = real_plane.call
    scheme = call("create_estimate", **args, fields={"name": "HTTP effort", "type": "points"})
    preview = call("delete_estimate", **args)
    points_args = {**args, "estimate_id": scheme["result"]["id"]}
    call("create_estimate_points", **points_args, points=[{"key": 1, "value": "Later point"}])
    denied = call("delete_estimate", **args, confirm_token=preview["confirm_token"], expect_error=True)
    assert "state changed" in json.dumps(denied)
    assert call("get_estimate", **args)["id"] == scheme["result"]["id"]
    assert call("list_estimate_points", **points_args)["results"][0]["value"] == "Later point"
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction).where(AgentAction.tool == "delete_estimate")).all()
    fresh = call("delete_estimate", **args)
    assert fresh["preview"]["target"]["estimate_points"]["results"][0]["value"] == "Later point"
    call("delete_estimate", **args, confirm_token=fresh["confirm_token"])
