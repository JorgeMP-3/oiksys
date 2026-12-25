"""Anuncios links with a synthetic revision and identity."""
import json
import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import anuncios
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, AgentPolicy
from test_anuncios_reads import fake, token, PREFIX
from plane_fixture import native, PROJECT, ITEM, AD, EXECUTION, BASE
from test_oauth import _call, _rpc

CLIENT = 'cl_00000000000000000000000000'
PATH = f'/api/anuncios/servicio/v1/encargos/clients/{CLIENT}/ads/{AD}'


@pytest.fixture
def links(fake, monkeypatch):
    state = {'calls': [], 'work': ITEM, 'revision': 2, 'status': 200}
    def respond(request):
        state['calls'].append(request)
        if request.url.path == PREFIX:
            return httpx.Response(200, json={'clients': [{'id': PROJECT, 'oiksys_id': CLIENT}]})
        assert request.url.path == PATH
        if state['status'] != 200:
            return httpx.Response(state['status'], json={'error': {'code': 'forbidden'}})
        if request.method != 'GET':
            payload = json.loads(request.content)
            assert payload['expected_revision'] == state['revision']
            assert request.headers['Idempotency-Key']
            if request.method == 'DELETE' and (failure := state.get('delete_failure')):
                if failure == 'timeout':
                    raise httpx.ReadTimeout('Synthetic lost response', request=request)
                code = 'conflict' if failure == 409 else 'internal_error'
                return httpx.Response(failure, json={'error': {'code': code}})
            state['work'] = payload['work_item_id'] if request.method == 'PUT' else None
            state['revision'] += 1
        return httpx.Response(200, json={'schema_version': 'oiksys-ads.vinculos.v1', 'client_id': CLIENT,
            'ad_id': AD, 'revision': state['revision'], 'work_item_ids': [state['work']] if state['work'] else []})
    monkeypatch.setattr(anuncios, 'transport', httpx.MockTransport(respond))
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_permissions import RegistrySnapshot
    async def registry(self):
        return RegistrySnapshot(1, frozenset({CLIENT}), {PROJECT: CLIENT}, frozenset(),
                                current={CLIENT: state.get('project', PROJECT)})
    monkeypatch.setattr(PlaneMCP, 'registry_for_listing', registry)
    return state


def allow_delete():
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.allow_delete = True
        policy = session.get(AgentPolicy, connection.user_id) or AgentPolicy(user_id=connection.user_id)
        policy.allow_delete = True
        session.add(connection); session.add(policy); session.commit()


def test_read_and_link_route_and_undo(client, token, native, fake, links):
    assert {'get_analysis_ad_link', 'link_analysis_ad', 'unlink_analysis_ad'} <= anuncios.parse_tools(
        'get_analysis_ad_link,link_analysis_ad,unlink_analysis_ad')
    fake['switch']('get_analysis_ad_link', 'link_analysis_ad')
    read = _call(client, token, 'get_analysis_ad_link', {**BASE, 'ad_id': AD})
    assert read['current_revision'] == 2 and read['work_item'] == {'id': ITEM}
    links['work'] = None
    result = _call(client, token, 'link_analysis_ad', {**BASE, 'ad_id': AD, 'work_item_id': ITEM,
        'expected_revision': 2, 'request_id': EXECUTION})
    assert result['undoable'] is True and result['result']['revision'] == 3
    assert _call(client, token, 'undo_change', {'action_id': result['action_id']})['status'] == 'undone'
    assert links['work'] is None and links['calls'][-1].method == 'DELETE'
    assert links['calls'][-2].headers['X-Oiksys-Actuante']


