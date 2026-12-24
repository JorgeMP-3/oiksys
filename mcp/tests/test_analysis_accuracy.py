"""Accuracy crosses MCP/OAuth and the personal Plane API without changing scores."""
import json

import pytest

from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call, _rpc


def test_accuracy_compact_preserves_native_counts_and_null_percent(client, native):
    path = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/accuracy/"
    scores = {"algorithm": {"hits": 3, "cases": 4, "percent": 75.0, "ads": 2,
                             "excluded": {"pending": 7}},
              "claude": {"hits": 0, "cases": 0, "percent": None, "ads": 0, "excluded": {}},
              "codex": {"hits": 1, "cases": 2, "percent": 50.0, "ads": 1, "excluded": {}},
              "jev": {"hits": 2, "cases": 3, "percent": 66.7, "ads": 1, "excluded": {}}}
    native["routes"][("GET", path)] = {"schema": "analysis.accuracy.v2", "prediction_days": 28,
        "outcome_days": 7, "configuration": "current_project", "reconstructed": True,
        "projects": [{"project_id": PROJECT, "from": "2026-09-18", "to": "2026-10-15"}],
        "rows": [{"verdict": "good", "readers": scores}], "readers": scores}
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_accuracy", BASE)
    assert result["rows"] == [{"verdict": "good", "readers": {
        key: {field: score[field] for field in ("hits", "cases", "percent")} for key, score in scores.items() if key == "jev"}}]
    assert result["readers"]["jev"]["percent"] == 66.7
    assert result["projects"] == [{"project_id": PROJECT, "from": "2026-09-18", "to": "2026-10-15"}]
    assert result["reader_labels"] == {"jev": "Jev"}
    assert len(native["calls"]) == 1 and native["calls"][0].url.path == path


def test_workspace_detail_includes_exclusions_without_inventing_jev(client, native):
    path = "/api/v1/workspaces/synthetic/analysis/user/wall/accuracy/"
    scores = {reader: {"hits": 0, "cases": 0, "percent": None, "ads": 0,
                       "excluded": {"pending": 4, "incomplete_outcome": 2}}
              for reader in ("jev",)}
    value = {"schema": "analysis.accuracy.v1", "prediction_days": 28, "outcome_days": 7,
             "configuration": "current_project", "reconstructed": True,
             "projects": [{"project_id": str(i), "from": None, "to": None} for i in range(55)],
             "rows": [{"verdict": "alert", "readers": scores}], "readers": scores}
    native["routes"][("GET", path)] = value
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_accuracy", {"workspace_slug": "synthetic", "detail": True})
    assert result["rows"] == value["rows"] and result["readers"] == scores
    assert result["projects"] == value["projects"]
    assert result["reader_labels"] == {"jev":"Jev"}
    assert len(native["calls"]) == 1 and not native["calls"][0].url.params


@pytest.mark.parametrize("status", [401, 403, 404, 429])
def test_native_error_is_sanitized_and_not_retried(client, native, status):
    native["status"] = status
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_accuracy", "arguments": BASE}).json()["result"]
    assert result["isError"] and "must not be disclosed" not in json.dumps(result)
    assert len(native["calls"]) == 1


@pytest.mark.parametrize("level,allowed", [("none", False), ("read", True)])
def test_accuracy_obeys_live_analysis_consent_and_creates_no_action(client, native, level, allowed):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    token = _tokens(client, _register(client), "person-a")["access_token"]
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({"analysis": level})
        session.add(connection)
        session.commit()
    native["status"] = 404
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_accuracy", "arguments": BASE}).json()["result"]
    assert result["isError"] and len(native["calls"]) == int(allowed)
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


def test_accuracy_discovery_is_read_only_and_validates_project_uuid(client, native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    catalog = _rpc(client, token, "tools/list").json()["result"]["tools"]
    tool = next(tool for tool in catalog if tool["name"] == "get_analysis_accuracy")
    assert tool["annotations"]["readOnlyHint"] is True
    assert tool["annotations"]["destructiveHint"] is False
    assert tool["annotations"]["idempotentHint"] is True
    assert tool["inputSchema"]["required"] == ["workspace_slug"]
    assert "Measure Jev accuracy" in tool["description"]
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_accuracy",
                  "arguments": {**BASE, "project_id": "bad"}}).json()["result"]
    assert result["isError"] and native["calls"] == []


def test_accuracy_preserves_native_human_correction_counts_separately(client, native):
    scores = {reader: dict(hits=0, cases=0, percent=None, ads=0, excluded={}) for reader in ('algorithm', 'claude', 'codex', 'jev')}
    value = dict(schema='analysis.accuracy.v2', prediction_days=28, outcome_days=7, configuration='current_project', reconstructed=True,
        projects=[dict(project_id=PROJECT, **{'from': None, 'to': None})], rows=[], readers=scores)
    counts = {'algorithm': 2, 'claude': 0, 'codex': 0, 'jev': 3}
    value['corrections'] = counts
    value['projects'][0]['corrections'] = counts
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/accuracy/')] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_analysis_accuracy', BASE)
    assert result['corrections'] == {'jev':3} and result['projects'][0]['corrections'] == {'jev':3}
    assert value['corrections'] == counts
    assert result['readers']['jev']['cases'] == value['readers']['jev']['cases']
