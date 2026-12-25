"""Public MCP errors and provenance use only the authorized native response."""
import pytest

from test_oauth import _register, _tokens, _rpc, _call
from ad_reports import report
from plane_fixture import BASE
from test_m3_analysis_compact import wall_page


@pytest.mark.parametrize("name,suffix", [("get_analysis_wall", "wall/"), ("get_analysis_wall_readings", "wall/readings/")])
@pytest.mark.parametrize("reported", [{},
    {"window": {"from": "2026-09-14", "to": "2026-10-13"}, "timezone_name": "Europe/Madrid"},
    {"period": {"from": "2026-09-14", "to": "2026-10-13", "timezone": "Europe/Madrid"}},
])
def test_ai_provenance_is_native_shared_and_distinct_from_metric_windows(client, report, name, suffix, reported):
    page = wall_page()
    page["results"] = page["results"][:2]
    for row in page["results"]:
        row["ai"].update(at="2026-10-14T10:00:00+02:00", **reported)
    report["response"] = page
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, name, {**BASE, "fields": ["name", "spend", "ai.action"]})
    assert len(report["calls"]) == 1 and result["next_cursor"] == page["next_cursor"]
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
