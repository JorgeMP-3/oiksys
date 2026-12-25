"""A new monthly campaign through OAuth/JSON-RPC; Plane HTTP is a backend-shaped double."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
CYCLE = '44444444-4444-4444-8444-444444444444'
TARGET = '55555555-5555-4555-8555-555555555555'
PATH = f'/api/v1/workspaces/demo/projects/{PROJECT}/cycles/{CYCLE}/month-campaign/'
ARGS = dict(workspace_slug='demo', project_id=PROJECT, cycle_id=CYCLE)
MODULE = '66666666-6666-4666-8666-666666666666'
MPATH = f'/api/v1/workspaces/demo/projects/{PROJECT}/modules/{MODULE}/month-campaign/'
PIECE = {'source_id': 'a1', 'source_identifier': 'DEMO-12', 'source_name': 'Campaña Lumen octubre 26',
         'name': 'Campaña Lumen noviembre 26', 'piece_type': 'vn', 'order_type': 'modify_price', 'steps': 7,
         'omitted_step_assignees': 0, 'offer_fields': 9, 'audiovisual': True}


@pytest.fixture
def campaign(client, simulated_plane, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original = plane.transport
    state = {'revision': 'rev-1', 'create': True, 'pieces': [PIECE], 'kept': []}
    calls = []

    def plan():
        return {'source': {'cycle_id': CYCLE, 'month': '2026-10'},
                'target': {'month': '2026-11', 'cycle_id': None if state['create'] else TARGET, 'name': '2026-11',
                           'create': state['create'], 'start_date': '2026-11-01T00:00:00+01:00',
                           'end_date': '2026-11-30T23:59:59.999999+01:00'},
                'pieces': state['pieces'], 'skipped': {'child': 1}, 'revision': state['revision']}

    def module_plan(month):
        month = month or '2026-10'
        return {**plan(), 'source': {'cycle_id': CYCLE, 'month': month, 'module_id': MODULE},
                'target': {**plan()['target'], 'module_id': MODULE}, 'revision': f"{state['revision']}:{month}",
                'months': [{'month': '2026-10', 'cycle_id': CYCLE, 'name': '2026-10', 'pieces': 1},
                           {'month': '2026-09', 'cycle_id': TARGET, 'name': '2026-09', 'pieces': 1}]}

    def respond(request):
        if request.url.path == MPATH and request.method == 'GET':
            calls.append(request)
            return httpx.Response(200, json=module_plan(request.url.params.get('month')))
        if request.url.path == MPATH and request.method == 'POST':
            calls.append(request)
            body = json.loads(request.content)
            current = module_plan(body.get('month'))
            if body.get('expected_revision') != current['revision']:
                return httpx.Response(409, json={'error': {'code': 'stale_preview'}})
            return httpx.Response(201, json={**current, 'created': [{'id': 'c1', 'identifier': 'DEMO-30', 'name': PIECE['name']}],
                **({'campaign_scope': state['campaign_scope']} if 'campaign_scope' in state else {}),
                'receipt': {'version': 'example-month-clone-v1', 'project_id': PROJECT, 'month': '2026-10',
                            'pieces': [{'id': 'c1', 'fingerprint': 'f'}]}})
        if request.url.path == MPATH + 'undo/' and request.method == 'POST':
            calls.append(request)
            return httpx.Response(200, json={'removed': [{'id': 'c1', 'identifier': 'DEMO-30', 'name': PIECE['name']}], 'kept': []})
        if request.url.path == PATH and request.method == 'GET':
            calls.append(request)
            return httpx.Response(200, json=plan())
        if request.url.path == PATH and request.method == 'POST':
            calls.append(request)
            body = json.loads(request.content)
            if state.get('race'):
                # Someone changes the cycle between the GET that revalidates the token and the POST's lock.
                state['revision'] = 'rev-2'
            if body != {'expected_revision': state['revision']}:
                return httpx.Response(409, json={'error': {'code': 'stale_preview'}})
            created = [{'id': 'c1', 'identifier': 'DEMO-30', 'name': piece['name']} for piece in state['pieces']]
            return httpx.Response(201 if created else 200, json={**plan(),
                **({'campaign_scope': state['campaign_scope']} if 'campaign_scope' in state else {}),
                'target': {**plan()['target'], 'cycle_id': TARGET, 'create': False}, 'created': created,
                'receipt': {'version': 'example-month-clone-v1', 'project_id': PROJECT, 'month': '2026-11',
                            'pieces': [{'id': 'c1', 'fingerprint': 'f'}] if created else []}})
        if request.url.path == PATH + 'undo/' and request.method == 'POST':
            calls.append(request)
            row = {'id': 'c1', 'identifier': 'DEMO-30', 'name': 'Campaña Lumen noviembre 26'}
            return httpx.Response(200, json={'removed': [] if state['kept'] else [row],
                                             'kept': [{**row, 'reason': reason} for reason in state['kept']]})
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, calls, state


def levels(**values):
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(values)
        session.add(connection)
        session.commit()


def posts(calls):
    return [call for call in calls if call.method == 'POST']


def test_preview_writes_nothing_then_the_token_applies_that_exact_revision(client, campaign):
    access, calls, _ = campaign
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    assert preview['status'] == 'preview' and preview['confirm_token']
    assert preview['preview']['pieces'] == [{k: PIECE[k] for k in ('source_identifier', 'name', 'piece_type', 'order_type',
        'steps', 'omitted_step_assignees', 'offer_fields', 'audiovisual')}]
    assert preview['preview']['target']['create'] is True and preview['preview']['undoable'] is True
    assert not posts(calls)
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()

    result = _call(client, access, 'clone_month_campaign', {**ARGS, 'confirm_token': preview['confirm_token']})
    assert result['undoable'] is True and result['result']['created'][0]['identifier'] == 'DEMO-30'
    post, = posts(calls)
    assert json.loads(post.content) == {'expected_revision': 'rev-1'}
    assert post.headers['X-Api-Key'].startswith('plane_api_')
    with Session(_engine) as session:
        row = session.get(AgentAction, result['action_id'])
        assert (row.tool, row.area, row.status, row.undo_kind, row.entity_id) == (
            'clone_month_campaign', 'work', 'applied', 'month_campaign', TARGET)
        assert json.loads(row.undo_data)['receipt']['pieces'] == [{'id': 'c1', 'fingerprint': 'f'}]

    reused = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign',
        'arguments': {**ARGS, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert reused['isError'] and len(posts(calls)) == 1


def test_a_change_after_the_preview_invalidates_the_token(client, campaign):
    access, calls, state = campaign
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    state['revision'] = 'rev-2'
    result = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign',
        'arguments': {**ARGS, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert result['isError'] and 'state changed' in json.dumps(result)
    assert not posts(calls)


def test_a_change_between_the_last_get_and_the_post_is_a_failed_action_without_undo(client, campaign):
    access, calls, state = campaign
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    state['race'] = True
    result = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign',
        'arguments': {**ARGS, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert result['isError'] and 'without confirm_token' in json.dumps(result)
    assert len(posts(calls)) == 1
    with Session(_engine) as session:
        row, = session.exec(select(AgentAction)).all()
        assert (row.status, row.undo_kind, row.undo_data) == ('failed', None, None)
        assert json.loads(row.error)['status'] == 409
    changes = _call(client, access, 'list_my_changes', {})
    assert [change['status'] for change in changes['changes']] == ['failed']


@pytest.mark.parametrize('kept,status', [([], 'undone'), (['changed'], 'partially_undone')])
def test_undo_sends_the_receipt_and_reports_kept_copies(client, campaign, kept, status):
    access, calls, state = campaign
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    applied = _call(client, access, 'clone_month_campaign', {**ARGS, 'confirm_token': preview['confirm_token']})
    state['kept'] = kept
    undone = _call(client, access, 'undo_change', {'action_id': applied['action_id']})
    assert undone['status'] == status and [row['reason'] for row in undone['kept']] == kept
    request = posts(calls)[-1]
    assert request.url.path == PATH + 'undo/'
    assert json.loads(request.content)['receipt']['version'] == 'example-month-clone-v1'
    with Session(_engine) as session:
        row = session.get(AgentAction, applied['action_id'])
        assert row.status == 'undone' and row.undone_at is not None and row.undo_data is None
    assert _call(client, access, 'undo_change', {'action_id': applied['action_id']})['status'] == 'already_undone'


def test_creating_the_month_cycle_needs_structure_write_consent(client, campaign):
    access, calls, state = campaign
    levels(work='write', structure='read')
    denied = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign', 'arguments': ARGS}).json()['result']
    assert denied['isError'] and 'confirm_token' not in json.dumps(denied)
    state['create'] = False
    assert _call(client, access, 'clone_month_campaign', ARGS)['status'] == 'preview'
    levels(work='read')
    denied = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign', 'arguments': ARGS}).json()['result']
    assert denied['isError'] and not posts(calls)


def test_nothing_new_to_copy_is_logged_without_undo(client, campaign):
    access, _, state = campaign
    state['pieces'] = []
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    assert preview['preview']['undoable'] is False
    result = _call(client, access, 'clone_month_campaign', {**ARGS, 'confirm_token': preview['confirm_token']})
    assert result['undoable'] is False and result['result']['created'] == []
    with Session(_engine) as session:
        row = session.get(AgentAction, result['action_id'])
        assert row.status == 'applied' and row.undo_kind is None


def test_from_a_module_the_chosen_month_is_bound_to_the_token_and_the_copies_undo_through_the_module(client, campaign):
    access, calls, _ = campaign
    args = dict(workspace_slug='demo', project_id=PROJECT, module_id=MODULE, month='2026-09')
    preview = _call(client, access, 'clone_month_campaign', args)
    assert preview['preview']['source_month'] == '2026-09'
    assert [row['month'] for row in preview['preview']['source_months']] == ['2026-10', '2026-09']
    assert calls[-1].url.params['month'] == '2026-09'
    applied = _call(client, access, 'clone_month_campaign', {**args, 'confirm_token': preview['confirm_token']})
    post, = posts(calls)
    assert post.url.path == MPATH and json.loads(post.content) == {'expected_revision': 'rev-1:2026-09', 'month': '2026-09'}
    with Session(_engine) as session:
        row = session.get(AgentAction, applied['action_id'])
        assert (row.status, row.undo_kind) == ('applied', 'month_campaign') and json.loads(row.undo_data)['path'] == MPATH
    assert _call(client, access, 'undo_change', {'action_id': applied['action_id']})['status'] == 'undone'
    assert posts(calls)[-1].url.path == MPATH + 'undo/'
    # Without month the newest one is shown, and the token stays bound to it.
    newest = _call(client, access, 'clone_month_campaign', {**args, 'month': None})
    assert newest['preview']['source_month'] == '2026-10'


@pytest.mark.parametrize('arguments', [dict(cycle_id=CYCLE, module_id=MODULE), dict(), dict(cycle_id=CYCLE, month='2026-09')])
def test_the_source_is_exactly_one_cycle_or_one_module(client, campaign, arguments):
    access, calls, _ = campaign
    result = _rpc(client, access, 'tools/call', {'name': 'clone_month_campaign',
        'arguments': {'workspace_slug': 'demo', 'project_id': PROJECT, **arguments}}).json()['result']
    assert result['isError'] and not calls


@pytest.mark.parametrize('module', [False, True])
def test_native_campaign_scope_is_passed_unchanged_without_changing_undo(client, campaign, module):
    access, calls, state = campaign
    scope = {'schema_version': 'month-campaign-scope.v1', 'project_id': PROJECT,
        'source_cycle_id': CYCLE, 'source_month': '2026-10', 'target_cycle_id': TARGET,
        'target_month': '2026-11', 'module_id': MODULE if module else None,
        'pieces': [{'work_item_id': 'c1', 'external_id': 'source:2026-11'}], 'signature': 'native-signature'}
    state['campaign_scope'] = scope
    args = {'workspace_slug': 'demo', 'project_id': PROJECT, **({'module_id': MODULE} if module else {'cycle_id': CYCLE})}
    preview = _call(client, access, 'clone_month_campaign', args)
    applied = _call(client, access, 'clone_month_campaign', {**args, 'confirm_token': preview['confirm_token']})
    assert applied['result']['campaign_scope'] == scope
    with Session(_engine) as session:
        action = session.get(AgentAction, applied['action_id'])
        assert set(json.loads(action.undo_data)) == {'path', 'receipt'}
    undone = _call(client, access, 'undo_change', {'action_id': applied['action_id']})
    assert undone['status'] == 'undone'


def test_scope_is_returned_even_when_a_repeated_clone_creates_nothing(client, campaign):
    access, _, state = campaign
    state.update(pieces=[], create=False, campaign_scope={'signature': 'native-whole-plan', 'pieces': [{'work_item_id': 'c1'}]})
    preview = _call(client, access, 'clone_month_campaign', ARGS)
    result = _call(client, access, 'clone_month_campaign', {**ARGS, 'confirm_token': preview['confirm_token']})
    assert result['result']['campaign_scope'] == state['campaign_scope']
    assert result['result']['created'] == [] and result['undoable'] is False
