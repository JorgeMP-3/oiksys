"""M2 tools through real M1 identity, confirmation, consent and action helpers."""
import asyncio
import copy
import importlib
import inspect
import json
import time
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session, select
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import actions, confirm, plane, tokens
from plane_mcp.config import encrypt
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import User, AgentConnection, AgentPolicy, AgentAction, OAuthClient

GROUPS = ("pages", "views", "intake", "members", "attachments", "estimates", "archive", "deletions")
P, I, E = [str(uuid4()) for _ in range(3)]
ROOT = f"/api/v1/workspaces/demo/projects/{P}/"
ITEM = ROOT + f"work-items/{I}/"


class Registry:
    def __init__(self):
        self.functions, self.metadata = {}, {}

    def tool(self, **metadata):
        def decorate(fn):
            self.functions[fn.__name__] = fn
            self.metadata[fn.__name__] = metadata
            return fn
        return decorate


@pytest.fixture
def fake(monkeypatch):
    records, collections, requests, mutations = {ITEM: {"id": I, "name": "Authorized work item"}}, {}, [], []
    with Session(_engine) as session:
        session.add(User(id="person-a"))
        session.add(OAuthClient(client_id="client", kind="dcr", client_name="Synthetic", redirect_uris="[]"))
        session.add(AgentPolicy(user_id="person-a", allow_delete=True))
        for ident in ("connection", "other"):
            session.add(AgentConnection(id=ident, user_id="person-a", client_id="client", client_name="Synthetic",
                plane_token_id="synthetic-native-id", plane_token_encrypted=encrypt("plane_api_synthetic")))
        session.commit()
    bridge = PlaneMCP.__new__(PlaneMCP)
    call = AgentCall("person-a", 0, "connection", "client")
    monkeypatch.setattr(bridge, "current_call", lambda: call)

    def respond(request):
        assert request.headers["X-Api-Key"] == "plane_api_synthetic"
        assert request.url.path.startswith("/api/v1/")
        assert "pql" not in request.url.params and "-lite" not in request.url.path
        path, method = request.url.path, request.method
        requests.append(request)
        if method == "GET":
            if path in records:
                return httpx.Response(200, json=records[path])
            if path in collections:
                return httpx.Response(200, json=collections[path])
            if path.endswith("/estimate-points/"):
                return httpx.Response(200, json=[])
            return httpx.Response(404, json={"error": "not found"})
        data = json.loads(request.content) if request.content else None
        mutations.append((method, path, data))
        if method == "DELETE":
            records.pop(path, None)
            return httpx.Response(204)
        if method == "PATCH":
            records.setdefault(path, {"id": I}).update(data or {})
            return httpx.Response(200, json=records[path])
        if path.endswith("attachments/"):
            value = {"asset_id": I, "upload_data": {"url": "https://storage.synthetic.test/", "fields": {"key": "synthetic"}}}
        elif path.endswith("archive/"):
            value = {"archived_at": "2026-10-13"}
        elif path.endswith("estimate-points/"):
            value = [{"id": str(uuid4()), **point} for point in data["estimate_points"]]
        else:
            value = {"id": str(uuid4()), **(data or {})}
            records[path if path.endswith("estimates/") else path + value["id"] + "/"] = value
        return httpx.Response(201, json=value)

    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    registry = Registry()
    for group in GROUPS:
        importlib.import_module("plane_mcp.tools." + group).register(registry, bridge)
    return SimpleNamespace(bridge=bridge, registry=registry, records=records, collections=collections,
        requests=requests, mutations=mutations, call=call, monkeypatch=monkeypatch)


def invoke(fake, tool_name, **kwargs):
    return asyncio.run(fake.registry.functions[tool_name](**kwargs))


def action_rows():
    with Session(_engine) as session:
        return session.exec(select(AgentAction)).all()


