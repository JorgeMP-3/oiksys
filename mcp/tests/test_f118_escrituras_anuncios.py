"""Writes: comments and discarding a proposal in Anuncios.

Each tool, with its switch off, keeps writing in Analysis (a single writer for each effect); on, it writes in Anuncios
through the connector's channel with the acting person, and Anuncios checks the permission again. The action stays in
the agent's record of changes: applied if Anuncios accepts it, failed if it rejects it.
"""
import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import anuncios
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction

from test_a8_anuncios import fake, token, call_error, PREFIX, ANALYSIS, ACTOR, TOKEN  # noqa: F401 (fixtures)
from test_m3_tools import native, BASE, PROJECT, AD  # noqa: F401 (fixture)
from test_oauth import _call

COMMENT = "44444444-4444-4444-8444-444444444444"
PROPOSAL = "55555555-5555-4555-8555-555555555555"
ITEM = {"id": COMMENT, "ad_id": AD, "author": {"source": "oiksys", "id": ACTOR, "name": None, "plane_user_id": None},
        "body": "Desde el agente", "created_at": "2026-11-04T09:00:00Z", "edited_at": None, "mine": True,
        "correction": None}


@pytest.fixture
def writes(fake, monkeypatch):
    """The fake Anuncios of test_a8_anuncios, with writes: (method, path) → (status, body)."""
    fake["writes"] = {}

    def respond(request):
        fake["calls"].append(request)
        if fake["down"]:
            raise httpx.ConnectError("caído")
        status, body = fake["writes"].get((request.method, request.url.path), (404, {"error": {"code": "not_found"}}))
        return httpx.Response(status) if body is None else httpx.Response(status, json=body)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
    return fake


def actions_of(tool):
    with Session(_engine) as session:
        return [(a.status, a.entity_id) for a in session.exec(select(AgentAction).where(AgentAction.tool == tool))]


def sent(request):
    import json
    assert request.headers["authorization"] == f"Bearer {TOKEN}"
    assert request.headers.get_list("x-oiksys-actuante") == [ACTOR]
    return json.loads(request.content) if request.content else None


def test_create_comment_writes_to_anuncios_as_the_person(client, token, native, writes):
    writes["switch"]("create_analysis_comment")
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/ads/{AD}/comments")] = (201, ITEM)
    result = _call(client, token, "create_analysis_comment", {**BASE, "ad_id": AD, "body": "  Desde el agente "})
    assert native["calls"] == []
    [request] = writes["calls"]
    assert sent(request) == {"body": "Desde el agente"}
    assert result["result"]["id"] == COMMENT and result["result"]["can_edit"] is True
    assert result["undoable"] is False
    assert actions_of("create_analysis_comment") == [("applied", COMMENT)]


def test_update_and_delete_comment(client, token, writes):
    writes["switch"]("update_analysis_comment", "delete_analysis_comment")
    path = f"{PREFIX}/{PROJECT}/comments/{COMMENT}"
    writes["writes"][("PUT", path)] = (200, {**ITEM, "ad_id": None, "body": "Corregido"})
    writes["writes"][("DELETE", path)] = (204, None)
    updated = _call(client, token, "update_analysis_comment", {**BASE, "comment_id": COMMENT, "body": "Corregido"})
    assert updated["result"]["body"] == "Corregido"
    deleted = _call(client, token, "delete_analysis_comment", {**BASE, "comment_id": COMMENT})
    assert deleted["result"] == {"id": COMMENT, "deleted": True}
    assert [(r.method, sent(r)) for r in writes["calls"]] == [("PUT", {"body": "Corregido"}), ("DELETE", None)]


def test_dismiss_proposal_writes_to_anuncios(client, token, native, writes):
    writes["switch"]("dismiss_analysis_proposal")
    proposal = {"id": PROPOSAL, "state": "dismissed", "reason": "other", "reason_text": "Lo quiere activo"}
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/proposals/{PROPOSAL}/dismiss")] = (
        200, {"schema_version": "oiksys-ads.propuestas.v1", "proposal": proposal})
    result = _call(client, token, "dismiss_analysis_proposal",
                   {**BASE, "proposal_id": PROPOSAL, "reason": "other", "reason_text": "Lo quiere activo"})
    assert native["calls"] == []
    assert sent(writes["calls"][0]) == {"reason": "other", "reason_text": "Lo quiere activo"}
    assert result["result"]["state"] == "dismissed" and result["result"]["project_id"] == PROJECT
    assert actions_of("dismiss_analysis_proposal") == [("applied", PROPOSAL)]


@pytest.mark.parametrize("status,phrase", [
    (403, "anuncios · editar"), (405, "write channel is off"), (409, "Read it again"), (404, "Nothing was written")])
def test_a_rejected_write_is_an_error_and_a_failed_action(client, token, writes, status, phrase):
    writes["switch"]("create_analysis_comment")
    writes["writes"][("POST", f"{PREFIX}/{PROJECT}/comments")] = (status, {"error": {"code": "forbidden"}})
    assert phrase in call_error(client, token, "create_analysis_comment", {**BASE, "body": "Hola"})
    assert actions_of("create_analysis_comment") == [("failed", None)]


@pytest.mark.parametrize("cause", ["down", 503])
def test_an_uncertain_write_stays_pending(client, token, writes, cause):
    writes["switch"]("create_analysis_comment")
    if cause == "down":
        writes["down"] = True
    else:
        writes["writes"][("POST", f"{PREFIX}/{PROJECT}/comments")] = (503, {"error": {"code": "unavailable"}})
    assert "may" in call_error(client, token, "create_analysis_comment", {**BASE, "body": "Hola"})
    assert actions_of("create_analysis_comment") == [("pending", None)]  # ni aplicada ni descartada


@pytest.mark.parametrize("name,arguments,method,path", [
    ("create_analysis_comment", {"body": "Hola"}, "POST", ANALYSIS + "comments/"),
    ("update_analysis_comment", {"comment_id": COMMENT, "body": "Hola"}, "PUT", ANALYSIS + f"comments/{COMMENT}/"),
    ("delete_analysis_comment", {"comment_id": COMMENT}, "DELETE", ANALYSIS + f"comments/{COMMENT}/"),
    ("dismiss_analysis_proposal", {"proposal_id": PROPOSAL, "reason": "seasonal"}, "POST",
     ANALYSIS + f"proposals/{PROPOSAL}/dismiss/"),
])
def test_switch_off_by_default_keeps_writing_to_analysis(client, token, native, writes, name, arguments, method, path):
    from plane_mcp.anuncios import WRITES
    assert name in WRITES
    writes["switch"]()  # everything off, as in production while Analysis is the reference
    native["routes"][(method, path)] = {"id": COMMENT, "state": "dismissed"}
    _call(client, token, name, {**BASE, **arguments})
    assert writes["calls"] == []
    assert [(r.method, r.url.path) for r in native["calls"]][-1] == (method, path)
