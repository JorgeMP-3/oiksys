"""OAuth batch consent, frozen plans, partial CAS, replay and individual undo."""
import copy
import json
import asyncio
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import confirm, plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, MonthOfferClaim, UsedConfirmToken
from test_oauth import _tokens, _register, _call, _rpc
from test_offers import P, I, A, MANUAL, levels

ROOT = f'/api/v1/workspaces/demo/projects/{P}/'
SCOPE = dict(schema_version='month-campaign-scope.v1', project_id=P, source_cycle_id=P,
    source_month='2026-10', target_cycle_id=A, target_month='2026-11', module_id=None,
    pieces=[dict(work_item_id=identity, external_id=f'{identity}:2026-11') for identity in (I, A)], signature='native-signature')
BASE = dict(workspace_slug='demo', project_id=P, request_id='55555555-5555-4555-8555-555555555555',
    campaign_scope=SCOPE, work_item_ids=[I, A], fields={}, provenance={}, confirm_fields=['brand'])
TOOL = 'update_month_campaign_offers'


@pytest.fixture
def access(client):
    return _tokens(client, _register(client), 'person-a')['access_token']


@pytest.fixture
def native(monkeypatch, simulated_plane):
    original = plane.transport.handler
    sheet = dict(offer_type='vn', data={'brand': 'Aldora'}, provenance={'brand': {**MANUAL, 'status': 'doubt'}}, revision=1)
    state = dict(sheets={I: copy.deepcopy(sheet), A: copy.deepcopy(sheet)}, writes=[], previews=0, denied=set(), timeout=set())

    def respond(request):
        if not request.url.path.startswith(ROOT):
            return original(request)
        body = json.loads(request.content) if request.content else None
        if request.url.path == ROOT + 'month-campaign-offers/preview/':
            assert body['campaign_scope'] == SCOPE
            state['previews'] += 1
            rows = []
            for identity in body['work_item_ids']:
                if identity in state['denied']:
                    rows.append(dict(work_item_id=identity, status='denied', code='not_found_or_denied', hole=True))
                    continue
                before = copy.deepcopy(state['sheets'][identity])
                patch = dict(data=body['fields'], provenance={**body['provenance'], **{
                    key: {**MANUAL, 'status': 'confirmed'} for key in body['confirm_fields']}})
                after = copy.deepcopy(before)
                after['data'].update(patch['data'])
                after['provenance'].update(patch['provenance'])
                rows.append(dict(work_item_id=identity, status='ready', before=before, after=after,
                    expected_revision=before['revision'], state_hash='a' * 64, patch=patch,
                    calculations={'derived': {'native': True}}, after_legal={'legal': 'Legal nativo'}, doubts=[]))
            return httpx.Response(200, json=dict(schema_version='month-offer-batch.v1', campaign_scope=SCOPE, results=rows))
        if request.url.path == ROOT + 'month-campaign-offers/apply/':
            assert body['campaign_scope'] == SCOPE
            identity = body['work_item_id']
            state['writes'].append(identity)
            if identity in state['denied']:
                return httpx.Response(200, json=dict(work_item_id=identity, status='denied', code='not_found_or_denied'))
            sheet = state['sheets'][identity]
            if sheet['revision'] != body['expected_revision']:
                return httpx.Response(200, json=dict(work_item_id=identity, status='conflict', code='revision_or_source_conflict'))
            changed = any(sheet[key].get(field) != value for key, values in body['patch'].items() for field, value in values.items())
            for key, values in body['patch'].items():
                sheet[key].update(values)
            sheet['revision'] += int(changed)
            if identity in state['timeout']:
                raise httpx.ReadTimeout('lost response after commit', request=request)
            return httpx.Response(200, json=dict(work_item_id=identity, status='applied', changed=changed, offer_revision=sheet['revision']))
        if '/work-items/' in request.url.path and request.url.path.endswith('/offer/'):
            identity = request.url.path.split('/')[-3]
            sheet = state['sheets'][identity]
            if request.method == 'PATCH':
                assert body['campaign_scope'] == SCOPE
                assert body['expected_revision'] == sheet['revision']
                sheet['data'].update(body['data'])
                sheet['provenance'].update(body['provenance'])
                sheet['revision'] += 1
                state['writes'].append('undo:' + identity)
            return httpx.Response(200, json=sheet)
        raise AssertionError(request.url)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return state


def call(client, access, **overrides):
    return _call(client, access, TOOL, BASE | overrides)


def error(client, access, **overrides):
    value = _rpc(client, access, 'tools/call', {'name': TOOL, 'arguments': BASE | overrides}).json()['result']
    assert value.get('isError'), value
    return str(value)


def test_preview_lists_denied_native_values_and_only_claim_no_actions(client, access, native):
    native['denied'].add(A)
    levels(access, 'read')
    preview = call(client, access)
    rows = preview['preview']['results']
    assert [row['work_item_id'] for row in rows] == [I, A]
    assert rows[0]['after_legal'] == {'legal': 'Legal nativo'} and rows[0]['calculations']['derived']['native'] is True
    assert rows[1] == dict(work_item_id=A, status='denied', code='not_found_or_denied', hole=True)
    assert not native['writes']
    with Session(_engine) as session:
        assert len(session.exec(select(MonthOfferClaim)).all()) == 1
        assert not session.exec(select(AgentAction)).all()
        assert not session.exec(select(UsedConfirmToken)).all()
    assert 'work' in error(client, access, confirm_token=preview['confirm_token'])


@pytest.mark.parametrize('changes', [dict(work_item_ids=[I]), dict(fields={'brand': 'Fenora'}, provenance={'brand': MANUAL}, confirm_fields=[]),
    dict(request_id='66666666-6666-4666-8666-666666666666')])
def test_confirmation_binds_inputs_and_connection(client, access, native, changes):
    preview = call(client, access)
    detail = error(client, access, confirm_token=preview['confirm_token'], **changes)
    assert ('403' if 'request_id' in changes else '409') in detail
    for person in ('person-a', 'person-b'):
        other = _tokens(client, _register(client), person)['access_token']
        assert '403' in error(client, other, confirm_token=preview['confirm_token'])
    assert not native['writes']


def test_a_replay_after_a_partial_conflict_keeps_the_same_actions_and_new_payload_conflicts(client, access, native):
    preview = call(client, access)
    native['sheets'][I]['revision'] = 2
    value = call(client, access, confirm_token=preview['confirm_token'])
    assert [row['status'] for row in value['results']] == ['conflict', 'applied']
    assert value['counts'] == dict(applied=1, conflict=1, denied=0, error=0)
    assert call(client, access, confirm_token=preview['confirm_token']) == value
    assert native['writes'] == [I, A] and native['previews'] == 1
    assert '409' in error(client, access, confirm_token=preview['confirm_token'], work_item_ids=[I])
    with Session(_engine) as session:
        actions = session.exec(select(AgentAction)).all()
        assert len(actions) == 2 and {a.status for a in actions} == {'failed', 'applied'}


def test_lost_response_is_pending_replay_never_resends(client, access, native):
    native['timeout'].add(I)
    preview = call(client, access)
    value = call(client, access, confirm_token=preview['confirm_token'])
    assert value['results'][0]['code'] == 'outcome_unknown' and value['results'][1]['status'] == 'applied'
    assert native['sheets'][I]['revision'] == 2
    assert call(client, access, confirm_token=preview['confirm_token']) == value
    assert native['writes'] == [I, A]
    with Session(_engine) as session:
        assert session.get(AgentAction, value['results'][0]['action_id']).status == 'pending'


def test_undo_is_per_piece_and_refuses_later_revision(client, access, native):
    preview = call(client, access)
    value = call(client, access, confirm_token=preview['confirm_token'])
    first, second = value['results']
    assert _call(client, access, 'undo_change', {'action_id': first['action_id']})['status'] == 'undone'
    assert native['sheets'][I]['provenance']['brand']['status'] == 'doubt'
    assert native['sheets'][A]['revision'] == 2 and native['sheets'][A]['provenance']['brand']['status'] == 'confirmed'
    native['sheets'][A]['revision'] += 1
    value = _rpc(client, access, 'tools/call', {'name': 'undo_change', 'arguments': {'action_id': second['action_id']}}).json()['result']
    assert value.get('isError') and '409' in str(value)
    assert native['writes'] == [I, A, 'undo:' + I]