DELETES = [
    ("delete_work_item", {"work_item_id": I}, ITEM, "work"),
    ("delete_comment", {"work_item_id": I, "comment_id": E}, ITEM + f"comments/{E}/", "work"),
    ("delete_link", {"work_item_id": I, "link_id": E}, ITEM + f"links/{E}/", "work"),
    ("delete_state", {"state_id": I}, ROOT + f"states/{I}/", "structure"),
    ("delete_label", {"label_id": I}, ROOT + f"labels/{I}/", "structure"),
    ("delete_cycle", {"cycle_id": I}, ROOT + f"cycles/{I}/", "structure"),
    ("delete_module", {"module_id": I}, ROOT + f"modules/{I}/", "structure"),
    ("delete_project", {}, ROOT, "structure"),
    ("delete_page", {"page_id": I}, ROOT + f"pages/{I}/", "work"),
    ("delete_view", {"view_id": I}, ROOT + f"views/{I}/", "structure"),
    ("delete_intake_item", {"work_item_id": I}, ROOT + f"intake-issues/{I}/", "work"),
    ("delete_work_item_attachment", {"work_item_id": I, "attachment_id": E}, ITEM + f"attachments/{E}/", "work"),
    ("delete_estimate", {}, ROOT + "estimates/", "structure"),
]


@pytest.mark.parametrize("name,extra,path,area", DELETES)
def test_every_deletion_requires_preview_then_one_use_confirmation(fake, name, extra, path, area):
    fake.records[path] = original = {"id": I, "name": "Selected target", "updated_at": "one"}
    if name == "delete_page":
        original["archived_at"] = "2026-10-16"  # Plane only deletes archived pages
    if name == "delete_work_item_attachment":
        original["id"] = E
        fake.collections[ITEM + "attachments/"] = [original]
    args = {"workspace_slug": "demo", "project_id": P, **extra}
    preview = invoke(fake, name, **args)
    assert preview["status"] == "preview" and preview["preview"]["target"]["name"] == "Selected target"
    assert not fake.mutations and not action_rows()
    result = invoke(fake, name, **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1 and fake.mutations[0][:2] == ("DELETE", path)
    assert result["undoable"] is False
    row = action_rows()[0]
    assert row.id == result["action_id"] and row.tool == name and row.area == area and row.status == "applied"
    fake.records[path] = original  # Restored native state must not revive a consumed token.
    with pytest.raises(ToolError, match="already used"):
        invoke(fake, name, **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1


@pytest.mark.parametrize("failure", ["expired", "foreign", "state", "arguments", "tool", "malformed", "consent"])
def test_invalid_confirmations_never_mutate_or_create_action(fake, failure):
    fake.records[ITEM] = {"id": I, "name": "Selected", "updated_at": "one"}
    args = {"workspace_slug": "demo", "project_id": P, "work_item_id": I}
    preview = invoke(fake, "delete_work_item", **args)
    token = preview["confirm_token"]
    if failure == "expired":
        clock = time.time() + confirm.TTL_SECONDS + 1
        fake.monkeypatch.setattr(confirm.time, "time", lambda: clock)
    elif failure == "foreign":
        fake.monkeypatch.setattr(fake.bridge, "current_call", lambda: AgentCall("person-a", 0, "other", "client"))
    elif failure == "state":
        fake.records[ITEM]["name"] = "Later edit"
    elif failure == "arguments":
        other = str(uuid4())
        fake.records[ROOT + f"work-items/{other}/"] = copy.deepcopy(fake.records[ITEM])
        args["work_item_id"] = other
    elif failure == "tool":
        fake.records[ROOT + f"pages/{I}/"] = copy.deepcopy(fake.records[ITEM])
        args.pop("work_item_id")
        args["page_id"] = I
    elif failure == "malformed":
        token = "not-a-confirmation"
    else:
        with Session(_engine) as session:
            row = session.get(AgentPolicy, "person-a")
            row.allow_delete = False
            session.add(row)
            session.commit()
    with pytest.raises(ToolError):
        invoke(fake, "delete_page" if failure == "tool" else "delete_work_item", **args, confirm_token=token)
    assert not fake.mutations and not action_rows()


@pytest.mark.parametrize("name,extra,path,area", DELETES)
def test_delete_consent_revocation_blocks_confirmed_content_deletions(fake, name, extra, path, area):
    fake.records[path] = {"id": E if name == "delete_work_item_attachment" else I, "name": "Keep"}
    if name == "delete_page":
        fake.records[path]["archived_at"] = "2026-10-16"  # Plane only deletes archived pages
    if name == "delete_work_item_attachment":
        fake.collections[ITEM + "attachments/"] = [fake.records[path]]
    args = {"workspace_slug": "demo", "project_id": P, **extra}
    preview = invoke(fake, name, **args)
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, "person-a")
        policy.allow_delete = False
        session.add(policy)
        session.commit()
    with pytest.raises(ToolError, match="does not allow agents to delete"):
        invoke(fake, name, **args, confirm_token=preview["confirm_token"])
    assert path in fake.records and not fake.mutations and not action_rows()


@pytest.mark.parametrize("name,id_arg,path", [
    ("unarchive_page", "page_id", ROOT + f"pages/{I}/archive/"),
    ("unarchive_work_item", "work_item_id", ITEM + "archive/"),
])
@pytest.mark.parametrize("level", ["write", "read", "none"])
def test_unarchive_requires_write_but_not_delete_consent(fake, name, id_arg, path, level):
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, "person-a")
        policy.allow_delete = False
        policy.levels = json.dumps({"work": level})
        session.add(policy)
        session.commit()
    args = {"workspace_slug": "demo", "project_id": P, id_arg: I}
    if level != "write":
        with pytest.raises(ToolError):
            invoke(fake, name, **args)
        assert not fake.requests and not action_rows()
        return
    result = invoke(fake, name, **args)
    assert fake.mutations == [("DELETE", path, None)]
    assert result["undoable"] is False
    row, = action_rows()
    assert row.id == result["action_id"] and row.tool == name and row.status == "applied"
    assert "non_destructive_delete" not in inspect.signature(fake.registry.functions[name]).parameters


