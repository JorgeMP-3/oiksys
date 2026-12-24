"""Compact Analysis reports through the public OAuth/MCP tools, synthetic data."""
import json
from datetime import date, timedelta
from uuid import UUID

import pytest

from test_oauth import _register, _tokens, _call, _rpc
from test_m3_tools import native, BASE, PROJECT
from plane_mcp.tools._analysis_review import public_readings


def identity(number):
    return str(UUID(int=number))


def wall_page():
    periods = [{"account_id": identity(100 + i), "key": "last_30_days", "from": "2026-09-15",
                "to": "2026-10-14", "comparison_from": "2026-08-16", "comparison_to": "2026-09-14",
                "timezone": "Europe/Madrid" if i % 2 else "Europe/Vienna"} for i in range(31)]
    rows = []
    for i in range(50):
        metric = {"currency": "EUR", "definition_id": identity(200), "data_origin": "real",
                  "definition": {"attribution_window": "7d_click", "action_report_time": "conversion",
                                 "timezone_name": periods[i % 31]["timezone"], "lead_rule_version": "v1"},
                  "period": periods[i % 31], "current": {"spend": "123.00", "leads": 4, "cpl": "30.75",
                      "reach_unavailable": "not_additive", "non_additive_reason": "requires_direct_level_and_day",
                      "delivery_coverage": {"status": "complete", "rows_reporting": 30}},
                  "previous": {"spend": "100.00", "leads": 2, "cpl": "50.00"},
                  "change": {"spend_percent": 23, "leads_percent": 100, "cpl_percent": -38.5},
                  "verdict": {"class": "good", "cause": {"code": "within_goal"}},
                  "coverage": {"requested_days": 30, "queried_days": 30, "failed_days": 0, "partial_days": 0}}
        rows.append({"id": identity(i + 1), "name": f"08/10 Cendra {i:02}", "project_id": identity(300 + i % 7),
                     "account_id": identity(100 + i % 31), "effective_status": "ACTIVE", "cohort": "delivering",
                     "metrics": [metric], "verdict": {"class": "good"},
                     "ai": {"judgement": "watch", "action": "Revisar la pieza", "reason": "Motivo largo " * 150,
                            "run_id": identity(400), "confidence": "0.9", "agreement": "disagree"},
                     "creative": {"images": [{"url": "https://synthetic.invalid/image", "versions": ["v" * 1000]}]},
                     "work_item": {"id": identity(500 + i), "name": "Pieza", "closed": False}})
    return {"schema": "analysis.wall.v1", "project_ids": [identity(300 + i) for i in range(7)],
            "projects": [{"id": identity(300 + i), "name": name} for i, name in enumerate(
                ("Motor Ejemplo", "Norte", "Levante", "AC", "VO", "VN", "Taller"))],
            "periods": periods, "accounts": [{"id": p["account_id"], "timezone_name": p["timezone"],
                "external_account_id": "external", "provider": "meta_ads", "currency": "EUR"} for p in periods],
            "count": 75, "next_cursor": "signed-" + "a" * 943, "mixed_timezones": True,
            "results": rows, "totals": [], "kpis": {"ads": 75}}


@pytest.mark.parametrize("long_text", [False, True])
def test_fifty_wall_cards_keep_names_metrics_and_continuation_with_explicit_size_note(client, native, long_text):
    page = wall_page()
    if long_text:
        for i, row in enumerate(page["results"]):
            row["name"] = f"08/10 Cendra LADERA {203 + i},52€ - Renting particular 48 meses, 10.000 km/año 🛞"
            row["ai"]["action"] = "Revisar la pieza y su entrega " * 60
    assert len(json.dumps(page).encode()) > 100_000
    path = "/api/v1/workspaces/synthetic/analysis/user/wall/"
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    response = _rpc(client, token, "tools/call", {"name": "get_analysis_workspace_wall", "arguments":
                    {"workspace_slug": "synthetic", "project_ids": page["project_ids"]}}).json()["result"]
    result = response["structuredContent"]
    structured_bytes = len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode())
    text_bytes = sum(len(part.get("text", "").encode()) for part in response["content"])
    print("long_text=", long_text, "structured_bytes=", structured_bytes, "text_bytes=", text_bytes)
    assert text_bytes == structured_bytes
    if long_text:
        assert text_bytes > 15_000
        assert "15,000" in result["size_note"] and "fields" in result["size_note"] and "limit" in result["size_note"]
    else:
        # The explicit unavailable verdict is longer than the retired short class.
        # Retain every identity/value and announce a page that crosses the text target.
        assert ("size_note" in result) == (text_bytes >= 15_000)
    assert len(result["results"]) == 50 and result["next_cursor"] == page["next_cursor"]
    assert "periods" not in result and "accounts" not in result
    for i, row in enumerate(result["results"]):
        assert row["id"] == identity(i + 1)
        assert (row["spend"], row["leads"], row["cpl"], row["cpl_change_pct"], row["verdict"]) == ("123.00", 4, "30.75", -38.5, "unknown")
        assert row["name"].startswith(page["results"][i]["name"][:40])
        assert row["ai"]["judgement"] == "watch"
        if not long_text:
            assert row["ai"]["action"] == "Revisar la pieza"
        else:
            assert row["ai"]["action"].endswith("…") and "results[].ai.action" in result["truncated_fields"]
        assert row["client"] == page["projects"][i % 7]["name"]
        assert "cliente" not in row and "Δcpl%" not in row and "clients" not in result
        context = result["contexts"][row["context"]]
        assert result["windows"][context["window"]]["timezone"] == page["periods"][i % 31]["timezone"]
    assert len(native["calls"]) == 1
    if long_text:
        smaller = _call(client, token, "get_analysis_workspace_wall", {"workspace_slug": "synthetic",
            "project_ids": page["project_ids"], "fields": ["name", "client", "spend", "cpl_change_pct"]})
        assert len(json.dumps(smaller, ensure_ascii=False, separators=(",", ":")).encode()) < 15_000
        assert "size_note" not in smaller and smaller["next_cursor"] == page["next_cursor"]
        assert len(smaller["results"]) == 50
        assert all(row["name"].startswith(source["name"][:40]) for row, source in zip(smaller["results"], page["results"]))


@pytest.mark.parametrize("projects,root", [([], {}), ([{"id": PROJECT, "name": "Motor Ejemplo"}], {}),
    ([], {"project_id": PROJECT, "project_name": "Motor Ejemplo"})])
def test_client_is_inline_or_null_with_project_id_selected_in_fields(client, native, projects, root):
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = {
        **root, "projects": projects, "results": [{"id": identity(1), **({} if root else {"project_id": PROJECT}), "metrics": [
            {"current": {"cpl": "30.75"}, "change": {"cpl_percent": -38.5}}]}]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["client", "project_id", "cpl_change_pct"]})
    assert result["results"] == [{"id": identity(1), "project_id": PROJECT,
        "client": "Motor Ejemplo" if projects or root else None, "cpl_change_pct": -38.5, "context": 0}]
    assert "clients" not in result and len(native["calls"]) == 1


@pytest.mark.parametrize("workspace", [False, True])
def test_requested_card_series_keeps_every_day_and_shared_provenance(client, native, workspace):
    page = wall_page()
    page["results"] = page["results"][:1]
    metric = page["results"][0]["metrics"][0]
    days = [{"date": str(date(2026, 9, 15) + timedelta(days=i)),
             "spend": "123.00" if i == 29 else None, "leads": 4 if i == 29 else None,
             "cpl": "30.75" if i == 29 else None, "rows": 1 if i == 29 else 0} for i in range(30)]
    page["card_series"] = [{"id": page["results"][0]["id"], "step_days": 1, "days": days,
                            **{key: metric[key] for key in ("currency", "definition_id", "data_origin", "period")}}]
    prefix = "/api/v1/workspaces/synthetic/" + ("" if workspace else f"projects/{PROJECT}/")
    native["routes"][("GET", prefix + "analysis/user/wall/")] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    name = "get_analysis_workspace_wall" if workspace else "get_analysis_wall"
    base = {"workspace_slug": "synthetic", "project_ids": page["project_ids"]} if workspace else BASE
    result = _call(client, token, name, {**base, "filters": {"include": "card_series"}, "fields": ["name"]})
    assert native["calls"][0].url.params["include"] == "card_series" and len(native["calls"]) == 1
    series = result["card_series"][0]
    assert series["id"] == page["results"][0]["id"] and series["step_days"] == 1
    assert [point["date"] for point in series["days"]] == [point["date"] for point in days]
    assert series["days"][0] == {"date": "2026-09-15", "spend": None, "leads": None, "cpl": None, "ctr": None}
    assert series["days"][-1] == {"date": "2026-10-14", "spend": "123.00", "leads": 4, "cpl": "30.75", "ctr": None}
    assert all(set(point) == {"date", "spend", "leads", "cpl", "ctr"} for point in series["days"])
    context = result["contexts"][series["context"]]
    assert context["currency"] == "EUR" and context["data_origin"] == "real"
    assert result["definitions"][context["definition"]]["id"] == metric["definition_id"]
    assert result["windows"][context["window"]]["timezone"] == metric["period"]["timezone"]
    assert result["next_cursor"] == page["next_cursor"]


