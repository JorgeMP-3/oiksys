"""The 8 analysis* reads served by Anuncios, each behind its switch.

A fake Anuncios at the HTTP boundary. Each tool is called twice, against Analysis (switch off) and against Anuncios
(on), and the output has to have the same shape. The differences Anuncios cannot cover yet are written here, one by one,
instead of hidden in a loose comparison.
"""
import asyncio
import base64
import json
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import anuncios
from plane_mcp.config import Settings, get_settings
from test_m3_tools import native, BASE, PROJECT, AD
from test_oauth import _register, _tokens, _call, _rpc

TOKEN = "m" * 48
ACTOR = "11111111-1111-4111-8111-111111111111"  # the person the simulated guard of conftest returns
ACCOUNT = "55555555-5555-4555-8555-555555555555"
DEFINITION = "66666666-6666-4666-8666-666666666666"
RUN = "77777777-7777-4777-8777-777777777777"
OTHER = "88888888-8888-4888-8888-888888888888"
CLIENT = 'cl_00000000000000000000000001'
OTHER_CLIENT = 'cl_00000000000000000000000003'
PREFIX = "/api/anuncios/servicio/v1/clients"
ANALYSIS = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/"
PNG = b"\x89PNG\r\n\x1a\n" + b"synthetic"


@pytest.fixture
def fake(monkeypatch, tmp_path):
    settings = get_settings()
    credential = tmp_path / "anuncios-token"
    credential.write_text(TOKEN + "\n")
    monkeypatch.setattr(settings, "anuncios_service_url", "http://proxy:8081")
    monkeypatch.setattr(settings, "anuncios_service_token_file", str(credential))
    monkeypatch.setattr(settings, "anuncios_tools", "")
    state = {"calls": [], "routes": {}, "status": None, "down": False, "credential": credential}

    def respond(request):
        state["calls"].append(request)
        if state["down"]:
            raise httpx.ConnectError("caído")
        if state["status"]:
            return httpx.Response(state["status"], json={"error": {"code": state.get("code", "unavailable")}})
        path = request.url.path
        legacy = path.replace('/' + CLIENT + '/', '/' + PROJECT + '/').replace('/' + OTHER_CLIENT + '/', '/' + OTHER + '/')
        route = state["routes"].get(path, state["routes"].get(legacy))
        if route is None:
            return httpx.Response(404, json={"error": {"code": "not_found"}})
        if isinstance(route, bytes):
            return httpx.Response(200, content=route, headers={"content-type": "image/png"})
        return httpx.Response(200, json=route)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
    state["switch"] = lambda *names: monkeypatch.setattr(settings, "anuncios_tools", ",".join(names))
    return state


@pytest.fixture
def token(client):
    return _tokens(client, _register(client), "person-a")["access_token"]


# Shapes of both sources, with the same data ---------------------------------------------------------------------------

PERIOD = {"account_id": ACCOUNT, "key": "last_30_days", "from": "2026-10-03", "to": "2026-11-01",
          "comparison_from": "2026-09-03", "comparison_to": "2026-10-02", "timezone": "Europe/Madrid"}
CURRENT = {"spend": "120.00", "leads": 4, "cpl": "30.00", "impressions": 9000, "clicks": 140, "ctr": "1.56", "cpm": "13.33"}
PREVIOUS = {"spend": "100.00", "leads": 2, "cpl": "50.00", "impressions": 8000, "clicks": 100, "ctr": "1.25", "cpm": "12.50"}
CHANGE = {"spend_percent": "20.00", "leads_percent": "100.00", "cpl_percent": "-40.00"}
ANALYSIS_DEFINITION = {"attribution_window": "7d_click", "action_report_time": "conversion",
                       "timezone_name": "Europe/Madrid", "lead_rule_version": "v1"}
ANALYSIS_ACCOUNT = {"id": ACCOUNT, "external_account_id": "act_1", "name": "Cuenta", "provider": "meta_ads",
                    "currency": "EUR", "timezone_name": "Europe/Madrid"}
ANUNCIOS_ACCOUNT = {"id": ACCOUNT, "provider": "meta_ads", "external_account_id": "act_1", "currency": "EUR",
                    "timezone": "Europe/Madrid"}


def analysis_verdict():
    return {"class": "bad", "cause": None, "trend": None, "rule_version": "analysis-jev.v1", "model": "jev-1",
            "source": "jev", "confidence": "0.81", "probabilities": {"bad": "0.81", "good": "0.19"},
            "uncertain": False, "doubt_threshold": "0.55", "run_id": RUN, "at": "2026-11-02T06:00:00Z",
            "read_at": "2026-11-02T06:04:00Z", "age_seconds": 3600, "missing_reason": None}


def anuncios_verdict():
    return {"class": "bad", "source": "jev", "confidence": "0.81", "uncertain": False, "doubt_threshold": "0.55",
            "read_at": "2026-11-02T06:04:00Z", "run_id": RUN, "age_seconds": 3600, "missing_reason": None}


