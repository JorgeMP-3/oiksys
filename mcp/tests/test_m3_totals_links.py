"""#525 M3: native Analysis contracts through OAuth/MCP, with synthetic HTTP."""
import json
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from zoneinfo import ZoneInfo

import httpx
import pytest

from plane_mcp import plane
from test_oauth import _register, _tokens, _call, _rpc

PROJECT = "11111111-1111-4111-8111-111111111111"
AD = "33333333-3333-4333-8333-333333333333"
ITEM = "44444444-4444-4444-8444-444444444444"
REQUEST = "55555555-5555-4555-8555-555555555555"
ACCOUNT = "66666666-6666-4666-8666-666666666666"
OTHER_ACCOUNT = "77777777-7777-4777-8777-777777777777"
BASE = {"workspace_slug": "synthetic", "project_id": PROJECT}


@pytest.fixture
def analysis_native(monkeypatch, simulated_plane):
    previous = plane.transport.handler
    prefix = f"/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/"
    state = {"calls": [], "revision": 7, "replays": {}, "link_read_status": 200,
             "accounts": [{"id": ACCOUNT, "timezone_name": "Europe/Madrid"},
                                      {"id": OTHER_ACCOUNT, "timezone_name": "Europe/Madrid"}]}
    def respond(request):
        if request.url.path.startswith("/auth/"):
            return previous(request)
        state["calls"].append(request)
        if request.url.path == prefix + "ads/":
            return httpx.Response(200, json={"accounts": state["accounts"], "results": []})
        if request.url.path == prefix + "totals/":
            try:
                start, end = (date.fromisoformat(request.url.params[key]) for key in ("from", "to"))
                if not 0 <= (end - start).days < 366:
                    raise ValueError()
            except (KeyError, ValueError):
                return httpx.Response(409, json={"code": "invalid_window"})
            return httpx.Response(200, json={"schema": "analysis.ads.v1", "from": str(start), "to": str(end),
                "groups": [{"account_id": request.url.params.get("account_id", ACCOUNT),
                            "totals": {"ad": {"spend": "15.00", "leads": 3}}}]})
        if request.url.path == prefix + f"ads/{AD}/totals/":
            return httpx.Response(200, json={"ad_id": AD, "period": {"key": request.url.params.get("period", "month")}})
        if request.url.path == prefix + f"ads/{AD}/link/":
            if request.method == "GET":
                return httpx.Response(state["link_read_status"], json={"current_revision": state["revision"]})
            body = json.loads(request.content)
            previous_result = state["replays"].get(body["request_id"])
            if previous_result:
                if previous_result[0] != body:
                    return httpx.Response(409, json={"code": "link_request_conflict"})
                return httpx.Response(200, json={**previous_result[1], "current_revision": state["revision"]})
            if body["expected_revision"] != state["revision"]:
                return httpx.Response(409, json={"code": "link_revision_conflict"})
            state["revision"] += 1
            result = {"ad_id": AD, "revision": state["revision"], "current_revision": state["revision"],
                      "work_item": {"id": body["work_item_id"]}}
            state["replays"][body["request_id"]] = (body, result)
            return httpx.Response(200, json=result)
        return httpx.Response(404, json={"code": "not_found"})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    return state


