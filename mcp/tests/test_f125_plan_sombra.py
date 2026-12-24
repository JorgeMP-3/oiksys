"""The shadow plan of a proposal, in Anuncios.

`apply_analysis_proposal` calculates the plan in Anuncios and `get_analysis_meta_write_preview` reads it by its id, both
through the write channel with the acting person and `anuncios · editar`. Neither writes to Meta or returns a
confirmation token. What writes to Meta (`preview_…`, `confirm_…`, `get_analysis_meta_write`) stays on Analysis and
cannot be switched on.
"""
import json

import pytest

from plane_mcp import anuncios
from plane_mcp.oiksys_tool_policies import MODULE_POLICIES

from test_a8_anuncios import fake, token, call_error, PREFIX, ANALYSIS, ACTOR, TOKEN  # noqa: F401 (fixtures)
from test_f118_escrituras_anuncios import writes, actions_of, sent  # noqa: F401 (fixture)
from test_m3_tools import native, BASE, PROJECT  # noqa: F401 (fixture)
from test_oauth import _call, _rpc

PROPOSAL = "55555555-5555-4555-8555-555555555555"
PAR = ("apply_analysis_proposal", "get_analysis_meta_write_preview")  # they go together or not at all
PLAN = "66666666-6666-4666-8666-666666666666"
WIRE = {"id": PLAN, "client_id": PROJECT, "proposal_id": PROPOSAL, "mode": "shadow", "origin": "mcp",
        "action": "pause_ad", "state": "blocked", "error_code": "policy_missing", "created_by": ACTOR,
        "diff": [{"field": "status", "before": "ACTIVE", "after": "PAUSED"}],
        "safety": {"policy_check": {"allowed": False}}}
BODY = {"schema_version": "oiksys-ads.escritura-sombra.v1", "plan": WIRE}


def _no_token(value):
    assert "confirm_token" not in json.dumps(value)


def test_apply_computes_the_shadow_plan_in_anuncios_and_never_says_applied(client, token, native, writes):
    writes["switch"](*PAR)
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/proposals/{PROPOSAL}/plan")] = (200, BODY)
    result = _call(client, token, "apply_analysis_proposal", {**BASE, "proposal_id": PROPOSAL})
    assert native["calls"] == []  # ni Analysis ni Meta
    [request] = writes["calls"]
    assert (request.method, sent(request)) == ("POST", {})
    plan = result["result"]
    assert (plan["preview_id"], plan["state"], plan["applied"], plan["meta_written"]) == (PLAN, "shadow", False, False)
    assert (plan["plan_state"], plan["error_code"], plan["diff"]) == ("blocked", "policy_missing", WIRE["diff"])
    assert "never tell anyone" in plan["notice"]
    _no_token(result)
    assert result["undoable"] is False
    assert actions_of("apply_analysis_proposal") == [("applied", PLAN)]


def test_apply_with_editing_off_in_anuncios_is_a_refusal_not_an_uncertain_write(client, token, writes):
    writes["switch"](*PAR)
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/proposals/{PROPOSAL}/plan")] = (503, {"error": {"code": "edicion_apagada"}})
    assert "No plan was computed" in call_error(client, token, "apply_analysis_proposal", {**BASE, "proposal_id": PROPOSAL})
    assert actions_of("apply_analysis_proposal") == [("failed", None)]


@pytest.mark.parametrize("status,phrase", [(403, "anuncios · editar"), (405, "write channel is off")])
def test_apply_rejected_by_anuncios(client, token, writes, status, phrase):
    writes["switch"](*PAR)
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/proposals/{PROPOSAL}/plan")] = (status, {"error": {"code": "x"}})
    assert phrase in call_error(client, token, "apply_analysis_proposal", {**BASE, "proposal_id": PROPOSAL})
    assert actions_of("apply_analysis_proposal") == [("failed", None)]


