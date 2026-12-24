"""`get_analysis_workspace_wall` and `list_analysis_ads` served by Anuncios.

The wall of several clients comes from `/api/anuncios/servicio/v1/wall`, which checks `anuncios · leer` again for each
client asked for: one without permission gives a 404 to the whole request. The inventory of a client comes from its wall
(`/ads`), walking its three cohorts. Each tool, off (Analysis) and on (Anuncios), with the same shape.
"""
import json

import httpx
import pytest

from plane_mcp import anuncios
from test_a8_anuncios import (CLIENT, fake, token, same_shape, call_error, PREFIX, ANALYSIS, ACCOUNT, DEFINITION, PERIOD,
                              TOKEN, ACTOR, analysis_wall, anuncios_wall, analysis_row, anuncios_ad)
from test_f117_anuncios import analysis_readings, analysis_wall_series, anuncios_wall_series
from test_m3_tools import native, BASE, PROJECT, AD
from test_oauth import _call

SECOND = "12121212-1212-4121-8121-121212121212"
SECOND_CLIENT = "cl_00000000000000000000000002"
ROOT = "/api/anuncios/servicio/v1"
WORKSPACE = "/api/v1/workspaces/synthetic/analysis/user/"
JOINT = {"workspace_slug": "synthetic", "project_ids": [PROJECT, SECOND]}


def both(client, token, native, fake, name, arguments, analysis_routes, anuncios_routes):
    """The same call against Analysis and against Anuncios (as in test_a8_anuncios, but the joint wall does not hang
    from `/clients`)."""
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
        assert request.url.path.startswith(ROOT)
        assert request.headers["authorization"] == f"Bearer {TOKEN}"
        assert request.headers.get_list("x-oiksys-actuante") == [ACTOR]
    return before, after


def asked(request):
    return request.url.params.get_list("client_id")


# get_analysis_workspace_wall ---------------------------------------------------------------------------------

def analysis_workspace_wall():
    rows = [{**analysis_row(), "project_id": PROJECT}, {**analysis_row(), "id": SECOND, "project_id": SECOND}]
    page = {k: v for k, v in analysis_wall().items() if k != "project_id"}
    return {**page, "project_ids": [PROJECT, SECOND], "count": 2,
            "projects": [{"id": PROJECT, "name": "Motor Ejemplo"}, {"id": SECOND, "name": "Norte"}], "results": rows}


def anuncios_joint_wall():
    rows = [{**anuncios_ad(), "client_id": PROJECT}, {**anuncios_ad(), "id": SECOND, "client_id": SECOND}]
    return {**anuncios_wall(), "client_id": None, "client_ids": [PROJECT, SECOND], "count": 2,
            "clients": [{"id": PROJECT, "oiksys_id": None, "name": "Motor Ejemplo", "count": 1},
                        {"id": SECOND, "oiksys_id": "cl_0s0r0000000000000000000002", "name": "Norte", "count": 1}],
            "accounts": [{**anuncios_wall()["accounts"][0], "client_id": PROJECT}],
            "facets": {"clients": [{"value": PROJECT, "count": 1}, {"value": SECOND, "count": 1}]}, "results": rows}


def test_workspace_wall_same_shape_and_one_request_for_all_clients(client, token, native, fake):
    fields = ["name", "client", "project_id", "spend", "verdict", "ai.action"]
    arguments = {**JOINT, "filters": {"verdict": "bad"}, "fields": fields, "limit": 10}
    before, after = both(client, token, native, fake, "get_analysis_workspace_wall", arguments,
                         {("GET", WORKSPACE + "wall/"): analysis_workspace_wall()}, {f"{ROOT}/wall": anuncios_joint_wall()})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    assert after["project_ids"] == before["project_ids"] == [PROJECT, SECOND]
    assert [(r["id"], r["client"], r["project_id"], r["spend"], r["verdict"]) for r in after["results"]] == \
        [(AD, "Motor Ejemplo", PROJECT, "120.00", "bad"), (SECOND, "Norte", SECOND, "120.00", "bad")]
    assert [(r["client"], r["project_id"]) for r in after["results"]] == [(r["client"], r["project_id"]) for r in before["results"]]
    [request] = fake["calls"]  # a single read, never one for each client
    assert request.url.path == f"{ROOT}/wall"
    assert asked(request) == [CLIENT, SECOND_CLIENT]  # in the order asked for
    assert {k: v for k, v in request.url.params.items() if k != "client_id"} == {"verdict": "bad", "limit": "10"}