def test_project_totals_default_month_resolves_one_account_calendar_window(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_totals", BASE)
    today = datetime.now(ZoneInfo("Europe/Madrid")).date()
    assert result["from"] == str(today.replace(day=1))
    assert result["to"] == str(today)
    assert result["groups"][0]["totals"]["ad"]["spend"] == "15.00"
    assert len(analysis_native["calls"]) == 2
    assert analysis_native["calls"][0].url.params["limit"] == "1"


@pytest.mark.parametrize("period,expected_from,expected_to", [
    ("today", "2026-10-13", "2026-10-13"), ("yesterday", "2026-10-12", "2026-10-12"),
    ("last_7_days", "2026-10-07", "2026-10-13"), ("last_30_days", "2026-09-14", "2026-10-13"),
    ("month", "2026-10-01", "2026-10-13"),
])
def test_account_filter_uses_its_calendar_with_two_requests(client, analysis_native, monkeypatch, period, expected_from, expected_to):
    from datetime import timezone
    from plane_mcp.tools import _analysis_totals
    monkeypatch.setattr(_analysis_totals, "utc_now", lambda: datetime(2026, 10, 14, 0, 30, tzinfo=timezone.utc))
    analysis_native["accounts"][1]["timezone_name"] = "Pacific/Honolulu"
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_totals", {**BASE, "filters": {"account_id": OTHER_ACCOUNT, "period": period}})
    assert (result["from"], result["to"]) == (expected_from, expected_to)
    assert result["period"]["timezone"] == "Pacific/Honolulu"
    assert analysis_native["calls"][-1].url.params["account_id"] == OTHER_ACCOUNT
    assert len(analysis_native["calls"]) == 2


def test_mixed_calendar_is_actionable_and_explicit_window_needs_one_request(client, analysis_native):
    analysis_native["accounts"][1]["timezone_name"] = "Europe/Vienna"
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_totals", "arguments": BASE}).json()["result"]
    assert result["isError"] and "account_id" in json.dumps(result) and "from/to" in json.dumps(result)
    assert len(analysis_native["calls"]) == 1
    analysis_native["calls"].clear()
    response = _call(client, token, "get_analysis_totals", {**BASE, "filters": {"from": "2026-10-01", "to": "2026-10-14"}})
    assert response["from"] == "2026-10-01" and len(analysis_native["calls"]) == 1


@pytest.mark.parametrize("filters", [
    {"period": "bad"}, {"from": "2026-10-15", "to": "2026-10-14"},
    {"period": "custom"}, {"period": "lifetime"}, {"from": "2026-10-01"},
    {"from": "2025-01-01", "to": "2026-10-14"}, {"account_id": "invalid"},
])
def test_invalid_project_windows_fail_before_plane_io(client, analysis_native, filters):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "get_analysis_totals", "arguments": {**BASE, "filters": filters}}).json()["result"]
    assert result["isError"] and analysis_native["calls"] == []


def test_link_conflict_reports_authorized_current_revision_without_retry(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 0, "request_id": REQUEST}}).json()["result"]
    assert result["isError"] and "current_revision=7" in json.dumps(result)
    assert [call.method for call in analysis_native["calls"]] == ["POST", "GET"]
    assert analysis_native["revision"] == 7


def test_link_request_replay_reuses_action_id_and_still_checks_plane(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    second = _call(client, token, "link_analysis_ad", args)
    assert first["action_id"] == second["action_id"]
    assert first["result"] == second["result"]
    assert [call.method for call in analysis_native["calls"]] == ["POST", "POST"]
    assert analysis_native["revision"] == 8
    changes = _call(client, token, "list_my_changes")
    assert len(changes["changes"]) == 1
    assert changes["changes"][0]["id"] == first["action_id"]


def test_link_records_from_spanish_summary_version_keep_identity_after_translation(client, analysis_native):
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    # Fixture representing the existing #527 action log, before translation.
    with Session(_engine) as session:
        action = session.get(AgentAction, first["action_id"])
        action.summary = "Enlazar anuncio " + AD + ": " + action.summary.partition(": ")[2]
        session.add(action)
        session.commit()
    replay = _call(client, token, "link_analysis_ad", args)
    changes = _call(client, token, "list_my_changes")["changes"]
    assert replay["action_id"] == first["action_id"] and analysis_native["revision"] == 8
    assert len(changes) == 1 and changes[0]["status"] == "applied"
    assert changes[0]["summary"].startswith("Link ad ")


def test_ad_totals_preserve_native_lifetime_with_one_request(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _call(client, token, "get_analysis_totals", {**BASE, "ad_id": AD, "filters": {"period": "lifetime"}})
    assert result["ad_id"] == AD and result["period"]["key"] == "lifetime"
    assert len(analysis_native["calls"]) == 1


def test_link_conflict_does_not_disclose_revision_after_read_denial(client, analysis_native):
    analysis_native["link_read_status"] = 403
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 0, "request_id": REQUEST}}).json()["result"]
    assert result["isError"] and "current_revision" not in json.dumps(result)
    assert analysis_native["revision"] == 7


def test_changed_replay_keeps_original_successful_action(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **args, "expected_revision": 8}}).json()["result"]
    assert result["isError"] and "request_id" in json.dumps(result) and "current_revision=8" in json.dumps(result)
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["id"] == first["action_id"] and changes[0]["status"] == "applied"


