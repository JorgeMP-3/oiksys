"""Four more analysis* reads served by Anuncios, each behind its switch.

`get_analysis_wall_series`, `get_analysis_wall_readings`, `get_analysis_ingestion_health` and `list_analysis_proposals`.
Each one is called off (Analysis) and on (Anuncios), with the same fake Anuncios as test_a8_anuncios. The differences
Anuncios does not cover yet are written, one by one.
"""
import pytest

from test_a8_anuncios import (CLIENT, fake, token, same_shape, both, call_error, PREFIX, ANALYSIS, ACCOUNT, DEFINITION, PERIOD,
                              ANALYSIS_DEFINITION, analysis_wall, anuncios_wall, analysis_row)
from test_m3_tools import native, BASE, PROJECT, AD
from test_oauth import _call

PROPOSAL = "44444444-4444-4444-8444-444444444444"


# get_analysis_wall_series ------------------------------------------------------------------------------------

def analysis_wall_series(by=None):
    group = {"currency": "EUR", "definition_id": DEFINITION, "definition": ANALYSIS_DEFINITION, "data_origin": "real",
             "period": PERIOD, "account_ids": [ACCOUNT], **({"account_id": ACCOUNT} if by == "account" else {}),
             "days": [{"date": "2026-11-01", "spend": "10.00", "leads": 1, "cpl": "10.00", "rows": 1}]}
    return {"schema": "analysis.wall.series.v1", "project_id": PROJECT, "mode": "ads", **({"by": by} if by else {}),
            "count": 1, "filters": {"period": "last_30_days"}, "generations": {}, "periods": [PERIOD], "groups": [group]}


def anuncios_wall_series(by=None):
    return {"schema": "oiksys-ads.wall-series.v1", "client_id": PROJECT,
            "filters": {"period": "last_30_days", "from": "2026-10-03", "to": "2026-11-01", "by": by},
            "count": 1, "step_days": 1,
            "groups": [{"currency": "EUR", "definition_id": DEFINITION, "data_origin": "real",
                        "period": {"from": "2026-10-03", "to": "2026-11-01"}, "account_ids": [ACCOUNT],
                        "points": [{"date": "2026-11-01", "spend": "10.00", "leads": 1, "cpl": "10.00"}]}]}


