"""I8 follows tool handoffs with synthetic identity, HTTP, consent and durable undo."""
import asyncio
import copy
import json

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import actions, plane
from plane_mcp.tools import context, projects, steps, work_items
from test_m2_tools import fake, invoke, action_rows, P, I, E, ROOT, ITEM
from test_oauth import _call, _register, _rpc, _tokens
from test_offers import offer_plane, access, PDF, call

ARGS = {'workspace_slug': 'demo', 'project_id': P, 'work_item_id': I}


def step(fake):
    steps.register(fake.registry, fake.bridge)
    row = {'id': E, 'title': 'Meta', 'state': 'done', 'assignee_id': I,
           'is_completed': True, 'closed_by_id': I, 'closed_at': '2026-10-16T10:00:00Z', 'sort_order': 0}
    fake.records[ITEM + f'steps/{E}/'] = row
    return row


def test_identity_project_context_identifier_steps_and_rename_undo_handoff(fake):
    for module in (context, projects, work_items):
        module.register(fake.registry, fake.bridge)
    original = copy.deepcopy(step(fake))
    fake.records['/api/v1/users/me/context/'] = {'id': I, 'workspaces': [{'id': E, 'name': 'Demo', 'slug': 'demo'}]}
    fake.collections['/api/v1/workspaces/demo/projects/'] = [{'id': P, 'name': 'Norte', 'identifier': 'NORTE'}]
    fake.collections[ROOT + 'states/'] = [{'id': E, 'name': 'En curso', 'group': 'started'}]
    piece = {'id': I, 'name': 'Oferta sintética', 'project_id': P, 'state': E, 'sequence_id': 12}
    fake.records['/api/v1/workspaces/demo/work-items/NORTE-12/'] = piece
    fake.collections[ROOT + 'work-items/'] = [piece]
    fake.collections[ITEM + 'activities/'] = []
    fake.collections[ITEM + 'comments/'] = []
    fake.collections[ITEM + 'steps/'] = [original]
    profile = invoke(fake, 'whoami')
    slug = profile['workspaces'][0]['slug']
    project = invoke(fake, 'list_projects', workspace_slug=slug)['results'][0]
    active = invoke(fake, 'whats_happening', workspace_slug=slug, project_id=project['id'])
    found = invoke(fake, 'search_work_items', workspace_slug=slug, query='NORTE-12')['results'][0]
    assert active['results'][0]['id'] == found['id'] == I
    target = dict(workspace_slug=slug, project_id=found['project_id'], work_item_id=found['id'])
    listed = invoke(fake, 'list_work_item_steps', **target)['results'][0]
    renamed = invoke(fake, 'rename_work_item_step', **target, step_id=listed['id'], title='Revisar legal')
    assert renamed['result']['title'] == 'Revisar legal' and renamed['undoable']
    assert action_rows()[0].tool == 'rename_work_item_step'
    assert asyncio.run(actions.undo(fake.bridge, renamed['action_id']))['status'] == 'undone'
    assert fake.records[ITEM + f'steps/{E}/'] == original
    assert [mutation[2] for mutation in fake.mutations] == [{'title': 'Revisar legal'}, {'title': 'Meta'}]
    marked = invoke(fake, 'set_work_item_step_state', **target, step_id=listed['id'], state='pending')
    assert not marked['undoable']
    with pytest.raises(ToolError, match='list_my_changes'):
        invoke(fake, 'undo_change', action_id=marked['action_id'])
    assert invoke(fake, 'list_my_changes')['changes'][0]['undoable'] is False
    fake.records[ITEM] = copy.deepcopy(piece)
    related_path = ROOT + f'work-items/{E}/'
    fake.records[related_path] = {'id': E, 'name': 'Pieza relacionada'}
    fake.collections[ITEM + 'relations/manage/'] = {'blocking': [{'issue_id': E, 'project_id': P}]}
    unlink_args = {**target, 'related_work_item_id': E, 'relation_type': 'blocking'}
    before = len(fake.mutations)
    preview = invoke(fake, 'remove_relation', **unlink_args)
    assert preview['status'] == 'preview' and len(fake.mutations) == before
    removed = invoke(fake, 'remove_relation', **unlink_args, confirm_token=preview['confirm_token'])
    assert removed['undoable'] is False and len(fake.mutations) == before + 1
    assert fake.records[ITEM] == piece and fake.records[related_path]['id'] == E