def test_page_create_view_create_intake_accept_and_delete_are_logged(fake):
    page = invoke(fake, "create_page", workspace_slug="demo", project_id=P,
        fields={"name": "Page", "description_html": "<p>Body</p>"})
    assert page["undoable"] is False
    view = invoke(fake, "create_view", workspace_slug="demo", project_id=P,
        fields={"name": "View", "filters": {"priority": ["high"]}})
    assert view["undoable"] is True
    path = ROOT + f"intake-issues/{I}/"
    fake.records[path] = {"id": I, "status": -2}
    accepted = invoke(fake, "accept_intake_item", workspace_slug="demo", project_id=P, work_item_id=I)
    assert accepted["result"]["status"] == 1
    assert fake.mutations[-1] == ("PATCH", path, {"status": 1})
    fake.records[ITEM] = {"id": I, "name": "Delete me"}
    args = {"workspace_slug": "demo", "project_id": P, "work_item_id": I}
    preview = invoke(fake, "delete_work_item", **args)
    invoke(fake, "delete_work_item", **args, confirm_token=preview["confirm_token"])
    assert [row.tool for row in action_rows()] == ["create_page", "create_view", "accept_intake_item", "delete_work_item"]


def test_view_and_page_edit_use_real_m1_undo_and_preserve_later_edits(fake):
    path = ROOT + f"pages/{I}/"
    fake.records[path] = {"id": I, "name": "Old", "description_html": "<p>Old</p>"}
    result = invoke(fake, "update_page", workspace_slug="demo", project_id=P, page_id=I, fields={"name": "New"})
    assert result["undoable"] is True
    asyncio.run(actions.undo(fake.bridge, result["action_id"]))
    assert fake.records[path]["name"] == "Old"
    result = invoke(fake, "update_page", workspace_slug="demo", project_id=P, page_id=I, fields={"name": "New"})
    fake.records[path]["name"] = "Human edit"
    with pytest.raises(ToolError, match="Conflict"):
        asyncio.run(actions.undo(fake.bridge, result["action_id"]))
    assert fake.records[path]["name"] == "Human edit"


