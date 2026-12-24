"""Resolve names through the consenting person's scoped native catalogs."""
import json
from uuid import uuid4

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.tools import work_items, projects, structure, intake
from test_m2_tools import fake, invoke, P, ROOT


def test_create_resolves_names_and_multiple_labels_with_one_read_per_catalog(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    state, member, label_a, label_b, created = [str(uuid4()) for _ in range(5)]
    catalogs = {
        ROOT + 'states/': [{'id': state, 'name': 'Design', 'group': 'started'}],
        ROOT + 'labels/': [{'id': label_a, 'name': 'Meta'}, {'id': label_b, 'name': 'Web'}],
        ROOT + 'members/resolve/': [{'role': 15, 'id': member, 'display_name': 'Robin', 'email': 'robin@synthetic.test'}],
    }
    reads, writes = [], []
    def respond(request):
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        if request.method == 'GET':
            reads.append(request.url.path)
            return httpx.Response(200, json={'id': created, **writes[0]} if writes else catalogs[request.url.path])
        writes.append(json.loads(request.content))
        return httpx.Response(201, json={'id': created, **writes[-1]})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'create_work_item', workspace_slug='demo', project_id=P,
        fields={'name': 'Creative', 'state': 'design', 'assignees': ['Robin', 'robin@synthetic.test'],
                'labels': ['meta', 'WEB']})
    assert writes[0]['state'] == state and writes[0]['assignees'] == [member]
    assert writes[0]['labels'] == [label_a, label_b]
    assert len(reads) == 4 and len(writes) == 1  # Three catalogs, POST, canonical GET.
    assert all(reads.count(path) == 1 for path in catalogs)
    assert result['result']['assignees'] == [member]


def test_template_shares_name_catalogs_across_parent_and_ten_subitems(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    state, label, member = [str(uuid4()) for _ in range(3)]
    reads, writes = [], []
    def respond(request):
        if request.method == 'GET':
            reads.append(request.url.path)
            values = [{'id': state, 'name': 'Design'}] if request.url.path.endswith('/states/') else (
                [{'id': label, 'name': 'Meta'}] if request.url.path.endswith('/labels/') else
                [{'role': 15, 'id': member, 'display_name': 'Robin'}])
            return httpx.Response(200, json=values)
        writes.append(json.loads(request.content))
        return httpx.Response(201, json={'id': str(uuid4()), **writes[-1]})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    fields = {'name': 'Creative', 'state': 'Design', 'labels': ['Meta'], 'assignees': ['Robin']}
    # SDK parses the typed subitem objects, while direct callers may pass them too.
    subitems = [work_items.SubitemSpec(name=f'Step {index}', assignees=['Robin']) for index in range(10)]
    result = invoke(fake, 'create_work_item_with_subitems', workspace_slug='demo', project_id=P,
                    fields=fields, subitems=subitems)
    assert len(reads) == 3 and len(writes) == 1  # Three catalogs and one atomic creation.
    assert all(row['state'] == state and row['labels'] == [label] and row['assignees'] == [member] for row in writes)
    assert len(result['created_work_item_ids']) == 1 and fields['state'] == 'Design'
    assert len(writes[0]['steps']) == 10 and all(row['assignee_id'] == member for row in writes[0]['steps'])


@pytest.mark.parametrize('kind,rows', [
    ('state', [{'id': str(uuid4()), 'name': 'Design'}, {'id': str(uuid4()), 'name': 'design'}]),
    ('person', [{'role': 5, 'id': str(uuid4()), 'display_name': 'Robin'}]),
    ('label', []),
])
def test_missing_ambiguous_or_ineligible_names_fail_before_any_post(fake, monkeypatch, kind, rows):
    work_items.register(fake.registry, fake.bridge)
    requests = []
    def respond(request):
        requests.append(request)
        assert request.method == 'GET'
        return httpx.Response(200, json=rows)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    references = {'state': {'state': 'Design'}, 'person': {'assignees': ['Robin']}, 'label': {'labels': ['Missing']}}
    with pytest.raises(ToolError, match='Ambiguous|not found'):
        invoke(fake, 'create_work_item', workspace_slug='demo', project_id=P, fields={'name': 'Creative', **references[kind]})
    assert len(requests) == 1


def test_project_flags_and_two_people_share_one_workspace_lookup(fake, monkeypatch):
    projects.register(fake.registry, fake.bridge)
    member = str(uuid4())
    calls, edited = [], {'id': P, 'name': 'Project'}
    def respond(request):
        calls.append(request)
        if request.url.path == '/api/v1/workspaces/demo/members/resolve/':
            return httpx.Response(200, json=[{'id': member, 'display_name': 'Robin', 'email': 'robin@synthetic.test'}])
        if request.method == 'PATCH':
            edited.update(json.loads(request.content))
        return httpx.Response(200, json=edited)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'update_project', workspace_slug='demo', project_id=P,
        fields={'intake_view': True, 'page_view': False, 'issue_views_view': True,
                'project_lead': 'Robin', 'default_assignee': 'robin@synthetic.test'})
    assert len(calls) == 4  # One roster + before/PATCH/after; no lookup for every field.
    assert result['result']['project_lead'] == result['result']['default_assignee'] == member
    assert result['result']['intake_view'] is True and result['result']['page_view'] is False


