"""D4's confirmation contract and lossless step-order undo."""
import asyncio
import copy
import json
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import actions, plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy
from plane_mcp.tools import steps, work_items, cycles_modules, analysis
from test_m2_tools import fake, invoke, action_rows, P, I, E, ITEM, ROOT


CASES = ['delete_work_item_step', 'remove_relation', 'remove_cycle_items', 'remove_module_items', 'unlink_analysis_ad']


def setup_tool(fake, name, missing=False):
    for module in (steps, work_items, cycles_modules, analysis):
        module.register(fake.registry, fake.bridge)
    args = dict(workspace_slug='demo', project_id=P)
    if name == 'delete_work_item_step':
        args.update(work_item_id=I, step_id=E)
        path = ITEM + f'steps/{E}/'
        fake.records[path] = {'id': E, 'title': 'Meta', 'state': 'pending'}
    elif name == 'remove_relation':
        args.update(work_item_id=I, related_work_item_id=E, relation_type='blocking')
        path = ITEM + 'relations/manage/'
        fake.collections[path] = {'blocking': [] if missing else [{'issue_id': E, 'project_id': P}]}
    elif name in ('remove_cycle_items', 'remove_module_items'):
        kind = 'cycle' if name == 'remove_cycle_items' else 'module'
        args.update({kind + '_id': I, 'work_item_ids': [E, P]})
        path = ROOT + f'{kind}s/{I}/{kind}-issues/'
        fake.collections[path] = [] if missing else [{'id': I, 'issue': E}]
    else:
        args.update(ad_id=E, expected_revision=2, request_id=I)
        path = ROOT + f'analysis/user/ads/{E}/link/'
        fake.records[path] = {'work_item': None if missing else {'id': I}, 'link_revision': 2, 'link_state': 'unlinked' if missing else 'linked'}
    return args, path


@pytest.mark.parametrize('name', CASES)
def test_d4_preview_then_exactly_one_confirmed_write(fake, name):
    args, path = setup_tool(fake, name)
    original = copy.deepcopy(fake.records.get(path))
    preview = invoke(fake, name, **args)
    assert preview['status'] == 'preview' and not fake.mutations and not action_rows()
    assert fake.registry.metadata[name]['annotations'].destructive_hint
    result = invoke(fake, name, **args, confirm_token=preview['confirm_token'])
    assert len(fake.mutations) == 1 and not result['undoable']
    assert action_rows()[0].status == 'applied'
    if 'items' in name:
        assert result['removed_ids'] == [E] and result['not_member_ids'] == [P]
    if original:
        fake.records[path] = original
    with pytest.raises(ToolError, match='already used'):
        invoke(fake, name, **args, confirm_token=preview['confirm_token'])
    assert len(fake.mutations) == 1


@pytest.mark.parametrize('name', CASES)
@pytest.mark.parametrize('phase', ['preview', 'confirmation'])
def test_d4_requires_allow_delete_even_when_content_survives(fake, name, phase):
    args, _ = setup_tool(fake, name)
    token = invoke(fake, name, **args)['confirm_token'] if phase == 'confirmation' else None
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, fake.call.user_id)
        policy.allow_delete = False
        session.add(policy); session.commit()
    with pytest.raises(ToolError):
        invoke(fake, name, **args, confirm_token=token)
    assert not fake.mutations and not action_rows()


@pytest.mark.parametrize('name', CASES)
def test_d4_changed_state_invalidates_preview_without_consuming_action(fake, name):
    args, path = setup_tool(fake, name)
    preview = invoke(fake, name, **args)
    if path in fake.records:
        fake.records[path]['updated_at'] = 'later'
    else:
        fake.collections[path] = {'blocking': []} if name == 'remove_relation' else []
    with pytest.raises(ToolError, match='state changed'):
        invoke(fake, name, **args, confirm_token=preview['confirm_token'])
    assert not fake.mutations and not action_rows()


@pytest.mark.parametrize('name', CASES[1:])
def test_d4_missing_links_are_confirmed_noops_and_reported(fake, name):
    args, _ = setup_tool(fake, name, missing=True)
    preview = invoke(fake, name, **args)
    assert not fake.mutations
    result = invoke(fake, name, **args, confirm_token=preview['confirm_token'])
    assert not result['undoable']
    if 'items' in name:
        assert not fake.mutations and result['removed_ids'] == [] and result['not_member_ids'] == [E, P]
    elif name == 'remove_relation':
        assert preview['preview']['target']['exists'] is False


def test_step_reorder_undo_preserves_sequence_and_sends_atomic_expected_order(fake):
    steps.register(fake.registry, fake.bridge)
    path = ITEM + 'steps/reorder/'
    fake.records[path] = {'item_ids': [I, E]}
    args = dict(workspace_slug='demo', project_id=P, work_item_id=I, step_ids=[E, I])
    result = invoke(fake, 'reorder_work_item_steps', **args)
    assert result['undoable'] and result['result']['item_ids'] == [E, I]
    asyncio.run(actions.undo(fake.bridge, result['action_id']))
    assert fake.mutations[-1] == ('PATCH', path, {'item_ids': [I, E], 'expected_order': [E, I]})


@pytest.mark.parametrize('later', ['order', 'membership'])
def test_step_reorder_undo_refuses_later_order_or_membership_edits(fake, later):
    steps.register(fake.registry, fake.bridge)
    path = ITEM + 'steps/reorder/'
    fake.records[path] = {'item_ids': [I, E]}
    result = invoke(fake, 'reorder_work_item_steps', workspace_slug='demo', project_id=P, work_item_id=I, step_ids=[E, I])
    fake.records[path]['item_ids'] = [I, E] if later == 'order' else [E, I, str(uuid4())]
    with pytest.raises(ToolError, match='Conflict'):
        asyncio.run(actions.undo(fake.bridge, result['action_id']))
    assert len(fake.mutations) == 1


def test_template_returns_native_noop_without_hiding_description_warning(fake, monkeypatch):
    steps.register(fake.registry, fake.bridge)
    def respond(request):
        assert request.method == 'POST' and request.url.path == ITEM + 'steps/apply-template/'
        assert json.loads(request.content) == {'piece_type': 'vo'}
        return httpx.Response(200, json={'applied': False, 'steps': [{'id': E, 'title': 'Existing'}], 'note': 'Existing Pasos were preserved'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'apply_work_item_step_template', workspace_slug='demo', project_id=P, work_item_id=I, piece_type='vo')
    assert result['result']['applied'] is False and result['result']['steps'][0]['id'] == E
    assert not result['undoable'] and 'description' in fake.registry.functions['apply_work_item_step_template'].__doc__


@pytest.mark.parametrize('name', ['remove_cycle_items', 'remove_module_items'])
def test_membership_preview_follows_native_pages_and_rejects_incomplete_pagination(fake, monkeypatch, name):
    args, path = setup_tool(fake, name)
    def respond(request):
        if request.method == 'GET':
            if request.url.params.get('cursor') == 'second':
                return httpx.Response(200, json={'results': [{'issue': E}], 'next_page_results': False})
            return httpx.Response(200, json={'results': [{'issue': str(uuid4())}],
                'next_page_results': True, 'next_cursor': 'second'})
        return httpx.Response(204)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    preview = invoke(fake, name, **args)
    assert preview['preview']['target']['removed_ids'] == [E]
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(200, json={'results': [], 'next_page_results': True})))
    with pytest.raises(ToolError, match='pagination incomplete'):
        invoke(fake, name, **args)
    assert not action_rows()


def test_analysis_confirmation_keeps_the_native_revision_and_association_fields(fake, monkeypatch):
    args, path = setup_tool(fake, 'unlink_analysis_ad')
    before = {'current_revision': 2, 'work_item': {'id': I, 'name': 'Piece'}, 'link_state': 'linked'}
    after = {'current_revision': 3, 'work_item': None, 'link_state': 'unlinked'}
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(200, json=before if request.method == 'GET' else after)))
    preview = invoke(fake, 'unlink_analysis_ad', **args)
    assert preview['preview']['target'] == before
    result = invoke(fake, 'unlink_analysis_ad', **args, confirm_token=preview['confirm_token'])
    assert result['result'] == after and result['previous']['work_item']['id'] == I
