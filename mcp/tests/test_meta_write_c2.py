"""C2 closed authoring inputs through OAuth and the public MCP boundary."""
import json
import uuid

import pytest

from test_oauth import _tokens, _register, _call, _rpc


def test_targeting_keeps_explicit_placements_closed_and_unique():
    from pydantic import ValidationError
    from plane_mcp.meta_write_c2_schema import Targeting
    value = dict(geo_locations={"countries": ["ES"]}, publisher_platforms=["facebook", "instagram"],
        facebook_positions=["feed"], instagram_positions=["stream", "story"])
    assert Targeting.model_validate(value).model_dump(exclude_none=True) == value
    for changes in ({"publisher_platforms": ["automatic"]}, {"facebook_positions": ["feed", "feed"]},
            {"instagram_positions": ["feed"]}, {"facebook_positions": None}):
        with pytest.raises(ValidationError):
            Targeting.model_validate(value | changes)


def test_create_campaign_is_typed_and_only_creates_paused(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    account = str(uuid.uuid4())
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": account, "action": "create_campaign", "target": {"kind": "account", "id": account},
        "parameters": {"name": "Synthetic C2", "objective": "OUTCOME_LEADS", "daily_budget": 2000}}
    _call(client, access, "preview_analysis_meta_write", arguments)
    sent = [r for r in simulated_plane["requests"] if "/analysis/meta/" in r.url.path]
    assert len(sent) == 1
    assert json.loads(sent[0].content)["parameters"]["status"] == "PAUSED"
    for field, value in (("status", "ACTIVE"), ("extra_params", {"status": "ACTIVE"})):
        rejected = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write",
            "arguments": {**arguments, "parameters": {**arguments["parameters"], field: value}}})
        assert rejected.json()["result"]["isError"] is True
    assert len([r for r in simulated_plane["requests"] if "/analysis/meta/" in r.url.path]) == 1


@pytest.mark.parametrize("action,kind,parameters", [
    ("create_adset", "campaign", {"name": "Child", "optimization_goal": "LEAD_GENERATION", "billing_event": "IMPRESSIONS",
        "targeting": {"geo_locations": {"countries": ["ES"]}}, "daily_budget": 2000}),
    ("create_ad", "adset", {"name": "New ad", "creative_id": "77"}),
    ("duplicate_adset", "adset", {}), ("update_campaign", "campaign", {"name": "Renamed"}),
    ("update_adset", "adset", {"name": "Renamed"}), ("update_ad", "ad", {"name": "Renamed"}),
    ("update_ad_creative", "ad", {"message": "New copy"})])
def test_c2_actions_use_closed_personal_inputs(client, simulated_plane, action, kind, parameters):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": action, "target": {"kind": kind,
        "id": str(uuid.uuid4()) if kind == "ad" else "456"}, "parameters": parameters}
    _call(client, access, "preview_analysis_meta_write", arguments)
    request = [r for r in simulated_plane["requests"] if "/analysis/meta/" in r.url.path][-1]
    sent = json.loads(request.content)
    assert sent["action"] == action and sent["target"] == arguments["target"]
    if action.startswith("create_"):
        assert sent["parameters"]["status"] == "PAUSED"
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        **arguments, "parameters": {**parameters, "extra_params": {"status": "ACTIVE"}}}})
    assert denied.json()["result"]["isError"] is True


@pytest.mark.parametrize("link", ["http://example.invalid/", "https://user:password@example.invalid/", "https://example.invalid/a b"])
def test_creative_links_are_rejected_before_personal_http(client, simulated_plane, link):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    response = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        "workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": "update_ad_creative", "target": {"kind": "ad", "id": str(uuid.uuid4())},
        "parameters": {"link": link}}})
    assert response.json()["result"]["isError"] is True
    assert not [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
