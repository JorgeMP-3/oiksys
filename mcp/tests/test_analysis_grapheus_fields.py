"""Analysis compact fields expose the native linked piece without another read."""
import pytest

from test_oauth import _register, _tokens, _call, _rpc
from test_m3_tools import native, BASE, PROJECT, ITEM, AD
from test_m3_analysis_compact import wall_page


def test_wall_can_select_native_grapheus_state_date_and_url(client, native):
    page = wall_page()
    page["results"] = page["results"][:1]
    piece = {"state": "generating_proposal", "updated_at": "2026-10-16T15:34:00Z",
             "url": f"/synthetic/projects/{PROJECT}/issues/{ITEM}"}
    page["results"][0]["work_item"]["grapheus"] = piece
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/"
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["name", "grapheus"]})
    assert result["results"] == [{"id": page["results"][0]["id"],
                                   "name": page["results"][0]["name"], "grapheus": piece}]
    assert result["next_cursor"] == page["next_cursor"]
    assert len(native["calls"]) == 1
    assert set(native["calls"][0].url.params) == {"limit"}


def test_ad_fields_select_the_linked_piece_and_keep_the_native_envelope(client, native):
    piece = {"state": "production", "updated_at": "2026-10-16T15:34:00Z",
             "url": f"/synthetic/projects/{PROJECT}/issues/{ITEM}"}
    value = {"schema": "analysis.ads.v1", "project_id": PROJECT, "mode": "legacy",
             "account": {"id": "account-id", "currency": "EUR"},
             "ad": {"id": AD, "name": "Synthetic ad", "creative": {"images": ["large-image"]},
                    "work_item": {"id": ITEM, "grapheus": piece}}}
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/{AD}/"
    native["routes"][("GET", path)] = value
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD, "fields": ["name", "grapheus"]})
    assert result == {"schema": value["schema"], "project_id": PROJECT, "mode": "legacy",
                      "ad": {"id": AD, "name": "Synthetic ad", "grapheus": piece}}
    assert len(native["calls"]) == 1 and not native["calls"][0].url.params


def native_row(native, tool, row):
    prefix = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/"
    if tool == "get_analysis_ad":
        value = {"schema": "analysis.ads.v1", "project_id": PROJECT, "mode": "legacy", "ad": row}
        args, path = {**BASE, "ad_id": AD}, prefix + f"ads/{AD}/"
    else:
        value = {"schema": "analysis.wall.v1", "project_id": PROJECT, "results": [row], "next_cursor": None}
        args, path = BASE, prefix + "wall/"
    native["routes"][("GET", path)] = value
    return args, value


@pytest.mark.parametrize("tool", ["get_analysis_wall", "get_analysis_ad"])
@pytest.mark.parametrize("state", ["briefing", "proposal_review", "production", "needs_attention", "future_native_phase"])
def test_phases_are_native_facts_without_publication_or_delivery_claims(client, native, tool, state):
    piece = {"state": state, "updated_at": "2026-10-16T15:34:00Z",
             "url": f"/synthetic/projects/{PROJECT}/issues/{ITEM}", "future_extra": "not a compact column"}
    row = {"id": AD, "work_item": {"id": ITEM, "grapheus": piece}}
    args, _ = native_row(native, tool, row)
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, tool, {**args, "fields": ["grapheus"]})
    ad = result["ad"] if tool == "get_analysis_ad" else result["results"][0]
    assert ad == {"id": AD, "grapheus": {key: piece[key] for key in ("state", "updated_at", "url")}}
    assert len(native["calls"]) == 1


@pytest.mark.parametrize("tool", ["get_analysis_wall", "get_analysis_ad"])
@pytest.mark.parametrize("link", [{}, {"work_item": None}, {"work_item": {"id": ITEM}},
                                 {"work_item": {"id": ITEM, "grapheus": None}}])
def test_missing_or_unreadable_piece_stays_null_without_a_fallback_request(client, native, tool, link):
    args, _ = native_row(native, tool, {"id": AD, **link})
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, tool, {**args, "fields": ["grapheus"]})
    ad = result["ad"] if tool == "get_analysis_ad" else result["results"][0]
    assert ad == {"id": AD, "grapheus": None}
    assert len(native["calls"]) == 1


@pytest.mark.parametrize("tool", ["get_analysis_wall", "get_analysis_ad"])
def test_fields_cannot_be_combined_with_detail_and_do_not_send_http(client, native, tool):
    args, _ = native_row(native, tool, {"id": AD})
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": tool, "arguments": {
        **args, "fields": ["grapheus"], "detail": True}}).json()["result"]
    assert result["isError"] and "detail=true" in result["content"][0]["text"]
    assert native["calls"] == []


def test_ad_without_fields_keeps_account_creative_link_and_native_metadata(client, native):
    row = {"id": AD, "name": "Synthetic ad", "creative": {"images": ["image-reference"]},
           "work_item": {"id": ITEM, "grapheus": None}}
    args, value = native_row(native, "get_analysis_ad", row)
    value["account"] = {"id": "account-id", "currency": "EUR"}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    assert _call(client, token, "get_analysis_ad", args) == value
    assert _call(client, token, "get_analysis_ad", {**args, "detail": True}) == value


def test_wall_defaults_stay_small_and_do_not_opt_into_grapheus(client, native):
    args, _ = native_row(native, "get_analysis_wall", {"id": AD, "work_item": {"id": ITEM, "grapheus": {
        "state": "production", "updated_at": "2026-10-16T15:34:00Z", "url": "/native-item"}}})
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", args)
    assert "grapheus" not in result["results"][0]


@pytest.mark.parametrize("tool", ["get_analysis_wall", "get_analysis_ad"])
def test_native_denial_cannot_be_bypassed_by_selecting_grapheus(client, native, tool):
    args, _ = native_row(native, tool, {"id": AD})
    native["status"] = 403
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": tool, "arguments": {
        **args, "fields": ["grapheus"]}}).json()["result"]
    assert result["isError"] and "must not be disclosed" not in str(result)
    assert len(native["calls"]) == 1


def test_catalog_explains_the_field_in_both_existing_tools(client):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    tools = {tool["name"]: tool for tool in _rpc(client, token, "tools/list").json()["result"]["tools"]}
    for name in ("get_analysis_wall", "get_analysis_ad"):
        tool = tools[name]
        assert "grapheus" in tool["inputSchema"]["properties"]["fields"]["anyOf"][0]["items"]["enum"]
        assert "which ads already have a new Grapheus piece in progress or delivered" in tool["description"]
        assert "not published on Meta" in tool["description"]
        assert tool["annotations"]["readOnlyHint"]
