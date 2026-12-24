"""C3 native OAuth → Plane → private HTTP worker → fake provider only."""
import json
import os
import time
import uuid
from pathlib import Path

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from test_oauth import _call
from test_meta_write_c2_native_e2e import authorize

pytestmark = pytest.mark.skipif(not os.environ.get("META_WRITE_C3_PLANE_URL"), reason="private C3 HTTP fixture required")


def test_media_and_social_actions_cross_native_oauth_and_private_http_once(client, monkeypatch):
    fixtures = json.loads(Path("/app/mcp-fixture/fixture-c3.json").read_text())
    monkeypatch.setattr(plane, "transport", None)
    for name in ("plane_base_url", "plane_public_url"):
        monkeypatch.setattr(get_settings(), name, os.environ["META_WRITE_C3_PLANE_URL"])
    writes = 0
    with httpx.Client(timeout=30, trust_env=False) as driver:
        def tick(kind="execute", restart=False):
            response = driver.post(os.environ["META_WRITE_C3_DRIVER_URL"] + ("/restart" if restart else "/tick"), json={"kind": kind})
            assert response.status_code == 200, response.text
            return response.json()
        for fixture in fixtures:
            token = authorize(client, fixture)["access_token"]
            scope = {"workspace_slug": fixture["workspace_slug"], "project_id": fixture["project_id"]}
            action = fixture["action"]
            resource = {"file_asset_id": fixture["file_asset_id"]}
            parameters = {"create_ad_image": {"resources": [resource]},
                "create_ad_video": {"resource": resource, "name": "Synthetic video"},
                "boost_post": {"post_id": "456_789", "name": "Boost"},
                "set_page_welcome_message": {"welcome_message": "New greeting"}}[action]
            target = {"kind": "adset", "id": "20"} if action == "boost_post" else {"kind": "ad", "id": fixture["ad_id"]} if action == "set_page_welcome_message" else {"kind": "account", "id": fixture["account_id"]}
            queued = _call(client, token, "preview_analysis_meta_write", {**scope, "request_id": str(uuid.uuid4()),
                "account_id": fixture["account_id"], "action": action, "target": target, "parameters": parameters})
            assert len(tick("preview")["writes"]) == writes
            ready = _call(client, token, "get_analysis_meta_write_preview", {**scope, "preview_id": queued["preview_id"]})
            assert ready["state"] == "ready", ready
            confirmation = {**scope, "request_id": str(uuid.uuid4()), "preview_id": ready["preview_id"], "confirm_token": ready["confirm_token"]}
            operation = _call(client, token, "confirm_analysis_meta_write", confirmation)
            for _ in range(1 if action in ("create_ad_image", "create_ad_video") else 2):
                writes += 1
                state = tick()
                assert len(state["writes"]) == writes, (action, state)
            result = _call(client, token, "get_analysis_meta_write", {**scope, "operation_id": operation["operation_id"]})
            if action == "create_ad_video":
                assert result["state"] == "processing" and result["steps"][0]["known_ids"] == [{"kind": "video", "id": "9001"}], result
                observations = state["observations"]
                assert observations == 1
                assert tick(restart=True)["observations"] == observations
                assert tick()["observations"] == observations
                time.sleep(11)
                state = tick()
                assert len(state["writes"]) == writes and state["observations"] == 2
                result = _call(client, token, "get_analysis_meta_write", {**scope, "operation_id": operation["operation_id"]})
            assert result["state"] == "succeeded", result
            assert result["actor_id"] == fixture["user_id"]
            assert all(step["state"] == "succeeded" and len(step["known_ids"]) == 1 for step in result["steps"])
            assert _call(client, token, "confirm_analysis_meta_write", confirmation)["operation_id"] == operation["operation_id"]
            assert len(tick()["writes"]) == writes
            if action in ("create_ad_image", "create_ad_video"):
                assert state["writes"][-1]["sha256"] == fixture["sha256"]
            if action == "boost_post":
                assert state["writes"][-1]["kind"] == "ad" and state["writes"][-1]["fields"]["status"] == "PAUSED"
            if action == "set_page_welcome_message":
                rows = {(row["kind"], row["id"]): row for row in state["objects"][fixture["external_account_id"]]}
                assert rows[("creative", "30")]["fields"]["welcome_message"] == "Old greeting"
                assert rows[("ad", "790")]["fields"]["creative_id"] == "30"
                assert rows[("ad", "789")]["fields"]["creative_id"] != "30"
                assert state["writes"][-2]["fields"]["welcome_message"] == "New greeting"
        assert writes == 6
