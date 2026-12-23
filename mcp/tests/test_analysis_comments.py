"""OAuth/MCP -> native personal-token routes, consent, identity and audited writes."""
import json
import pytest
from sqlmodel import Session, select
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_m3_tools import native, BASE, PROJECT, AD
from test_oauth import _register, _tokens, _call, _rpc

PATH = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/"
COMMENT = "99999999-9999-4999-8999-999999999999"


@pytest.mark.parametrize("ad_id", [None, AD])
def test_read_keeps_full_text_author_dates_and_cursor(client, native, ad_id):
    path = PATH + (f"ads/{ad_id}/" if ad_id else "") + "comments/"
    expected = {"results": [{"id": COMMENT, "body": "Human context " * 250,
        "author": {"id": "person-a", "name": "Synthetic person"}, "created_at": "2026-10-19T12:00:00Z"}],
        "count": 42, "can_write": True, "next_cursor": "signed-cursor"}
    native["routes"][("GET", path)] = expected
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "list_analysis_comments", {**BASE, **({"ad_id": ad_id} if ad_id else {}), "limit": 1, "cursor": "previous"})
    assert result == expected
    [call] = native["calls"]
    assert dict(call.url.params) == {"limit": "1", "cursor": "previous"}
    assert call.headers["x-api-key"].startswith("plane_api_")
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize("tool,method", [("create_analysis_comment", "POST"), ("update_analysis_comment", "PUT"), ("delete_analysis_comment", "DELETE")])
def test_writes_use_callers_token_analysis_consent_and_action_record(client, native, tool, method):
    path = PATH + f"ads/{AD}/comments/" + (COMMENT + "/" if method != "POST" else "")
    native["routes"][(method, path)] = {"id": COMMENT, "body": "Human context", "author": {"id": "person-a"}}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD}
    if method != "POST": args["comment_id"] = COMMENT
    if method != "DELETE": args["body"] = "Human context"
    result = _call(client, token, tool, args)
    assert result["undoable"] is False and result["result"]["id"] == COMMENT
    [call] = native["calls"]
    assert call.method == method and call.url.path == path
    if method != "DELETE": assert json.loads(call.content) == {"body": "Human context"}
    assert call.headers["x-api-key"].startswith("plane_api_")
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.area == "analysis" and action.status == "applied"


@pytest.mark.parametrize("tool,write", [("list_analysis_comments", False), ("create_analysis_comment", True),
    ("update_analysis_comment", True), ("delete_analysis_comment", True)])
@pytest.mark.parametrize("level", ["none", "read"])
def test_consent_denies_before_http_or_action_creation(client, native, tool, write, level):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({"analysis": level}); session.add(connection); session.commit()
    args = dict(BASE)
    if tool in ("create_analysis_comment", "update_analysis_comment"): args["body"] = "Context"
    if tool in ("update_analysis_comment", "delete_analysis_comment"): args["comment_id"] = COMMENT
    result = _rpc(client, token, "tools/call", {"name": tool, "arguments": args}).json()["result"]
    allowed = not write and level == "read"
    assert bool(result.get("isError")) is not allowed
    assert len(native["calls"]) == int(allowed)
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize("status", [401, 403, 404, 429])
def test_permission_errors_are_sanitized(client, native, status):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    native["status"] = status
    result = _rpc(client, token, "tools/call", {"name": "list_analysis_comments", "arguments": BASE}).json()["result"]
    assert result["isError"] and "must not be disclosed" not in json.dumps(result)
    assert len(native["calls"]) == 1


@pytest.mark.parametrize("extra", [{"body": " "}, {"body": "x" * 4001}, {"ad_id": "invalid"}])
def test_payload_rejected_before_http(client, native, extra):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "create_analysis_comment", "arguments": {**BASE, "body": "Context", **extra}}).json()["result"]
    assert result["isError"] and native["calls"] == []


def test_catalog_describes_mutation_and_retry_semantics(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    catalog = {t["name"]: t for t in _rpc(client, token, "tools/list").json()["result"]["tools"]}
    assert catalog["list_analysis_comments"]["annotations"]["readOnlyHint"]
    assert not catalog["create_analysis_comment"]["annotations"]["idempotentHint"]
    assert catalog["update_analysis_comment"]["annotations"]["idempotentHint"]
    assert catalog["delete_analysis_comment"]["annotations"]["idempotentHint"]
    assert "author_id" not in catalog["create_analysis_comment"]["inputSchema"]["properties"]


@pytest.mark.parametrize("proposed_class", ["good", "warn", "bad", "insufficient"])
def test_correction_sends_only_observed_token_proposed_class_and_reason(client, native, proposed_class):
    path = PATH + f"ads/{AD}/comments/"
    native["routes"][("POST", path)] = {"id": COMMENT, "body": "Human reason", "correction": {"id": COMMENT, "proposed_class": proposed_class}}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    correction = {"token": "native-signed-observation", "proposed_class": proposed_class}
    result = _call(client, token, "create_analysis_comment", {**BASE, "ad_id": AD, "body": "Human reason", "correction": correction})
    assert result["result"]["correction"]["proposed_class"] == proposed_class
    assert json.loads(native["calls"][0].content) == {"body": "Human reason", "correction": correction}


@pytest.mark.parametrize("extra", [{}, {"ad_id": AD, "correction": {"token": "native", "proposed_class": "invented"}},
    {"ad_id": AD, "correction": {"token": "native", "proposed_class": "bad", "source": "jev"}}])
def test_correction_requires_ad_and_rejects_untrusted_snapshot_fields(client, native, extra):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "body": "Reason", "correction": {"token": "native", "proposed_class": "bad"}, **extra}
    result = _rpc(client, token, "tools/call", {"name": "create_analysis_comment", "arguments": args}).json()["result"]
    assert result["isError"] and native["calls"] == []


@pytest.mark.parametrize("proposed_class", ["burning", "worsening", "no_comparison", "no_leads_yet", "other_objective", "unknown"])
def test_retired_algorithm_classes_are_rejected_before_a_write(client, native, proposed_class):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "create_analysis_comment", "arguments": {
        **BASE, "ad_id": AD, "body": "Human reason",
        "correction": {"token": "native-signed-observation", "proposed_class": proposed_class}}}).json()["result"]
    assert result["isError"] and native["calls"] == []
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []
