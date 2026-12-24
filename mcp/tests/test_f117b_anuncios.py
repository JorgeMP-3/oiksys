"""`get_analysis_verdict_settings` and `list_analysis_comments` read from Anuncios.

Anuncios serves them to the connector with the twin GET of its mixed routes (its POST, PUT and DELETE are still 405).
The same fake Anuncios as test_a8_anuncios; each tool off (Analysis) and on (Anuncios). The writes have no switch.
"""
import pytest

from test_a8_anuncios import CLIENT, fake, token, same_shape, both, call_error, PREFIX, ANALYSIS
from test_m3_tools import native, BASE, PROJECT, AD
from test_oauth import _call

COMMENT = "44444444-4444-4444-8444-444444444444"
PERSON = "11111111-1111-4111-8111-111111111111"
FIELDS = ("cpl_target", "cpl_target_vn", "cpl_target_vo", "cpl_target_posventa", "burning_multiplier", "warn_multiplier")
DEFAULTS = {**{f: None for f in FIELDS[:4]}, "burning_multiplier": "2.00", "warn_multiplier": "1.30",
            "jev_proposal_threshold": "0.70"}
BOUNDS = {"cpl_target": ["0.01", "99999999.99"]}


# get_analysis_verdict_settings -------------------------------------------------------------------------------

def analysis_settings():
    project = {**{f: None for f in FIELDS}, "cpl_target": "25.00", "jev_proposal_threshold": None}
    effective = {**DEFAULTS, "cpl_target": "25.00"}
    return {"schema": "analysis.verdict_settings.v1", "project_id": PROJECT, "mine": None, "project": project,
            "effective": {**effective, "sources": {f: ("project" if f == "cpl_target" else "default") for f in effective}},
            "rule_defaults": DEFAULTS, "bounds": BOUNDS, "can_edit_project": True}


def anuncios_settings(client=True, can_edit=True, can_write=True):
    return {"schema": "oiksys-ads.verdict-settings.v1", "client_id": PROJECT,
            "client": {**{f: None for f in FIELDS}, "cpl_target": "25.00", "jev_proposal_threshold": None,
                       "source": "analysis", "exported_at": "2026-11-01T00:00:00+00:00", "edited_at": None} if client else None,
            "jev": {"doubt_threshold": "0.55", "exported_at": "2026-11-01T00:00:00+00:00"}, "mine": None,
            "can_edit": can_edit, "can_write": can_write, "rule_defaults": DEFAULTS, "bounds": BOUNDS}


def test_verdict_settings_same_shape(client, token, native, fake):
    before, after = both(client, token, native, fake, "get_analysis_verdict_settings", BASE,
                         {("GET", ANALYSIS + "verdict-settings/"): analysis_settings()},
                         {f"{PREFIX}/{PROJECT}/verdict-settings": anuncios_settings()})
    # What only Anuncios gives: where the client's row comes from and Jev's doubt threshold.
    same_shape(before, after, added=("mode", "project_provenance", "jev"))
    assert after["effective"] == before["effective"]
    assert after["mine"] is None and after["can_edit_project"] is True
    [request] = fake["calls"]
    assert request.url.path == f"{PREFIX}/{CLIENT}/verdict-settings" and dict(request.url.params) == {}


@pytest.mark.parametrize("can_edit,can_write", [(True, False), (False, True)])
def test_verdict_settings_edit_needs_permission_and_switch(client, token, fake, can_edit, can_write):
    fake["switch"]("get_analysis_verdict_settings")
    fake["routes"][f"{PREFIX}/{PROJECT}/verdict-settings"] = anuncios_settings(can_edit=can_edit, can_write=can_write)
    assert _call(client, token, "get_analysis_verdict_settings", BASE)["can_edit_project"] is False