def test_workspace_wall_detail_says_project_not_client(client, token, fake):
    fake["switch"]("get_analysis_workspace_wall")
    fake["routes"][f"{ROOT}/wall"] = anuncios_joint_wall()
    result = _call(client, token, "get_analysis_workspace_wall", {**JOINT, "detail": True})
    text = json.dumps(result)
    assert "client_id" not in text and "client_ids" not in text
    assert result["projects"] == [{"id": PROJECT, "name": "Motor Ejemplo"}, {"id": SECOND, "name": "Norte"}]
    assert result["accounts"][0]["project_id"] == PROJECT


def test_workspace_readings_same_shape(client, token, native, fake):
    rows = [{**analysis_readings()["results"][0], "project_id": PROJECT}]
    analysis = {**analysis_workspace_wall(), "schema": "analysis.wall.readings.v1", "results": rows}
    before, after = both(client, token, native, fake, "get_analysis_workspace_wall",
                         {**JOINT, "view": "readings", "filters": {"ai": "disagree"}},
                         {("GET", WORKSPACE + "wall/readings/"): analysis}, {f"{ROOT}/wall": anuncios_joint_wall()})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    [request] = fake["calls"]
    assert request.url.path == f"{ROOT}/wall"  # the joint wall, with shortened cards
    assert {k: v for k, v in request.url.params.items() if k != "client_id"} == {"ai": "disagree", "limit": "50"}


def test_workspace_series_by_project_is_by_client(client, token, native, fake):
    analysis = {**{k: v for k, v in analysis_wall_series().items() if k != "project_id"}, "project_ids": [PROJECT, SECOND],
                "by": "project", "groups": [{**analysis_wall_series()["groups"][0], "project_id": PROJECT}]}
    series = {**anuncios_wall_series(), "client_id": None, "client_ids": [PROJECT, SECOND],
              "groups": [{**anuncios_wall_series()["groups"][0], "client_id": PROJECT}]}
    filters = {"period": "last_30_days", "by": "project"}
    before, after = both(client, token, native, fake, "get_analysis_workspace_wall",
                         {**JOINT, "view": "series", "filters": filters},
                         {("GET", WORKSPACE + "wall/series/"): analysis},
                         {f"{ROOT}/wall/series": series, f"{ROOT}/wall": anuncios_joint_wall()})
    same_shape(before, after, subset=("definitions",))
    assert after["by"] == before["by"] == "project"
    assert after["contexts"][after["groups"][0]["context"]]["project_id"] == PROJECT
    assert after["groups"][0]["days"] == before["groups"][0]["days"]
    series_call, window_call = fake["calls"]
    assert series_call.url.path == f"{ROOT}/wall/series" and asked(series_call) == [CLIENT, SECOND_CLIENT]
    assert {k: v for k, v in series_call.url.params.items() if k != "client_id"} == {"period": "last_30_days", "by": "client"}
    # The periods come from the wall of the same clients, with the same window and a single card.
    assert window_call.url.path == f"{ROOT}/wall" and asked(window_call) == [CLIENT, SECOND_CLIENT]
    assert {k: v for k, v in window_call.url.params.items() if k != "client_id"} == {"period": "last_30_days", "limit": "1"}
    window = after["windows"][0]
    assert (window["timezone"], window["from"], window["to"]) == ("Europe/Madrid", PERIOD["from"], PERIOD["to"])


