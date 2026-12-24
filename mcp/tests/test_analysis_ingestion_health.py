"""Read-only health uses one personal request with Analysis consent."""
import json
import pytest
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call, _rpc

PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ingestion-health/'


def test_health_preserves_native_counts_dates_states_and_filters(client, native):
    value = dict(schema='analysis.ingestion-health.v1', project_id=PROJECT, accounts=[
        dict(account_id=PROJECT, budgets=dict(status='partial', closed_days=2), images=dict(available=3))])
    native['routes'][('GET', PATH)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    assert _call(client, token, 'get_analysis_ingestion_health', BASE | {'account_id': PROJECT}) == value
    [request] = native['calls']
    assert request.method == 'GET' and request.url.path == PATH
    assert dict(request.url.params) == dict(data_origin='real', account_id=PROJECT)


@pytest.mark.parametrize('level,requests', [('none', 0), ('read', 1)])
def test_consent_native_errors_and_no_action_record(client, native, level, requests):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        c = session.exec(select(AgentConnection)).one()
        c.levels = json.dumps({'analysis': level}); session.add(c); session.commit()
    native['status'] = 404
    result = _rpc(client, token, 'tools/call', dict(name='get_analysis_ingestion_health', arguments=BASE)).json()['result']
    assert result['isError'] and len(native['calls']) == requests
    assert 'must not be disclosed' not in json.dumps(result)
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize('extra', [{'account_id': 'bad'}, {'data_origin': 'all'}, {'project_id': 'bad'}])
def test_invalid_filters_do_not_reach_plane(client, native, extra):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, token, 'tools/call', dict(name='get_analysis_ingestion_health', arguments=BASE | extra)).json()['result']
    assert result['isError'] and not native['calls']


def test_discovery_declares_read_only(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tools = _rpc(client, token, 'tools/list').json()['result']['tools']
    tool = next(t for t in tools if t['name'] == 'get_analysis_ingestion_health')
    assert tool['annotations']['readOnlyHint'] and tool['annotations']['idempotentHint']
    assert not tool['annotations']['destructiveHint']
