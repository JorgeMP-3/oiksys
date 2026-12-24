"""Public MCP work-item filters and copy/template workflows (#525, m2 cut 2)."""
import httpx
import json
import pytest
from uuid import uuid4
from plane_mcp import plane
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, action_rows, P, I, E, ROOT, ITEM


def test_filter_work_items_uses_scoped_server_filter_and_preserves_cursor(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.headers["X-Api-Key"] == "plane_api_synthetic"
        assert request.url.path == ROOT + "work-items/filter/"
        assert request.url.params["state"] == E
        assert request.url.params["assignees"] == I
        assert request.url.params["cursor"] == "50:1:0"
        return httpx.Response(200, json={"results": [{"id": I, "name": "Matching item"}],
            "total_count": 2, "next_page_results": True, "next_cursor": "50:2:0"})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    result = invoke(fake, "filter_work_items", workspace_slug="demo", project_id=P,
        state_ids=[E], assignee_ids=[I], cursor="50:1:0")
    assert result["results"] == [{"id": I, "name": "Matching item"}]
    assert result["total_count"] == 2 and result["next_cursor"] == "50:2:0"


def test_search_identifier_does_not_match_the_same_sequence_in_another_project(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.url.path == "/api/v1/workspaces/demo/work-items/MEJ-1/"
        return httpx.Response(200, json={"id": I, "project": P, "sequence_id": 1, "name": "MEJ item"})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    result = invoke(fake, "search_work_items", workspace_slug="demo", query="MEJ-1")
    assert [row["id"] for row in result["results"]] == [I]
    wrong_project = invoke(fake, "search_work_items", workspace_slug="demo", query="MEJ-1", project_id=E)
    assert wrong_project["results"] == []


def test_duplicate_remaps_labels_by_name_and_state_by_group_without_changing_source(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    source_state, target_state, source_label, target_label, created = [str(uuid4()) for _ in range(5)]
    source = {"id": I, "name": "Creative", "project": P, "state": source_state,
        "description_html": "<p>Keep the formatting</p>", "priority": "high", "labels": [source_label], "assignees": []}
    target = ROOT.replace(P, E)
    data = {
        ITEM: source, target + "work-items/": {"results": [], "next_page_results": False},
        ROOT + "states/": [{"id": source_state, "name": "Design", "group": "started"}],
        target + "states/": [{"id": target_state, "name": "Doing", "group": "started", "default": False}],
        ROOT + "labels/": [{"id": source_label, "name": "Meta"}],
        target + "labels/": [{"id": target_label, "name": "meta"}],
    }
    writes = []
    def respond(request):
        assert request.headers["X-Api-Key"] == "plane_api_synthetic"
        if request.method == "GET":
            if request.url.path == ITEM + 'copy-source/':
                return httpx.Response(200, json={'nodes': [{'work_item': source, 'parent_key': None,
                    'links': [], 'attachments': [], 'memberships': {}}], 'target_member_ids': []})
            return httpx.Response(200, json=data[request.url.path])
        assert request.method == "POST" and request.url.path == target + "work-items/with-steps/"
        payload = json.loads(request.content)
        writes.append(payload)
        return httpx.Response(201, json={"id": created, **payload})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    result = invoke(fake, "duplicate_work_item", workspace_slug="demo", project_id=P, work_item_id=I, target_project_id=E)
    assert writes[0]["state"] == target_state and writes[0]["labels"] == [target_label]
    assert writes[0]["description_html"] == source["description_html"]
    assert source["name"] == "Creative" and len(writes) == 1
    assert result["result"]["id"] == created and result["created_work_item_ids"] == [created]
    row, = action_rows()
    assert row.status == "applied" and row.entity_id == created and "Creative" in row.summary


def test_template_creates_one_parent_and_named_steps_without_an_external_store(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    created, step = [str(uuid4()) for _ in range(2)]
    writes = []
    def respond(request):
        assert request.method == "POST" and request.url.path == ROOT + "work-items/with-steps/"
        payload = json.loads(request.content)
        writes.append(payload)
        return httpx.Response(201, json={"id": created, "name": payload['name'],
            "steps": [{"id": step, "title": "WhatsApp", "state": "pending"}]})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    result = invoke(fake, "create_work_item_with_subitems", workspace_slug="demo", project_id=P,
        fields={"name": "Campaign creative"}, subitems=["WhatsApp"])
    assert writes == [{"name": "Campaign creative", "steps": [{"title": "WhatsApp"}]}]
    assert result["created_work_item_ids"] == [created] and result['created_step_ids'] == [step]
    assert result["undoable"] is False
    row, = action_rows()
    assert row.status == "applied" and row.entity_id == created


def test_duplicate_copies_steps_and_selected_related_content(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    new_parent, asset, new_asset, cycle, module = [str(uuid4()) for _ in range(5)]
    source = {'id': I, 'project': P, 'name': 'Parent', 'state': E, 'labels': [], 'assignees': []}
    writes = []
    def respond(request):
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        if request.method == 'GET':
            assert request.url.path == ITEM + 'copy-source/'
            assert request.url.params['subitems'] == 'false'
            return httpx.Response(200, json={'nodes': [{'work_item': source, 'parent_key': None,
                'steps': [{'title': 'WhatsApp', 'state': 'done', 'assignee_id': None}],
                'links': [{'url': 'https://synthetic.test/brief', 'title': 'Brief'}],
                'attachments': [{'id': asset, 'is_uploaded': True}],
                'memberships': {'cycle_id': cycle, 'module_ids': [module]}}], 'target_member_ids': []})
        payload = json.loads(request.content)
        writes.append((request.url.path, payload))
        if request.url.path == ROOT + 'work-items/with-steps/':
            return httpx.Response(201, json={'id': new_parent, **payload})
        if request.url.path.endswith('/copy/'):
            assert payload == {'target_project_id': P, 'target_work_item_id': new_parent}
            return httpx.Response(200, json={'id': new_asset, 'is_uploaded': True})
        return httpx.Response(201, json={'id': E})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I,
        copy_subitems=True, copy_links=True, copy_attachments=True, copy_cycle=True, copy_modules=True)
    work_writes = [payload for path, payload in writes if path == ROOT + 'work-items/with-steps/']
    assert len(work_writes) == 1 and work_writes[0]['steps'] == [{'title': 'WhatsApp', 'assignee_id': None}]
    assert any(path == ROOT + 'work-items/' + new_parent + '/links/' for path, _ in writes)
    assert any(path == ROOT + 'cycles/' + cycle + '/cycle-issues/' and payload == {'issues': [new_parent]} for path, payload in writes)
    assert any(path == ROOT + 'modules/' + module + '/module-issues/' and payload == {'issues': [new_parent]} for path, payload in writes)
    assert result['created_work_item_ids'] == [new_parent] and result['created_attachment_ids'] == [new_asset]
    assert source['name'] == 'Parent' and action_rows()[0].status == 'applied'


@pytest.mark.parametrize('denied_path', ['source', 'target'])
def test_duplicate_permission_denials_do_not_create_or_log_a_copy(fake, monkeypatch, denied_path):
    from mcp.server.mcpserver.exceptions import ToolError
    work_items.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.method == 'GET'
        assert request.url.path == ITEM + 'copy-source/'
        assert request.url.params['target_project_id'] == (E if denied_path == 'target' else P)
        return httpx.Response(403)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(ToolError):
        invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I,
               target_project_id=E if denied_path == 'target' else P)
    assert not action_rows()


def test_step_copy_over_limit_fails_before_any_creation(fake, monkeypatch):
    from mcp.server.mcpserver.exceptions import ToolError
    work_items.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.method == 'GET'
        if request.url.path == ITEM + 'copy-source/':
            return httpx.Response(200, json={'nodes': [{'work_item': {'id': I, 'name': 'Source'}, 'parent_key': None, 'steps': [{'title': str(n)} for n in range(51)]}], 'target_member_ids': []})
        return httpx.Response(200, json={'results': []})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(ToolError, match='at most 50'):
        invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I, copy_subitems=True)
    assert not action_rows()


@pytest.mark.parametrize('failure', ['first_400', 'first_timeout'])
def test_atomic_template_failure_requires_reconciliation_after_an_uncertain_response(fake, monkeypatch, failure):
    from mcp.server.mcpserver.exceptions import ToolError
    work_items.register(fake.registry, fake.bridge)
    writes = []
    def respond(request):
        assert request.method == 'POST'
        writes.append(json.loads(request.content))
        if failure == 'first_timeout':
            raise httpx.ReadTimeout('uncertain', request=request)
        return httpx.Response(400)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(ToolError, match='before repeating'):
        invoke(fake, 'create_work_item_with_subitems', workspace_slug='demo', project_id=P,
            fields={'name': 'Parent'}, subitems=['WhatsApp'])
    row, = action_rows()
    assert row.status == ('failed' if failure == 'first_400' else 'pending')
    assert row.entity_id is None and len(writes) == 1


def test_cycle_module_lists_keep_native_cursors_and_work_item_ids(fake, monkeypatch):
    from plane_mcp.tools import cycles_modules
    cycles_modules.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.method == 'GET' and request.url.params['cursor'] == '50:1:0'
        assert request.url.path.endswith(('/cycle-issues/', '/module-issues/'))
        return httpx.Response(200, json={'results': [{'id': I, 'name': 'Member item'}],
            'next_page_results': True, 'next_cursor': '50:2:0', 'total_count': 100})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    for name, key in [('list_cycle_work_items', 'cycle_id'), ('list_module_work_items', 'module_id')]:
        result = invoke(fake, name, workspace_slug='demo', project_id=P, **{key: E}, cursor='50:1:0')
        assert result['results'][0]['id'] == I and result['next_cursor'] == '50:2:0'


def test_workflow_catalog_has_examples_structured_output_enums_and_template_bounds(fake, client):
    from sqlmodel import Session
    from plane_mcp import tokens
    from plane_mcp.db import _engine
    with Session(_engine) as session:
        pair = tokens.issue_tokens(session, user_id='person-a', connection_id='connection', client_id='client',
            resource='http://localhost:8000/mcp', scope=tokens.SCOPE, auth_version=0)
        session.commit()
    headers = {'Authorization': 'Bearer ' + pair.access_token, 'MCP-Protocol-Version': '2025-11-25',
               'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json'}
    response = client.post('/mcp', headers=headers, json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    catalog = {row['name']: row for row in response.json()['result']['tools']}
    for name in ('filter_work_items', 'duplicate_work_item', 'create_work_item_with_subitems',
                 'list_cycle_work_items', 'list_module_work_items', 'search_work_items'):
        assert catalog[name]['outputSchema']['type'] == 'object' and 'Example:' in catalog[name]['description']
    template = catalog['create_work_item_with_subitems']['inputSchema']['properties']['subitems']
    assert template['minItems'] == 1 and template['maxItems'] == 50
    priority = catalog['filter_work_items']['inputSchema']['properties']['priority']['anyOf'][0]['enum']
    assert set(priority) == {'urgent', 'high', 'medium', 'low', 'none'}
