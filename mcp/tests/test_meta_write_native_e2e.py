"""MCP -> HTTP v1 -> native Django -> independent gateway -> fake Graph."""
import json
import os
import re
import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from test_oauth import _register, _pkce, _authorize_params, _call, RESOURCE, CLAUDE_CALLBACK

pytestmark = pytest.mark.skipif(not os.environ.get("META_WRITE_PLANE_URL"), reason="private C0 HTTP fixture required")


def test_native_preview_confirm_worker_and_revocation(client, monkeypatch):
    fixture = json.loads(Path("/app/mcp-fixture/fixture.json").read_text())
    native_url = os.environ["META_WRITE_PLANE_URL"]
    monkeypatch.setattr(plane, "transport", None)
    monkeypatch.setattr(get_settings(), "plane_base_url", native_url)
    monkeypatch.setattr(get_settings(), "plane_public_url", native_url)
    client_id = _register(client)
    verifier, challenge = _pkce()
    redirect = client.get("/oauth/authorize", params=_authorize_params(client_id, challenge), follow_redirects=False)
    assert redirect.status_code == 302
    with httpx.Client(timeout=30, trust_env=False, follow_redirects=False) as browser:
        browser.cookies.set(fixture["cookie_name"], fixture["session_cookie"])
        screen = browser.get(redirect.headers["location"])
        assert screen.status_code == 200
        csrf = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', screen.text)[1]
        reference = parse_qs(urlsplit(redirect.headers["location"]).query)["request"][0]
        accepted = browser.post(redirect.headers["location"], data={"request": reference, "csrfmiddlewaretoken": csrf,
            "decision": "allow", "work": "read", "structure": "read", "analysis": "write", "grapheus": "read"})
        assert accepted.status_code == 200 and "refresh" in accepted.headers
    callback = client.get(accepted.headers["refresh"].split("url=", 1)[1], follow_redirects=False)
    assert callback.status_code == 303
    code = parse_qs(urlsplit(callback.headers["location"]).query)["code"][0]
    minted = client.post("/oauth/token", data={"grant_type": "authorization_code", "code": code,
        "code_verifier": verifier, "client_id": client_id, "redirect_uri": CLAUDE_CALLBACK, "resource": RESOURCE})
    assert minted.status_code == 200
    pair = minted.json()
    token = pair["access_token"]
    scope = {"workspace_slug": fixture["workspace_slug"], "project_id": fixture["project_id"]}
    queued = _call(client, token, "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
        "account_id": fixture["account_id"], "action": "pause_ad", "target": {"kind": "ad", "id": fixture["ad_id"]}, "parameters": {}})
    with httpx.Client(timeout=30, trust_env=False) as driver:
        def tick():
            response = driver.post(os.environ["META_WRITE_DRIVER_URL"] + "/tick")
            assert response.status_code == 200, response.text
            return response.json()
        assert tick()["writes"] == 0
        preview = _call(client, token, "get_analysis_meta_write_preview", {**scope, "preview_id": queued["preview_id"]})
        assert preview["diff"] == [{"field": "status", "before": "ACTIVE", "after": "PAUSED"}]
        confirm = {**scope, "request_id": str(uuid.uuid4()), "preview_id": preview["preview_id"], "confirm_token": preview["confirm_token"]}
        operation = _call(client, token, "confirm_analysis_meta_write", confirm)
        assert tick()["writes"] == 1
        assert _call(client, token, "confirm_analysis_meta_write", confirm)["operation_id"] == operation["operation_id"]
        assert tick()["writes"] == 1
        result = _call(client, token, "get_analysis_meta_write", {**scope, "operation_id": operation["operation_id"]})
        assert result["state"] == "succeeded" and result["result"]["after"]["status"] == "PAUSED"
        assert result["actor_id"] == fixture["user_id"]
        assert result["events"][-1]["kind"] == "succeeded"
        writes = 1
        # All C1 actions cross the real HTTP boundaries. Each activation is
        # followed by another confirmed pause; no synthetic hierarchy can spend.
        for action, kind, target, parameters in [
            ("enable_campaign", "campaign", fixture["campaign_id"], {}),
            ("pause_campaign", "campaign", fixture["campaign_id"], {}),
            ("enable_adset", "adset", fixture["adset_id"], {}),
            ("pause_adset", "adset", fixture["adset_id"], {}),
            ("enable_ad", "ad", fixture["ad_id"], {}),
            ("pause_ad", "ad", fixture["ad_id"], {}),
            ("set_campaign_budget", "campaign", fixture["campaign_id"], {"budget_type": "daily", "amount": 2400}),
            ("set_adset_budget", "adset", fixture["adset_id"], {"budget_type": "daily", "amount": 2400}),
        ]:
            queued = _call(client, token, "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
                "account_id": fixture["account_id"], "action": action, "target": {"kind": kind, "id": target}, "parameters": parameters})
            assert tick()["writes"] == writes
            ready = _call(client, token, "get_analysis_meta_write_preview", {**scope, "preview_id": queued["preview_id"]})
            assert ready["state"] == "ready" and ready["diff"]
            if action.startswith("enable_"):
                assert ready["activation"]["delivery_guaranteed"] is False
            if parameters:
                assert ready["policy_check"]["currency"] == "EUR"
                assert ready["policy_check"]["cumulative_increase_minor_24h"] == 400
            confirmation = {**scope, "request_id": str(uuid.uuid4()), "preview_id": ready["preview_id"], "confirm_token": ready["confirm_token"]}
            applied = _call(client, token, "confirm_analysis_meta_write", confirmation)
            writes += 1
            assert tick()["writes"] == writes
            observed = _call(client, token, "get_analysis_meta_write", {**scope, "operation_id": applied["operation_id"]})
            assert observed["state"] == "succeeded"
            assert _call(client, token, "confirm_analysis_meta_write", confirmation)["operation_id"] == applied["operation_id"]
            assert tick()["writes"] == writes
        # A second confirmed operation loses its native credential before claim.
        second = _call(client, token, "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
            "account_id": fixture["account_id"], "action": "pause_ad", "target": {"kind": "ad", "id": fixture["ad_id"]}, "parameters": {}})
        tick()
        second = _call(client, token, "get_analysis_meta_write_preview", {**scope, "preview_id": second["preview_id"]})
        _call(client, token, "confirm_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
            "preview_id": second["preview_id"], "confirm_token": second["confirm_token"]})
        assert client.post("/oauth/revoke", data={"token": pair["refresh_token"]}).status_code == 200
        assert tick()["writes"] == writes