@pytest.mark.parametrize("arguments,phrase", [
    ({"view": "series", "filters": {"by": "concept"}}, "by=concept"),
    ({"filters": {"group": "client"}}, "group"),
    ({"filters": {"link_state": "linked"}}, "link_state"),
])
def test_workspace_wall_filters_anuncios_does_not_serve_are_errors(client, token, fake, arguments, phrase):
    fake["switch"]("get_analysis_workspace_wall")
    text = call_error(client, token, "get_analysis_workspace_wall", {**JOINT, **arguments})
    assert phrase in text and fake["calls"] == []


def test_a_client_anuncios_denies_denies_the_whole_wall(client, token, fake):
    # Anuncios asks permisos.v1 for each client. One without permission (or all, with the tables empty) is its 404: an
    # error for the agent, never the others' wall or an empty one.
    fake["switch"]("get_analysis_workspace_wall")
    text = call_error(client, token, "get_analysis_workspace_wall", JOINT)
    assert "denies the whole request" in text and "no data was returned" in text
    assert asked(fake["calls"][0]) == [CLIENT, SECOND_CLIENT]


@pytest.mark.parametrize("view", ["wall", "readings", "series"])
def test_workspace_wall_anuncios_down_is_an_error(client, token, fake, view):
    fake["switch"]("get_analysis_workspace_wall")
    fake["status"] = 503
    assert "not an empty result" in call_error(client, token, "get_analysis_workspace_wall", {**JOINT, "view": view})


# list_analysis_ads ----------------------------------------------------------------------------------------------

def analysis_inventory(metrics=True):
    row = {**analysis_row(), **({} if metrics else {"metrics": []})}
    return {"schema": "analysis.ads.v1", "project_id": PROJECT, "count": 3, "generations": {ACCOUNT: 4},
            "metric_generations": {ACCOUNT: 9}, "link_generation": 0, "group_count": None, "groups": [],
            "ordering": {"method": "attributes", "unranked_accounts": []}, "mode": "ads",
            "accounts": [analysis_wall()["accounts"][0]], "next_cursor": "opaque", "facets": {"effective_status": []},
            "results": [row]}


@pytest.fixture
def cohorts(fake, monkeypatch):
    """An Anuncios that answers the wall of each cohort: `pages[cohort]` is the list of its ads."""
    state = {"pages": {"delivering": [AD], "not_delivering": [], "rejected": [SECOND, "13131313-1313-4131-8131-131313131313"]},
             "limit": None}

    def respond(request):
        fake["calls"].append(request)
        params = request.url.params
        cohort = params["cohort"]
        ids = state["pages"][cohort]
        offset = int(params.get("cursor", "0"))
        limit = state["limit"] or int(params.get("limit", "30"))
        page = ids[offset:offset + limit]
        body = {**anuncios_wall(), "filters": {"cohort": cohort}, "count": len(ids),
                "cohort_counts": {c: len(v) for c, v in state["pages"].items()},
                "next_cursor": str(offset + limit) if offset + limit < len(ids) else None,
                "results": [{**anuncios_ad(), "id": i} for i in page]}
        return httpx.Response(200, json=body)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
    return state


def test_inventory_same_shape_with_dates(client, token, native, fake, cohorts):
    filters = {"from": "2026-10-03", "to": "2026-11-01", "account_id": ACCOUNT}
    before, after = both(client, token, native, fake, "list_analysis_ads", {**BASE, "filters": filters},
                         {("GET", ANALYSIS + "ads/"): analysis_inventory()}, {})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    assert after["count"] == 3  # every cohort, not only the one delivering
    row = after["results"][0]
    assert (row["id"], row["spend"], row["leads"], row["cpl"]) == (AD, "120.00", 4, "30.00")
    [request] = fake["calls"]
    assert request.url.path == f"{PREFIX}/{CLIENT}/ads"
    assert dict(request.url.params) == {**filters, "period": "custom", "cohort": "delivering", "order": "name",
                                        "limit": "50"}
    # The cohort that delivers has ended; the empty one is skipped; the rejected one follows.
    assert after["next_cursor"] == "rejected."