def analysis_row():
    verdict = analysis_verdict()
    group = {"currency": "EUR", "definition_id": DEFINITION, "definition": ANALYSIS_DEFINITION, "data_origin": "real",
             "period": PERIOD, "current": CURRENT, "previous": PREVIOUS, "change": CHANGE,
             "coverage": {"requested_days": 30, "queried_days": 30, "days_with_rows": 28, "failed_days": 0},
             "previous_coverage": {"requested_days": 30}, "attention": {"at_stake": "12.00", "reference": "20.00",
             "reference_line": "dravia:vn", "quiet": False}, "verdict": verdict}
    return {"id": AD, "name": "VN · Roble", "account_id": ACCOUNT, "effective_status": "ACTIVE",
            "cohort": "delivering", "work_item": None, "link_revision": 0, "link_state": "unlinked", "brand": "dravia",
            "metrics": [group], "work_discrepancy": None, "verdict": verdict, "effective_verdict": verdict,
            "ai": {"judgement": "watch", "reason": "Sube el CPL", "action": "Revisar la pieza", "confidence": "0.70",
                   "at": "2026-11-02T05:07:00Z", "model": "claude-opus-5-5", "agreement": "disagree", "run_id": RUN},
            "advice": [], "external_ad_id": "120210", "campaign_id": "120201", "adset_id": "120203",
            "thumbnail": {"url": None, "reason": "served_by_plane"},
            "creative": {"composition": "single", "image_count": 1, "images": [{"index": 0, "list": None, "detail": None}], "cover": None}}


def anuncios_ad():
    group = {"currency": "EUR", "definition_id": DEFINITION, "data_origin": "real",
             "period": {"from": "2026-10-03", "to": "2026-11-01"}, "account_ids": [ACCOUNT], "current": CURRENT,
             "previous": PREVIOUS, "change": CHANGE, "coverage": {"requested_days": 30, "days_with_rows": 28, "failed_days": 0}}
    return {"id": AD, "external_ad_id": "120210", "name": "VN · Roble", "account_id": ACCOUNT,
            "campaign_id": "120201", "adset_id": "120203", "effective_status": "ACTIVE",
            "created_time": "2026-05-06T10:11:12Z", "cohort": "delivering",
            "creative": {"format": "single", "image_count": 1},
            "business_line": {"status": "recognized", "key": "dravia:vn", "brand": {"key": "dravia", "name": "Dravia"},
                              "activity": {"key": "vn", "name": "VN"}},
            "thumbnail": {"list": {"url": f"/api/anuncios/v1/clients/{PROJECT}/ads/{AD}/images/0/list?v=1", "width": 320, "height": 320},
                          "detail": {"url": f"/api/anuncios/v1/clients/{PROJECT}/ads/{AD}/images/0/detail?v=1", "width": 1080, "height": 1080}},
            "metrics": [group], "verdict": anuncios_verdict(),
            "advice": [{"reader": "codex", "label": "GPT", "model": "gpt", "run_id": RUN, "read_at": "2026-11-02T05:07:00Z",
                        "judgement": "bad", "confidence": "0.60", "reason": "otro", "action": "otra"},
                       {"reader": "claude", "label": "Opus", "model": "claude-opus-5-5", "run_id": RUN,
                        "read_at": "2026-11-02T05:07:00Z", "judgement": "watch", "confidence": "0.70",
                        "reason": "Sube el CPL", "action": "Revisar la pieza"}]}


def analysis_wall():
    return {"schema": "analysis.wall.v1", "project_id": PROJECT, "mode": "ads", "periods": [PERIOD],
            "mixed_timezones": False, "accounts": [ANALYSIS_ACCOUNT], "filters": {"period": "last_30_days"},
            "count": 1, "cohort_counts": {"delivering": 1}, "next_cursor": "cursor-1", "results": [analysis_row()],
            "totals": [], "kpis": {"ads": 1}, "facets": {}}


def anuncios_wall():
    return {"schema": "oiksys-ads.ads.v1", "client_id": PROJECT, "periods": [PERIOD], "accounts": [ANUNCIOS_ACCOUNT],
            "filters": {"cohort": "delivering"}, "count": 1, "next_cursor": "cursor-1",
            "cohort_counts": {"delivering": 1, "not_delivering": 0, "rejected": 0},
            "kpis": {"ads": 1, "by_verdict": {"bad": 1}}, "totals": [], "facets": {}, "results": [anuncios_ad()]}


# Comparison of shapes -------------------------------------------------------------------------------------------------

def same_shape(analysis, ours, path="", *, missing=(), added=(), subset=()):
    """Same shape: the same keys at each level; `null` stands for any value. Exceptions by key name: `missing` (Anuncios
    does not give it yet), `added` (only Anuncios) and `subset` (its keys ⊆ those of Analysis)."""
    if analysis is None or ours is None:
        return
    if isinstance(analysis, dict):
        assert isinstance(ours, dict), path
        name = path.rsplit(".", 1)[-1].split("[", 1)[0]
        assert set(ours) - set(analysis) <= set(added), (path, "solo en Anuncios", set(ours) - set(analysis) - set(added))
        if name not in subset:
            assert set(analysis) - set(ours) <= set(missing), (path, "falta", set(analysis) - set(ours) - set(missing))
        for key in set(analysis) & set(ours):
            same_shape(analysis[key], ours[key], f"{path}.{key}", missing=missing, added=added, subset=subset)
    elif isinstance(analysis, list):
        assert isinstance(ours, list), path
        if analysis and ours:
            same_shape(analysis[0], ours[0], path + "[]", missing=missing, added=added, subset=subset)
    else:
        assert not isinstance(ours, (dict, list)), path