@pytest.mark.parametrize("include_context", ["0", "1"])
def test_requested_ad_analysis_context_keeps_verdict_cause_and_benchmark(client, native, include_context):
    ad = identity(1)
    period = {"key": "month", "from": "2026-10-01", "to": "2026-10-14", "timezone": "Europe/Madrid"}
    analytical = {"class": "good", "cause": {"code": "within_goal", "axis": "cpl"}, "trend": None,
                  "rule_version": "v1", "benchmark": {"kind": "client_pooled", "value": "42.00",
                    "line": None, "sample_size": 7, "minimum_leads": 3, "recent": {"spend": "0.00", "leads": 0}}}
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/{ad}/series/")] = {
        "period": period, "groups": [{"account_id": identity(100), "currency": "EUR", "data_origin": "real",
            "definition": {"id": identity(200), "timezone_name": "Europe/Madrid"}, "context": analytical,
            "series": [{"date": "2026-10-14", "levels": {"ad": {"metrics": {"spend": "123.00", "leads": 4,
                "cpl": "30.75", "delivery_coverage": {"status": "complete"}}, "coverage": "complete"}}}]}]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_series", {**BASE, "ad_id": ad,
        "filters": {"period": "month", "include_context": include_context}, "fields": ["spend", "leads"]})
    assert native["calls"][0].url.params["include_context"] == include_context and len(native["calls"]) == 1
    group = result["groups"][0]
    if include_context == "1":
        assert group["analysis_context"] == public_readings({"context":analytical})["context"]
    else:
        assert "analysis_context" not in group
    provenance = result["contexts"][group["context"]]
    assert provenance["currency"] == "EUR" and provenance["account_id"] == identity(100)
    assert result["windows"][provenance["window"]] == period
    assert group["series"] == [{"date": "2026-10-14", "spend": "123.00", "leads": 4}]


