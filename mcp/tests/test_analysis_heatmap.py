"""Personal-token heatmaps retain hourly semantics through MCP/OAuth."""
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call


def heatmap():
    cells = [{"weekday": day, "hour": hour, "spend": None, "impressions": None,
              "clicks": None, "ctr": None, "cpm": None, "leads": None, "cpl": None,
              "days": 0, "account_days": 0, "rows": 0, "ambiguous": False,
              "ambiguous_account_days": 0}
             for day in range(7) for hour in range(24)]
    for day, hour, spend, impressions, clicks in [(0, 2, "10.00", 100, 10), (1, 2, "20.00", 900, 9),
                                                 (0, 3, "0.00", 0, 0), (2, 4, "15.00", 100, 1)]:
        cells[day * 24 + hour].update(spend=spend, impressions=impressions, clicks=clicks,
            ctr="0.00", cpm="0.00", days=1, account_days=1, rows=1)
    return {"schema": "analysis.wall.heatmap.v1", "project_id": PROJECT,
            "filters": {"period": "last_30_days"}, "count": 3, "retention_days": 14,
            "windows": [{"account_id": "synthetic-account", "from": "2026-10-03", "to": "2026-10-16",
                         "timezone": "Europe/Madrid"}],
            "groups": [{"currency": "EUR", "definition": {"attribution_window": "7d_click"},
                        "data_origin": "synthetic", "account_ids": ["synthetic-account"], "cells": cells}]}


def test_heatmap_compact_ranks_spend_and_keeps_day_hour_totals(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/heatmap/"
    native["routes"][("GET", path)] = heatmap()
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_heatmap", {**BASE, "filters": {"search": "Chosen"}})
    assert result["retention_days"] == 14 and result["windows"] == heatmap()["windows"]
    assert result["metric"] == "spend" and "leads" in result["notice"] and "CPL" in result["notice"]
    group = result["groups"][0]
    assert "cells" not in group and group["currency"] == "EUR"
    assert [r["hour"] for r in group["top_hours_by_spend"]] == [2, 4, 3]
    assert [r["weekday"] for r in group["top_days_by_spend"]] == [1, 2]
    assert len(group["totals_by_hour"]) == 24 and len(group["totals_by_day"]) == 7
    assert group["totals_by_hour"][2]["value"] == "30.00"
    assert group["totals_by_hour"][3]["value"] == "0.00"
    assert group["totals_by_hour"][5]["value"] is None
    assert len(native["calls"]) == 1 and native["calls"][0].url.params["search"] == "Chosen"


def test_heatmap_detail_keeps_168_cells_and_ratios_use_sums(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/heatmap/"
    value = heatmap()
    value["groups"][0]["cells"][2]["ambiguous"] = True
    native["routes"][("GET", path)] = value
    token = _tokens(client, _register(client), "person-a")["access_token"]
    for metric, expected in [("ctr", "1.90"), ("cpm", "30.00"), ("clicks", 19), ("impressions", 1000)]:
        result = _call(client, token, "get_analysis_heatmap", {**BASE, "metric": metric, "detail": True})
        group = result["groups"][0]
        assert group["cells"] == value["groups"][0]["cells"] and len(group["cells"]) == 168
        assert group["totals_by_hour"][2]["value"] == expected
        assert group["top_hours_by_spend"][0]["hour"] == 2
    value["groups"][0]["cells"][26]["clicks"] = None
    result = _call(client, token, "get_analysis_heatmap", {**BASE, "metric": "ctr"})
    assert result["groups"][0]["totals_by_hour"][2]["value"] is None


def test_heatmap_keeps_groups_and_bounds_rankings_without_dropping_totals(client, native):
    from copy import deepcopy
    value = heatmap()
    for hour in range(6, 14):
        value["groups"][0]["cells"][hour].update(spend="2.00", rows=1, days=1, account_days=1)
    second = deepcopy(value["groups"][0])
    second["currency"] = "USD"
    second["definition"] = {"attribution_window": "1d_click"}
    second["cells"][2]["spend"] = "100.00"
    value["groups"].append(second)
    native["routes"][("GET", f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/heatmap/")] = value
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_heatmap", BASE)
    eur, usd = result["groups"]
    assert (eur["currency"], usd["currency"]) == ("EUR", "USD")
    assert eur["definition"] != usd["definition"]
    assert eur["totals_by_hour"][2]["spend"] == "30.00"
    assert usd["totals_by_hour"][2]["spend"] == "120.00"
    assert len(eur["top_hours_by_spend"]) == 5 and len(eur["top_days_by_spend"]) == 2
    assert [r["hour"] for r in eur["top_hours_by_spend"]] == [2, 4, 6, 7, 8]
    assert len(eur["totals_by_hour"]) == 24 and len(eur["totals_by_day"]) == 7


def test_heatmap_discovery_and_validation_are_read_only(client, native):
    from test_oauth import _rpc
    token = _tokens(client, _register(client), "person-a")["access_token"]
    tools = _rpc(client, token, "tools/list").json()["result"]["tools"]
    tool = next(t for t in tools if t["name"] == "get_analysis_heatmap")
    assert tool["annotations"]["readOnlyHint"] and not tool["annotations"]["destructiveHint"]
    assert tool["annotations"]["idempotentHint"]
    assert tool["inputSchema"]["required"] == ["workspace_slug", "project_id"]
    assert "14" in tool["description"] and "leads and CPL are unavailable" in tool["description"]
    for args in ({"metric": "leads"}, {"metric": "cpl"}, {"filters": {"cursor": "opaque"}}, {"project_id": "bad"}):
        result = _rpc(client, token, "tools/call", {"name": "get_analysis_heatmap", "arguments": {**BASE, **args}}).json()["result"]
        assert result["isError"]
    assert native["calls"] == []


def test_heatmap_consent_and_native_errors_do_not_write_or_retry(client, native):
    import json
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    from test_oauth import _rpc
    token = _tokens(client, _register(client), "person-a")["access_token"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({"analysis": "none"})
        session.add(connection)
        session.commit()
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_heatmap", "arguments": BASE}).json()["result"]
    assert result["isError"] and not native["calls"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({"analysis": "read"})
        session.add(connection)
        session.commit()
    for index, status in enumerate((401, 403, 404, 409, 429), 1):
        native["status"] = status
        result = _rpc(client, token, "tools/call", {"name": "get_analysis_heatmap", "arguments": BASE}).json()["result"]
        assert result["isError"] and "must not be disclosed" not in json.dumps(result)
        assert len(native["calls"]) == index
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []
