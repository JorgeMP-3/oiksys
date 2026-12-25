"""Ad link retries share an action even when concurrent requests finish out of order."""
import json
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

from plane_mcp import anuncios
from test_anuncios_reads import fake, CLIENT, PREFIX
from test_oauth import _register, _tokens, _call, _rpc
from plane_fixture import BASE, PROJECT, AD

ITEM = "44444444-4444-4444-8444-444444444444"
REQUEST = "55555555-5555-4555-8555-555555555555"
PATH = f"{anuncios.ROOT}/encargos/clients/{CLIENT}/ads/{AD}"


@pytest.fixture
def links(monkeypatch, fake):
    fake["switch"]("link_analysis_ad")
    state = {"calls": [], "revision": 7, "replays": {}, "link_read_status": 200}

    def respond(request):
        if request.url.path == PREFIX:
            return httpx.Response(200, json={"clients": [{"id": PROJECT, "oiksys_id": CLIENT}]})
        assert request.url.path == PATH
        state["calls"].append(request)
        result = {"schema_version": "oiksys-ads.vinculos.v1", "client_id": CLIENT,
                  "ad_id": AD, "revision": state["revision"], "work_item_ids": []}
        if request.method == "GET":
            return httpx.Response(state["link_read_status"], json=result)
        body = json.loads(request.content)
        key = request.headers["Idempotency-Key"]
        if key in state["replays"]:
            original, response = state["replays"][key]
            if original != body:
                return httpx.Response(409, json={"code": "link_request_conflict"})
            return httpx.Response(200, json=response)
        if body["expected_revision"] != state["revision"]:
            return httpx.Response(409, json={"code": "link_revision_conflict"})
        state["revision"] += 1
        result.update(revision=state["revision"], work_item_ids=[body["work_item_id"]])
        state["replays"][key] = (body, result)
        return httpx.Response(200, json=result)

    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
    return state


def test_link_conflict_reports_authorized_current_revision_without_retry(client, links):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 0, "request_id": REQUEST}}).json()["result"]
    assert result["isError"] and "current_revision=7" in json.dumps(result)
    assert [call.method for call in links["calls"]] == ["PUT", "GET"]
    assert links["revision"] == 7


def test_link_request_replay_reuses_action_id_and_still_checks_anuncios(client, links):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    second = _call(client, token, "link_analysis_ad", args)
    assert first["action_id"] == second["action_id"]
    assert first["result"] == second["result"]
    assert [call.method for call in links["calls"]] == ["PUT", "PUT"]
    assert links["revision"] == 8
    changes = _call(client, token, "list_my_changes")
    assert len(changes["changes"]) == 1
    assert changes["changes"][0]["id"] == first["action_id"]


def test_link_records_from_spanish_summary_version_keep_identity_after_translation(client, links):
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    # Fixture representing the old action log, before translation.
    with Session(_engine) as session:
        action = session.get(AgentAction, first["action_id"])
        action.summary = "Enlazar anuncio " + AD + ": " + action.summary.partition(": ")[2]
        session.add(action)
        session.commit()
    replay = _call(client, token, "link_analysis_ad", args)
    changes = _call(client, token, "list_my_changes")["changes"]
    assert replay["action_id"] == first["action_id"] and links["revision"] == 8
    assert len(changes) == 1 and changes[0]["status"] == "applied"
    assert changes[0]["summary"].startswith("Link ad ")


def test_link_conflict_does_not_disclose_revision_after_read_denial(client, links):
    links["link_read_status"] = 403
    token = _tokens(client, _register(client), "person-a")["access_token"]
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 0, "request_id": REQUEST}}).json()["result"]
    assert result["isError"] and "current_revision" not in json.dumps(result)
    assert links["revision"] == 7


def test_changed_replay_keeps_original_successful_action(client, links):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    first = _call(client, token, "link_analysis_ad", args)
    result = _rpc(client, token, "tools/call", {"name": "link_analysis_ad", "arguments": {
        **args, "expected_revision": 8}}).json()["result"]
    assert result["isError"] and "request_id" in json.dumps(result) and "current_revision=8" in json.dumps(result)
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["id"] == first["action_id"] and changes[0]["status"] == "applied"


def test_concurrent_replays_share_one_durable_action(client, links):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    args = {**BASE, "ad_id": AD, "work_item_id": ITEM, "expected_revision": 7, "request_id": REQUEST}
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: _call(client, token, "link_analysis_ad", args), range(2)))
    assert results[0]["action_id"] == results[1]["action_id"]
    assert len(_call(client, token, "list_my_changes")["changes"]) == 1
    assert links["revision"] == 8


def test_explicit_retry_after_definite_failure_becomes_pending_on_timeout(client, links, monkeypatch):
    original = anuncios.transport.handler
    attempts = 0
    def respond(request):
        nonlocal attempts
        if request.method == "PUT" and request.url.path == PATH:
            attempts += 1
            if attempts == 1:
                return httpx.Response(403)
            raise httpx.ReadTimeout("synthetic transport failure", request=request)
        return original(request)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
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
def test_concurrent_link_outcomes_preserve_success_and_require_all_definite_failures(client, links, monkeypatch,
                                                                                 first_error, second_status, expected):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    original = anuncios.transport.handler
    first_entered, second_returned = threading.Event(), threading.Event()
    attempts = 0
    async def respond(request):
        nonlocal attempts
        if request.method != "PUT" or request.url.path != PATH:
            return original(request)
        attempts += 1
        if attempts == 1:
            first_entered.set()
            assert await asyncio.to_thread(second_returned.wait, 10)
            if first_error == "timeout":
                raise httpx.ReadTimeout("synthetic transport failure", request=request)
            return httpx.Response(403)
        return original(request) if second_status == 200 else httpx.Response(second_status)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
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
    assert links["revision"] == (8 if second_status == 200 else 7)


@pytest.mark.parametrize("first_status", [403, 409, 429])
def test_concurrent_rejection_cannot_close_a_committed_replay_with_lost_response(client, links, monkeypatch, first_status):
    token = _tokens(client, _register(client), "person-a")["access_token"]
    original = anuncios.transport.handler
    first_entered, second_entered, first_returned = (threading.Event() for _ in range(3))
    attempts = 0
    async def respond(request):
        nonlocal attempts
        if request.method != "PUT" or request.url.path != PATH:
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
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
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
    assert links["revision"] == 8
    changes = _call(client, token, "list_my_changes")["changes"]
    assert len(changes) == 1 and changes[0]["status"] == "pending"