def test_inventory_without_dates_has_no_figures_like_analysis(client, token, native, fake, cohorts):
    before, after = both(client, token, native, fake, "list_analysis_ads", BASE,
                         {("GET", ANALYSIS + "ads/"): analysis_inventory(metrics=False)}, {})
    same_shape(before, after, subset=("definitions", "effective_verdict"))
    for result in (before, after):
        row = result["results"][0]
        assert (row["spend"], row["leads"], row["cpl"]) == (None, None, None)  # null, never zero
    assert "period" not in dict(fake["calls"][0].url.params)


def test_inventory_walks_every_cohort_until_the_end(client, token, fake, cohorts):
    fake["switch"]("list_analysis_ads")
    cohorts["limit"] = 1
    seen, cursor, pages = [], None, 0
    while True:
        result = _call(client, token, "list_analysis_ads", {**BASE, "limit": 1, **({"cursor": cursor} if cursor else {})})
        seen += [r["id"] for r in result["results"]]
        pages += 1
        cursor = result["next_cursor"]
        if cursor is None:
            break
        assert len(cursor) <= 100
    assert seen == [AD, SECOND, "13131313-1313-4131-8131-131313131313"] and pages == 3
    assert [r.url.params["cohort"] for r in fake["calls"]] == ["delivering", "rejected", "rejected"]


def test_inventory_skips_an_empty_first_cohort_in_the_same_call(client, token, fake, cohorts):
    fake["switch"]("list_analysis_ads")
    cohorts["pages"]["delivering"] = []
    result = _call(client, token, "list_analysis_ads", BASE)
    assert [r["id"] for r in result["results"]] == [SECOND, "13131313-1313-4131-8131-131313131313"]
    assert result["next_cursor"] is None and result["count"] == 2
    assert [r.url.params["cohort"] for r in fake["calls"]] == ["delivering", "rejected"]


def test_inventory_with_nothing_is_an_empty_list_not_an_error(client, token, fake, cohorts):
    fake["switch"]("list_analysis_ads")
    cohorts["pages"] = {c: [] for c in cohorts["pages"]}
    result = _call(client, token, "list_analysis_ads", BASE)
    assert result["results"] == [] and result["count"] == 0 and result["next_cursor"] is None
    assert len(fake["calls"]) == 1


@pytest.mark.parametrize("arguments,phrase", [
    ({"filters": {"view": "spend"}}, "view"),
    ({"filters": {"group_by": "campaign_id"}}, "group_by"),
    ({"filters": {"inventory_state": "active"}}, "inventory_state"),
    ({"filters": {"data_origin": "real"}}, "data_origin"),
    ({"cursor": "signed-by-analysis"}, "cursor"),
    ({"cursor": "pending.MQ"}, "cursor"),
])
def test_inventory_rejects_what_anuncios_does_not_serve(client, token, fake, arguments, phrase):
    fake["switch"]("list_analysis_ads")
    text = call_error(client, token, "list_analysis_ads", {**BASE, **arguments})
    assert phrase in text and fake["calls"] == []


def test_inventory_view_all_is_the_inventory(client, token, fake, cohorts):
    fake["switch"]("list_analysis_ads")
    _call(client, token, "list_analysis_ads", {**BASE, "filters": {"view": "all"}})
    assert "view" not in dict(fake["calls"][0].url.params)


def test_inventory_errors_are_errors(client, token, fake):
    fake["switch"]("list_analysis_ads")
    fake["status"] = 503
    assert "not an empty result" in call_error(client, token, "list_analysis_ads", BASE)


# The switch -----------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("name,arguments,route", [
    ("list_analysis_ads", BASE, ANALYSIS + "ads/"),
    ("get_analysis_workspace_wall", JOINT, WORKSPACE + "wall/")])
def test_each_switch_is_its_own_and_off_by_default(client, token, native, fake, name, arguments, route):
    from plane_mcp.anuncios import READS
    assert name in READS
    fake["switch"](*(READS - {name}))
    native["routes"][("GET", route)] = analysis_workspace_wall() if "wall" in route else analysis_inventory()
    _call(client, token, name, arguments)
    assert fake["calls"] == [] and native["calls"][-1].url.path == route
