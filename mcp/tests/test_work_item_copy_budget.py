"""Composite writes must fit the consenting person's native token budget."""
import asyncio
import json
from uuid import uuid4

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, action_rows, P, I, E, ROOT, ITEM


@pytest.fixture(autouse=True)
def _limite_de_60(monkeypatch):
    # These tests measure the quota of each workflow with the earlier limit; the default is now 6000.
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'limite_plane_min', 60)   # get_settings() is cached: the environment is not enough


def test_template_rejects_insufficient_budget_before_creating_any_work_item(fake, monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_010)
    work_items.register(fake.registry, fake.bridge)
    fake.collections[ROOT + 'work-items/'] = []

    async def previous_calls():
        for _ in range(60):
            await fake.bridge.api(ROOT + 'work-items/', area='work')
    asyncio.run(previous_calls())

    with pytest.raises(ToolError, match='needs 1 requests'):
        invoke(fake, 'create_work_item_with_subitems', workspace_slug='demo', project_id=P,
               fields={'name': 'Parent'}, subitems=[f'Child {index}' for index in range(50)])
    assert fake.mutations == [] and action_rows() == []


@pytest.mark.parametrize('previous', [0, 30])
def test_all_options_for_ten_subitems_fit_or_fail_before_the_first_post(fake, monkeypatch, previous):
    monkeypatch.setattr('time.time', lambda: 1_800_000_010)
    work_items.register(fake.registry, fake.bridge)
    cycle, module, label, state = [str(uuid4()) for _ in range(4)]
    target_cycle, target_module, target_label, target_state = [str(uuid4()) for _ in range(4)]
    target = ROOT.replace(P, E)
    nodes = [{'work_item': {'id': I, 'name': 'Creative', 'state': state,
        'labels': [label], 'assignees': []}, 'parent_key': None,
        'steps': [{'title': f'Step {index}', 'assignee_id': None} for index in range(10)],
        'links': [{'url': f'https://synthetic.test/brief/{index}', 'title': 'Brief'} for index in range(10)],
        'attachments': [{'id': str(uuid4()), 'is_uploaded': True} for _ in range(10)],
        'memberships': {'cycle_id': cycle, 'module_ids': [module]}}]
    catalogs = {
        ROOT + 'states/': [{'id': state, 'name': 'Design', 'group': 'started'}],
        target + 'states/': [{'id': target_state, 'name': 'Design', 'group': 'started'}],
        ROOT + 'labels/': [{'id': label, 'name': 'Meta'}],
        target + 'labels/': [{'id': target_label, 'name': 'Meta'}],
        ROOT + 'cycles/': [{'id': cycle, 'name': 'October'}],
        target + 'cycles/': [{'id': target_cycle, 'name': 'October'}],
        ROOT + 'modules/': [{'id': module, 'name': 'Creative'}],
        target + 'modules/': [{'id': target_module, 'name': 'Creative'}],
    }
    requests = []
    def respond(request):
        requests.append(request)
        if request.method == 'GET':
            if request.url.path == ITEM + 'copy-source/':
                assert request.url.params['subitems'] == 'false'
                assert request.url.params['steps'] == 'true'
                assert request.url.params['target_project_id'] == E
                return httpx.Response(200, json={'nodes': nodes, 'target_member_ids': []})
            return httpx.Response(200, json=catalogs.get(request.url.path, []))
        data = json.loads(request.content)
        if request.url.path.endswith('/copy/'):
            return httpx.Response(200, json={'id': str(uuid4()), 'is_uploaded': True})
        return httpx.Response(201, json={'id': str(uuid4()), **data})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    async def previous_calls():
        for _ in range(previous):
            await fake.bridge.api(ROOT + 'work-items/', area='work')
    asyncio.run(previous_calls())
    requests.clear()
    arguments = dict(workspace_slug='demo', project_id=P, work_item_id=I, target_project_id=E,
        copy_subitems=True, copy_links=True, copy_attachments=True, copy_cycle=True, copy_modules=True)
    if previous:
        with pytest.raises(ToolError, match='needs 23 requests.*retry in 50 seconds'):
            invoke(fake, 'duplicate_work_item', **arguments)
        assert all(request.method == 'GET' for request in requests) and action_rows() == []
    else:
        result = invoke(fake, 'duplicate_work_item', **arguments)
        assert len(result['created_work_item_ids']) == 1 and len(result['created_attachment_ids']) == 10
        assert len(requests) == 32 < 60
        assert len([request for request in requests if request.method == 'POST']) == 23
        membership_posts = [request for request in requests if request.url.path.endswith(('cycle-issues/', 'module-issues/'))]
        assert len(membership_posts) == 2
        assert all(len(json.loads(request.content)['issues']) == 1 for request in membership_posts)


@pytest.mark.parametrize('cross_project', [False, True])
def test_duplicate_preserves_eligible_assignees_and_same_project_estimate(fake, monkeypatch, cross_project):
    work_items.register(fake.registry, fake.bridge)
    member, excluded = [str(uuid4()) for _ in range(2)]
    source = {'id': I, 'name': 'Creative', 'assignees': [member, excluded], 'labels': [],
              'estimate_point': E, 'state': None}
    writes = []
    def respond(request):
        if request.method == 'GET' and request.url.path == ITEM + 'copy-source/':
            return httpx.Response(200, json={'nodes': [{'work_item': source, 'parent_key': None,
                'links': [], 'attachments': [], 'memberships': {}}], 'target_member_ids': [member]})
        if request.method == 'GET':
            return httpx.Response(200, json=[{'id': E, 'name': 'Design', 'group': 'started'}])
        payload = json.loads(request.content)
        writes.append(payload)
        return httpx.Response(201, json={'id': str(uuid4()), **payload})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I,
                    target_project_id=E if cross_project else P)
    assert writes[0]['assignees'] == [member]
    assert any(excluded in warning for warning in result['warnings'])
    if cross_project:
        assert 'estimate_point' not in writes[0]
    else:
        assert writes[0]['estimate_point'] == E
    assert source['assignees'] == [member, excluded] and source['estimate_point'] == E


def test_concurrent_workflows_sharing_a_native_token_cannot_spend_each_others_reservation(fake, monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_010)
    work_items.register(fake.registry, fake.bridge)
    writes = []
    async def respond(request):
        if request.method == 'GET':
            return httpx.Response(200, json=[])
        writes.append(json.loads(request.content))
        await asyncio.sleep(0)
        return httpx.Response(201, json={'id': str(uuid4()), **writes[-1]})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    async def simultaneous_calls():
        for _ in range(59):
            await fake.bridge.api(ROOT + 'work-items/', area='work')
        writes.clear()
        create = fake.registry.functions['create_work_item_with_subitems']
        return await asyncio.gather(*(create(workspace_slug='demo', project_id=P,
            fields={'name': name}, subitems=[f'Step {index}' for index in range(30)])
            for name in ('First', 'Second')), return_exceptions=True)
    outcomes = asyncio.run(simultaneous_calls())
    assert len([value for value in outcomes if isinstance(value, dict)]) == 1
    rejected, = [value for value in outcomes if isinstance(value, ToolError)]
    assert 'needs 1 requests' in str(rejected) and len(writes) == 1
    assert len(action_rows()) == 1 and action_rows()[0].status == 'applied'
