"""The connector half of the operation table. Only invented identities, no provider."""
import asyncio
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import pytest
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session

from plane_mcp import anuncios, installation, tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.main import mcp
from plane_mcp.mcp_server import ADS_CLIENT_READS, PlaneMCP, offered
from plane_mcp.models import AgentAction, AgentConnection
from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
from plane_mcp.oiksys_tool_policies import CRM_SERVICE_TOOLS, MODULE_POLICIES, POLICIES, PROJECT_SCOPED
from test_agent_connections import LUIS, MARTA, connected, portal, rpc  # noqa: F401
from test_client_context import HIDDEN, allow
from test_event_subscription import CL_A, CL_B, _notice
from test_oiksys_listings import A, B, P1, P3, Native, page, row
from test_requests_tools import desk, ok, request, use  # noqa: F401

pytestmark = pytest.mark.oiksys_guard
CONTRACT = Path(__file__).parents[2] / "docs/contracts/oiksys-app-reads-v1.md"


def enabled(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(installation, "PLANE", False)
    monkeypatch.setattr(settings, "page_drafts", True)
    monkeypatch.setattr(settings, "events_enabled", True)
    monkeypatch.setattr(settings, "anuncios_tools", ",".join(anuncios.READS | anuncios.WRITES))
    monkeypatch.setattr(settings, "oiksys_crm_providers", '{"crm-north": {"manual_only": true}}')


def optional_rows(names):
    """The example's optional tools live in the connector, outside the installed cards."""
    lines = ["| Operation | Person and area | Scope |", "|---|---|---|"]
    for name in sorted(names):
        app, action = POLICIES.get(name, ("anuncios", "editar or borrar"))
        scope = "Per client" if name in PROJECT_SCOPED or name in CRM_SERVICE_TOOLS else "Global"
        if name in ("list_analysis_clients", "get_analysis_workspace_wall"):
            scope = "Visible clients"
        if name == "undo_change":
            scope = "Own change"
        if name in ("get_analysis_dealer_results", "get_analysis_crm_gap_alert"):
            scope += " + CRM"
        lines.append(f"| `{name}` | {app}:{action} | {scope} |")
    return "\n".join(lines)


def test_every_operation_has_a_row_and_is_offered_only_to_its_person(client, portal, monkeypatch):
    enabled(monkeypatch)
    bridge = PlaneMCP()
    bridge._identity, bridge._permissions = mcp._identity, mcp._permissions
    connection, _ = connected()
    call = AgentCall("person:" + MARTA, 0, UUID(connection).hex, "agent", person_id=MARTA)
    monkeypatch.setattr(bridge, "current_call", lambda: call)
    access = {app: dict.fromkeys(("leer", "editar", "borrar"), "*") for app in ("mcp", "anuncios", "crm")}

    async def current(person):
        return PermissionSnapshot('"test"', access)

    monkeypatch.setattr(bridge._permissions, "snapshot", current)
    levels = dict(mcp="write", context="write", anuncios="write", crm="write")
    allow(connection, **levels)
    guest_id, guest = connected(LUIS)
    allow(guest_id, **levels)
    guest_call = AgentCall("person:" + LUIS, 0, UUID(guest_id).hex, "agent", person_id=LUIS)
    with Session(_engine) as db:
        for actor in (call, guest_call):
            one = db.get(AgentConnection, actor.connection_id)
            one.allow_delete = True
            db.add(one)
        db.commit()

    def listed():
        return {tool.name for tool in asyncio.run(bridge.server.list_tools())}

    registered = {tool.name for tool in asyncio.run(MCPServer.list_tools(bridge.server)) if offered(tool.name)}
    assert registered == listed()
    allow(connection, **{**levels, "mcp": "none"})
    assert not listed()
    allow(connection, **levels)
    portal.guests.add(LUIS)
    guest_tools = rpc(client, guest).json()["result"]["tools"]
    assert guest_tools == []
    for app in ("anuncios", "crm", "mcp"):
        held = access.pop(app)
        remaining = listed()
        assert not {name for name in remaining if app == "mcp" or POLICIES.get(name, (None,))[0] == app}
        access[app] = held

    doc = CONTRACT.read_text()
    table = doc.split("<!-- agent operations -->")[1].split("<!-- end agent operations -->")[0]
    rows = set(re.findall(r"^\| `([a-z0-9_]+)` \|", table, re.M))
    extra = registered & (MODULE_POLICIES.keys() | CRM_SERVICE_TOOLS | {"undo_change"})
    assert registered == rows | extra
    appendix = doc.split("<!-- optional tools -->")[1].split("<!-- end optional tools -->")[0].strip()
    assert appendix == optional_rows(extra), optional_rows(extra)
    asyncio.run(walk_optional(bridge, call, guest_call, extra, access, monkeypatch))


def test_connection_consent_before_any_context_or_request_call(client, desk):
    connection, pair = connected()
    allow(connection, context="none", mcp="write")
    inputs = {
        "get_client_context": {"client": "Obrador Lumbre"},
        "propose_client_facts": {"client": "Obrador Lumbre"},
        "ask_area": {"client": "Obrador Lumbre", "question": "¿Cuándo se paga?"},
        "my_requests": {},
        "prepare_message": {"id": str(uuid4()), "text": "¿Cuándo?"},
        "draft_answer": {"id": str(uuid4()), "title": "Plazo", "text": "Un día."},
    }
    for name, arguments in inputs.items():
        result = rpc(client, pair, "tools/call", name=name, arguments=arguments).json()["result"]
        assert not result["isError"], name
        content = result["structuredContent"]
        assert content["result"] == "not_allowed" and set(content) == {"result", "message"}, name
    assert not desk.sent


def test_personal_profile_and_change_log(client, portal, monkeypatch):
    enabled(monkeypatch)
    connection, pair = connected()
    second, _ = connected()
    other, _ = connected(LUIS)
    a, b = str(uuid4()), str(uuid4())
    scopes = {"mcp": {"leer": "*"}, "anuncios": {"leer": frozenset({a})}}

    async def current(person):
        return PermissionSnapshot('"test"', scopes)

    async def registry():
        return RegistrySnapshot(1, frozenset(), {}, frozenset())

    monkeypatch.setattr(mcp._permissions, "snapshot", current)
    monkeypatch.setattr(mcp._permissions, "registry", registry)
    allow(connection, anuncios="read")
    with Session(_engine) as db:
        for person, which, project, summary in [(MARTA, connection, a, "Visible"), (MARTA, connection, b, "Hidden"),
                                                (MARTA, second, a, "Separate"), (LUIS, other, a, "Private")]:
            db.add(AgentAction(user_id="person:" + person, person_id=person, connection_id=UUID(which).hex,
                               client_name="Codex", tool="create_analysis_comment", area="analysis", summary=summary, projects=json.dumps([project])))
        db.commit()

    def ask(name):
        result = rpc(client, pair, "tools/call", name=name, arguments={}).json()["result"]
        assert not result["isError"], result["content"]
        return result["structuredContent"]

    assert ask("whoami")["user_id"] == MARTA
    assert [item["summary"] for item in ask("list_my_changes")["changes"]] == ["Visible"]
    scopes.pop("anuncios")
    assert not ask("list_my_changes")["changes"]


def test_private_guide_and_client_notices(portal, monkeypatch):
    enabled(monkeypatch)
    connection, _ = connected()
    bridge = PlaneMCP()
    bridge._identity, bridge._permissions = mcp._identity, mcp._permissions
    call = AgentCall("person:" + MARTA, 0, UUID(connection).hex, "agent", person_id=MARTA)
    monkeypatch.setattr(bridge, "current_call", lambda: call)
    scopes = {"mcp": {"leer": "*"}, "crm": {"leer": frozenset({CL_A})}}

    async def current(person):
        return PermissionSnapshot('"test"', scopes)

    async def registry():
        return RegistrySnapshot(1, frozenset({CL_A, CL_B}), {}, frozenset())

    monkeypatch.setattr(bridge._permissions, "snapshot", current)
    monkeypatch.setattr(bridge._permissions, "registry", registry)
    now = datetime.now(timezone.utc)
    with Session(_engine) as db:
        db.add_all([_notice(client, now) for client in (CL_A, CL_B)])
        db.commit()

    def changes():
        answer = asyncio.run(bridge.server.call_tool("list_client_changes", {"since": now.date().isoformat()}))
        return [item["client_id"] for item in answer.structured_content["cambios"]]

    assert not changes()
    allow(connection, crm="read")
    assert changes() == [CL_A]
    scopes.pop("crm")
    assert not changes()
    assert asyncio.run(bridge.server.call_tool("page_guide", {})).structured_content["guide"]
    monkeypatch.setattr(get_settings(), "events_enabled", False)
    assert not offered("list_client_changes")
    monkeypatch.setattr(get_settings(), "page_drafts", False)
    without = {tool.name for tool in asyncio.run(MCPServer.list_tools(PlaneMCP().server))}
    assert not {"list_pages", "read_page", "write_page", "page_guide"} & without


def test_question_for_the_office(use, desk):
    office = {"id": HIDDEN, "name": "La oficina"}
    desk.clients[HIDDEN] = (office["name"], [])
    question = "¿Dónde pedimos vacaciones?"
    desk.says["ask"] = ok(request=request("prepared", client=office, question=question))
    answer = use("ask_area", client=office["name"], area="accounts", question=question)
    assert (answer["result"], answer["request"]["client"]) == ("prepared", office["name"])
    assert [item["client_id"] for item in desk.did("ask")] == [HIDDEN]
    # The office is shared. A question naming a customer goes back for clarification.
    named = use("ask_area", client=office["name"], area="accounts", question="¿Cómo paga la Panadería Calamiga?")
    assert named["result"] == "names_a_client"
    assert len(desk.did("ask")) == 1


HISTORIES = ("list_my_changes", "list_client_changes")


@pytest.mark.parametrize(("case", "name"), [
    (case, name)
    for case in ("guest", "permission removed", "connection ends")
    for name in ("whoami", "page_guide", *HISTORIES)
] + [
    (case, name)
    for case in ("MCP read lost", "source read lost", "permissions unavailable")
    for name in HISTORIES
] + [("end during final lookup", name) for name in ("page_guide", *HISTORIES)])
def test_direct_call(name, case, portal, monkeypatch):
    """Call the installed tool over MCP, including the tools whose installation switch defaults to off."""
    enabled(monkeypatch)
    bridge = PlaneMCP()
    connection, pair = connected()
    allow(connection, anuncios="read", crm="read")
    now = datetime.now(timezone.utc)
    with Session(_engine) as db:
        db.add(_notice(CL_A, now))
        db.add(AgentAction(user_id="person:" + MARTA, person_id=MARTA, connection_id=UUID(connection).hex,
                           client_name="Codex", tool="create_analysis_comment", area="analysis",
                           summary="Cartel del domingo", projects=json.dumps([P1])))
        db.commit()

    scopes = {"mcp": {"leer": "*"}, "anuncios": {"leer": "*"}, "crm": {"leer": "*"}}
    args = {"since": now.date().isoformat()} if name == "list_client_changes" else {}
    field = {"whoami": "user_id", "page_guide": "guide", "list_my_changes": "changes", "list_client_changes": "cambios"}[name]
    testing = False
    lookups = 0
    read_registry = False
    reached = False

    def end():
        nonlocal reached
        if not testing or reached:
            return
        with Session(_engine) as db:
            tokens.revoke_connection_tokens(db, UUID(connection).hex, "person")
            db.commit()
        reached = True

    async def current(person):
        nonlocal lookups
        lookups += 1
        if case == "connection ends" or (case == "end during final lookup" and (read_registry or name == "page_guide")):
            end()
        if case == "permissions unavailable" and read_registry:
            return None
        return PermissionSnapshot('"walk"', {} if person in portal.guests else dict(scopes))

    async def registry():
        nonlocal read_registry
        # The connector has already received the permissions it will use to filter the rows.
        if testing:
            read_registry = True
            if case == "MCP read lost":
                scopes.pop("mcp")
            elif case == "source read lost":
                scopes.pop("crm" if name == "list_client_changes" else "anuncios")
        return RegistrySnapshot(1, frozenset({CL_A}), {P1: CL_A}, frozenset())

    identity = mcp._identity.current

    async def person(*args, **kwargs):
        result = await identity(*args, **kwargs)
        if name == "page_guide" and case == "connection ends":
            end()
        return result

    monkeypatch.setattr(mcp._identity, "current", person)
    monkeypatch.setattr(mcp._permissions, "snapshot", current)
    monkeypatch.setattr(mcp._permissions, "registry", registry)

    async def run():
        nonlocal testing
        async with bridge.run(), httpx.AsyncClient(transport=httpx.ASGITransport(app=bridge), base_url="http://localhost:8000") as client:
            bridge._identity, bridge._permissions = mcp._identity, mcp._permissions

            async def call():
                return await rpc(client, pair, "tools/call", name=name, arguments=args)

            first = (await call()).json()["result"]
            assert not first["isError"] and first["structuredContent"][field], name
            if name != "whoami":
                assert lookups == (2 if name in HISTORIES else 1)
            testing = True
            if case == "guest":
                portal.guests.add(MARTA)
            elif case == "permission removed":
                scopes.pop("mcp")
            response = await call()
            if case in ("connection ends", "end during final lookup"):
                assert reached, name
                again = await call()
                assert again.status_code == 401, name
            return first["structuredContent"][field], response

    expected, response = asyncio.run(run())
    if response.status_code == 401:
        return
    result = response.json()["result"]
    received = result.get("structuredContent", {}).get(field)
    if received == expected:
        pytest.fail(f"{name} returned the full permitted result during {case}")
    assert result["isError"] and not result.get("structuredContent"), name
    if name != "whoami":
        assert "Permission denied" in response.text, name
    for private in (MARTA, CL_A, "Cartel del domingo"):
        assert private not in response.text, name


async def walk_optional(bridge, call, guest_call, names, access, monkeypatch):
    """Stop at the provider boundary. The connector checks the live person, area and client."""
    index = RegistrySnapshot(1, frozenset({A, B}), {P1: A, P3: B}, frozenset())

    async def clients():
        return index

    async def check(person, app, action, client=None, generation=None):
        scope = access.get(app, {}).get(action)
        return scope == "*" if client is None else index.allows(scope, client)

    monkeypatch.setattr(bridge._permissions, "check", check)
    monkeypatch.setattr(bridge._permissions, "registry", clients)
    for app in ("anuncios", "crm"):
        access[app] = dict.fromkeys(("leer", "editar", "borrar"), frozenset({A}))
    blank, _ = connected()
    allow(blank, mcp="write")
    with Session(_engine) as db:
        ids = {}
        for label, who, connection, project in [("own", MARTA, call.connection_id, P1), ("hidden", MARTA, call.connection_id, P3),
                                                ("other", LUIS, guest_call.connection_id, P1)]:
            ids[label] = uuid4().hex
            db.add(AgentAction(id=ids[label], user_id="person:" + who, person_id=who, connection_id=connection,
                               client_name="Codex", tool="create_analysis_comment", area="analysis",
                               summary=label, projects=json.dumps([project])))
        db.commit()

    reached = []
    catalogue = Native({None: page([row(P1, "Visible"), row(P3, "Hidden")])})

    async def provider(name, args, context=None):
        reached.append(name)
        if name == "list_analysis_clients":
            return await catalogue._call_authorized(name, args)
        return {"ok": True}

    monkeypatch.setattr(bridge.server, "_call_authorized", provider)
    current = call
    monkeypatch.setattr(bridge, "current_call", lambda: current)

    async def denied(name, args):
        before = len(reached)
        with pytest.raises(ToolError):
            await bridge.server.call_tool(name, args)
        assert len(reached) == before, name

    for name in sorted(names):
        app = POLICIES.get(name, ("anuncios",))[0]

        def args(client, project):
            if name in CRM_SERVICE_TOOLS:
                return {"client_id": client, "expected": {"client_id": client}}
            if name == "list_analysis_clients":
                return {"workspace_slug": "demo"}
            if name == "get_analysis_workspace_wall":
                return {"project_ids": [client]}
            if name == "undo_change":
                return {"action_id": ids["own" if client == A else "hidden"]}
            return {"project_id": client if name in ADS_CLIENT_READS else project}

        visible = args(A, P1)
        current = AgentCall(call.user_id, 0, UUID(blank).hex, "agent", person_id=MARTA)
        await denied(name, visible)
        current = guest_call
        await denied(name, visible)
        current = call
        held = access.pop(app)
        await denied(name, visible)
        access[app] = held
        if name != "undo_change":
            with monkeypatch.context() as disabled:
                disabled.setattr(get_settings(), "anuncios_tools", "")
                disabled.setattr(get_settings(), "oiksys_crm_providers", "")
                await denied(name, visible)
        if name != "list_analysis_clients":
            await denied(name, args(B, P3))
        if name == "undo_change":
            await denied(name, {"action_id": ids["other"]})
        before = len(reached)
        result = await bridge.server.call_tool(name, visible)
        assert reached[before:] == [name], name
        if name == "list_analysis_clients":
            assert [item["id"] for item in result.structured_content["results"]] == [P1]