def both(client, token, native, fake, name, arguments, analysis_routes, anuncios_routes):
    """The same call against Analysis and against Anuncios; returns both outputs."""
    native["routes"].update(analysis_routes)
    fake["switch"]()
    before = _call(client, token, name, arguments)
    assert fake["calls"] == []
    fake["routes"].update(anuncios_routes)
    fake["switch"](name)
    calls = len(native["calls"])
    after = _call(client, token, name, arguments)
    assert len(native["calls"]) == calls, "con el interruptor encendido no se llama a Analysis"
    assert fake["calls"], "con el interruptor encendido se llama a Anuncios"
    for request in fake["calls"]:
        assert request.url.path.startswith(PREFIX)
        assert request.headers["authorization"] == f"Bearer {TOKEN}"
        assert request.headers.get_list("x-oiksys-actuante") == [ACTOR]
    return before, after


# Parity, one for each tool --------------------------------------------------------------------------------------------

def test_wall_same_shape(client, token, native, fake):
    before, after = both(client, token, native, fake, "get_analysis_wall", {**BASE, "limit": 10},
                         {("GET", ANALYSIS + "wall/"): analysis_wall()}, {f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    # Anuncios does not have the full definition (attribution window…) or the Analysis keys of the verdict
    # (`rule_version`, `model`, `probabilities`, `at`): what it gives is a subset, with the same names.
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    assert after["schema"] == "oiksys-ads.ads.v1" and before["schema"] == "analysis.wall.v1"
    row = after["results"][0]
    assert (row["spend"], row["leads"], row["cpl"], row["cpl_change_pct"], row["verdict"]) == ("120.00", 4, "30.00", "-40.00", "bad")
    assert row["ai"] == {"judgement": "watch", "action": "Revisar la pieza"}  # the main reader, not GPT
    assert row["effective_verdict"]["source"] == "jev" and after["next_cursor"] == "cursor-1"
    window = after["windows"][after["contexts"][row["context"]]["window"]]
    assert window == {k: v for k, v in PERIOD.items() if k != "account_id"}
    [request] = fake["calls"]
    assert dict(request.url.params) == {"limit": "10"}


def test_wall_fields_same_shape_and_attention_is_null(client, token, native, fake):
    fields = ["name", "client", "status", "spend", "verdict", "attention", "account_id", "campaign_id", "adset_id",
              "external_ad_id", "cohort", "link_state", "grapheus", "ad_url", "ai.reason", "ai.confidence"]
    before, after = both(client, token, native, fake, "get_analysis_wall", {**BASE, "fields": fields,
                         "filters": {"order": "attention", "verdict": "bad", "ai": "disagree"}},
                         {("GET", ANALYSIS + "wall/"): analysis_wall()}, {f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    row = after["results"][0]
    # Anuncios sorts by attention but does not publish the `attention` object; the link with the work order comes from
    # elsewhere.
    assert row["attention"] is None and before["results"][0]["attention"] is not None
    assert row["link_state"] == "unavailable" and row["grapheus"] is None
    params = dict(fake["calls"][0].url.params)
    assert params == {"order": "attention", "verdict": "bad", "ai": "disagree", "limit": "50"}  # without attention_history


def test_ad_same_shape(client, token, native, fake):
    analysis = {"schema": "analysis.ads.v1", "project_id": PROJECT, "mode": "ads", "account": {**ANALYSIS_ACCOUNT,
                "inventory_generation": 3}, "ad": {k: v for k, v in analysis_row().items() if k not in (
                "metrics", "verdict", "effective_verdict", "ai", "advice", "cohort", "brand", "work_discrepancy")},
                "budget_context": {"currency": "EUR"}, "can_link": True, "ad_preview_enabled": False}
    ours = {"schema": "oiksys-ads.ad.v1", "client_id": PROJECT, "periods": [PERIOD], "account": ANUNCIOS_ACCOUNT,
            "ad": anuncios_ad()}
    fields = ["name", "status", "account_id", "campaign_id", "adset_id", "external_ad_id", "link_state", "grapheus", "ad_url"]
    before, after = both(client, token, native, fake, "get_analysis_ad", {**BASE, "ad_id": AD, "fields": fields},
                         {("GET", ANALYSIS + f"ads/{AD}/"): analysis}, {f"{PREFIX}/{PROJECT}/ads/{AD}": ours})
    same_shape(before, after)
    fake["calls"].clear()
    full = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD})
    fake["switch"]()
    reference = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD})
    # What Analysis adds and Anuncios does not have: budgets, the link with the work order and inventory metadata.
    same_shape(reference, full, missing=("budget_context", "can_link", "ad_preview_enabled", "work_item", "link_revision"),
               added=("created_time", "business_line", "format", "brand"), subset=("account", "creative", "images"))
    assert "metrics" not in full["ad"] and "verdict" not in full["ad"]  # inventory, as in Analysis
    assert full["ad"]["thumbnail"] == {"url": None, "reason": "served_by_anuncios"}
    assert full["ad"]["creative"]["images"] == [{"index": 0}]


