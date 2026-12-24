"""M3 tools cross OAuth/MCP and the simulated Plane HTTP boundary."""
import json
from uuid import UUID

import httpx
import pytest

from plane_mcp import plane
from test_oauth import _register, _tokens, _call, _rpc

PROJECT = "11111111-1111-4111-8111-111111111111"
ITEM = "22222222-2222-4222-8222-222222222222"
AD = "33333333-3333-4333-8333-333333333333"
EXECUTION = "44444444-4444-4444-8444-444444444444"
BASE = {"workspace_slug": "synthetic", "project_id": PROJECT}


def test_briefing_price_mapping_crosses_oauth_without_rewriting_sources(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    mapping = {'precio_entero': {'source': 'calculations.derived.monthly_payment', 'format': 'integer'},
               'precio_decimales': {'source': 'calculations.derived.monthly_payment', 'format': 'decimals'},
               'precio_prefijo': {'literal': 'Desde'}}
    body = dict(request_id=AD, expected_revision=1, expected_issue_revision='2026-10-16T12:00:00Z',
                resource_version_id=EXECUTION, format='1080x1080', briefing_text='Oferta',
                confirmed_fields={'precio_entero': '252', 'precio_decimales': '10'},
                attachment_ids=[], offer_price_mapping=mapping)
    result = _call(client, token, 'save_grapheus_briefing', {**BASE, 'work_item_id': ITEM, 'body': body})
    assert native['calls'], result
    sent = native['calls'][-1]
    assert sent.method == 'POST' and sent.url.path.endswith('/grapheus/briefing/')
    assert json.loads(sent.content) == body


@pytest.fixture
def native(monkeypatch, simulated_plane):
    previous = plane.transport.handler
    state = {"calls": [], "routes": {}, "status": 200}
    def respond(request):
        if request.url.path.startswith("/auth/"):
            return previous(request)
        assert request.headers["x-api-key"].startswith("plane_api_")
        state["calls"].append(request)
        if state["status"] != 200:
            return httpx.Response(state["status"], json={"private": "must not be disclosed"})
        key = (request.method, request.url.path)
        if key in state["routes"]:
            return httpx.Response(200, json=state["routes"][key])
        if "/analysis/user/ads/" in request.url.path:
            return httpx.Response(200, json={"schema": "analysis.ad.v1", "ad": {"id": AD, "name": "Synthetic ad",
                "metrics": {"spend": "12.00", "leads": 3}, "verdict": {"class": "good"}}, "can_link": True})
        return httpx.Response(200, json={"results": [], "has_more": False, "next_cursor": None})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    return state


def test_analysis_detail_is_structured_and_preserves_metrics(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD})
    assert result["ad"]["id"] == AD
    assert result["ad"]["metrics"]["leads"] == 3
    assert result["ad"]["verdict"]["class"] == "unknown"  # No saved Jev projection in this legacy fixture.
    assert native["calls"][-1].url.path == f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/{AD}/"


@pytest.mark.parametrize("name,args,suffix,workspace", [
    ("list_analysis_clients", {}, "projects/", True),
    ("list_analysis_ads", {}, "ads/", False),
    ("get_analysis_totals", {}, "totals/", False),
    ("get_analysis_totals", {"ad_id": AD}, f"ads/{AD}/totals/", False),
    ("get_analysis_series", {}, "series/", False),
    ("get_analysis_series", {"ad_id": AD}, f"ads/{AD}/series/", False),
    ("get_analysis_wall", {}, "wall/", False),
    ("get_analysis_wall_readings", {}, "wall/readings/", False),
    ("get_analysis_wall_series", {}, "wall/series/", False),
    ("get_analysis_workspace_wall", {"project_ids": [PROJECT]}, "wall/", True),
    ("list_analysis_history", {}, "history/", False),
    ("get_analysis_dealer_results", {}, "dealer-results/", False),
    ("get_analysis_crm_gap_alert", {"from_date": "2026-10-14", "to_date": "2026-10-20"}, "crm/gap-alert/", False),
    ("get_analysis_ad_link", {"ad_id": AD}, f"ads/{AD}/link/", False),
    ("get_analysis_verdict_settings", {}, "verdict-settings/", False),
])
def test_analysis_read_catalog_routes_to_the_person_surface(client, native, name, args, suffix, workspace):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, name, {**({"workspace_slug": "synthetic"} if workspace else BASE), **args})
    assert isinstance(result, dict)
    prefix = "/api/v1/workspaces/synthetic/" + ("" if workspace else f"projects/{PROJECT}/")
    assert native["calls"][-1].method == "GET"
    assert native["calls"][-1].url.path == prefix + "analysis/user/" + suffix