def test_daily_series_keeps_ninety_dates_and_distinct_levels_with_partial_coverage(client, native):
    days = []
    for i in range(90):
        days.append({"date": str(date(2026, 7, 1) + timedelta(days=i)), "levels": {
            family: {"metrics": {"spend": amount, "leads": 0, "cpl": None, "ctr": "0.00",
                                   "reach_unavailable": "not_additive", "delivery_coverage": {"status": "complete"}},
                     "coverage": "complete" if i != 89 else "partial", "rows_returned": 1}
            for family, amount in (("ad", "10.00"), ("campaign", "11.00"), ("account", "12.00"))}})
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/series/"
    native["routes"][("GET", path)] = {"from": "2026-07-01", "to": "2026-09-28", "groups": [
        {"account_id": identity(100), "currency": "EUR", "definition": {"id": identity(200), "timezone_name": "Europe/Madrid"},
         "data_origin": "real", "series": days},
        {"account_id": identity(101), "currency": "USD", "definition": {"id": identity(201), "timezone_name": "America/New_York"},
         "data_origin": "synthetic", "series": days}]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_series", {**BASE, "filters": {"from": "2026-07-01", "to": "2026-09-28"}})
    assert len(result["groups"]) == 2
    for group in result["groups"]:
        assert len(group["series"]) == 90
        assert group["series"][0] == {"date": "2026-07-01", "ad": {"spend": "10.00", "leads": 0, "cpl": None, "ctr": "0.00"},
            "campaign": {"spend": "11.00", "leads": 0, "cpl": None, "ctr": "0.00"},
            "account": {"spend": "12.00", "leads": 0, "cpl": None, "ctr": "0.00"}}
        assert group["series"][-1]["ad"]["coverage"] == "partial"
    assert {c["currency"] for c in result["contexts"]} == {"EUR", "USD"}
    assert "truncated_fields" not in result and len(native["calls"]) == 1


def test_dealer_months_keep_orders_provenance_and_independent_metric_groups(client, native):
    def month(key, partial):
        return {"month": key, "orders": {"pedidos": 8, "source": "manual", "observed_at": "2026-10-14T10:00:00Z"},
                "metrics": {"from": key + "-01", "to": key + "-30", "connector": {"configured": True}, "groups": [
                    {"account_id": identity(100 + i), "currency": currency, "data_origin": "real",
                     "definition": {"id": identity(200 + i), "timezone_name": "Europe/Madrid"},
                     "totals": {family: {"spend": spend, "leads": 0, "cpl": None, "ctr": "0.00"}
                                for family, spend in (("ad", "10.00"), ("campaign", "11.00"), ("account", "12.00"))},
                     "coverage": {family: {"requested_days": 30, "queried_days": 29 if partial else 30,
                                           "failed_days": 1 if partial else 0, "partial_days": 0, "retained_rows": 0}
                                  for family in ("ad", "campaign", "account")},
                     "reconciliation": {"status": "incomplete" if partial else "matched", "campaigns": ["verbose"] * 100}}
                    for i, currency in enumerate(("EUR", "USD"))]}}
    source = {"project_id": PROJECT, "project_name": "Cliente sintético", "accounts": [{"id": identity(100)}],
              "current": month("2026-10", True), "previous": month("2026-09", False)}
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/dealer-results/"
    native["routes"][("GET", path)] = source
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_dealer_results", {**BASE, "month": "2026-10"})
    assert result["connector"] == {"configured": True} and "accounts" not in result
    for key in ("current", "previous"):
        assert result[key]["orders"] == source[key]["orders"]
        assert len(result[key]["groups"]) == 2 and "connector" not in result[key]
        for group in result[key]["groups"]:
            assert [group["totals"][family]["spend"] for family in ("ad", "campaign", "account")] == ["10.00", "11.00", "12.00"]
            if key == "current":
                assert group["totals"]["ad"]["coverage"]["failed_days"] == 1
                assert group["reconciliation"] == {"status": "incomplete"}
            else:
                assert "coverage" not in group["totals"]["ad"] and "reconciliation" not in group
    assert {c["currency"] for c in result["contexts"]} == {"EUR", "USD"}
    assert {w["from"] for w in result["windows"]} == {"2026-10-01", "2026-09-01"}
    assert len(native["calls"]) == 1 and native["calls"][0].url.params["month"] == "2026-10"


@pytest.mark.parametrize("name,suffix,workspace", [
    ("get_analysis_wall", "wall/", False), ("get_analysis_wall_readings", "wall/readings/", False),
    ("get_analysis_workspace_wall", "wall/readings/", True), ("list_analysis_ads", "ads/", False),
])
def test_fields_keep_identity_and_requested_values_and_follow_opaque_cursor(client, native, name, suffix, workspace):
    page = wall_page()
    path = "/api/v1/workspaces/synthetic/" + ("" if workspace else f"projects/{PROJECT}/") + "analysis/user/" + suffix
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {"workspace_slug": "synthetic", "project_ids": page["project_ids"], "view": "readings"} if workspace else BASE
    args = {**args, "fields": ["name", "spend", "ai.action", "account_id"]}
    first = _call(client, token, name, args)
    for row in first["results"]:
        assert set(row) == {"id", "name", "spend", "ai", "account_id", "context"}
        assert row["ai"] == {"action": "Revisar la pieza"} and row["spend"] == "123.00"
        assert first["contexts"][row["context"]]["account_id"] == row["account_id"]
    assert first["next_cursor"] == page["next_cursor"]
    native["routes"][("GET", path)] = {**page, "results": [{**page["results"][0], "id": identity(51)}], "next_cursor": None}
    second = _call(client, token, name, {**args, "cursor": first["next_cursor"]})
    assert second["results"][0]["id"] == identity(51) and second["next_cursor"] is None
    assert native["calls"][-1].url.params["cursor"] == page["next_cursor"]
    assert "fields" not in native["calls"][-1].url.params


def test_inventory_projects_direct_metrics_without_creative_images_or_invented_zeros(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/"
    native["routes"][("GET", path)] = {"project_id": PROJECT, "results": [
        {"id": identity(1), "name": "Con datos", "account_id": identity(100), "effective_status": "PAUSED",
         "creative": {"images": ["unused image"]}, "metrics": [{"definition_id": identity(200), "currency": "EUR",
              "definition": {"timezone_name": "Europe/Madrid"}, "data_origin": "real", "spend": "0.00", "leads": 0, "cpl": None}]},
        {"id": identity(2), "name": "Sin datos", "account_id": identity(100), "metrics": []}], "next_cursor": None}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "list_analysis_ads", {**BASE, "filters": {"from": "2026-10-01", "to": "2026-10-14"}})
    assert result["results"][0]["spend"] == "0.00" and result["results"][0]["leads"] == 0
    assert result["results"][1]["spend"] is None and result["results"][1]["leads"] is None
    assert "unused image" not in json.dumps(result)
    assert result["windows"][0] == {"from": "2026-10-01", "to": "2026-10-14", "timezone": "Europe/Madrid"}


def test_incompatible_metric_groups_are_not_summed_or_replaced_by_first_group(client, native):
    page = wall_page()
    row = page["results"][0]
    row["metrics"].append({**row["metrics"][0], "currency": "USD", "data_origin": "synthetic", "current": {"spend": "999.00", "leads": 2, "cpl": "499.50"}})
    row["verdict"] = {"class": "unknown"}
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = {**page, "results": [row]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", BASE)
    ad = result["results"][0]
    assert ad["spend"] is None and ad["cpl"] is None and ad["verdict"] == "unknown"
    assert [g["spend"] for g in ad["metrics"]] == ["123.00", "999.00"]
    assert {c["currency"] for c in result["contexts"]} == {"EUR", "USD"}


@pytest.mark.parametrize("filters", [{"ai": "bad"}, {"verdict": "watch"}, {"cohort": "all"},
    {"link_state": "missing"}, {"order": "descending"}, {"group": "account"}, {"timezone": "UTC"}])
def test_wall_enum_errors_fail_before_native_http(client, native, filters):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_wall", "arguments": {**BASE, "filters": filters}}).json()["result"]
    assert result["isError"] and native["calls"] == []


@pytest.mark.parametrize("name,args", [
    ("get_analysis_wall", {"fields": ["creative"]}), ("get_analysis_wall", {"fields": ["name"], "detail": True}),
    ("get_analysis_workspace_wall", {"project_ids": [PROJECT], "view": "series", "fields": ["name"]}),
    ("get_analysis_workspace_wall", {"project_ids": [PROJECT], "view": "series", "cursor": "opaque"}),
    ("get_analysis_workspace_wall", {"project_ids": [PROJECT], "filters": {"by": "project"}}),
])
def test_invalid_fields_or_view_options_are_explicit_and_do_not_send_http(client, native, name, args):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    base = {"workspace_slug": "synthetic"} if "project_ids" in args else BASE
    result = _rpc(client, token, "tools/call", {"name": name, "arguments": {**base, **args}}).json()["result"]
    assert result["isError"] and native["calls"] == []


def test_valid_wall_enums_round_trip_and_catalog_advertises_them(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    filters = {"ai": "disagree", "verdict": "good", "cohort": "delivering", "link_state": "linked", "order": "cpl", "group": "client"}
    _call(client, token, "get_analysis_wall", {**BASE, "filters": filters})
    assert all(native["calls"][-1].url.params[k] == v for k, v in filters.items())
    tools = {t["name"]: t for t in _rpc(client, token, "tools/list").json()["result"]["tools"]}
    schema = tools["get_analysis_wall"]["inputSchema"]
    field_enum = schema["properties"]["fields"]["anyOf"][0]["items"]["enum"]
    assert {"client", "cpl_change_pct", "project_id"} <= set(field_enum)
    assert "cliente" not in field_enum and "Δcpl%" not in field_enum
    definition = schema["$defs"]["WallFilters"]
    for key, values in {"ai": ["disagree", "agree", "missing"], "verdict": ["good", "bad", "warn"],
                        "cohort": ["delivering", "not_delivering", "rejected"], "link_state": ["linked", "unlinked"],
                        "order": ["spend", "attention", "cpl"], "group": ["client"]}.items():
        enum = definition["properties"][key]["anyOf"][0]["enum"]
        assert set(values) <= set(enum)
    for name in ("list_analysis_ads", "get_analysis_wall", "get_analysis_wall_readings", "get_analysis_series",
                 "get_analysis_wall_series", "get_analysis_workspace_wall", "get_analysis_dealer_results"):
        assert "Example:" in tools[name]["description"] and "fields" in tools[name]["inputSchema"]["properties"]


@pytest.mark.parametrize("workspace", [False, True])
def test_wall_series_preserves_mixed_calendars_hourly_dst_boundaries_and_metric_fields(client, native, workspace):
    periods = [{"account_id": identity(100 + i), "key": "today", "from": "2026-10-25", "to": "2026-10-25",
                "timezone": zone} for i, zone in enumerate(("Europe/Madrid", "America/New_York"))]
    hours = [{"date": "2026-10-25", "hour": 2, "hour_label": "02", "hour_start": None, "utc_offset": None,
              "ambiguous": True, "ambiguity": "repeated_local_hour", "spend": "7.00", "leads": None, "cpl": None, "ctr": "0.00"}]
    source = {"periods": periods, "groups": [{"currency": "EUR", "data_origin": "real", "definition_id": identity(200),
        "definition": {"timezone_name": "Europe/Madrid"}, "account_ids": [identity(100), identity(101)], "period": periods[0],
        "days": [{"date": "2026-10-25", "spend": "7.00", "leads": None, "cpl": None, "rows": 1}],
        "hours": hours, "hourly_status": "partial", "hourly_coverage": [{"account_id": identity(101), "status": "unqueried"}],
        "metric_availability": {"spend": "available", "leads": "unavailable"}}]}
    prefix = "/api/v1/workspaces/synthetic/" + ("" if workspace else f"projects/{PROJECT}/")
    native["routes"][("GET", prefix + "analysis/user/wall/series/")] = source
    token = _tokens(client, _register(client), "person-a")["access_token"]
    name = "get_analysis_workspace_wall" if workspace else "get_analysis_wall_series"
    base = {"workspace_slug": "synthetic", "project_ids": [PROJECT], "view": "series"} if workspace else BASE
    result = _call(client, token, name, {**base, "fields": ["spend", "leads"], "filters": {"period": "today", "by": "project"}})
    group = result["groups"][0]
    assert group["days"] == [{"date": "2026-10-25", "spend": "7.00", "leads": None}]
    for key in ("hour_start", "utc_offset", "ambiguous", "ambiguity", "hour_label"):
        assert group["hours"][0][key] == hours[0][key]
    assert group["hours"][0]["leads"] is None and group["hourly_coverage"] == source["groups"][0]["hourly_coverage"]
    context = result["contexts"][group["context"]]
    assert {result["windows"][index]["timezone"] for index in context["account_windows"].values()} == {"Europe/Madrid", "America/New_York"}
    assert len(native["calls"]) == 1


def test_single_ad_series_flattens_only_ad_level_and_preserves_missing_delivery(client, native):
    ad = identity(1)
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/{ad}/series/")] = {
        "period": {"key": "today", "from": "2026-10-14", "to": "2026-10-14", "timezone": "Europe/Vienna"},
        "groups": [{"account_id": identity(100), "currency": "EUR", "definition": {"timezone_name": "UTC"}, "series": [{"date": "2026-10-14", "levels": {
            "ad": {"metrics": {"spend": None, "leads": None, "cpl": None, "ctr": None, "delivery_coverage": {"status": "absent"}},
                   "coverage": "unqueried"}, "campaign": None, "account": None}}]}]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_series", {**BASE, "ad_id": ad, "filters": {"period": "today"}})
    point = result["groups"][0]["series"][0]
    assert point == {"date": "2026-10-14", "spend": None, "leads": None, "cpl": None, "ctr": None,
                     "coverage": {"query": "unqueried", "delivery": {"status": "absent"}}}
    context = result["contexts"][result["groups"][0]["context"]]
    assert result["windows"][context["window"]]["timezone"] == "Europe/Vienna"
    assert result["definitions"][context["definition"]]["timezone_name"] == "UTC"


def test_detail_keeps_native_ai_and_creative_metadata(client, native):
    source = wall_page()
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/")] = source
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall", {**BASE, "detail": True})
    assert result["results"][0]["ai"]["reason"] == source["results"][0]["ai"]["reason"]
    assert result["results"][0]["metrics"][0]["current"]["spend"] == "123.00"
    assert result["results"][0]["creative"]["images"][0]["url"] == "https://synthetic.invalid/image"
    assert result["periods"] == source["periods"] and result["next_cursor"] == source["next_cursor"]


def test_readings_do_not_substitute_delivery_cohort_for_provider_status(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/readings/"
    native["routes"][("GET", path)] = {"results": [{"id": identity(1), "cohort": "delivering", "metrics": []}]}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_wall_readings", {**BASE, "fields": ["status", "cohort"]})
    assert result["results"][0] == {"id": identity(1), "status": None, "cohort": "delivering"}