@pytest.mark.parametrize('later', ['title', 'state_and_assignee'])
def test_rename_undo_protects_later_titles_and_preserves_unrelated_step_changes(fake, later):
    row = step(fake)
    changed = invoke(fake, 'rename_work_item_step', **ARGS, step_id=E, title='Nuevo título')
    if later == 'title':
        row['title'] = 'Título de otra persona'
        with pytest.raises(ToolError, match='409'):
            asyncio.run(actions.undo(fake.bridge, changed['action_id']))
        assert len(fake.mutations) == 1 and row['title'] == 'Título de otra persona'
        assert action_rows()[0].status == 'applied'
    else:
        row.update(state='na', assignee_id=None, closed_by_id=E, closed_at='2026-10-16T11:00:00Z')
        before_undo = copy.deepcopy(row)
        asyncio.run(actions.undo(fake.bridge, changed['action_id']))
        assert row == {**before_undo, 'title': 'Meta'}
        assert fake.mutations[-1][2] == {'title': 'Meta'}


@pytest.mark.parametrize('phase', ['rename', 'undo'])
def test_native_guest_can_read_but_cannot_rename_or_undo_after_losing_edit_role(fake, monkeypatch, phase):
    row = step(fake)
    original = plane.transport.handler
    allowed = phase == 'undo'
    def respond(request):
        if request.method == 'PATCH' and not allowed:
            return httpx.Response(403, json={'detail': 'native guest may only read', 'private': 'never disclose'})
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    if phase == 'rename':
        with pytest.raises(ToolError, match='denied this action.*403'):
            invoke(fake, 'rename_work_item_step', **ARGS, step_id=E, title='No permitido')
        assert row['title'] == 'Meta'
        assert action_rows()[0].status == 'failed' and action_rows()[0].undo_data is None
    else:
        changed = invoke(fake, 'rename_work_item_step', **ARGS, step_id=E, title='Nuevo')
        allowed = False
        with pytest.raises(ToolError, match='denied this action.*403'):
            asyncio.run(actions.undo(fake.bridge, changed['action_id']))
        assert row['title'] == 'Nuevo' and action_rows()[0].status == 'applied'
    assert asyncio.run(fake.bridge.api(ITEM + f'steps/{E}/', area='work'))['id'] == E


def test_confirming_an_offer_doubt_keeps_amount_and_source_and_can_be_undone(client, access, offer_plane):
    original_data = copy.deepcopy(offer_plane['sheet']['data'])
    offer_plane['sheet']['provenance']['monthly_payment'] = {
        **PDF, 'status': 'doubt', 'quote': 'Cuota: 242,21', 'by': 'old-actor', 'at': '2026-10-15T10:00:00Z'}
    sheet = call(client, access, 'get_offer_sheet')
    source = {key: value for key, value in sheet['doubt_fields'][0]['provenance'].items() if key not in ('by', 'at')}
    confirmed = call(client, access, 'update_offer_sheet', fields={},
        provenance={'monthly_payment': {**source, 'status': 'confirmed'}}, expected_revision=sheet['revision'])
    assert confirmed['undoable'] and offer_plane['sheet']['data'] == original_data
    assert offer_plane['sheet']['provenance']['monthly_payment']['attachment_id'] == PDF['attachment_id']
    assert not call(client, access, 'get_offer_sheet')['doubt_fields']
    _call(client, access, 'undo_change', {'action_id': confirmed['action_id']})
    assert offer_plane['sheet']['data'] == original_data
    assert offer_plane['sheet']['provenance']['monthly_payment']['status'] == 'doubt'


def test_tool_catalog_explains_conditional_undo_confirmation_and_rename_bounds(client):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = {tool['name']: tool for tool in _rpc(client, token, 'tools/list').json()['result']['tools']}
    rename = catalog['rename_work_item_step']
    assert rename['annotations']['idempotentHint'] and not rename['annotations']['destructiveHint']
    assert rename['inputSchema']['properties']['title']['maxLength'] == 255
    assert 'Paso' in rename['description'] and 'undoable=true' in rename['description']
    assert 'undoable=true' in catalog['undo_change']['description']
    assert 'fields={}' in catalog['update_offer_sheet']['description']
    assert 'get_offer_sheet' in catalog['update_offer_sheet']['description']


def test_rename_read_only_consent_is_checked_before_native_io_or_action(fake):
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentPolicy
    step(fake)
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, fake.call.user_id)
        policy.levels = json.dumps({'work': 'read'})
        session.add(policy); session.commit()
    with pytest.raises(ToolError, match='only allows agents to read'):
        invoke(fake, 'rename_work_item_step', **ARGS, step_id=E, title='No permitido')
    assert fake.requests == [] and action_rows() == []
