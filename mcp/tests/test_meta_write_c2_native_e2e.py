"""All eight C2 actions over native OAuth and actual private HTTP, with fake Graph."""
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

pytestmark = pytest.mark.skipif(not os.environ.get("META_WRITE_C2_PLANE_URL"), reason="private C2 HTTP fixture required")


def authorize(client, fixture):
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
    return minted.json()


def test_all_authoring_actions_and_partial_revocation_use_native_http(client, monkeypatch):
    fixtures = json.loads(Path("/app/mcp-fixture/fixture-c2.json").read_text())
    monkeypatch.setattr(plane, "transport", None)
    monkeypatch.setattr(get_settings(), "plane_base_url", os.environ["META_WRITE_C2_PLANE_URL"])
    monkeypatch.setattr(get_settings(), "plane_public_url", os.environ["META_WRITE_C2_PLANE_URL"])
    creative = {"kind": "link", "page_id": "111", "message": "New message", "headline": "New headline",
        "link": "https://example.invalid/no-fetch", "image_hash": "known_hash"}
    adset = {"name": "New set", "optimization_goal": "LEAD_GENERATION", "billing_event": "IMPRESSIONS",
        "targeting": {"geo_locations": {"countries": ["ES"]}}}
    cases = {
        "create_campaign": ("account", None, {"name": "New hierarchy", "objective": "OUTCOME_LEADS", "daily_budget": 2000,
            "adsets": [{**adset, "ads": [{"name": f"Child {i}", "creative": creative} for i in range(3)]}]}, 8),
        "create_adset": ("campaign", "456", adset, 1),
        "create_ad": ("adset", "123", {"name": "New ad", "creative": creative}, 2),
        "duplicate_adset": ("adset", "123", {"deep_copy": True}, 5),
        "update_campaign": ("campaign", "456", {"name": "Renamed campaign", "spend_cap": 12000}, 1),
        "update_adset": ("adset", "123", {"name": "Renamed set", "targeting": {
            "geo_locations": {"countries": ["ES", "FR"]}, "age_min": 21, "age_max": 60, "genders": [1, 2]},
            "start_time": "2030-01-01T12:00:00+01:00", "end_time": "2030-01-30T12:00:00+01:00",
            "dsa_beneficiary": "Synthetic beneficiary", "dsa_payor": "Synthetic payor"}, 1),
        "update_ad": ("ad", None, {"name": "Renamed ad", "creative": {"creative_id": "555"},
            "conversion_domain": "example.invalid", "display_sequence": 2}, 1),
        "update_ad_creative": ("ad", None, {"message": "Only this ad changes", "headline": "Copied creative"}, 2),
    }
    writes, first = 0, None
    with httpx.Client(timeout=30, trust_env=False) as driver:
        def tick(kind):
            response = driver.post(os.environ["META_WRITE_C2_DRIVER_URL"] + "/tick", json={"kind": kind})
            assert response.status_code == 200, response.text
            return response.json()
        for fixture in fixtures:
            pair = authorize(client, fixture)
            token, action = pair["access_token"], fixture["action"]
            scope = {"workspace_slug": fixture["workspace_slug"], "project_id": fixture["project_id"]}
            kind, key, parameters, count = cases[action]
            key = key or (fixture["account_id"] if kind == "account" else fixture["ad_id"])
            queued = _call(client, token, "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
                "account_id": fixture["account_id"], "action": action, "target": {"kind": kind, "id": key}, "parameters": parameters})
            assert len(tick("preview")["writes"]) == writes
            ready = _call(client, token, "get_analysis_meta_write_preview", {**scope, "preview_id": queued["preview_id"]})
            assert ready["state"] == "ready", ready
            assert len(ready["diff"]) == len(ready["plan"]["steps"]) == count
            confirmation = {**scope, "request_id": str(uuid.uuid4()), "preview_id": ready["preview_id"], "confirm_token": ready["confirm_token"]}
            operation = _call(client, token, "confirm_analysis_meta_write", confirmation)
            for _ in range(count):
                writes += 1
                state = tick("execute")
                assert len(state["writes"]) == writes, (action, state)
            result = _call(client, token, "get_analysis_meta_write", {**scope, "operation_id": operation["operation_id"]})
            assert result["state"] == "succeeded", result
            assert result["actor_id"] == fixture["user_id"]
            assert all(step["state"] == "succeeded" and len(step["known_ids"]) == 1 for step in result["steps"])
            assert len({event["details"]["step_id"] for event in result["events"] if event["kind"] == "authorized_to_send"}) == count
            assert _call(client, token, "confirm_analysis_meta_write", confirmation)["operation_id"] == operation["operation_id"]
            state = tick("execute")
            assert len(state["writes"]) == writes
            assert all(row["fields"]["status"] == "PAUSED" for row in state["writes"] if row["kind"] != "creative")
            if action == "update_ad_creative":
                rows = {(row["kind"], row["id"]): row for row in state["objects"][fixture["external_account_id"]]}
                assert rows[("creative", "555")]["fields"]["message"] == "Original"
                assert rows[("ad", "790")]["fields"]["creative_id"] == "555"
                assert rows[("ad", "789")]["fields"]["creative_id"] != "555"
            if first is None:
                first = fixture, pair, scope
        assert writes == 21
        fixture, pair, scope = first
        queued = _call(client, pair["access_token"], "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
            "account_id": fixture["account_id"], "action": "create_ad", "target": {"kind": "adset", "id": "123"},
            "parameters": {"name": "Interrupted child", "creative": creative}})
        tick("preview")
        ready = _call(client, pair["access_token"], "get_analysis_meta_write_preview", {**scope, "preview_id": queued["preview_id"]})
        _call(client, pair["access_token"], "confirm_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
            "preview_id": ready["preview_id"], "confirm_token": ready["confirm_token"]})
        assert len(tick("execute")["writes"]) == 22
        assert client.post("/oauth/revoke", data={"token": pair["refresh_token"]}).status_code == 200
        assert len(tick("execute")["writes"]) == 22
