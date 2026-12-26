"""Invoke the unmodified connector ASGI endpoint with seeded local grants."""
import os
import secrets
import json
import time
from cryptography.fernet import Fernet
from common import rows, control, bff, allowed, read_state, config

os.environ.update(
    PLANE_MCP_ENCRYPTION_KEY=Fernet.generate_key().decode(),
    PLANE_MCP_SERVICE_SECRET=secrets.token_urlsafe(36),
    PLANE_MCP_OIKSYS_BFF_URL="http://portal:8000",
    PLANE_MCP_OIKSYS_BFF_TOKEN=config["service"],
    PLANE_MCP_CONSENT_AREAS_V2_ENABLED="true",
    OIKSYS_MCP_PRINCIPAL="person",
)
from fastapi.testclient import TestClient
from sqlmodel import Session, select
from plane_mcp.config import encrypt
from plane_mcp.main import app, mcp
from plane_mcp.oiksys_permissions import PermissionClient
from plane_mcp import tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection, OAuthClient, User

def connect(row):
    profile = bff.get("/internal/identity/v1/people/" + row["person"] + "/mcp").raise_for_status().json()
    assert profile["plane"]["plane_user_id"] == row["user"]
    client = OAuthClient(client_id="trial-" + row["person"], kind="dcr", client_name="Trial", redirect_uris="[]")
    with Session(_engine) as db:
        connection = AgentConnection(user_id=row["user"], person_id=row["person"],
            plane_generation=profile["plane"]["generation"], levels=json.dumps(dict(mcp="write", plane="write")),
            client_id=client.client_id, client_name=client.client_name,
            plane_token_encrypted=encrypt(row["key"]), plane_token_id=row["key_id"])
        db.add_all([User(id=row["user"]), client, connection])
        db.commit()
        pair = tokens.issue_tokens(db, user_id=row["user"], connection_id=connection.id, client_id=client.client_id,
                                   resource=tokens.resource_url(), scope=tokens.SCOPE, auth_version=0)
        db.commit()
    row["access"] = pair.access_token

def tool(who, target, verb="get", state=None):
    args = dict(workspace_slug="workbench", project_id=target["project"])
    if verb != "list":
        args["work_item_id"] = target["item"]
    if state:
        args["fields"] = {"state": target[state]}
    name = verb + ("_work_items" if verb == "list" else "_work_item")
    headers = {"Authorization": "Bearer " + who["access"], "MCP-Protocol-Version": "2025-11-25",
               "Accept": "application/json, text/event-stream"}
    response = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1,
        "method": "tools/call", "params": {"name": name, "arguments": args}})
    response.raise_for_status()
    result = response.json()["result"]
    if result.get("isError"):
        detail = result["content"][0]["text"]
        print(name, "denied" if "Permission denied" in detail else "error", "size", len(detail))
        assert target["name"] not in json.dumps(result)
        assert "Permission denied" in detail
        return False
    print(name, "allowed")
    if not state:
        assert target["name"] in json.dumps(result["structuredContent"])
    return True

with TestClient(app, base_url="http://localhost:8000") as client:
    a, b = rows
    for row, other in [(a, b), (b, a)]:
        connect(row)
        assert tool(row, row, "list") and tool(row, row)
        assert not tool(row, other) and not tool(row, other, "update", "done")
    assert not tool(b, b, "update", "done") and read_state(b) == b["todo"]
    assert tool(a, a, "update", "done") and read_state(a) == a["done"]
    print("OikSys MCP verified Done in Plane")
    control("withdraw")
    start = time.monotonic()
    immediate = tool(a, a)
    write = tool(a, a, "update", "todo")
    print("After permission removal, first read/write through connector:", immediate, write,
          round(time.monotonic() - start, 3), "s")
    assert not allowed(a, a) and not allowed(a, a, "editar")
    assert read_state(a) == a["todo" if write else "done"]
    assert tool(b, b)
    time.sleep(16)
    assert not tool(a, a) and not tool(a, a, "update", "done")
    print("After 16s read/write denied. Other agent still reads.")
    assert tool(b, b)
    with Session(_engine) as db:
        print("Saved action statuses:", [r.status for r in db.exec(select(AgentAction)).all()])
    control("restore")
    a["http"].patch(a["url"], json={"state": a["todo"]}).raise_for_status()
    # Separate diagnostic run. Re-create only the decision client per request, using the
    # same real HTTP transport, agent grant, ASGI app, API key and database.
    def uncached(*args):
        mcp._permissions = PermissionClient(mcp._permissions._http)
        return tool(*args)

    assert uncached(a, a) and uncached(a, a, "update", "done") and read_state(a) == a["done"]
    control("withdraw")
    assert not uncached(a, a) and not uncached(a, a, "update", "todo")
    assert read_state(a) == a["done"] and uncached(b, b)
    print("New permission client per request: both denied immediately. Done unchanged.")
    control("restore")
    a["http"].patch(a["url"], json={"state": a["todo"]}).raise_for_status()