def test_label_target_and_parent_names_share_the_catalog(fake, monkeypatch):
    structure.register(fake.registry, fake.bridge)
    target, parent = [str(uuid4()) for _ in range(2)]
    calls, edited = [], {'id': target, 'name': 'Meta', 'parent': None}
    def respond(request):
        calls.append(request)
        if request.url.path == ROOT + 'labels/':
            return httpx.Response(200, json=[{'id': target, 'name': 'Meta'}, {'id': parent, 'name': 'Creative'}])
        if request.method == 'PATCH':
            edited.update(json.loads(request.content))
        return httpx.Response(200, json=edited)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'update_label', workspace_slug='demo', project_id=P, label_id='Meta', fields={'parent': 'Creative'})
    assert len(calls) == 4 and result['result']['parent'] == parent


def test_uuid_and_me_paths_add_no_catalog_reads(fake):
    work_items.register(fake.registry, fake.bridge)
    fields = {'name': 'Creative', 'state': str(uuid4()), 'labels': [str(uuid4())], 'assignees': ['me']}
    result = invoke(fake, 'create_work_item', workspace_slug='demo', project_id=P, fields=fields)
    assert result['result']['assignees'] == [fake.call.user_id]
    assert len(fake.requests) == 2 and fake.requests[0].method == 'POST'
    assert fields['assignees'] == ['me']


def test_intake_nested_fields_resolve_state_and_person_without_extra_item_reads(fake, monkeypatch):
    state, member = [str(uuid4()) for _ in range(2)]
    calls = []
    def respond(request):
        calls.append(request)
        if request.method == 'GET':
            return httpx.Response(200, json=[{'id': state, 'name': 'Design'}] if request.url.path.endswith('/states/') else
                [{'role': 15, 'id': member, 'first_name': 'Robin', 'last_name': 'Synthetic'}])
        return httpx.Response(200, json={'id': str(uuid4()), **json.loads(request.content)})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'update_intake_item', workspace_slug='demo', project_id=P, work_item_id=str(uuid4()),
                    fields={'issue': {'state': 'Design', 'assignees': ['Robin Synthetic']}})
    assert len(calls) == 3
    assert json.loads(calls[-1].content)['issue'] == {'state': state, 'assignees': [member]}


def test_names_are_refreshed_on_the_next_call_without_a_second_lookup_on_miss(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    reads, state = [], str(uuid4())
    def respond(request):
        assert request.method == 'GET'
        reads.append(request)
        return httpx.Response(200, json=[{'id': state, 'name': 'Design'}] if len(reads) == 2 else [])
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(ToolError, match='not found'):
        invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, state_ids=['Design'])
    result = invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, state_ids=['Design'])
    assert len(reads) == 3 and reads[-1].url.params['state'] == state


@pytest.mark.parametrize('mode', ['paged', 'repeated_cursor', 'over_limit'])
def test_catalog_pagination_is_bounded_and_does_not_drop_later_page_names(fake, monkeypatch, mode):
    work_items.register(fake.registry, fake.bridge)
    state, requests = str(uuid4()), []
    def respond(request):
        requests.append(request)
        assert request.method == 'GET'
        if request.url.path.endswith('/filter/'):
            assert request.url.params['state'] == state
            return httpx.Response(200, json={'results': [], 'next_page_results': False})
        if mode == 'over_limit':
            return httpx.Response(200, json=[{'id': str(uuid4()), 'name': 'Other'} for _ in range(501)])
        if 'cursor' not in request.url.params or mode == 'repeated_cursor':
            return httpx.Response(200, json={'results': [], 'next_page_results': True, 'next_cursor': '50:1:0'})
        return httpx.Response(200, json={'results': [{'id': state, 'name': 'Design'}], 'next_page_results': False})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    if mode == 'paged':
        invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, state_ids=['Design', 'Design'])
        assert len(requests) == 3
    else:
        with pytest.raises(ToolError, match='pagination is incomplete|exceeds 500'):
            invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, state_ids=['Design'])
        assert len(requests) <= 2


def test_public_name_schemas_keep_bounds_enums_examples_and_structured_output(fake, client):
    from sqlmodel import Session
    from plane_mcp import tokens
    from plane_mcp.db import _engine
    with Session(_engine) as session:
        pair = tokens.issue_tokens(session, user_id='person-a', connection_id='connection', client_id='client',
            resource='http://localhost:8000/mcp', scope=tokens.SCOPE, auth_version=0)
        session.commit()
    response = client.post('/mcp', headers={'Authorization': 'Bearer ' + pair.access_token,
        'MCP-Protocol-Version': '2025-11-25', 'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json'},
        json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    catalog = {row['name']: row for row in response.json()['result']['tools']}
    for name in ('create_work_item', 'update_work_item', 'create_work_item_with_subitems', 'filter_work_items',
                 'update_project', 'add_project_member', 'update_state', 'create_label', 'update_label',
                 'update_intake_item', 'list_relations', 'add_relation', 'remove_relation'):
        assert 'Example:' in catalog[name]['description'] and catalog[name]['outputSchema']['type'] == 'object'
    priority = catalog['create_work_item']['inputSchema']['properties']['fields']['properties']['priority']['enum']
    assert set(priority) == {'urgent', 'high', 'medium', 'low', 'none'}
    assert catalog['update_project']['inputSchema']['properties']['fields']['properties']['network']['enum'] == [0, 2]
    assert len(catalog['remove_relation']['inputSchema']['properties']['relation_type']['enum']) == 8
    assert catalog['remove_relation']['annotations']['destructiveHint'] is True
