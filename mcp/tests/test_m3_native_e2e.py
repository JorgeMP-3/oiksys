"""Real browser consent/exchange and MCP -> private synthetic Django over HTTP."""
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

pytestmark = pytest.mark.skipif(not os.environ.get("MCP_M3_NATIVE_URL"), reason="private synthetic Plane HTTP fixture required")


def test_real_consent_analysis_and_grapheus_round_trip(client, monkeypatch):
    fixture = json.loads(Path(os.environ["MCP_M3_NATIVE_FIXTURE"]).read_text())
    native_url = os.environ["MCP_M3_NATIVE_URL"]
    monkeypatch.setattr(plane, "transport", None)
    monkeypatch.setattr(get_settings(), "plane_base_url", native_url)
    monkeypatch.setattr(get_settings(), "plane_public_url", native_url)
    client_id = _register(client)
    verifier, challenge = _pkce()
    redirect = client.get("/oauth/authorize", params=_authorize_params(client_id, challenge), follow_redirects=False)
    assert redirect.status_code == 302, redirect.text
    consent_url = redirect.headers["location"]
    with httpx.Client(timeout=30, trust_env=False, follow_redirects=False) as browser:
        browser.cookies.set(fixture["cookie_name"], fixture["session_cookie"])
        screen = browser.get(consent_url)
        assert screen.status_code == 200, screen.text
        csrf = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', screen.text)[1]
        reference = parse_qs(urlsplit(consent_url).query)["request"][0]
        accepted = browser.post(consent_url, data={"request": reference, "csrfmiddlewaretoken": csrf, "decision": "allow",
                                                  "work": "read", "structure": "read", "analysis": "write", "grapheus": "write"})
        # The consent leaves by Refresh, not 302: form-action 'self' blocks redirects after a POST (#522).
        assert accepted.status_code == 200 and "location" not in accepted.headers, accepted.text
    callback = client.get(accepted.headers["refresh"].split("url=", 1)[1], follow_redirects=False)
    assert callback.status_code == 303, callback.text
    code = parse_qs(urlsplit(callback.headers["location"]).query)["code"][0]
    minted = client.post("/oauth/token", data={"grant_type": "authorization_code", "code": code, "code_verifier": verifier,
                         "client_id": client_id, "redirect_uri": CLAUDE_CALLBACK, "resource": RESOURCE})
    assert minted.status_code == 200, minted.text
    token = minted.json()["access_token"]
    base = {"workspace_slug": fixture["workspace_slug"], "project_id": fixture["project_id"]}
    piece = {**base, "work_item_id": fixture["work_item_id"]}
    ad = _call(client, token, "get_analysis_ad", {**base, "ad_id": fixture["ad_id"]})
    assert ad["ad"]["id"] == fixture["ad_id"]
    state = _call(client, token, "get_grapheus_latest_execution", piece)
    assert fixture["execution_id"] in json.dumps(state)
    linked = _call(client, token, "link_analysis_ad", {**piece, "ad_id": fixture["ad_id"], "request_id": str(uuid.uuid4()), "expected_revision": 0})
    assert linked["result"]["work_item"]["id"] == fixture["work_item_id"]
    cancelled = _call(client, token, "decide_grapheus_master", {**piece, "execution_id": fixture["execution_id"],
        "body": {"contract_version": "grapheus-master-decision.synthetic.v3", "decision": "cancel",
                 "expected_status": "awaiting_master_approval", "expected_revision": 1}})
    assert cancelled["action_id"] and cancelled["undoable"] is False
    detail = _call(client, token, "get_grapheus_execution", {**piece, "execution_id": fixture["execution_id"]})
    assert detail["status"] == "cancelled"
    assert detail["master"]["decisions"][0]["actor_id"] == fixture["user_id"]
    briefing = _call(client, token, "get_grapheus_briefing", piece)
    started = _call(client, token, "start_grapheus_http_tracer", {**piece, "body": {
        "expected_revision": briefing["issue_revision"], "fields": {"headline": "HTTP synthetic", "amount": "199 EUR", "legal": "Synthetic test"}}})
    assert started["result"]["backend"] == "grapheus-http.v1"
    http_state = _call(client, token, "get_grapheus_http_execution", {**piece, "execution_id": started["result"]["execution_id"]})
    assert http_state["status"] == "http_pending"