def test_concurrent_replays_share_one_durable_action(client, analysis_native):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: _call(client, token, "link_analysis_ad", args), range(2)))
    assert results[0]["action_id"] == results[1]["action_id"]
    assert len(_call(client, token, "list_my_changes")["changes"]) == 1
    assert analysis_native["revision"] == 8


def test_explicit_retry_after_definite_failure_becomes_pending_on_timeout(client, analysis_native, monkeypatch):
    original = plane.transport.handler
    attempts = 0
    def respond(request):
        nonlocal attempts
        if request.method == "POST" and request.url.path.endswith("/link/"):
            attempts += 1
            if attempts == 1:
                return httpx.Response(403)
            raise httpx.ReadTimeout("synthetic transport failure", request=request)
        return original(request)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    for attempt in range(2):
        message = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": args}).json()
        # SDK-level transport failures use a JSON-RPC error, not a tool result.
        assert message.get("error") or message["result"]["isError"]
        changes = _call(client, token, "list_my_changes")["changes"]
        assert len(changes) == 1 and changes[0]["status"] == ("failed" if attempt == 0 else "pending")
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["status"] == "pending"


@pytest.mark.parametrize("first_error,second_status,expected", [
    ("403", 200, "applied"), ("timeout", 200, "applied"),
    ("403", 403, "failed"), ("timeout", 403, "pending"),
])
def test_concurrent_link_outcomes_preserve_success_and_require_all_definite_failures(client, analysis_native, monkeypatch,
                                                                                 first_error, second_status, expected):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    original = plane.transport.handler
    first_entered, second_returned = threading.Event(), threading.Event()
    attempts = 0
    async def respond(request):
        nonlocal attempts
        if request.method != "POST" or not request.url.path.endswith("/link/"):
            return original(request)
        attempts += 1
        if attempts == 1:
            first_entered.set()
            assert await asyncio.to_thread(second_returned.wait, 10)
            if first_error == "timeout":
                raise httpx.ReadTimeout("synthetic transport failure", request=request)
            return httpx.Response(403)
        return original(request) if second_status == 200 else httpx.Response(second_status)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(_rpc, client, token, "tools/call", {"name": "link_analysis_ad", "arguments": args})
        assert first_entered.wait(10)
        try:
            second = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": args}).json()
            if second_status == 200:
                assert not second["result"]["isError"]
            else:
                assert second.get("error") or second["result"]["isError"]
                # The first attempt is still in flight; the second 403 cannot close it.
                assert _call(client, token, "list_my_changes")["changes"][0]["status"] == "pending"
        finally:
            second_returned.set()
        message = first.result(timeout=20).json()
        assert message.get("error") or message["result"]["isError"]
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["status"] == expected
    assert analysis_native["revision"] == (8 if second_status == 200 else 7)


@pytest.mark.parametrize("first_status", [403, 409, 429])
def test_concurrent_rejection_cannot_close_a_committed_replay_with_lost_response(client, analysis_native, monkeypatch, first_status):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    original = plane.transport.handler
    first_entered, second_entered, first_returned = (threading.Event() for _ in range(3))
    attempts = 0
    async def respond(request):
        nonlocal attempts
        if request.method != "POST" or not request.url.path.endswith("/link/"):
            return original(request)
        attempts += 1
        if attempts == 1:
            first_entered.set()
            assert await asyncio.to_thread(second_entered.wait, 10)
            return httpx.Response(first_status)
        second_entered.set()
        assert await asyncio.to_thread(first_returned.wait, 10)
        # Plane commits after the first call returns, but MCP loses the reply.
        assert original(request).status_code == 200
        raise httpx.ReadTimeout("synthetic lost response after commit", request=request)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(_rpc, client, token, "tools/call", {"name": "link_analysis_ad", "arguments": args})
        assert first_entered.wait(10)
        second = pool.submit(_rpc, client, token, "tools/call", {"name": "link_analysis_ad", "arguments": args})
        try:
            message = first.result(timeout=20).json()
            assert message.get("error") or message["result"]["isError"]
        finally:
            first_returned.set()
        message = second.result(timeout=20).json()
        assert message.get("error") or message["result"]["isError"]
    assert analysis_native["revision"] == 8
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["status"] == "pending"