def test_token_expiry_and_renewal_invalidates_old_preview(client, access, native, monkeypatch):
    old = call(client, access)
    renewed = call(client, access)
    assert '409' in error(client, access, confirm_token=old['confirm_token'])
    valid = confirm.valid
    monkeypatch.setattr(confirm, 'valid', lambda *args, **kwargs: valid(*args, **kwargs, now=9_999_999_999))
    assert '409' in error(client, access, confirm_token=renewed['confirm_token'])
    assert not native['writes']


@pytest.mark.parametrize('ids', [[], [I, I], [str(uuid4()) for _ in range(51)]])
def test_ids_bounded_unique_before_native_call(client, access, native, ids):
    error(client, access, work_item_ids=ids)
    assert native['previews'] == 0 and not native['writes']


def test_overlapping_confirmations_claim_once_and_return_all_piece_actions(client, access, native, monkeypatch):
    preview = call(client, access)
    respond = plane.transport.handler
    entered, release = Event(), Event()

    async def blocked(request):
        if request.url.path.endswith('/apply/') and not entered.is_set():
            entered.set()
            assert await asyncio.to_thread(release.wait, 20)
        return respond(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(blocked))
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(call, client, access, confirm_token=preview['confirm_token'])
        assert entered.wait(20)
        try:
            replay = call(client, access, confirm_token=preview['confirm_token'])
            assert replay['status'] == 'processing' and len(replay['results']) == 2
            assert all(row['action_id'] for row in replay['results'])
        finally:
            release.set()
        value = first.result(timeout=30)
    assert [row['action_id'] for row in value['results']] == [row['action_id'] for row in replay['results']]
    assert native['writes'] == [I, A]


def test_fingerprint_tampering_refused_and_all_denied_replays_without_actions(client, access, native):
    preview = call(client, access)
    with Session(_engine) as session:
        claim = session.exec(select(MonthOfferClaim)).one()
        plan = json.loads(claim.plan)
        plan[0]['after_legal']['legal'] = 'Texto distinto'
        claim.plan = json.dumps(plan)
        session.add(claim)
        session.commit()
    assert '409' in error(client, access, confirm_token=preview['confirm_token'])
    native['denied'].update([I, A])
    preview = call(client, access)
    value = call(client, access, confirm_token=preview['confirm_token'])
    assert value['status'] == 'partial' and value['counts']['denied'] == 2
    assert all(row['hole'] for row in value['results'])
    assert call(client, access, confirm_token=preview['confirm_token']) == value
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()
    assert not native['writes']


def test_identical_patch_has_no_undo_or_revision_increment(client, access, native):
    for sheet in native['sheets'].values():
        sheet['provenance']['brand'] = MANUAL
    args = dict(provenance={'brand': MANUAL}, confirm_fields=[])
    preview = call(client, access, **args)
    value = call(client, access, **args, confirm_token=preview['confirm_token'])
    assert all(row['status'] == 'applied' and row['changed'] is False and not row['undoable'] for row in value['results'])
    assert all(sheet['revision'] == 1 for sheet in native['sheets'].values())
    with Session(_engine) as session:
        assert all(action.status == 'applied' and action.undo_data is None for action in session.exec(select(AgentAction)))


def test_scope_is_bound_to_confirmation_and_full_plan_survives_selection_and_undo(client, access, native):
    preview = call(client, access, work_item_ids=[I])
    altered = copy.deepcopy(SCOPE)
    altered['pieces'].pop()
    assert '409' in error(client, access, work_item_ids=[I], campaign_scope=altered, confirm_token=preview['confirm_token'])
    value = call(client, access, work_item_ids=[I], confirm_token=preview['confirm_token'])
    assert native['writes'] == [I] and len(value['results']) == 1
    with Session(_engine) as session:
        action = session.get(AgentAction, value['results'][0]['action_id'])
        assert json.loads(action.undo_data)['campaign_scope'] == SCOPE
    assert _call(client, access, 'undo_change', {'action_id': value['results'][0]['action_id']})['status'] == 'undone'
    assert native['writes'] == [I, 'undo:' + I]


def test_native_preview_must_echo_the_reviewed_scope(client, access, native, monkeypatch):
    respond = plane.transport.handler

    def missing(request):
        value = respond(request)
        if request.url.path.endswith('/preview/'):
            data = value.json()
            data.pop('campaign_scope')
            return httpx.Response(200, json=data)
        return value

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(missing))
    assert 'could not be verified' in error(client, access)
    assert not native['writes']