def test_get_preview_reads_the_shadow_plan_through_the_write_channel(client, token, native, writes):
    writes["switch"](*PAR)
    writes["writes"][("GET", f"{PREFIX}/{PROJECT}/write-plans/{PLAN}")] = (200, {**BODY, "plan": {**WIRE, "state": "superseded"}})
    result = _call(client, token, "get_analysis_meta_write_preview", {**BASE, "preview_id": PLAN})
    assert native["calls"] == []
    [request] = writes["calls"]
    assert request.method == "GET" and sent(request) is None  # with the connector's Bearer and the acting person
    assert (result["preview_id"], result["state"], result["plan_state"], result["applied"]) == (PLAN, "shadow", "superseded", False)
    _no_token(result)
    assert actions_of("get_analysis_meta_write_preview") == []  # reading is not an action of the agent


@pytest.mark.parametrize("status,phrase", [(403, "anuncios · editar"), (404, "write channel is off"),
                                           (503, "not an empty result")])
def test_get_preview_errors(client, token, writes, status, phrase):
    writes["switch"](*PAR)
    writes["writes"][("GET", f"{PREFIX}/{PROJECT}/write-plans/{PLAN}")] = (status, {"error": {"code": "x"}})
    assert phrase in call_error(client, token, "get_analysis_meta_write_preview", {**BASE, "preview_id": PLAN})


def test_switch_off_keeps_both_tools_in_analysis(client, token, native, writes):
    writes["switch"]()
    preview = PLAN
    native["routes"][("GET", ANALYSIS.replace("/user/", "/meta/") + f"write-previews/{preview}/")] = {"state": "ready", "preview_id": preview}
    assert _call(client, token, "get_analysis_meta_write_preview", {**BASE, "preview_id": preview})["state"] == "ready"
    assert writes["calls"] == []


def test_apply_description_says_shadow_in_its_first_line(client, token):
    catalog = {row["name"]: row for row in _rpc(client, token, "tools/list").json()["result"]["tools"]}
    first = catalog["apply_analysis_proposal"]["description"].splitlines()[0]
    assert first == ("With Anuncios on, this only computes a shadow plan and writes nothing to Meta: "
                     "never tell anyone it was applied.")
    assert "shadow plan" in catalog["get_analysis_meta_write_preview"]["description"]


@pytest.mark.parametrize("name", ["preview_analysis_meta_write", "confirm_analysis_meta_write", "get_analysis_meta_write"])
def test_meta_writes_cannot_be_turned_on(name):
    with pytest.raises(ValueError, match="cannot turn on Meta writes.*" + name):
        anuncios.parse_tools("get_analysis_wall," + name)
    assert name not in anuncios.READS | anuncios.WRITES


@pytest.mark.parametrize("sola", ["apply_analysis_proposal", "get_analysis_meta_write_preview"])
def test_the_shadow_pair_turns_on_together_or_not_at_all(sola):
    """Only the read would break the previews Analysis still has queued (404 in Anuncios, without their confirm_token);
    only the calculation would leave an id that cannot be read."""
    with pytest.raises(ValueError, match="both or neither"):
        anuncios.parse_tools("get_analysis_wall," + sola)
    assert anuncios.parse_tools("get_analysis_wall") == {"get_analysis_wall"}


def test_both_tools_are_writes_that_need_editar():
    assert {"apply_analysis_proposal", "get_analysis_meta_write_preview"} <= anuncios.WRITES
    assert anuncios.parse_tools("apply_analysis_proposal, get_analysis_meta_write_preview") == anuncios.WRITES & {
        "apply_analysis_proposal", "get_analysis_meta_write_preview"}
    assert MODULE_POLICIES["get_analysis_meta_write_preview"] == ("anuncios", "editar")
    assert MODULE_POLICIES["apply_analysis_proposal"] == ("anuncios", "editar")
    assert MODULE_POLICIES["get_analysis_meta_write"] == ("anuncios", "leer")  # stays on Analysis, unchanged