def test_totals_same_shape(client, token, native, fake, monkeypatch):
    from plane_mcp.tools import _analysis_totals
    monkeypatch.setattr(_analysis_totals, "utc_now", lambda: datetime(2026, 11, 3, 10, tzinfo=timezone.utc))
    block = {**CURRENT, "rows": 30, "reach": None, "frequency": None, "reach_unavailable": "not_additive",
             "non_additive_reason": None, "delivery_coverage": {"status": "complete"}}
    family = {"requested_days": 3, "queried_days": 3, "days_with_rows": 3, "failed_days": 0, "partial_days": 0, "retained_rows": 0}
    analysis = {"mode": "ads", "connector": {"configured": True, "credential": "ok", "error_code": None}, "ad_id": None,
                "schema": "analysis.ads.v1", "project_id": PROJECT, "from": "2026-11-01", "to": "2026-11-03",
                "groups": [{"account_id": ACCOUNT, "currency": "EUR", "data_origin": "real", "timezone_name": "Europe/Madrid",
                            "definition": {"id": DEFINITION, **ANALYSIS_DEFINITION}, "generation": 4,
                            "last_metrics_at": "2026-11-03T08:00:00Z", "totals": {"ad": block, "campaign": block, "account": block},
                            "coverage": {"ad": family, "campaign": family, "account": family}, "data_until": "2026-11-03",
                            "last_successful_sync": "2026-11-03T08:00:00Z", "reconciliation": {"status": "matched", "campaigns": []}}],
                "unqueried_accounts": []}
    ours = {"schema": "oiksys-ads.totals.v1", "client_id": PROJECT, "periods": [{**PERIOD, "key": "custom", "from": "2026-11-01", "to": "2026-11-03"}],
            "groups": [{"currency": "EUR", "definition_id": DEFINITION, "data_origin": "real",
                        "period": {"from": "2026-11-01", "to": "2026-11-03"}, "account_ids": [ACCOUNT], "current": CURRENT,
                        "previous": PREVIOUS, "change": CHANGE, "coverage": {"requested_days": 3, "days_with_rows": 3, "failed_days": 0}}]}
    before, after = both(client, token, native, fake, "get_analysis_totals", {**BASE, "filters": {"period": "month"}},
                         {("GET", ANALYSIS + "ads/"): {"accounts": [ANALYSIS_ACCOUNT], "results": []},
                          ("GET", ANALYSIS + "totals/"): analysis},
                         {f"{PREFIX}/{PROJECT}/ads": anuncios_wall(), f"{PREFIX}/{PROJECT}/totals": ours})
    # No connector, generations or reconciliation by campaign; Anuncios adds up ad rows (level `ad`) and does not know
    # which accounts were not consulted: `unqueried_accounts` is missing instead of saying there are none.
    same_shape(before, after, missing=("connector", "unqueried_accounts", "generation", "last_metrics_at",
                                       "data_until", "last_successful_sync", "reconciliation"),
               added=("period",), subset=("definition", "ad", "coverage"))
    assert after["period"] == before["period"] == {"key": "month", "from": "2026-11-01", "to": "2026-11-03", "timezone": "Europe/Madrid"}
    assert after["groups"][0]["totals"] == {"ad": CURRENT, "campaign": None, "account": None}
    totals_call = fake["calls"][-1]
    assert dict(totals_call.url.params) == {"period": "custom", "from": "2026-11-01", "to": "2026-11-03"}


def test_ad_totals_use_the_ad_metrics(client, token, native, fake):
    fake["switch"]("get_analysis_totals")
    fake["routes"][f"{PREFIX}/{PROJECT}/ads/{AD}"] = {"schema": "oiksys-ads.ad.v1", "client_id": PROJECT,
        "periods": [PERIOD], "account": ANUNCIOS_ACCOUNT, "ad": anuncios_ad()}
    result = _call(client, token, "get_analysis_totals", {**BASE, "ad_id": AD, "filters": {"period": "last_30_days"}})
    assert result["ad_id"] == AD and result["period"] == PERIOD
    assert result["groups"][0]["totals"] == {"ad": CURRENT, "campaign": None, "account": None}
    assert dict(fake["calls"][0].url.params) == {"period": "last_30_days"}


