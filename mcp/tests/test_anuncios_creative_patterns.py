"""Creative patterns and examples served by Anuncios."""
import asyncio

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import anuncios
from plane_mcp.config import get_settings
from test_anuncios_reads import CLIENT, fake, token, read_ads, call_error, PREFIX, PLANE_USER, PERSON, GEN  # noqa: F401
from plane_fixture import native, BASE, PROJECT  # noqa: F401
from test_oauth import _call

NAME = "get_analysis_creative_patterns"
ARGS = {**BASE, "business_line": "aldora:cursos", "from_date": "2026-10-01", "to_date": "2026-10-02",
        "feature": "scene"}
EXAMPLES = {**ARGS, "view": "examples", "cohort_id": "b" * 64, "group_id": "c" * 64, "evidence_hash": "a" * 64,
            "cursor": "opaque", "limit": 5}
ROOT_PATH = f"{PREFIX}/{CLIENT}/creative-patterns"


def patterns():
    item = {"ad_id": "ad-1", "ad_name": "Anuncio sintético"}
    return {"schema": "analysis.creative-patterns.v1", "mode": "patterns",
            "scope": {"project_id": PROJECT, "business_line": "aldora:cursos"}, "evidence_hash": "a" * 64,
            "ranking_allowed": False, "policy": {"interval": {"state": "method_pending"}},
            "evidence": {"state": "no_data", "reasons": []},
            "cohorts": [{"id": "b" * 64, "coverage": {"eligible_ad_days": 0, "total_spend": None},
                         "groups": [{"id": "c" * 64, "metrics": {"cpl": None, "cpl_reason": "no_leads"},
                                     "examples": {"items": [item], "next_cursor": None}}],
                         "individual_context": [{"ad_id": "ad-1", "reasons": ["temporal_unresolved"]}]}]}


def test_same_reading_from_anuncios_with_the_same_query(client, token, native, fake):
    after = read_ads(client, token, native, fake, NAME, {**ARGS, "detail": True},
                     {ROOT_PATH: patterns()})
    item = after["cohorts"][0]["groups"][0]["examples"]["items"][0]
    assert item["ad_name"] == "Anuncio sintético" and after == patterns()
    [request] = fake["calls"]
    assert request.url.path == ROOT_PATH
    assert dict(request.url.params) == {
        "business_line": "aldora:cursos", "from": "2026-10-01", "to": "2026-10-02", "feature": "scene",
        "temporal_basis": "confirmed_version", "label_basis": "effective", "sample_kind": "balanced",
        "data_origin": "real"}


def test_compact_from_anuncios_omits_only_the_per_ad_context(client, token, fake):
    fake["switch"](NAME)
    fake["routes"][ROOT_PATH] = patterns()
    result = _call(client, token, NAME, ARGS)
    cohort = result["cohorts"][0]
    assert "individual_context" not in cohort
    assert cohort["individual_context_read"] == {"omitted_rows": 1, "detail": True}
    assert cohort["groups"] == patterns()["cohorts"][0]["groups"]


def test_examples_follow_the_cursor_on_anuncios(client, token, fake):
    fake["switch"](NAME)
    value = {**patterns(), "cohort_id": "b" * 64, "group_id": "c" * 64,
             "examples": {"count": 6, "returned_count": 5, "items": [{"ad_id": "ad-1"}], "next_cursor": "next"}}
    fake["routes"][ROOT_PATH + "/examples"] = value
    result = _call(client, token, NAME, {**EXAMPLES, "detail": True})
    assert result == value
    [request] = fake["calls"]
    assert request.url.params["cursor"] == "opaque" and request.url.params["limit"] == "5"
    assert request.url.path == ROOT_PATH + "/examples" and request.url.params["evidence_hash"] == "a" * 64


def test_hard_cases_is_an_error_not_an_empty_reading(client, token, fake):
    fake["switch"](NAME)
    text = call_error(client, token, NAME, {**ARGS, "sample_kind": "hard_cases"})
    assert "hard_cases" in text and fake["calls"] == []


@pytest.mark.parametrize("status,code,phrase", [
    (409, "stale_patterns", "Read the root again"),
    (413, "read_limit_exceeded", "Narrow the window"),
    (400, "invalid_business_line", "no recognized business line"),
    (400, "invalid_patterns_query", "invalid_patterns_query"),
    (503, "unavailable", "not an empty result"),
    (404, "not_found", "cannot read it")])
def test_anuncios_errors_keep_their_meaning(client, token, fake, status, code, phrase):
    fake["switch"](NAME)
    fake["status"], fake["code"] = status, code
    arguments = EXAMPLES if code == "stale_patterns" else ARGS
    text = call_error(client, token, NAME, arguments)
    assert phrase in text and (status == 404 or "No data was returned" in text)


@pytest.mark.oiksys_guard
def test_panel_permission_and_anuncios_both_check(fake, monkeypatch):
    """The portal on each call: without `anuncios · leer`, Anuncios hears nothing; with it, Anuncios looks again."""
    from plane_mcp.identity import AgentCall
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import IdentityClient
    from plane_mcp.oiksys_permissions import PermissionClient

    async def scenario():
        grants = {"mcp": True, "anuncios": False}

        def bff(request):
            if request.url.path.startswith("/internal/identity/"):
                return httpx.Response(200, json={"schema_version": "oiksys.plane-persona.v1", "user_id": PERSON,
                                                 "generation": GEN})
            if request.url.path == "/internal/client-registry/v1/clients":
                return httpx.Response(200, json={"schema_version": "oiksys.client-registry.v1", "revision": 1, "clients": [{"id": CLIENT, "plane_history": [], "plane": {"project_id": PROJECT}}]})
            return httpx.Response(200, json={"schema_version": "oiksys.permisos.v1",
                                             "permitido": grants[request.url.params["app"]], "fuente": "rol"})

        async with httpx.AsyncClient(base_url="http://proxy:8081", transport=httpx.MockTransport(bff)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = IdentityClient(http), PermissionClient(http)
            call = AgentCall(PLANE_USER, 1, "connection", "client")
            monkeypatch.setattr(bridge, "current_call", lambda: call)
            monkeypatch.setattr(bridge, "check", lambda area, access="read": call)
            fake["switch"](NAME)
            fake["routes"][ROOT_PATH] = patterns()
            arguments = {k: v for k, v in ARGS.items()}
            with pytest.raises(ToolError, match="Permission denied"):
                await bridge.server.call_tool(NAME, arguments)
            assert fake["calls"] == []
            grants["anuncios"] = True
            bridge._permissions = PermissionClient(http)
            result = await bridge.server.call_tool(NAME, arguments)
            assert not result.is_error
            [request] = fake["calls"]
            assert request.headers.get_list("x-oiksys-actuante") == [PERSON]
            fake["routes"].clear()  # Anuncios, with its own check, does not let them read it
            with pytest.raises(ToolError, match="cannot read it"):
                await bridge.server.call_tool(NAME, arguments)
            assert anuncios.acting_person.get() is None
    asyncio.run(scenario())