def test_crm_gap_alert_reads_the_period_and_hides_a_disabled_flag(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "from_date": "2026-10-14", "to_date": "2026-10-20"}
    _call(client, token, "get_analysis_crm_gap_alert", args)
    assert dict(native["calls"][-1].url.params) == {"from": "2026-10-14", "to": "2026-10-20"}
    native["status"] = 404
    result = _call(client, token, "get_analysis_crm_gap_alert", args)
    assert result["status"] == "unavailable" and "private" not in json.dumps(result)


@pytest.mark.parametrize("name,args,suffix,method", [
    ("link_analysis_ad", {"ad_id": AD, "work_item_id": ITEM, "expected_revision": 2, "request_id": EXECUTION}, f"ads/{AD}/link/", "POST"),
    ("unlink_analysis_ad", {"ad_id": AD, "expected_revision": 2, "request_id": EXECUTION}, f"ads/{AD}/link/", "POST"),
    ("update_analysis_verdict_settings", {"scope": "mine", "values": {"cpl_target": "10"}}, "verdict-settings/", "PUT"),
])
def test_analysis_writes_record_the_action_and_route_correctly(client, native, name, args, suffix, method):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction, AgentConnection
    prefix = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/"
    native["routes"][("GET", prefix + f"ads/{AD}/link/")] = {"work_item": {"id": ITEM}, "link_revision": 2, "link_state": "linked"}
    values = dict.fromkeys(("cpl_target", "burning_multiplier", "warn_multiplier", "cpl_target_vn", "cpl_target_vo", "cpl_target_posventa"))
    native["routes"][("GET", prefix + "verdict-settings/")] = {"mine": values, "project": values}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        assert connection.allow_delete is False
        if name == 'unlink_analysis_ad':
            from plane_mcp.models import AgentPolicy
            connection.allow_delete = True
            policy = session.get(AgentPolicy, connection.user_id) or AgentPolicy(user_id=connection.user_id)
            policy.allow_delete = True
            session.add(connection); session.add(policy); session.commit()
    if name == 'unlink_analysis_ad':
        preview = _call(client, token, name, {**BASE, **args})
        args = {**args, 'confirm_token': preview['confirm_token']}
    result = _call(client, token, name, {**BASE, **args})
    assert result["undoable"] is False
    assert native["calls"][-1].method == method
    assert native["calls"][-1].url.path == prefix + suffix
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.status == "applied"
        assert action.id == result["action_id"]
        assert action.area == "analysis" and action.user_id == "person-a"
        assert action.undo_data is None
        if name == "unlink_analysis_ad":
            assert "previous state" in action.summary
            assert ITEM in action.summary