def test_native_attachment_upload_is_two_steps_without_fetching_arbitrary_urls(fake):
    args = {"workspace_slug": "demo", "project_id": P, "work_item_id": I}
    result = invoke(fake, "prepare_attachment_upload", **args, name="test.txt", mime_type="text/plain", size=10)
    assert result["result"]["asset_id"] == I and result["result"]["upload_data"]["url"].startswith("https://")
    fake.collections[ITEM + "attachments/"] = [{"id": I, "attributes": {"name": "test.txt"}, "is_uploaded": False}]
    invoke(fake, "complete_attachment_upload", **args, attachment_id=I)
    assert [request.method for request in fake.requests] == ["POST", "GET", "GET", "PATCH"]
    assert fake.mutations[0][2] == {"name": "test.txt", "type": "text/plain", "size": 10}
    assert all(row.undo_kind is None for row in action_rows())


def test_bulk_archive_applies_immediately_and_member_removal_snapshots_role(fake):
    path = ROOT + "work-items/archive/"
    fake.records[path] = {"results": [{"id": I, "name": "Completed", "state__group": "completed"}]}
    args = {"workspace_slug": "demo", "project_id": P, "work_item_ids": [I]}
    result = invoke(fake, "bulk_archive_work_items", **args)
    assert result["undoable"] is False and fake.mutations == [("POST", path, {"issue_ids": [I]})]
    membership = ROOT + f"project-memberships/{E}/"
    fake.records[membership] = {"id": E, "member": I, "role": 15}
    args = {"workspace_slug": "demo", "project_id": P, "membership_id": E}
    preview = invoke(fake, "remove_project_member", **args)
    fake.records[membership]["role"] = 20
    with pytest.raises(ToolError):
        invoke(fake, "remove_project_member", **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1


@pytest.mark.parametrize("name", ["remove_project_member", "delete_estimate_point"])
def test_collection_based_destructive_tools_require_a_single_use_token(fake, name):
    args = {"workspace_slug": "demo", "project_id": P}
    if name == "remove_project_member":
        args["membership_id"] = I
        fake.records[ROOT + f"project-memberships/{I}/"] = {"id": I, "role": 15, "member": E}
    elif name == "delete_estimate_point":
        args.update(estimate_id=E, point_id=I)
        fake.collections[ROOT + f"estimates/{E}/estimate-points/"] = [{"id": I, "value": "Small", "key": 1}]
    preview = invoke(fake, name, **args)
    assert not fake.mutations and not action_rows()
    invoke(fake, name, **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1 and action_rows()[0].tool == name
    with pytest.raises(ToolError, match="already used"):
        invoke(fake, name, **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1


def test_explicit_archive_unarchive_and_membership_writes_are_logged_without_undo(fake):
    args = {"workspace_slug": "demo", "project_id": P, "work_item_id": I}
    result = invoke(fake, "archive_work_item", **args)
    assert result["undoable"] is False
    invoke(fake, "unarchive_work_item", **args)
    assert fake.mutations[:2] == [("POST", ITEM + "archive/", None), ("DELETE", ITEM + "archive/", None)]
    result = invoke(fake, "add_project_member", workspace_slug="demo", project_id=P, user_id=I, role=15)
    assert result["undoable"] is False and fake.mutations[-1][2] == {"member": I, "role": 15}
    invoke(fake, "update_project_member_role", workspace_slug="demo", project_id=P, membership_id=E, role=20)
    assert fake.mutations[-1] == ("PATCH", ROOT + f"members/{E}/", {"role": 20})
    assert all(row.status == "applied" and row.undo_kind is None for row in action_rows())


def test_singleton_estimate_creation_undo_uses_the_native_collection_path(fake):
    result = invoke(fake, "create_estimate", workspace_slug="demo", project_id=P, fields={"name": "Effort", "type": "points"})
    assert result["undoable"] is True
    asyncio.run(actions.undo(fake.bridge, result["action_id"]))
    assert fake.mutations[-1][:2] == ("DELETE", ROOT + "estimates/")


def test_estimate_undo_preserves_points_added_after_creation(fake):
    result = invoke(fake, "create_estimate", workspace_slug="demo", project_id=P, fields={"name": "Effort"})
    points = ROOT + "estimates/" + result["result"]["id"] + "/estimate-points/"
    fake.collections[points] = [{"id": I, "value": "Human point", "key": 1}]
    with pytest.raises(ToolError, match="child content"):
        asyncio.run(actions.undo(fake.bridge, result["action_id"]))
    assert len(fake.mutations) == 1 and fake.collections[points][0]["value"] == "Human point"


@pytest.mark.parametrize("change", ["add", "edit", "remove"])
def test_estimate_delete_confirmation_is_invalidated_by_point_changes(fake, change):
    path = ROOT + "estimates/"
    fake.records[path] = {"id": E, "name": "Effort", "updated_at": "unchanged"}
    points_path = ROOT + f"estimates/{E}/estimate-points/"
    fake.collections[points_path] = [{"id": I, "key": 1, "value": "Small"}]
    args = {"workspace_slug": "demo", "project_id": P}
    preview = invoke(fake, "delete_estimate", **args)
    if change == "add":
        fake.collections[points_path].append({"id": str(uuid4()), "key": 2, "value": "Later point"})
    elif change == "edit":
        fake.collections[points_path][0]["value"] = "Later edit"
    else:
        fake.collections[points_path].clear()
    with pytest.raises(ToolError, match="state changed"):
        invoke(fake, "delete_estimate", **args, confirm_token=preview["confirm_token"])
    assert path in fake.records and not fake.mutations and not action_rows()
    refreshed = invoke(fake, "delete_estimate", **args)
    points = refreshed["preview"]["target"]["estimate_points"]
    assert points["total_count"] == len(fake.collections[points_path])
    assert points["results"] == fake.collections[points_path]
    deleted = invoke(fake, "delete_estimate", **args, confirm_token=refreshed["confirm_token"])
    assert deleted["action_id"] == action_rows()[0].id and fake.mutations == [("DELETE", path, None)]


def test_estimate_delete_fingerprints_points_beyond_the_bounded_preview(fake):
    fake.records[ROOT + "estimates/"] = {"id": E, "name": "Effort"}
    path = ROOT + f"estimates/{E}/estimate-points/"
    fake.collections[path] = [{"id": str(uuid4()), "key": i, "value": str(i)} for i in range(51)]
    args = {"workspace_slug": "demo", "project_id": P}
    preview = invoke(fake, "delete_estimate", **args)
    shown = preview["preview"]["target"]["estimate_points"]
    assert len(shown["results"]) == 50 and shown["total_count"] == 51 and shown["next_cursor"] == "offset:50"
    fake.collections[path][-1]["value"] = "Changed beyond the preview"
    with pytest.raises(ToolError, match="state changed"):
        invoke(fake, "delete_estimate", **args, confirm_token=preview["confirm_token"])
    assert not fake.mutations and not action_rows()


def test_estimate_delete_token_survives_only_collection_reordering(fake):
    fake.records[ROOT + "estimates/"] = {"id": E, "name": "Effort"}
    path = ROOT + f"estimates/{E}/estimate-points/"
    fake.collections[path] = [{"id": I, "key": 1, "value": "Small"}, {"id": E, "key": 2, "value": "Large"}]
    args = {"workspace_slug": "demo", "project_id": P}
    preview = invoke(fake, "delete_estimate", **args)
    fake.collections[path].reverse()
    invoke(fake, "delete_estimate", **args, confirm_token=preview["confirm_token"])
    assert len(fake.mutations) == 1 and action_rows()[0].status == "applied"


def test_native_failure_is_not_retried_and_leaves_a_pending_action(fake):
    def lost_response(request):
        raise httpx.ReadTimeout("synthetic lost response", request=request)
    fake.monkeypatch.setattr(plane, "transport", httpx.MockTransport(lost_response))
    with pytest.raises(httpx.ReadTimeout):
        invoke(fake, "create_page", workspace_slug="demo", project_id=P, fields={"name": "Uncertain"})
    assert len(action_rows()) == 1 and action_rows()[0].status == "pending"


def test_plane_permission_denial_is_propagated_without_an_alternative_identity(fake):
    calls = []
    def denied(request):
        calls.append(request)
        return httpx.Response(403, json={"secret": "never disclose"})
    fake.monkeypatch.setattr(plane, "transport", httpx.MockTransport(denied))
    with pytest.raises(ToolError, match="denied this action") as error:
        invoke(fake, "list_pages", workspace_slug="demo", project_id=P)
    assert len(calls) == 1 and "never disclose" not in str(error.value)


def test_array_collections_are_paginated_without_losing_items(fake):
    fake.collections[ROOT + "pages/"] = [{"id": str(uuid4()), "name": str(i), "description_html": "private full body"} for i in range(61)]
    one = invoke(fake, "list_pages", workspace_slug="demo", project_id=P, limit=50)
    two = invoke(fake, "list_pages", workspace_slug="demo", project_id=P, limit=50, cursor=one["next_cursor"])
    assert len(one["results"]) == 50 and len(two["results"]) == 11 and two["next_cursor"] is None
    assert "description_html" not in one["results"][0]
    with pytest.raises(ToolError):
        invoke(fake, "list_pages", workspace_slug="demo", project_id=P, cursor="evil")


def test_compact_point_and_attachment_lists_keep_the_values_needed_to_choose_them(fake):
    fake.collections[ROOT + f"estimates/{E}/estimate-points/"] = [{"id": I, "key": 1, "value": "Small", "workspace": "hidden metadata"}]
    result = invoke(fake, "list_estimate_points", workspace_slug="demo", project_id=P, estimate_id=E)
    assert result["results"] == [{"id": I, "key": 1, "value": "Small"}]
    fake.collections[ITEM + "attachments/"] = [{"id": E, "size": 10, "attributes": {"name": "brief.txt", "type": "text/plain"}}]
    result = invoke(fake, "list_work_item_attachments", workspace_slug="demo", project_id=P, work_item_id=I)
    assert result["results"][0]["name"] == "brief.txt" and result["results"][0]["size"] == 10


def test_all_m2_tools_use_explicit_structured_output_and_annotations(fake):
    for name, metadata in fake.registry.metadata.items():
        assert metadata["structured_output"] is True, name
        assert metadata["annotations"] is not None, name


def test_mcp_http_exposes_structured_content_and_bounded_schemas(fake, client):
    with Session(_engine) as session:
        pair = tokens.issue_tokens(session, user_id="person-a", connection_id="connection", client_id="client",
            resource="http://localhost:8000/mcp", scope=tokens.SCOPE, auth_version=0)
        session.commit()
    headers = {"Authorization": "Bearer " + pair.access_token, "MCP-Protocol-Version": "2025-11-25",
        "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    response = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 0, "method": "tools/list"})
    catalog = {row["name"]: row for row in response.json()["result"]["tools"]}
    for name in fake.registry.functions:
        assert catalog[name]["outputSchema"]["type"] == "object", name
        assert catalog[name]["annotations"] is not None, name
        properties = catalog[name]["inputSchema"]["properties"]
        if "limit" in properties:
            assert properties["limit"]["maximum"] == 50, name
    for name in ("list_work_item_attachments", "get_work_item_attachment", "prepare_attachment_upload",
                 "complete_attachment_upload", "delete_work_item_attachment", "attach_work_item_file"):
        assert "Example:" in catalog[name]["description"]
    from plane_mcp.tools._attachment_transfer import MIME_TYPES, MAX_BASE64_LENGTH
    assert set(catalog["prepare_attachment_upload"]["inputSchema"]["properties"]["mime_type"]["enum"]) == set(MIME_TYPES)
    upload_properties = catalog["attach_work_item_file"]["inputSchema"]["properties"]
    assert upload_properties["content_base64"]["anyOf"][0]["maxLength"] == MAX_BASE64_LENGTH
    fake.collections[ROOT + "pages/"] = [{"id": I, "name": "Native page"}]
    response = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "list_pages", "arguments": {"workspace_slug": "demo", "project_id": P}}})
    assert response.status_code == 200, response.text
    assert response.json()["result"]["structuredContent"]["results"][0]["name"] == "Native page"
    response = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 2, "method": "tools/call",
        "params": {"name": "list_pages", "arguments": {"workspace_slug": "demo", "project_id": P, "limit": 51}}})
    assert response.json()["result"]["isError"] is True


