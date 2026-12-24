"""Existing wall tools expose review facts without inventing another selection."""
import pytest

from test_oauth import _register, _tokens, _call
from test_m3_tools import native, BASE, PROJECT
from test_m3_analysis_compact import wall_page
from plane_mcp.tools._analysis_review import public_readings


@pytest.mark.parametrize("tool,view", [("get_analysis_wall", None), ("get_analysis_wall_readings", None),
    ("get_analysis_workspace_wall", "wall"), ("get_analysis_workspace_wall", "readings")])
def test_attention_field_preserves_native_money_reference_quiet_without_retired_history(client, native, tool, view):
    page = wall_page()
    page["results"] = page["results"][:1]
    row = page["results"][0]
    row["project_id"] = PROJECT
    row["verdict"] = {"class": "bad", "cause": None, "trend": None}
    metric = row["metrics"][0]
    metric["verdict"] = row["verdict"]
    metric["attention"] = {"at_stake": "43.00", "reference": "20.00", "reference_line": "vo", "quiet": False,
        "change": {"previous": "good", "current": "bad", "since": "2026-10-14"}}
    workspace = tool == "get_analysis_workspace_wall"
    scope = "" if workspace else f"projects/{PROJECT}/"
    suffix = "readings/" if tool == "get_analysis_wall_readings" or view == "readings" else ""
    path = f"/api/v1/workspaces/synthetic/{scope}analysis/user/wall/{suffix}"
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {"workspace_slug": "synthetic", "project_ids": [PROJECT], "view": view} if workspace else BASE
    result = _call(client, token, tool, {**args, "limit": 20,
        "filters": {"order": "attention"}, "fields": ["name", "client", "verdict", "attention"]})
    attention = result["results"][0]["attention"]
    assert all(attention[key] == (None if key == "change" else value) for key, value in metric["attention"].items())
    assert attention["verdict"] == public_readings({"verdict":row["verdict"]})["verdict"]
    assert attention["reason"].startswith("No Jev reading") and "reference" not in attention["reason"]
    assert result["next_cursor"] == page["next_cursor"]
    assert len(native["calls"]) == 1 and native["calls"][0].url.params["order"] == "attention"
    assert native["calls"][0].url.params["limit"] == "20"


def test_ad_url_uses_configured_plane_origin_and_native_project(client, native, monkeypatch):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), "plane_public_url", "https://plane.synthetic.invalid/plane/")
    page = wall_page()
    page["results"] = page["results"][:1]
    page["results"][0]["project_id"] = PROJECT
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["name", "ad_url"]})
    assert result["results"][0]["ad_url"] == (
        f"https://plane.synthetic.invalid/plane/synthetic/projects/{PROJECT}/analysis/{page['results'][0]['id']}")
    assert len(native["calls"]) == 1


def test_attention_requests_optional_native_history_without_losing_card_series(client, native):
    page = wall_page()
    page["results"] = page["results"][:1]
    page["results"][0]["metrics"][0]["attention"] = {
        "at_stake": "0.00", "reference": None, "reference_line": None, "quiet": True}
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/"
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["attention"],
        "filters": {"include": "card_series"}})
    assert set(native["calls"][0].url.params["include"].split(",")) == {"card_series", "attention_history"}
    attention = result["results"][0]["attention"]
    assert attention["at_stake"] == "0.00" and attention["reference"] is None and attention["quiet"]
    assert "change" not in attention  # an older backend must not imply a date


def test_incompatible_groups_keep_separate_attention_and_native_missing_values(client, native):
    from copy import deepcopy
    page = wall_page()
    page["results"] = page["results"][:1]
    row = page["results"][0]
    first = row["metrics"][0]
    first["attention"] = {"at_stake": "0.00", "reference": None, "reference_line": None, "quiet": False, "change": None}
    second = deepcopy(first)
    second["currency"] = "USD"
    second["attention"] = {"at_stake": "99.50", "reference": "12.00", "quiet": True}
    row["metrics"] = [first, second]
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["attention"]})
    projected = result["results"][0]
    assert projected["attention"] is None
    assert projected["metrics"][0]["attention"]["at_stake"] == "0.00"
    assert projected["metrics"][0]["attention"]["reference"] is None
    assert projected["metrics"][0]["attention"]["change"] is None
    assert projected["metrics"][1]["attention"]["at_stake"] == "99.50"
    assert projected["metrics"][1]["attention"]["quiet"]
    assert [result["contexts"][m["context"]]["currency"] for m in projected["metrics"]] == ["EUR", "USD"]


def test_legacy_worsening_trend_is_not_described_as_a_good_ad(client, native):
    page = wall_page()
    page["results"] = page["results"][:1]
    metric = page["results"][0]["metrics"][0]
    metric["verdict"] = {"class": "good", "trend": "worsening", "cause": {"code": "synthetic-cause"}}
    metric["attention"] = {"at_stake": "0.00", "reference": "25.00", "quiet": False}
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["attention"]})
    attention = result["results"][0]["attention"]
    assert attention["reason"].startswith("No Jev reading")
    assert "worsening" not in attention["reason"].lower()
    assert attention["verdict"] == public_readings({"verdict":metric["verdict"]})["verdict"]


@pytest.mark.parametrize("project", [PROJECT, None])
def test_ad_url_falls_back_to_native_project_and_stays_null_when_unknown(client, native, project):
    page = {"project_id": project, "results": [{"id": "synthetic-ad", "metrics": [{}]}]}
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["ad_url", "attention"]})
    row = result["results"][0]
    assert row["attention"] is None  # unknown is not zero spend or a review claim
    if project:
        assert row["ad_url"].endswith(f"/synthetic/projects/{PROJECT}/analysis/synthetic-ad")
    else:
        assert row["ad_url"] is None


def test_ad_url_preserves_the_wall_period_using_existing_ui_parameters(client, native):
    from urllib.parse import urlsplit, parse_qs
    page = {"project_id": PROJECT, "results": [{"id": "synthetic-ad", "metrics": []}]}
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    selection = {"period": "custom", "from": "2026-09-01", "to": "2026-09-30"}
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["ad_url"],
        "filters": {**selection, "order": "attention"}})
    assert parse_qs(urlsplit(result["results"][0]["ad_url"]).query) == {key: [value] for key, value in selection.items()}
    assert len(native["calls"]) == 1