@pytest.mark.parametrize("name,args,suffix,scope", [
    ("get_grapheus_latest_execution", {}, "executions/latest/", "item"),
    ("get_grapheus_execution", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/", "item"),
    ("get_grapheus_http_execution", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/", "item"),
    ("get_grapheus_http_execution", {"execution_id": EXECUTION, "package": True}, f"http-packages/{EXECUTION}/", "item"),
    ("list_grapheus_deliveries", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/deliveries/", "item"),
    ("get_grapheus_delivery", {"execution_id": EXECUTION, "package_id": AD}, f"http-tracer/{EXECUTION}/deliveries/{AD}/", "item"),
    ("get_grapheus_briefing", {}, "briefing/", "item"),
    ("get_grapheus_conversation", {}, "conversation/", "item"),
    ("list_grapheus_messages", {}, "conversation/messages/", "item"),
    ("list_grapheus_events", {}, "conversation/events/", "item"),
    ("get_grapheus_context_updates", {}, "conversation/context-updates/", "item"),
    ("list_grapheus_resources", {}, "resources/", "project"),
    ("get_grapheus_resource", {"version_id": AD}, f"resources/{AD}/", "project"),
    ("get_grapheus_resource_inspection", {"version_id": AD}, f"resources/{AD}/inspection/", "project"),
    ("list_grapheus_resource_kits", {}, "resource-kits/", "project"),
    ("get_grapheus_resource_kit", {"version_id": AD}, f"resource-kits/{AD}/", "project"),
    ("list_grapheus_resource_defaults", {}, "resource-defaults/", "project"),
    ("get_grapheus_resource_default", {"version_id": AD}, f"resource-defaults/{AD}/", "project"),
    ("get_grapheus_resource_default", {"version_id": AD, "resolve": True, "resource_version_ids": [ITEM]}, f"resource-defaults/{AD}/resolution/", "project"),
    ("list_grapheus_executions", {}, "executions/", "workspace"),
    ("get_grapheus_workspace_execution", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/", "workspace"),
    ("list_grapheus_prompt_snapshots", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/prompt-snapshots/", "workspace"),
    ("get_grapheus_corrections", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/corrections/", "item"),
    ("get_grapheus_formats", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/formats/", "item"),
])
def test_grapheus_read_catalog_returns_structured_metadata(client, native, name, args, suffix, scope):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    common = {"workspace_slug": "synthetic"}
    prefix = "/api/v1/workspaces/synthetic/"
    if scope in ("item", "project"):
        common["project_id"] = PROJECT
        prefix += f"projects/{PROJECT}/"
    if scope == "item":
        common["work_item_id"] = ITEM
        prefix += f"issues/{ITEM}/"
    value = _call(client, token, name, {**common, **args})
    assert isinstance(value, dict)
    assert native["calls"][-1].method == "GET"
    assert native["calls"][-1].url.path == prefix + "grapheus/" + suffix


@pytest.mark.parametrize("name,args,suffix,scope", [
    ("prepare_grapheus_proposal", {}, "prepare-proposal/", "item"),
    ("start_grapheus_http_tracer", {}, "http-tracer/", "item"),
    ("decide_grapheus_master", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/master-decision/", "workspace"),
    ("decide_grapheus_master", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/master-decision/", "item"),
    ("correct_grapheus_master", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/master-correction/", "workspace"),
    ("correct_grapheus_master", {"execution_id": EXECUTION}, f"executions/{EXECUTION}/master-correction/", "item"),
    ("retry_grapheus_format", {"execution_id": EXECUTION, "format_name": "square"}, f"executions/{EXECUTION}/branches/square/retry/", "workspace"),
    ("retry_grapheus_format", {"execution_id": EXECUTION, "format_name": "square"}, f"executions/{EXECUTION}/branches/square/retry/", "item"),
    ("submit_grapheus_correction", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/corrections/", "item"),
    ("submit_grapheus_formats", {"execution_id": EXECUTION}, f"http-tracer/{EXECUTION}/formats/", "item"),
    ("save_grapheus_briefing", {}, "briefing/", "item"),
    ("command_grapheus_briefing", {}, "briefing/commands/", "item"),
    ("send_grapheus_message", {}, "conversation/messages/", "item"),
    ("command_grapheus_conversation", {}, "conversation/commands/", "item"),
    ("cancel_grapheus_delivery", {"execution_id": EXECUTION, "package_id": AD}, f"http-tracer/{EXECUTION}/deliveries/{AD}/cancel/", "item"),
])
def test_grapheus_writes_are_pending_before_plane_and_recorded_after(client, native, monkeypatch, name, args, suffix, scope):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    original = plane.transport.handler
    def respond(request):
        if request.method == "POST" and request.url.path.startswith("/api/v1/"):
            with Session(_engine) as session:
                action = session.exec(select(AgentAction)).one()
                assert action.status == "pending" and action.tool == name
        return original(request)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    common = {"workspace_slug": "synthetic"}
    prefix = "/api/v1/workspaces/synthetic/"
    if scope == "item":
        common.update(project_id=PROJECT, work_item_id=ITEM)
        prefix += f"projects/{PROJECT}/issues/{ITEM}/"
    token = _tokens(client, _register(client), "person-a")["access_token"]
    body = {"request_id": AD, "expected_revision": 1}
    if name == "start_grapheus_http_tracer":
        body = {"expected_revision": "2026-10-15T08:00:00.000000Z", "fields": {"headline": "Offer", "amount": "557 €", "legal": "Terms"}}
    elif name == "command_grapheus_briefing":
        body["action"] = "ready_for_design"
    elif name == "save_grapheus_briefing":
        body.update(expected_issue_revision="2026-10-15T08:00:00.000000Z", resource_version_id=None,
                    format="square", briefing_text="Offer", confirmed_fields={}, attachment_ids=[])
    elif name == "prepare_grapheus_proposal":
        import hashlib
        briefing = {"objective": "Offer", "audience": "Drivers", "message": "557 €"}
        body = {"expected_revision": "2026-10-15T08:00:00.000000Z", "provider": "synthetic",
                "pipeline_version": "grapheus-s1.synthetic.v1", "transition": {"from": "Briefing", "to": "Diseño"},
                "briefing": briefing, "briefing_hash": hashlib.sha256(json.dumps(briefing, sort_keys=True,
                    ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(), "asset_ids": []}
    result = _call(client, token, name, {**common, **args, "body": body})
    assert result["undoable"] is False
    assert native["calls"][-1].method == "POST"
    assert native["calls"][-1].url.path == prefix + "grapheus/" + suffix
    assert json.loads(native["calls"][-1].content) == body
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.status == "applied" and action.area == "grapheus"
        assert action.user_id == "person-a" and action.id == result["action_id"]


def test_m3_discovery_has_structured_output_annotations_and_excludes_human_routes(client):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    catalog = _rpc(client, token, "tools/list").json()["result"]["tools"]
    tools = {tool["name"]: tool for tool in catalog if "analysis" in tool["name"] or "grapheus" in tool["name"]}
    writes = {"preview_analysis_meta_write", "get_analysis_meta_write_preview",
              "confirm_analysis_meta_write", "get_analysis_meta_write"}
    assert writes <= tools.keys()
    assert "get_analysis_accuracy" in tools
    assert tools["get_analysis_accuracy"]["annotations"]["readOnlyHint"] is True
    assert "list_analysis_proposals" in tools
    assert tools["list_analysis_proposals"]["annotations"]["readOnlyHint"] is True
    assert 'get_analysis_creative_patterns' in tools
    assert tools['get_analysis_creative_patterns']['annotations']['readOnlyHint'] is True
    assert tools['get_analysis_crm_gap_alert']['annotations']['readOnlyHint'] is True
    assert tools['get_analysis_ingestion_health']['annotations']['readOnlyHint'] is True
    assert len(tools) == 84
    assert tools['download_grapheus_resource_kit']['annotations']['readOnlyHint'] is True
    assert set(tools['download_grapheus_resource_kit']['inputSchema']['required']) == {'workspace_slug', 'project_id', 'version_id'}
    assert {'register_grapheus_resource', 'create_grapheus_resource_kit',
            'command_grapheus_resource', 'command_grapheus_resource_kit',
            'get_grapheus_project_settings', 'update_grapheus_project_settings',
            'list_grapheus_project_settings_history', 'list_grapheus_runners',
            'set_grapheus_project_runner'} <= tools.keys()
    assert all(tool["outputSchema"]["type"] == "object" for name, tool in tools.items() if name != "get_analysis_ad_image")
    assert tools["get_analysis_ad_image"].get("outputSchema") is None
    assert tools["get_analysis_ad"]["annotations"]["readOnlyHint"] is True
    assert tools["send_grapheus_message"]["annotations"]["readOnlyHint"] is False
    assert "remove_analysis_ai_vote" not in tools and "set_analysis_ai_vote" not in tools
    assert tools["preview_analysis_meta_write"]["annotations"]["openWorldHint"] is True
    assert tools["confirm_analysis_meta_write"]["annotations"]["destructiveHint"] is True
    assert tools["get_analysis_meta_write"]["annotations"]["readOnlyHint"] is True
    assert not any(word in name for name in tools if name not in writes | {'get_analysis_ingestion_health'}
                   for word in ("health", "final_approval", "confirm_creative", "read_grant", "preview", "embed"))


@pytest.mark.parametrize("area,name,args,level", [
    ("analysis", "get_analysis_ad", {**BASE, "ad_id": AD}, "none"),
    ("grapheus", "get_grapheus_latest_execution", {**BASE, "work_item_id": ITEM}, "none"),
    ("analysis", "unlink_analysis_ad", {**BASE, "ad_id": AD, "expected_revision": 1, "request_id": EXECUTION}, "read"),
    ("grapheus", "send_grapheus_message", {**BASE, "work_item_id": ITEM, "body": {"text": "Synthetic"}}, "read"),
])
def test_live_area_consent_denies_m3_before_plane_io(client, native, area, name, args, level):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    token = _tokens(client, _register(client), "person-a")["access_token"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({area: level})
        session.add(connection)
        session.commit()
    result = _rpc(client, token, "tools/call", {"name": name, "arguments": args}).json()["result"]
    assert result["isError"] is True
    assert native["calls"] == []
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize("status", [401, 403, 404, 429])
def test_native_denial_is_propagated_without_private_error_content(client, native, status):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    native["status"] = status
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_ad", "arguments": {**BASE, "ad_id": AD}}).json()["result"]
    assert result["isError"] is True
    assert "must not be disclosed" not in json.dumps(result)
    assert "plane_api_" not in json.dumps(result)
    assert len(native["calls"]) == 1


def test_compact_metadata_is_bounded_and_never_contains_inline_images(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/issues/{ITEM}/grapheus/http-tracer/{EXECUTION}/"
    native["routes"][("GET", path)] = {"execution_id": EXECUTION, "status": "http_ready", "artifacts": [
        {"asset_id": AD, "mime": "image/png", "bytes": 128, "sha256": "a" * 64, "image_base64": "PRIVATE-BINARY",
         "data": "data:image/png;base64,PRIVATE-BINARY"}], "events": [{"sequence": i, "text": "t" * 2000} for i in range(100)]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    for detail in (False, True):
        result = _call(client, token, "get_grapheus_http_execution", {**BASE, "work_item_id": ITEM, "execution_id": EXECUTION, "detail": detail})
        assert result["artifacts"][0]["bytes"] == 128
        assert "PRIVATE-BINARY" not in json.dumps(result)
        assert len(result["events"]) <= 50
        assert result["truncated_fields"]
        assert len(json.dumps(result)) < (26000 if not detail else 110000)


@pytest.mark.parametrize("package,package_id", [(False, None), (True, None), (False, ITEM)])
@pytest.mark.parametrize("public_url", ["https://plane.synthetic.test", "https://plane.synthetic.test/" + "prefix/" * 100])
def test_artifact_reference_links_to_the_public_session_download_without_fetching_bytes(client, native, monkeypatch, package, package_id, public_url):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), "plane_public_url", public_url)
    kind = "http-packages" if package else "http-tracer"
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/issues/{ITEM}/grapheus/{kind}/{EXECUTION}/"
    if package_id:
        path += f"deliveries/{package_id}/"
    artifact = {"asset_id": AD, "mime": "image/png", "bytes": 120, "sha256": "a" * 64,
                "download_path": "https://untrusted.invalid/never-use-this-receipt-link"}
    native["routes"][("GET", path)] = {"manifest": {"artifacts": [artifact]}}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_grapheus_artifact_reference", {**BASE, "work_item_id": ITEM, "execution_id": EXECUTION,
        "asset_id": AD, "package": package, "package_id": package_id})
    assert result["download_path"] == path + f"artifacts/{AD}/"
    assert result["url"] == public_url.rstrip("/") + path.replace("/api/v1/", "/api/", 1) + f"artifacts/{AD}/"
    assert native["calls"][-1].url.path == path
    assert len(native["calls"]) == 1


@pytest.mark.parametrize("name,args", [
    ("list_analysis_ads", {**BASE, "limit": 51}),
    ("get_analysis_ad", {**BASE, "ad_id": "not-a-uuid"}),
    ("list_analysis_ads", {**BASE, "filters": {"pql": "hidden filter"}}),
    ("retry_grapheus_format", {"workspace_slug": "synthetic", "execution_id": EXECUTION, "format_name": "../health", "body": {"request_id": AD}}),
    ("send_grapheus_message", {**BASE, "work_item_id": ITEM, "body": {"text": "x" * 20001}}),
    ("decide_grapheus_master", {"workspace_slug": "synthetic", "execution_id": EXECUTION, "project_id": PROJECT, "body": {"request_id": AD}}),
])
def test_bounded_arguments_reject_bad_paths_and_silent_filters(client, native, name, args):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": name, "arguments": args}).json()["result"]
    assert result["isError"] is True
    assert native["calls"] == []


def test_analysis_signed_cursor_and_filters_round_trip(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    cursor = "signed-" + "a" * 300
    _call(client, token, "list_analysis_ads", {**BASE, "limit": 7, "cursor": cursor, "filters": {"search": "Galdana"}})
    assert native["calls"][-1].url.params["cursor"] == cursor
    assert native["calls"][-1].url.params["limit"] == "7"
    assert native["calls"][-1].url.params["search"] == "Galdana"


def test_analysis_continuation_cursor_survives_compaction_and_can_be_followed(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/"
    cursor = "signed-" + "a" * 943
    native["routes"][("GET", path)] = {"results": [{"id": AD}], "next_cursor": cursor}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    first = _call(client, token, "list_analysis_ads", BASE)
    assert first["next_cursor"] == cursor
    native["routes"][("GET", path)] = {"results": [{"id": ITEM}], "next_cursor": None}
    following = _call(client, token, "list_analysis_ads", {**BASE, "cursor": first["next_cursor"]})
    assert native["calls"][-1].url.params["cursor"] == cursor
    assert following["results"][0]["id"] == ITEM


def test_grapheus_page_keeps_every_identity_and_continuation_under_text_budget(client, native):
    from uuid import UUID
    path = "/api/v1/workspaces/synthetic/grapheus/executions/"
    rows = [{"project": {"id": PROJECT, "identifier": "M3", "name": "P" * 255},
             "work_item": {"id": ITEM, "sequence_id": i, "name": "W" * 255,
                           "issue_revision": "r" * 64, "assignee_ids": []},
             "status": "http_pending", "backend": "grapheus-http.v1",
             "created_at": "2026-10-13T19:00:00Z", "execution_id": str(UUID(int=i + 1))}
            for i in range(50)]
    page = {"limit": 50, "has_more": True, "next_cursor": "control-next-" + EXECUTION}
    native["routes"][("GET", path)] = {"summary": {"total": 51}, "items": rows, "page": page}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    first = _call(client, token, "list_grapheus_executions", {"workspace_slug": "synthetic"})
    assert len(first["items"]) == 50
    assert [row["execution_id"] for row in first["items"]] == [row["execution_id"] for row in rows]
    assert first["page"] == page
    assert first["truncated_fields"]
    assert len(json.dumps(first)) < 26000
    last_id = str(UUID(int=51))
    native["routes"][("GET", path)] = {"items": [{"execution_id": last_id}],
                                     "page": {"limit": 50, "has_more": False, "next_cursor": None}}
    following = _call(client, token, "list_grapheus_executions",
                      {"workspace_slug": "synthetic", "cursor": first["page"]["next_cursor"]})
    assert native["calls"][-1].url.params["cursor"] == page["next_cursor"]
    assert following["items"][0]["execution_id"] == last_id


def test_client_list_pages_all_clients_without_claiming_unreturned_rows(client, native):
    path = "/api/v1/workspaces/synthetic/analysis/user/projects/"
    native["routes"][("GET", path)] = {"projects": [{"id": str(UUID(int=i + 1)), "mode": "ads"} for i in range(60)]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    first = _call(client, token, "list_analysis_clients", {"workspace_slug": "synthetic"})
    assert len(first["results"]) == 50 and first["next_cursor"] and first["next_cursor"] != "50"
    last = _call(client, token, "list_analysis_clients", {"workspace_slug": "synthetic", "cursor": first["next_cursor"]})
    assert len(last["results"]) == 10 and last["next_cursor"] is None


@pytest.mark.parametrize("key", ["decision", "action"])
def test_retired_request_changes_points_to_the_correction_tool_without_writing(client, native, key):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    token = _tokens(client, _register(client), "person-a")["access_token"]
    before = len(native["calls"])
    response = _rpc(client, token, "tools/call", {"name": "decide_grapheus_master", "arguments": {
        "workspace_slug": "synthetic", "execution_id": EXECUTION, "body": {key: "request_changes"}}})
    result = response.json()["result"]
    assert result["isError"] is True
    assert "submit_grapheus_correction" in str(result["content"])
    assert "comment_ids" in str(result["content"])
    assert len(native["calls"]) == before
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize('change', [
    {'instruction': {'text': 'Fondo amarillo crema.\nConserva el legal.',
                     'region': {'x': 10, 'y': 20, 'width': 300, 'height': 200}}},
    {'proposed_action_id': AD},
])
def test_correction_instruction_crosses_oauth_mcp_without_rewriting_anchors(client, native, change):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    body = dict(request_id=AD, expected_review_version=3, expected_issue_revision=ITEM,
                artifact_sha256='a' * 64, confirmed=True, **change)
    _call(client, token, 'submit_grapheus_correction', dict(workspace_slug='synthetic',
        project_id=PROJECT, work_item_id=ITEM, execution_id=EXECUTION, body=body))
    sent = native['calls'][-1]
    assert sent.url.path == f'/api/v1/workspaces/synthetic/projects/{PROJECT}/issues/{ITEM}/grapheus/http-tracer/{EXECUTION}/corrections/'
    assert json.loads(sent.content) == body


@pytest.mark.parametrize('name,method', [('get_grapheus_corrections', 'GET'), ('submit_grapheus_correction', 'POST')])
def test_n1_policy_is_explicit_query_and_keeps_native_anchors(client, native, name, method):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    anchors = dict(request_id=AD, expected_review_version=3, expected_issue_revision=ITEM,
        artifact_sha256='a' * 64, confirmed=True,
        instruction=dict(text='Mueve el precio.', region=dict(x=10, y=20, width=100, height=50)))
    args = dict(workspace_slug='synthetic', project_id=PROJECT, work_item_id=ITEM, execution_id=EXECUTION,
        policy='grapheus.level1-retouch.v1')
    if method == 'POST':
        args['body'] = anchors
        path = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/issues/{ITEM}/grapheus/http-tracer/{EXECUTION}/corrections/'
        native['routes'][(method, path)] = {'operation_id': AD, 'schema_version': 'grapheus.level1-retouch.v1'}
    result = _call(client, token, name, args)
    sent = native['calls'][-1]
    assert sent.method == method
    assert dict(sent.url.params) == {'policy': 'grapheus.level1-retouch.v1'}
    if method == 'POST':
        assert json.loads(sent.content) == anchors
        from sqlmodel import Session, select
        from plane_mcp.db import _engine
        from plane_mcp.models import AgentAction
        with Session(_engine) as session:
            action = session.exec(select(AgentAction)).one()
            assert action.id == result['action_id'] and action.status == 'applied'
            assert action.entity_id == AD


@pytest.mark.parametrize('name',['set_analysis_ai_vote','remove_analysis_ai_vote'])
def test_retired_ai_vote_tool_is_not_callable_or_forwarded_to_plane(client,native,name):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    token = _tokens(client,_register(client),'person-a')['access_token']
    result = _rpc(client,token,'tools/call',{'name':name,'arguments':{**BASE,'ad_id':AD,'choice':'algorithm','algorithm':'good'}})
    assert result.status_code==200
    payload = result.json()
    assert 'error' in payload or payload.get('result',{}).get('isError') is True
    assert native['calls']==[]
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all()==[]