# --- #586: the MCP says what Plane will do, before a token or a call is spent -------------------

def test_a_live_page_is_refused_before_any_preview_or_token(fake):
    fake.records[ROOT + f"pages/{I}/"] = {"id": I, "name": "Live page", "archived_at": None}
    with pytest.raises(ToolError, match="archive_page"):
        invoke(fake, "delete_page", workspace_slug="demo", project_id=P, page_id=I)
    assert not fake.mutations and not action_rows()


def test_removing_items_says_which_were_not_members(fake):
    importlib.import_module("plane_mcp.tools.cycles_modules").register(fake.registry, fake.bridge)
    member, stranger = str(uuid4()), str(uuid4())
    for kind in ("cycle", "module"):
        path = ROOT + f"{kind}s/{E}/{kind}-issues/"
        fake.collections[path] = [{"issue": member}]
        args = dict(workspace_slug="demo", project_id=P, **{f"{kind}_id": E}, work_item_ids=[member, stranger])
        preview = invoke(fake, f"remove_{kind}_items", **args)
        assert preview['preview']['target']['not_member_ids'] == [stranger]
        result = invoke(fake, f"remove_{kind}_items", **args, confirm_token=preview['confirm_token'])
        assert result["removed_ids"] == [member] and result["not_member_ids"] == [stranger]


def test_members_are_paged_with_a_total_like_project_memberships(fake):
    importlib.import_module("plane_mcp.tools.context").register(fake.registry, fake.bridge)
    fake.collections["/api/v1/workspaces/demo/members/"] = [{"id": str(uuid4())} for _ in range(60)]
    first = invoke(fake, "list_members", workspace_slug="demo", limit=50)
    assert len(first["results"]) == 50 and first["total_count"] == 60 and first["next_cursor"] == "offset:50"
    rest = invoke(fake, "list_members", workspace_slug="demo", limit=50, cursor=first["next_cursor"])
    assert len(rest["results"]) == 10 and rest["next_cursor"] is None


def test_instructions_and_uuid_errors_point_to_the_identifier_tool():
    from plane_mcp.mcp_server import INSTRUCTIONS
    from plane_mcp.tools._common import uuid as as_uuid
    assert "get_work_item_by_identifier" in INSTRUCTIONS and "with get_work_item." not in INSTRUCTIONS
    assert "undoable=true" in INSTRUCTIONS
    with pytest.raises(ToolError, match="get_work_item_by_identifier"):
        as_uuid("NORTE-12")