@pytest.mark.parametrize("by", [None, "account"])
def test_wall_series_same_shape(client, token, native, fake, by):
    filters = {"period": "last_30_days", **({"by": by} if by else {})}
    before, after = both(client, token, native, fake, "get_analysis_wall_series", {**BASE, "filters": filters},
                         {("GET", ANALYSIS + "wall/series/"): analysis_wall_series(by)},
                         {f"{PREFIX}/{PROJECT}/wall/series": anuncios_wall_series(by),
                          f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    # The series of the Anuncios wall does not bring the comparison window: it is missing, not assumed.
    same_shape(before, after, subset=("definitions",), missing=("comparison_from", "comparison_to"))
    assert after["schema"] == "oiksys-ads.wall-series.v1" and after.get("by") == before.get("by")
    point = after["groups"][0]["days"][0]
    assert point == before["groups"][0]["days"][0] == {"date": "2026-11-01", "spend": "10.00", "leads": 1,
                                                       "cpl": "10.00", "ctr": None}
    window = after["windows"][0]  # the timezone comes from the Anuncios inventory and the window, from its filters
    assert (window["timezone"], window["key"], window["from"], window["to"]) == ("Europe/Madrid", "last_30_days", "2026-10-03", "2026-11-01")
    assert "comparison_from" not in window
    series_call = next(r for r in fake["calls"] if r.url.path.endswith("/wall/series"))
    assert dict(series_call.url.params) == filters


def test_wall_series_by_project_is_the_single_client_series(client, token, fake):
    fake["switch"]("get_analysis_wall_series")
    fake["routes"].update({f"{PREFIX}/{PROJECT}/wall/series": anuncios_wall_series(),
                           f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    result = _call(client, token, "get_analysis_wall_series", {**BASE, "filters": {"by": "project"}})
    assert "by" not in result
    assert "by" not in dict(fake["calls"][0].url.params)


def test_wall_series_by_concept_is_an_error_not_a_summed_series(client, token, fake):
    fake["switch"]("get_analysis_wall_series")
    text = call_error(client, token, "get_analysis_wall_series", {**BASE, "filters": {"by": "concept"}})
    assert "by=concept" in text and fake["calls"] == []


# get_analysis_wall_readings ----------------------------------------------------------------------------------

def analysis_readings():
    row = {k: v for k, v in analysis_row().items() if k in ("id", "name", "account_id", "cohort", "metrics", "verdict",
                                                             "effective_verdict", "ai", "external_ad_id")}
    return {**analysis_wall(), "schema": "analysis.wall.readings.v1", "results": [{**row, "comment_count": 0}]}


def test_wall_readings_same_shape(client, token, native, fake):
    filters = {"ai": "disagree", "verdict": "bad"}
    before, after = both(client, token, native, fake, "get_analysis_wall_readings", {**BASE, "filters": filters},
                         {("GET", ANALYSIS + "wall/readings/"): analysis_readings()},
                         {f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    row = after["results"][0]
    assert (row["id"], row["verdict"], row["ai"]) == (AD, "bad", {"judgement": "watch", "action": "Revisar la pieza"})
    # Anuncios does not count comments through this channel: it is missing, not zero.
    [request] = fake["calls"]
    assert request.url.path == f"{PREFIX}/{CLIENT}/ads"  # the wall, not `/readings` (Jev's pass)
    assert dict(request.url.params) == {**filters, "limit": "50"}


def test_wall_readings_fields(client, token, native, fake):
    fields = ["name", "verdict", "ai.judgement", "ai.action", "external_ad_id"]
    before, after = both(client, token, native, fake, "get_analysis_wall_readings", {**BASE, "fields": fields},
                         {("GET", ANALYSIS + "wall/readings/"): analysis_readings()},
                         {f"{PREFIX}/{PROJECT}/ads": anuncios_wall()})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    keep = ("id", "name", "verdict", "ai", "external_ad_id")
    assert [{k: r.get(k) for k in keep} for r in after["results"]] == [{k: r.get(k) for k in keep} for r in before["results"]]


def test_wall_readings_rejects_filters_anuncios_does_not_serve(client, token, fake):
    fake["switch"]("get_analysis_wall_readings")
    text = call_error(client, token, "get_analysis_wall_readings", {**BASE, "filters": {"link_state": "linked"}})
    assert "link_state" in text and fake["calls"] == []


# get_analysis_ingestion_health -------------------------------------------------------------------------------

def anuncios_health():
    days = [{"date": "2026-11-01", "status": "complete", "rows": 3, "retained_rows": 0, "checked_at": "2026-11-02T04:00:00+00:00"}]
    return {"schema": "oiksys-ads.ingestion-health.v1", "client_id": PROJECT, "observed_at": "2026-11-03T10:00:00+00:00",
            "accounts": [{"account_id": ACCOUNT, "external_account_id": "act_1", "timezone": "Europe/Madrid",
                          "definition_id": DEFINITION, "window": {"since": "2026-10-06", "until": "2026-11-02"},
                          "daily": {"ad": {"queried_days": 1, "days": days}},
                          "hourly": {"coverage": "unknown", "retention_days": 14, "generation": 2,
                                     "last_observed_at": None, "days": []},
                          "breakdowns": {}, "budgets": {"status": "partial", "required_days": 28, "closed_days": 1,
                                                        "missing_days": 27, "latest_closed_date": "2026-11-01",
                                                        "latest_observed_date": "2026-11-02"},
                          "images": {"ads": 1, "available": 1, "unresolved": 0, "without_image": 0}}]}


@pytest.mark.parametrize("account", [None, ACCOUNT])
def test_ingestion_health_off_and_on(client, token, native, fake, account):
    arguments = {**BASE, **({"account_id": account} if account else {})}
    analysis = {"schema": "analysis.ingestion-health.v1", "project_id": PROJECT, "observed_at": "2026-11-03T10:00:00+00:00",
                "data_origin": "real", "accounts": []}
    before, after = both(client, token, native, fake, "get_analysis_ingestion_health", arguments,
                         {("GET", ANALYSIS + "ingestion-health/"): analysis},
                         {f"{PREFIX}/{PROJECT}/ingestion-health": anuncios_health()})
    assert before == {**analysis, "observed_at": "2026-11-03T10:00:00Z"}  # the connector normalizes times to UTC
    # The Anuncios shape is its own (`oiksys-ads.ingestion-health.v1`), with the Analysis envelope.
    assert after["schema"] == "oiksys-ads.ingestion-health.v1" and "client_id" not in after
    assert (after["project_id"], after["mode"], after["data_origin"]) == (PROJECT, "ads", "real")
    [account_health] = after["accounts"]
    assert set(account_health) == set(anuncios_health()["accounts"][0])  # the Anuncios shape, untranslated
    assert account_health["budgets"] == anuncios_health()["accounts"][0]["budgets"]
    [request] = fake["calls"]
    assert dict(request.url.params) == ({"account_id": account} if account else {})


def test_ingestion_health_other_origin_is_an_error(client, token, fake):
    fake["switch"]("get_analysis_ingestion_health")
    text = call_error(client, token, "get_analysis_ingestion_health", {**BASE, "data_origin": "synthetic"})
    assert "only holds real data" in text and fake["calls"] == []


# list_analysis_proposals -------------------------------------------------------------------------------------

def proposal():
    return {"id": PROPOSAL, "account_id": ACCOUNT, "ad_id": AD, "state": "proposed", "rule": "P2",
            "change_bps": -2000, "revision": 1, "generated_on": "2026-11-02", "created_at": "2026-11-02T06:00:00Z",
            "decided_at": None, "evidence": {"verdict": "bad"}, "decisions": []}


@pytest.mark.parametrize("arguments,params", [
    ({}, {"state": "proposed", "limit": "50"}),
    ({"state": "dismissed", "account_id": ACCOUNT, "limit": 10, "cursor": "20"},
     {"state": "dismissed", "account_id": ACCOUNT, "limit": "10", "cursor": "20"})])
def test_proposals_off_and_on(client, token, native, fake, arguments, params):
    analysis = {"schema_version": "analysis.proposals.v1", "project_id": PROJECT, "results": [proposal()],
                "next_cursor": None, "can_decide": True}
    ours = {"schema_version": "oiksys-ads.propuestas.v1", "client_id": PROJECT, "results": [proposal()],
            "next_cursor": None, "can_decide": True}
    before, after = both(client, token, native, fake, "list_analysis_proposals", {**BASE, **arguments},
                         {("GET", ANALYSIS + "proposals/"): analysis},
                         {f"{PREFIX}/{PROJECT}/proposals": ours})
    same_shape(before, after, added=("mode",))
    assert after["schema_version"] == "oiksys-ads.propuestas.v1" and after["results"] == [proposal()]
    [request] = fake["calls"]
    assert dict(request.url.params) == params


# The switch -----------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("name,arguments,route", [
    ("get_analysis_wall_series", BASE, "wall/series/"),
    ("get_analysis_wall_readings", BASE, "wall/readings/"),
    ("get_analysis_ingestion_health", BASE, "ingestion-health/"),
    ("list_analysis_proposals", BASE, "proposals/")])
def test_each_switch_is_its_own_and_off_by_default(client, token, native, fake, name, arguments, route):
    # With all the others on, this one stays on Analysis: each tool has its own name.
    from plane_mcp.anuncios import READS
    fake["switch"](*(READS - {name}))
    native["routes"][("GET", ANALYSIS + route)] = (analysis_wall_series() if "series" in route else
                                                   analysis_readings() if "readings" in route else
                                                   {"results": [], "next_cursor": None})
    _call(client, token, name, arguments)
    assert fake["calls"] == [] and native["calls"]


@pytest.mark.parametrize("name", ["get_analysis_wall_series", "get_analysis_wall_readings",
                                  "get_analysis_ingestion_health", "list_analysis_proposals"])
def test_anuncios_errors_are_errors_for_the_new_reads(client, token, fake, name):
    fake["switch"](name)
    fake["status"] = 503
    assert "not an empty result" in call_error(client, token, name, BASE)
