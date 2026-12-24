"""Verdict settings with an acting person, behind their switch."""
import json
import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import AgentAction

from plane_mcp import anuncios
from test_a8_anuncios import fake, token, PREFIX, ANALYSIS
from test_f117b_anuncios import anuncios_settings, analysis_settings, FIELDS
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _call, _rpc


@pytest.fixture
def service(fake, monkeypatch):
    state = {'calls': [], 'status': 200, 'client': True}
    def respond(request):
        state['calls'].append(request)
        if request.method == 'PUT' and state['status'] == 'invalid':
            return httpx.Response(200, json={})
        if request.method == 'PUT' and state['status'] != 200:
            return httpx.Response(state['status'], json={'error': {'code': 'invalid_cpl_target'}})
        value = anuncios_settings(client=state['client'])
        if request.method == 'PUT':
            values = json.loads(request.content)['values']
            value['client'] = {**(value['client'] or {}), **values, 'source': 'anuncios',
                               'exported_at': None, 'edited_at': '2026-11-06T00:00:00Z'}
        return httpx.Response(200, json=value)
    monkeypatch.setattr(anuncios, 'transport', httpx.MockTransport(respond))
    return state


def call(client, token, *, scope='project', values=None):
    return _call(client, token, 'update_analysis_verdict_settings',
                 {**BASE, 'scope': scope, 'values': values or {'cpl_target': '30.00'}})


def test_switch_off_preserves_analysis_and_on_translates(client, token, native, fake, service):
    assert 'update_analysis_verdict_settings' in anuncios.parse_tools('update_analysis_verdict_settings')
    native['routes'][('GET', ANALYSIS + 'verdict-settings/')] = analysis_settings()
    native['routes'][('PUT', ANALYSIS + 'verdict-settings/')] = analysis_settings()
    before = call(client, token)
    assert service['calls'] == [] and native['calls'][-1].method == 'PUT'
    fake['switch']('update_analysis_verdict_settings')
    result = call(client, token)
    assert [r.method for r in service['calls']] == ['GET', 'PUT']
    request = service['calls'][-1]
    assert request.url.path == f'{PREFIX}/{PROJECT}/verdict-settings'
    assert request.headers['X-Oiksys-Actuante'] and request.headers['Authorization'].startswith('Bearer ')
    body = json.loads(request.content)
    assert set(body) == {'values'} and set(body['values']) == set(FIELDS)
    assert body['values']['cpl_target'] == '30.00' and body['values']['warn_multiplier'] is None
    assert result['result']['project']['cpl_target'] == '30.00'
    assert result['result']['mine'] is None and result['result']['schema'] == 'oiksys-ads.verdict-settings.v1'
    assert result['previous']['scope'] == before['previous']['scope'] == 'project'
    assert result['previous']['values']['cpl_target'] == '25.00' and result['undoable'] is False


def test_new_client_row_uses_null_for_the_other_fields(client, token, fake, service):
    fake['switch']('update_analysis_verdict_settings')
    service['client'] = False
    result = call(client, token)
    assert result['previous']['values'] is None
    values = json.loads(service['calls'][-1].content)['values']
    assert values['cpl_target'] == '30.00' and all(values[key] is None for key in FIELDS if key != 'cpl_target')


def test_mine_is_rejected_before_any_request(client, token, fake, service):
    fake['switch']('update_analysis_verdict_settings')
    result = _rpc(client, token, 'tools/call', {'name': 'update_analysis_verdict_settings',
        'arguments': {**BASE, 'scope': 'mine', 'values': {'cpl_target': '30.00'}}}).json()['result']
    assert result['isError'] and 'personal' in result['content'][0]['text']
    assert not service['calls']


@pytest.mark.parametrize('status', [403, 422, 503])
def test_write_failure_is_not_reported_as_success(client, token, fake, service, status):
    fake['switch']('update_analysis_verdict_settings')
    service['status'] = status
    result = _rpc(client, token, 'tools/call', {'name': 'update_analysis_verdict_settings',
        'arguments': {**BASE, 'scope': 'project', 'values': {'cpl_target': '-1'}}}).json()['result']
    assert result['isError'] and not result.get('structuredContent')
    assert [r.method for r in service['calls']] == ['GET', 'PUT']
    if status == 422:
        assert '422' in result['content'][0]['text']
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.status == ('pending' if status == 503 else 'failed')


def test_invalid_write_response_keeps_action_pending(client, token, fake, service):
    fake['switch']('update_analysis_verdict_settings')
    service['status'] = 'invalid'
    result = _rpc(client, token, 'tools/call', {'name': 'update_analysis_verdict_settings',
        'arguments': {**BASE, 'scope': 'project', 'values': {'cpl_target': '30'}}}).json()['result']
    assert result['isError'] and 'verify' in result['content'][0]['text']
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).one().status == 'pending'
