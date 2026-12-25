"""Shared identifiers and a recording transport for the Plane API."""
import httpx
import pytest

from plane_mcp import plane

PROJECT = "11111111-1111-4111-8111-111111111111"
ITEM = "22222222-2222-4222-8222-222222222222"
AD = "33333333-3333-4333-8333-333333333333"
EXECUTION = "44444444-4444-4444-8444-444444444444"
BASE = {"workspace_slug": "synthetic", "project_id": PROJECT}


@pytest.fixture
def native(monkeypatch, simulated_plane):
    previous = plane.transport.handler
    state = {"calls": [], "routes": {}, "status": 200}
    def respond(request):
        if request.url.path.startswith("/auth/"):
            return previous(request)
        assert request.headers["x-api-key"].startswith("plane_api_")
        state["calls"].append(request)
        if state["status"] != 200:
            return httpx.Response(state["status"], json={"private": "must not be disclosed"})
        key = (request.method, request.url.path)
        if key in state["routes"]:
            return httpx.Response(200, json=state["routes"][key])
        return httpx.Response(200, json={"results": [], "has_more": False, "next_cursor": None})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    return state
