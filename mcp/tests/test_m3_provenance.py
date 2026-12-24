"""Public MCP errors and provenance use only the authorized native response."""
import httpx
import pytest

from plane_mcp import plane
from test_oauth import _register, _tokens, _rpc, _call
from test_m3_tools import native, BASE, ITEM, EXECUTION
from test_m3_analysis_compact import wall_page


@pytest.mark.parametrize("name,arguments", [
    ("get_grapheus_conversation", {"work_item_id": ITEM}),
    ("get_grapheus_resource", {"version_id": EXECUTION}),
    ("start_grapheus_http_tracer", {"work_item_id": ITEM, "body": {"expected_revision": "synthetic", "fields": {"headline": "Offer", "amount": "557 €", "legal": "Terms"}}}),
])
@pytest.mark.parametrize("status,body,unconfigured", [
    (404, {"error": {"code": "capability_unavailable"}}, True),
    (404, {"code": "capability_unavailable", "detail": "This project has no HTTP capability."}, True),
    (404, {"error": {"code": "capability_unavailable", "detail": "This project has no HTTP capability."}}, True),
    (404, {"error": {"code": "not_found"}}, False), (404, None, False),
    (403, {"error": {"code": "role_forbidden"}}, False),
])
def test_grapheus_unconfigured_error_is_clear_without_relabeling_access_failures(client, native, monkeypatch, name, arguments, status, body, unconfigured):
    previous = plane.transport.handler
    def respond(request):
        if "/grapheus/" in request.url.path:
            native["calls"].append(request)
            return httpx.Response(status, json=body) if body else httpx.Response(status)
        return previous(request)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": name, "arguments": {**BASE, **arguments}}).json()["result"]
    assert result["isError"] and len(native["calls"]) == 1
    message = result["content"][0]["text"]
    if unconfigured:
        assert "Grapheus is not configured in this project." in message
    else:
        assert "not configured" not in message
        assert str(status) in message


@pytest.mark.parametrize("name,suffix", [("get_analysis_wall", "wall/"), ("get_analysis_wall_readings", "wall/readings/")])
@pytest.mark.parametrize("reported", [{},
    {"window": {"from": "2026-09-14", "to": "2026-10-13"}, "timezone_name": "Europe/Madrid"},
    {"period": {"from": "2026-09-14", "to": "2026-10-13", "timezone": "Europe/Madrid"}},
])
def test_ai_provenance_is_native_shared_and_distinct_from_metric_windows(client, native, name, suffix, reported):
    page = wall_page()
    page["results"] = page["results"][:2]
    for row in page["results"]:
        row["ai"].update(at="2026-10-14T10:00:00+02:00", **reported)
    path = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/analysis/user/" + suffix
    native["routes"][("GET", path)] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, name, {**BASE, "fields": ["name", "spend", "ai.action"]})
    assert len(native["calls"]) == 1 and result["next_cursor"] == page["next_cursor"]
    for index, row in enumerate(result["results"]):
        metric_context = result["contexts"][row["context"]]
        assert result["windows"][metric_context["window"]]["from"] == "2026-09-15"
        assert result["windows"][metric_context["window"]]["timezone"] == page["periods"][index]["timezone"]
        assert row["spend"] == "123.00" and row["ai"]["action"] == "Revisar la pieza"
        if reported:
            reading_context = result["contexts"][row["ai"]["context"]]
            key = "window" if "window" in reported else "period"
            assert result["windows"][reading_context[key]] == reported[key]
            if "timezone_name" in reported:
                assert reading_context["timezone_name"] == "Europe/Madrid"
            assert "ai_provenance_note" not in result
        else:
            assert "context" not in row["ai"]
            assert "window" in result["ai_provenance_note"] and "timezone" in result["ai_provenance_note"]
    if reported:
        assert result["results"][0]["ai"]["context"] == result["results"][1]["ai"]["context"]
    narrow = _call(client, token, name, {**BASE, "fields": ["name"]})
    assert all("ai" not in row for row in narrow["results"])
    assert "ai_provenance_note" not in narrow
