"""Multi-client walls and paginated inventory across all cohorts."""
import json

import httpx
import pytest

from plane_mcp import anuncios
from test_anuncios_reads import (CLIENT, fake, token, read_ads, call_error, PREFIX, ACCOUNT, DEFINITION, PERIOD,
                              TOKEN, ACTOR, anuncios_wall, anuncios_ad)
from test_anuncios_wall_series import anuncios_wall_series
from plane_fixture import native, BASE, PROJECT, AD
from test_oauth import _call

SECOND = "12121212-1212-4121-8121-121212121212"
SECOND_CLIENT = "cl_00000000000000000000000002"
ROOT = "/api/anuncios/servicio/v1"
JOINT = {"workspace_slug": "synthetic", "project_ids": [PROJECT, SECOND]}


def asked(request):
    return request.url.params.get_list("client_id")


# get_analysis_workspace_wall ---------------------------------------------------------------------------------


def anuncios_joint_wall():
    rows = [{**anuncios_ad(), "client_id": PROJECT}, {**anuncios_ad(), "id": SECOND, "client_id": SECOND}]
    return {**anuncios_wall(), "client_id": None, "client_ids": [PROJECT, SECOND], "count": 2,
            "clients": [{"id": PROJECT, "oiksys_id": None, "name": "Estudio Brumela", "count": 1},
                        {"id": SECOND, "oiksys_id": "cl_0s0r0000000000000000000002", "name": "Norte", "count": 1}],
            "accounts": [{**anuncios_wall()["accounts"][0], "client_id": PROJECT}],
            "facets": {"clients": [{"value": PROJECT, "count": 1}, {"value": SECOND, "count": 1}]}, "results": rows}


def test_workspace_wall_projection_and_one_request_for_all_clients(client, token, native, fake):
    fields = ["name", "client", "project_id", "spend", "verdict", "ai.action"]
    arguments = {**JOINT, "filters": {"verdict": "bad"}, "fields": fields, "limit": 10}
    after = read_ads(client, token, native, fake, "get_analysis_workspace_wall", arguments,
                     {f"{ROOT}/wall": anuncios_joint_wall()})
    assert after["project_ids"] == [PROJECT, SECOND]
    assert [(r["id"], r["client"], r["project_id"], r["spend"], r["verdict"]) for r in after["results"]] == \
        [(AD, "Estudio Brumela", PROJECT, "120.00", "bad"), (SECOND, "Norte", SECOND, "120.00", "bad")]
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
    assert result["projects"] == [{"id": PROJECT, "name": "Estudio Brumela"}, {"id": SECOND, "name": "Norte"}]
    assert result["accounts"][0]["project_id"] == PROJECT


def test_workspace_readings_projection(client, token, native, fake):
    after = read_ads(client, token, native, fake, "get_analysis_workspace_wall", {**JOINT, "view": "readings", "filters": {"ai": "disagree"}},
                     {f"{ROOT}/wall": anuncios_joint_wall()})
    [request] = fake["calls"]
    assert request.url.path == f"{ROOT}/wall"  # the joint wall, with shortened cards
    assert {k: v for k, v in request.url.params.items() if k != "client_id"} == {"ai": "disagree", "limit": "50"}


def test_workspace_series_by_project_is_by_client(client, token, native, fake):
    series = {**anuncios_wall_series(), "client_id": None, "client_ids": [PROJECT, SECOND],
              "groups": [{**anuncios_wall_series()["groups"][0], "client_id": PROJECT}]}
    filters = {"period": "last_30_days", "by": "project"}
    after = read_ads(client, token, native, fake, "get_analysis_workspace_wall", {**JOINT, "view": "series", "filters": filters},
                     {f"{ROOT}/wall/series": series, f"{ROOT}/wall": anuncios_joint_wall()})
    assert after["by"] == "project"
    assert after["contexts"][after["groups"][0]["context"]]["project_id"] == PROJECT
    assert after["groups"][0]["days"][0]["spend"] == "10.00"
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


def test_inventory_projection_with_dates(client, token, native, fake, cohorts):
    filters = {"from": "2026-10-03", "to": "2026-11-01", "account_id": ACCOUNT}
    after = read_ads(client, token, native, fake, "list_analysis_ads", {**BASE, "filters": filters},
                     {})
    assert after["count"] == 3  # every cohort, not only the one delivering
    row = after["results"][0]
    assert (row["id"], row["spend"], row["leads"], row["cpl"]) == (AD, "120.00", 4, "30.00")
    [request] = fake["calls"]
    assert request.url.path == f"{PREFIX}/{CLIENT}/ads"
    assert dict(request.url.params) == {**filters, "period": "custom", "cohort": "delivering", "order": "name",
                                        "limit": "50"}
    # The cohort that delivers has ended; the empty one is skipped; the rejected one follows.
    assert after["next_cursor"] == "rejected."


def test_inventory_without_dates_has_no_figures(client, token, native, fake, cohorts):
    after = read_ads(client, token, native, fake, "list_analysis_ads", BASE,
                     {})
    row = after["results"][0]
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
    ({"cursor": "invalid-cursor"}, "cursor"),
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
