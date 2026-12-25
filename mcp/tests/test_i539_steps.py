"""Pasos are lightweight checklist rows across every public MCP workflow."""
import json
from uuid import uuid4

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import plane
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, action_rows, P, I, E, ROOT, ITEM


def test_create_with_subitems_creates_one_piece_with_explicit_steps(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    created, step_id = str(uuid4()), str(uuid4())
    writes = []

    def respond(request):
        assert request.method == 'POST'
        writes.append((request.url.path, json.loads(request.content)))
        return httpx.Response(201, json={'id': created, 'name': 'Autumn campaign',
            'steps': [{'id': step_id, 'title': 'WhatsApp', 'state': 'pending', 'assignee_id': None}]})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'create_work_item_with_subitems', workspace_slug='demo', project_id=P,
                    fields={'name': 'Autumn campaign'}, subitems=['WhatsApp'])
    assert writes == [(ROOT + 'work-items/with-steps/', {'name': 'Autumn campaign', 'steps': [{'title': 'WhatsApp'}]})]
    assert result['created_work_item_ids'] == [created]
    assert result['created_step_ids'] == [step_id]
    assert action_rows()[0].status == 'applied'


def test_step_tools_read_create_mark_and_assign_the_same_scoped_step(fake):
    from plane_mcp.tools import steps
    steps.register(fake.registry, fake.bridge)
    fake.collections[ITEM + 'steps/'] = [{'id': E, 'title': 'Meta', 'state': 'na',
        'assignee_id': I, 'closed_by_id': I, 'closed_at': '2026-10-15T10:00:00Z', 'sort_order': 0}]
    args = {'workspace_slug': 'demo', 'project_id': P, 'work_item_id': I}
    result = invoke(fake, 'list_work_item_steps', **args)
    assert result['results'] == fake.collections[ITEM + 'steps/']
    created = invoke(fake, 'create_work_item_step', **args, title='WhatsApp', assignee=E)
    assert created['result']['title'] == 'WhatsApp' and created['result']['assignee_id'] == E
    marked = invoke(fake, 'set_work_item_step_state', **args, step_id=E, state='done')
    assert marked['result']['state'] == 'done'
    assigned = invoke(fake, 'assign_work_item_step', **args, step_id=E, assignee=I)
    assert assigned['result']['assignee_id'] == I
    cleared = invoke(fake, 'assign_work_item_step', **args, step_id=E, assignee=None)
    assert cleared['result']['assignee_id'] is None
    assert all(request.url.path.startswith(ITEM + 'steps/') for request in fake.requests)
    assert all(row.area == 'work' and row.undo_kind is None for row in action_rows())


def test_duplicate_resets_steps_without_creating_descendant_work_items(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    created = str(uuid4())
    source_steps = [{'title': 'Meta', 'state': 'done', 'assignee_id': I, 'closed_by_id': I},
                    {'title': 'WhatsApp', 'state': 'na', 'assignee_id': E, 'closed_by_id': I}]
    writes = []

    def respond(request):
        if request.method == 'GET':
            assert request.url.path == ITEM + 'copy-source/'
            assert request.url.params['subitems'] == 'false'
            assert request.url.params['steps'] == 'true'
            return httpx.Response(200, json={'nodes': [{'work_item': {'id': I, 'name': 'Autumn campaign'},
                'parent_key': None, 'steps': source_steps, 'piece_type': 'vn',
                'links': [], 'attachments': [], 'memberships': {}}], 'target_member_ids': [I]})
        writes.append(json.loads(request.content))
        return httpx.Response(201, json={'id': created, 'name': 'Copy', 'steps': []})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I)
    assert len(writes) == 1 and 'parent' not in writes[0]
    assert writes[0]['steps'] == [{'title': 'Meta', 'assignee_id': I}, {'title': 'WhatsApp', 'assignee_id': None}]
    assert writes[0]['piece_type'] == 'vn'
    assert writes[0]['order_type'] == 'clone'
    assert result['created_work_item_ids'] == [created]
    assert E in result['warnings'][0]
    assert [row['state'] for row in source_steps] == ['done', 'na']


def test_duplicate_legacy_piece_with_one_child_copies_only_its_two_steps_and_warns(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    child, created = str(uuid4()), str(uuid4())
    writes = []

    def respond(request):
        if request.method == 'GET':
            return httpx.Response(200, json={'nodes': [
                {'work_item': {'id': I, 'name': 'Legacy piece'}, 'parent_key': None,
                 'steps': [{'title': 'Meta', 'state': 'done'}, {'title': 'Web', 'state': 'na'}],
                 'links': [], 'attachments': [], 'memberships': {}},
                {'work_item': {'id': child, 'name': 'Old child'}, 'parent_key': I,
                 'steps': [], 'links': [], 'attachments': [], 'memberships': {}}],
                'target_member_ids': []})
        writes.append(json.loads(request.content))
        return httpx.Response(201, json={'id': created, 'name': 'Copy'})

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'duplicate_work_item', workspace_slug='demo', project_id=P, work_item_id=I)
    assert len(writes) == 1 and 'parent' not in writes[0]
    assert writes[0]['steps'] == [{'title': 'Meta', 'assignee_id': None}, {'title': 'Web', 'assignee_id': None}]
    assert result['created_work_item_ids'] == [created]
    assert '1 child work items were not copied; Pasos replace subitems' in result['warnings']


@pytest.mark.parametrize('tool,extra', [
    ('create_work_item_step', {'title': 'Meta', 'assignee': 'Luis'}),
    ('set_work_item_step_state', {'step_id': E, 'state': 'done'}),
    ('assign_work_item_step', {'step_id': E, 'assignee': 'Luis'}),
])
def test_step_writes_respect_read_only_consent_before_lookup_or_action(fake, tool, extra):
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentPolicy
    from plane_mcp.tools import steps
    steps.register(fake.registry, fake.bridge)
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, fake.call.user_id)
        policy.levels = json.dumps({'work': 'read'})
        session.add(policy); session.commit()
    with pytest.raises(ToolError, match='only allows agents to read'):
        invoke(fake, tool, workspace_slug='demo', project_id=P, work_item_id=I, **extra)
    assert fake.requests == [] and action_rows() == []