def test_unlink_preview_binds_item_and_revision_and_token_key(client, token, fake, links):
    allow_delete()
    fake['switch']('unlink_analysis_ad')
    args = {**BASE, 'ad_id': AD, 'expected_revision': 2, 'request_id': EXECUTION}
    preview = _call(client, token, 'unlink_analysis_ad', args)
    assert preview['preview']['target']['work_item']['id'] == ITEM
    assert all(call.method == 'GET' for call in links['calls'])
    links['work'] = EXECUTION
    failure = _rpc(client, token, 'tools/call', {'name': 'unlink_analysis_ad',
        'arguments': {**args, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert failure['isError'] and all(call.method == 'GET' for call in links['calls'])
    links['work'] = ITEM
    result = _call(client, token, 'unlink_analysis_ad', {**args, 'confirm_token': preview['confirm_token']})
    sent = links['calls'][-1]
    assert result['undoable'] is False and sent.method == 'DELETE'
    assert json.loads(sent.content) == {'work_item_id': ITEM, 'expected_revision': 2}
    from plane_mcp.tools._anuncios_links import confirmation_key
    assert sent.headers['Idempotency-Key'] == confirmation_key(preview['confirm_token'])


@pytest.mark.parametrize('name,args', [
    ('get_analysis_ad_link', {'ad_id': AD}),
    ('link_analysis_ad', {'ad_id': AD, 'work_item_id': ITEM, 'expected_revision': 2, 'request_id': EXECUTION}),
    ('unlink_analysis_ad', {'ad_id': AD, 'expected_revision': 2, 'request_id': EXECUTION}),
])
def test_disabled_tools_make_no_requests_and_enabled_ones_respect_denials(client, token, native, fake, links, name, args):
    if name == 'unlink_analysis_ad':
        allow_delete()
    result = _rpc(client, token, 'tools/call', {'name': name, 'arguments': {**BASE, **args}}).json()['result']
    assert result['isError'] and not native['calls'] and not links['calls']
    fake['switch'](name)
    links['status'] = 403
    result = _rpc(client, token, 'tools/call', {'name': name, 'arguments': {**BASE, **args}}).json()['result']
    assert result['isError']
    if name != 'link_analysis_ad':
        assert not any(call.method != 'GET' for call in links['calls'])
    else:
        assert links['calls'][-1].method == 'PUT'


def test_old_project_link_is_denied_before_read_or_write(client, token, fake, links):
    fake['switch']('get_analysis_ad_link')
    links['project'] = EXECUTION
    result = _rpc(client, token, 'tools/call', {'name': 'get_analysis_ad_link',
        'arguments': {**BASE, 'ad_id': AD}}).json()['result']
    assert result['isError'] and 'current client link' in result['content'][0]['text']
    assert [request.url.path for request in links['calls']] == [PREFIX]


@pytest.fixture
def linked_action(client, token, fake, links):
    fake['switch']('link_analysis_ad')
    links['work'] = None
    result = _call(client, token, 'link_analysis_ad', {**BASE, 'ad_id': AD, 'work_item_id': ITEM,
        'expected_revision': 2, 'request_id': EXECUTION})
    return result['action_id']


def undo_result(client, token, action_id):
    return _rpc(client, token, 'tools/call', {'name': 'undo_change',
        'arguments': {'action_id': action_id}}).json()['result']


def test_undo_refuses_after_project_relink(client, token, links, linked_action):
    links['project'] = EXECUTION
    failed = undo_result(client, token, linked_action)
    assert failed['isError'] and not any(request.method == 'DELETE' for request in links['calls'])


@pytest.mark.parametrize('changed', ['revision', 'target'])
def test_undo_refuses_later_ad_link_changes_before_delete(client, token, links, linked_action, changed):
    if changed == 'revision':
        links['revision'] += 1
    else:
        links['work'] = EXECUTION
    failed = undo_result(client, token, linked_action)
    assert failed['isError'] and '409' in failed['content'][0]['text']
    assert not any(request.method == 'DELETE' for request in links['calls'])


@pytest.mark.parametrize('failure,expected_status', [('timeout', 'undoing'), (500, 'undoing'), (409, 'applied')])
def test_only_a_definite_rejection_allows_retrying_an_ad_link_undo(
        client, token, links, linked_action, failure, expected_status):
    links['delete_failure'] = failure
    assert undo_result(client, token, linked_action)['isError']
    change = _call(client, token, 'list_my_changes')['changes'][0]
    assert change['status'] == expected_status
    assert links['calls'][-1].method == 'DELETE'

    del links['delete_failure']
    if expected_status == 'applied':
        assert _call(client, token, 'undo_change', {'action_id': linked_action})['status'] == 'undone'
    else:
        assert undo_result(client, token, linked_action)['isError']
        assert sum(request.method == 'DELETE' for request in links['calls']) == 1