@pytest.mark.parametrize("ad", [False, True])
def test_series_same_shape(client, token, native, fake, ad):
    def level(spend):
        return {"metrics": {"spend": spend, "leads": 1, "cpl": spend, "impressions": 10, "clicks": 1, "ctr": "10.00", "cpm": "1.00"},
                "coverage": "complete", "rows_returned": 1}
    days = [{"date": "2026-11-01", "levels": {"ad": level("10.00"), "campaign": None if ad else level("12.00"),
                                              "account": None if ad else level("15.00")}}]
    analysis = {"mode": "ads", "connector": {"configured": True}, "ad_id": AD if ad else None, "schema": "analysis.ads.v1",
                "project_id": PROJECT, "from": "2026-11-01", "to": "2026-11-01",
                "groups": [{"account_id": ACCOUNT, "currency": "EUR", "data_origin": "real", "timezone_name": "Europe/Madrid",
                            "definition": {"id": DEFINITION, **ANALYSIS_DEFINITION}, "series": days,
                            "last_metrics_at": "2026-11-01T08:00:00Z", "data_until": "2026-11-01",
                            "last_successful_sync": "2026-11-01T08:00:00Z", "reconciliation": {"status": "matched"}}],
                "unqueried_accounts": []}
    ours = {"schema": "oiksys-ads.series.v1", "client_id": PROJECT, "ad_id": AD if ad else None, "step_days": 1,
            "groups": [{"currency": "EUR", "definition_id": DEFINITION, "data_origin": "real",
                        "period": {"from": "2026-11-01", "to": "2026-11-01"}, "account_ids": [ACCOUNT],
                        "points": [{"date": "2026-11-01", "spend": "10.00", "leads": 1, "cpl": "10.00"}]}]}
    suffix = f"ads/{AD}/series" if ad else "series"
    before, after = both(client, token, native, fake, "get_analysis_series",
                         {**BASE, **({"ad_id": AD} if ad else {}), "filters": {"from": "2026-11-01", "to": "2026-11-01"}},
                         {("GET", ANALYSIS + suffix + "/"): analysis},
                         {f"{PREFIX}/{PROJECT}/{suffix}": ours, f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    same_shape(before, after, missing=("connector", "unqueried_accounts", "last_metrics_at", "data_until",
                                       "last_successful_sync"), added=("coverage",), subset=("definitions",))
    point = after["groups"][0]["series"][0]
    if ad:
        assert point == {"date": "2026-11-01", "spend": "10.00", "leads": 1, "cpl": "10.00", "ctr": None}
    else:
        # Anuncios does not give campaign and account: «not consulted», never zero or the sum of the ads.
        assert point["ad"] == {"spend": "10.00", "leads": 1, "cpl": "10.00", "ctr": None}
        assert point["campaign"] == point["account"] == {"spend": None, "leads": None, "cpl": None, "ctr": None,
                                                         "coverage": "unqueried"}
    assert after["windows"][0]["timezone"] == "Europe/Madrid"
    assert dict(fake["calls"][0].url.params) == {"from": "2026-11-01", "to": "2026-11-01", "period": "custom"}


def test_heatmap_same_shape(client, token, native, fake):
    def cells(extra):
        return [{"weekday": d, "hour": h, "spend": "1.00" if (d, h) == (0, 9) else None, "impressions": 10 if (d, h) == (0, 9) else None,
                 "clicks": 1 if (d, h) == (0, 9) else None, "ctr": None, "cpm": None, "days": 1 if (d, h) == (0, 9) else 0,
                 "rows": 1 if (d, h) == (0, 9) else 0, **extra} for d in range(7) for h in range(24)]
    windows = [{"account_id": ACCOUNT, "from": "2026-10-20", "to": "2026-11-02", "timezone": "Europe/Madrid"}]
    analysis = {"schema": "analysis.wall.heatmap.v1", "project_id": PROJECT, "filters": {}, "count": 1, "retention_days": 14,
                "generations": {}, "hourly_generations": {}, "windows": windows,
                "groups": [{"currency": "EUR", "data_origin": "real", "definition": ANALYSIS_DEFINITION, "account_ids": [ACCOUNT],
                            "cells": cells({"hour_label": "09", "leads": None, "cpl": None, "account_days": 1,
                                            "ambiguous": False, "ambiguous_account_days": 0})}]}
    ours = {"schema": "oiksys-ads.heatmap.v1", "client_id": PROJECT, "filters": {"cohort": "delivering"}, "count": 1,
            "retention_days": 14, "windows": windows,
            "groups": [{"currency": "EUR", "definition_id": DEFINITION, "data_origin": "real", "account_ids": [ACCOUNT], "cells": cells({})}]}
    before, after = both(client, token, native, fake, "get_analysis_heatmap", {**BASE, "filters": {"period": "last_7_days"}},
                         {("GET", ANALYSIS + "wall/heatmap/"): analysis}, {f"{PREFIX}/{PROJECT}/heatmap": ours})
    same_shape({**before, "filters": None}, {**after, "filters": None}, added=("id",), subset=("definition",))
    assert after["groups"][0]["top_hours_by_spend"] == before["groups"][0]["top_hours_by_spend"]
    assert dict(fake["calls"][0].url.params) == {"period": "last_7_days"}


def accuracy_value(schema, percent=66.7):
    cell = {"hits": 2, "cases": 3, "percent": percent, "ads": 1, "excluded": {"pending": 1}}
    return cell, {"schema": schema, "prediction_days": 28, "outcome_days": 7, "reconstructed": True,
                  "rows": [{"verdict": "good", "readers": {"jev": cell}}], "readers": {"jev": cell}}


def test_accuracy_same_shape(client, token, native, fake):
    _, analysis = accuracy_value("analysis.accuracy.v2")
    analysis.update(configuration="current_project", projects=[{"project_id": PROJECT, "from": "2026-10-04", "to": "2026-11-01"}])
    _, ours = accuracy_value("oiksys-ads.acierto.v1")
    ours.update(method="analysis.accuracy.v2", status="ok", reason=None, measured_at="2026-11-02T06:00:00+00:00",
                **{"from": "2026-10-04", "to": "2026-11-01"})
    before, after = both(client, token, native, fake, "get_analysis_accuracy", BASE,
                         {("GET", ANALYSIS + "wall/accuracy/"): analysis}, {f"{PREFIX}/{PROJECT}/accuracy": ours})
    # Anuncios also says whether it could be measured (`status`, `reason`, `measured_at`): not measurable is not a 0 %.
    same_shape(before, after, added=("status", "reason", "measured_at"))
    assert after["rows"] == before["rows"] and after["readers"] == before["readers"]


def test_accuracy_not_measurable_is_null_never_zero(client, token, native, fake):
    fake["switch"]("get_analysis_accuracy")
    fake["routes"][f"{PREFIX}/{PROJECT}/accuracy"] = {"schema": "oiksys-ads.acierto.v1", "prediction_days": 28,
        "outcome_days": 7, "reconstructed": True, "status": "not_measurable", "reason": "incomplete_account",
        "measured_at": None, "from": None, "to": None, "rows": None, "readers": None}
    result = _call(client, token, "get_analysis_accuracy", BASE)
    assert (result["status"], result["reason"], result["rows"], result["readers"]) == ("not_measurable", "incomplete_account", None, None)
    fake["routes"][f"{PREFIX}/{PROJECT}/accuracy"].update(status="ok", reason=None)  # «ok» without figures
    result = _call(client, token, "get_analysis_accuracy", BASE)
    assert (result["status"], result["rows"], result["readers"]) == ("not_measurable", None, None)


def test_workspace_accuracy_sums_the_wall_clients(client, token, native, fake):
    fake["switch"]("get_analysis_accuracy")
    fake["routes"][PREFIX] = {"schema": "oiksys-ads.clients.v1", "clients": [
        {"id": PROJECT, "name": "A", "wall_enabled": True}, {"id": OTHER, "name": "B", "wall_enabled": True},
        {"id": ACCOUNT, "name": "Sombra", "wall_enabled": False}]}
    _, first = accuracy_value("oiksys-ads.acierto.v1")
    second = json.loads(json.dumps(first))
    second["readers"]["jev"].update(hits=1, cases=1, percent=100.0, ads=2, excluded={"pending": 2, "no_spend": 1})
    second["rows"][0]["readers"]["jev"] = second["readers"]["jev"]
    for value in (first, second):
        value.update(status="ok", reason=None)
    fake["routes"][f"{PREFIX}/{PROJECT}/accuracy"] = first
    fake["routes"][f"{PREFIX}/{OTHER}/accuracy"] = second
    result = _call(client, token, "get_analysis_accuracy", {"workspace_slug": "synthetic", "detail": True})
    assert result["readers"]["jev"] == {"hits": 3, "cases": 4, "percent": 75.0, "ads": 3, "excluded": {"pending": 3, "no_spend": 1}}
    assert [p["project_id"] for p in result["projects"]] == [PROJECT, OTHER]  # the client in shadow is not measured
    assert [c.url.path for c in fake["calls"]] == [PREFIX, f"{PREFIX}/{CLIENT}/accuracy", f"{PREFIX}/{OTHER_CLIENT}/accuracy"]
    assert result["status"] == "ok" and "not_measured" not in result and "notice" not in result


@pytest.mark.parametrize("second_status", [
    {"status": "unavailable", "reason": "incomplete_account"},
    {"status": "not_measurable", "reason": "pending_readings"},
    {"status": "ok", "reason": None, "rows": None, "readers": None},  # «ok» without figures does not count either
    # An «ok» with the structure but without complete Jev cells is not added up as zeros.
    {"status": "ok", "reason": None, "readers": {}, "rows": []},
    {"status": "ok", "reason": None, "readers": {"jev": {"hits": 1, "percent": None, "ads": 1, "excluded": {}}},
     "rows": [{"verdict": "good", "readers": {"jev": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}}}]},
    {"status": "ok", "reason": None, "readers": {"jev": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}}, "rows": [{"verdict": "good", "readers": {}}]},
    {"status": "ok", "reason": None, "readers": {"jev": {**{"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}, "hits": 3}},
     "rows": [{"verdict": "good", "readers": {"jev": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}}}]},
    {"status": "ok", "reason": None, "readers": {"jev": {**{"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}, "excluded": {"pending": None}}},
     "rows": [{"verdict": "good", "readers": {"jev": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}}}]},
    {"status": "ok", "reason": None, "readers": {"jev": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}}}, "rows": []},
])
def test_workspace_accuracy_with_an_unmeasured_client_is_partial_never_ok(client, token, native, fake, second_status):
    # One client that can be measured and another that cannot gave `status: ok` and 100 % as if it were global.
    fake["switch"]("get_analysis_accuracy")
    fake["routes"][PREFIX] = {"schema": "oiksys-ads.clients.v1", "clients": [
        {"id": PROJECT, "name": "A", "wall_enabled": True}, {"id": OTHER, "name": "B", "wall_enabled": True}]}
    _, first = accuracy_value("oiksys-ads.acierto.v1", percent=100.0)
    first["readers"]["jev"].update(hits=10, cases=10)
    first.update(status="ok", reason=None)
    second = {"schema": "oiksys-ads.acierto.v1", "prediction_days": 28, "outcome_days": 7, "reconstructed": True,
              "measured_at": None, "from": None, "to": None, "rows": None, "readers": None, **second_status}
    fake["routes"][f"{PREFIX}/{PROJECT}/accuracy"] = first
    fake["routes"][f"{PREFIX}/{OTHER}/accuracy"] = second
    result = _call(client, token, "get_analysis_accuracy", {"workspace_slug": "synthetic"})
    assert result["status"] == "partial"
    assert result["not_measured"] == [OTHER]
    assert "1 of 2 clients" in result["notice"] and "not a 0 %" in result["notice"]
    assert result["readers"]["jev"] == {"hits": 10, "cases": 10, "percent": 100.0}  # only the measured one, and it is said
    expected = "invalid_response" if second_status["status"] == "ok" else second_status["status"]
    assert [(p["project_id"], p["status"]) for p in result["projects"]] == [(PROJECT, "ok"), (OTHER, expected)]


def test_clients_same_shape(client, token, native, fake):
    analysis = {"schema": "analysis.context.v1", "projects": [{"id": PROJECT, "name": "Motor Ejemplo", "identifier": "MEJ", "mode": "ads"}]}
    ours = {"schema": "oiksys-ads.clients.v1", "clients": [{"id": PROJECT, "oiksys_id": None, "name": "Motor Ejemplo", "level": "read",
            "wall_enabled": True, "accounts": [ANUNCIOS_ACCOUNT]}, {"id": OTHER, "oiksys_id": None, "name": "Sombra",
            "level": "read", "wall_enabled": False, "accounts": []}]}
    before, after = both(client, token, native, fake, "list_analysis_clients", {"workspace_slug": "synthetic"},
                         {("GET", "/api/v1/workspaces/synthetic/analysis/user/projects/"): analysis}, {PREFIX: ours})
    # Anuncios does not know Plane's identifier or tell `shadow` from `legacy`: no `mode` outside the wall.
    same_shape(before, after, missing=("identifier",))
    assert after["results"] == [{"id": PROJECT, "name": "Motor Ejemplo", "mode": "ads"}, {"id": OTHER, "name": "Sombra"}]


@pytest.mark.parametrize("index", [0, "cover"])
def test_image_same_bytes(client, token, native, fake, monkeypatch, index):
    from plane_mcp.mcp_server import PlaneMCP
    async def image(self, path):
        return "image/png", PNG
    monkeypatch.setattr(PlaneMCP, "image", image)
    fake["routes"][f"{PREFIX}/{PROJECT}/ads/{AD}/images/0/detail"] = PNG
    arguments = {"name": "get_analysis_ad_image", "arguments": {**BASE, "ad_id": AD, "index": index}}
    before = _rpc(client, token, "tools/call", arguments).json()["result"]
    fake["switch"]("get_analysis_ad_image")
    after = _rpc(client, token, "tools/call", arguments).json()["result"]
    assert after == before and base64.b64decode(after["content"][0]["data"]) == PNG


# Errors: never empty data ---------------------------------------------------------------------------------------------

def call_error(client, token, name="get_analysis_heatmap", arguments=None):
    result = _rpc(client, token, "tools/call", {"name": name, "arguments": arguments or BASE}).json()["result"]
    assert result["isError"], result
    assert "structuredContent" not in result or not result["structuredContent"]
    return result["content"][0]["text"]


@pytest.mark.parametrize("status,phrase", [
    (503, "not an empty result"), (500, "not an empty result"), (401, "service credential"),
    (403, "refused this connection"), (404, "cannot read it")])
def test_anuncios_errors_are_errors(client, token, fake, status, phrase):
    fake["switch"]("get_analysis_heatmap", "get_analysis_wall", "list_analysis_clients")
    fake["status"] = status
    for name, arguments in (("get_analysis_heatmap", BASE), ("get_analysis_wall", BASE),
                            ("list_analysis_clients", {"workspace_slug": "synthetic"})):
        text = call_error(client, token, name, arguments)
        assert phrase in text and TOKEN not in text, text


def test_anuncios_down_is_503_not_empty(client, token, fake):
    fake["switch"]("get_analysis_heatmap")
    fake["down"] = True
    assert "not an empty result" in call_error(client, token)


def test_invalid_actuante_and_stale_cursor_are_explained(client, token, fake):
    fake["switch"]("get_analysis_heatmap", "get_analysis_wall")
    fake["status"], fake["code"] = 400, "invalid_actuante"
    assert "could not identify the person" in call_error(client, token)
    fake["status"], fake["code"] = 409, "stale_cursor"
    assert "Restart from the first page" in call_error(client, token, "get_analysis_wall", {**BASE, "cursor": "c"})


def test_without_credential_nothing_is_sent(client, token, fake):
    fake["switch"]("get_analysis_heatmap")
    fake["credential"].write_text("")
    assert "no Anuncios service credential" in call_error(client, token)
    fake["credential"].unlink()
    assert "no Anuncios service credential" in call_error(client, token)
    assert fake["calls"] == []


def test_a_filter_anuncios_does_not_serve_is_an_error_not_dropped(client, token, fake):
    fake["switch"]("get_analysis_wall")
    text = call_error(client, token, "get_analysis_wall", {**BASE, "filters": {"link_state": "linked", "data_origin": "real"}})
    assert "data_origin, link_state" in text and fake["calls"] == []


def test_without_actuante_nothing_is_sent(fake, monkeypatch):
    bridge = SimpleNamespace(check=lambda area, access: None)
    with pytest.raises(ToolError, match="Permission denied"):
        asyncio.run(anuncios.get(bridge, f"/{PROJECT}/totals"))
    assert fake["calls"] == []


def test_the_switch_is_per_tool_and_off_by_default(client, token, native, fake):
    assert get_settings().anuncios_tool_set == frozenset()
    fake["switch"]("get_analysis_heatmap")
    native["routes"][("GET", ANALYSIS + "wall/")] = analysis_wall()
    _call(client, token, "get_analysis_wall", BASE)
    assert fake["calls"] == [] and native["calls"]


def test_settings_reject_unknown_tools_and_a_switch_without_channel(monkeypatch):
    base = {"PLANE_MCP_ENCRYPTION_KEY": "c3ludGhldGljLW9ubHkta2V5MDAwMDAwMDAwMDAwMDA=",
            "PLANE_MCP_SERVICE_SECRET": "synthetic-mcp-service-secret-32-characters"}
    for key, value in base.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("ANUNCIOS_TOOLS", "get_analysis_wall,unknown_analysis_tool")
    with pytest.raises(ValueError, match="unknown_analysis_tool"):
        Settings()
    monkeypatch.setenv("ANUNCIOS_TOOLS", "get_analysis_wall")
    with pytest.raises(ValueError, match="ANUNCIOS_SERVICE_URL"):
        Settings()
    monkeypatch.setenv("ANUNCIOS_SERVICE_URL", "http://proxy:8081/api")
    monkeypatch.setenv("ANUNCIOS_SERVICE_TOKEN_FILE", "/run/secrets/plane-mcp/anuncios-token")
    with pytest.raises(ValueError, match="origin"):
        Settings()
    monkeypatch.setenv("ANUNCIOS_SERVICE_URL", "http://proxy:8081")
    assert Settings().anuncios_tool_set == frozenset({"get_analysis_wall"})


# The permission: the connector checks its own and Anuncios checks again -----------------------------------------------

PLANE_USER = "99999999-9999-4999-8999-999999999999"
PERSON = "22222222-2222-4222-8222-222222222222"
GEN = "33333333-3333-4333-8333-333333333333"


@pytest.mark.oiksys_guard
def test_mcp_guard_and_anuncios_both_check(fake, monkeypatch):
    from plane_mcp.identity import AgentCall
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import IdentityClient
    from plane_mcp.oiksys_permissions import PermissionClient

    async def scenario():
        grants = {"mcp": True, "anuncios": True}

        def bff(request):
            if request.url.path.startswith("/internal/identity/"):
                return httpx.Response(200, json={"schema_version": "oiksys.plane-persona.v1", "user_id": PERSON, "generation": GEN})
            if request.url.path == '/internal/client-registry/v1/clients':
                return httpx.Response(200, json={'schema_version': 'oiksys.client-registry.v1', 'revision': 1,
                    'clients': [{'id': CLIENT, 'plane_history': [PROJECT], 'plane': {'project_id': PROJECT}}]})
            app = request.url.params["app"]
            return httpx.Response(200, json={"schema_version": "oiksys.permisos.v1", "permitido": grants[app], "fuente": "rol"})

        async with httpx.AsyncClient(base_url="http://proxy:8081", transport=httpx.MockTransport(bff)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = IdentityClient(http), PermissionClient(http)
            call = AgentCall(PLANE_USER, 1, "connection", "client")
            monkeypatch.setattr(bridge, "current_call", lambda: call)
            monkeypatch.setattr(bridge, "check", lambda area, access="read": call)
            fake["switch"]("get_analysis_heatmap")
            fake["routes"][f"{PREFIX}/{PROJECT}/heatmap"] = {"schema": "oiksys-ads.heatmap.v1", "client_id": PROJECT,
                "filters": {}, "count": 0, "retention_days": 14, "windows": [], "groups": []}
            arguments = {"workspace_slug": "synthetic", "project_id": PROJECT}
            # 1. The connector denies `anuncios · leer`: Anuncios never hears the request.
            grants["anuncios"] = False
            with pytest.raises(ToolError, match="Permission denied"):
                await bridge.server.call_tool("get_analysis_heatmap", arguments)
            assert fake["calls"] == []
            # 2. The connector allows it and Anuncios answers: the acting person is the portal's, not the Plane user.
            grants["anuncios"] = True
            bridge._permissions = PermissionClient(http)
            result = await bridge.server.call_tool("get_analysis_heatmap", arguments)
            assert not result.is_error
            [request] = fake["calls"]
            assert request.headers.get_list("x-oiksys-actuante") == [PERSON]
            # 3. The connector allows it but Anuncios, with its own check, does not: an error, never empty data.
            fake["routes"].clear()
            with pytest.raises(ToolError, match="cannot read it"):
                await bridge.server.call_tool("get_analysis_heatmap", arguments)
            assert anuncios.actuante.get() is None  # it does not stay set outside the call
    asyncio.run(scenario())