def test_verdict_settings_without_client_row_are_the_rule(client, token, fake):
    fake["switch"]("get_analysis_verdict_settings")
    fake["routes"][f"{PREFIX}/{PROJECT}/verdict-settings"] = anuncios_settings(client=False)
    result = _call(client, token, "get_analysis_verdict_settings", {**BASE, "detail": True})
    assert result["project"] is None
    assert set(result["effective"]["sources"].values()) == {"default"}
    assert result["effective"]["burning_multiplier"] == "2.00"


def test_update_verdict_settings_still_writes_analysis(client, token, native, fake):
    # A single writer: switching the read on does not move the write, which stays on Analysis.
    fake["switch"]("get_analysis_verdict_settings")
    native["routes"][("GET", ANALYSIS + "verdict-settings/")] = analysis_settings()
    native["routes"][("PUT", ANALYSIS + "verdict-settings/")] = analysis_settings()
    _call(client, token, "update_analysis_verdict_settings", {**BASE, "scope": "project", "values": {"cpl_target": "30.00"}})
    assert fake["calls"] == []
    assert ("PUT", ANALYSIS + "verdict-settings/") in [(r.method, r.url.path) for r in native["calls"]]


# list_analysis_comments --------------------------------------------------------------------------------------

def analysis_comments(ad=False):
    return {"schema": "analysis.comments.v1", "count": 1, "can_write": True, "next_cursor": "c-1",
            "results": [{"id": COMMENT, "ad_id": AD if ad else None, "author": {"id": PERSON, "name": "Persona"},
                         "body": "Revisar la pieza", "created_at": "2026-11-02T06:00:00Z", "edited_at": None,
                         "can_edit": True}]}


def anuncios_comments(ad=False):
    return {"schema": "oiksys-ads.comments.v1", "client_id": PROJECT, "ad_id": AD if ad else None, "can_write": True,
            "next_cursor": "c-1",
            "items": [{"id": COMMENT, "ad_id": AD if ad else None,
                       "author": {"source": "oiksys", "id": PERSON, "name": "Persona", "plane_user_id": None},
                       "body": "Revisar la pieza", "created_at": "2026-11-02T06:00:00Z", "edited_at": None,
                       "mine": True, "correction": None}]}


@pytest.mark.parametrize("ad", [False, True])
def test_comments_same_shape(client, token, native, fake, ad):
    suffix = f"ads/{AD}/comments" if ad else "comments"
    arguments = {**BASE, **({"ad_id": AD} if ad else {}), "limit": 10, "cursor": "c-0"}
    before, after = both(client, token, native, fake, "list_analysis_comments", arguments,
                         {("GET", ANALYSIS + suffix + "/"): analysis_comments(ad)},
                         {f"{PREFIX}/{PROJECT}/{suffix}": anuncios_comments(ad)})
    # Anuncios does not count the thread: `count` is missing, it is not 0. It says where each author comes from
    # (`source`).
    same_shape(before, after, missing=("count",), added=("mode", "project_id", "source"))
    assert after["results"][0]["can_edit"] is True and after["next_cursor"] == "c-1"
    [request] = fake["calls"]
    assert request.url.path == f"{PREFIX}/{CLIENT}/{suffix}"
    assert dict(request.url.params) == {"limit": "10", "cursor": "c-0"}


def test_comment_writes_still_go_to_analysis(client, token, native, fake):
    # A single writer for each effect: switching the read on does not move the write, which has its own switch.
    fake["switch"]("list_analysis_comments")
    native["routes"][("POST", ANALYSIS + "comments/")] = analysis_comments()["results"][0]
    _call(client, token, "create_analysis_comment", {**BASE, "body": "Hola"})
    assert fake["calls"] == []


@pytest.mark.parametrize("name", ["get_analysis_verdict_settings", "list_analysis_comments"])
def test_errors_are_errors_and_switch_is_off_by_default(client, token, native, fake, name):
    from plane_mcp.anuncios import READS
    assert name in READS
    fake["switch"](name)
    fake["status"] = 503
    assert "not an empty result" in call_error(client, token, name, BASE)
