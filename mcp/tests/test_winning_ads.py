"""The task tool preserves F2 provenance with existing Analysis consent and image tool."""
import json
import pytest
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call, _rpc

PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/winning-ads/'


def test_one_personal_read_preserves_policy_partial_states_and_versioned_descriptors(client,native):
    value = dict(schema='analysis.winning-ads.v1',project_id=PROJECT,
        policy=dict(version='winning-ads-rule.v1'),cohorts=[dict(winners=[dict(label='Funcionó en este periodo',
            creative_attribution='unconfirmed',media=[dict(image=dict(tool='get_analysis_ad_image',arguments=dict(
                workspace_slug='synthetic',project_id=PROJECT,ad_id=PROJECT,index=0,variant='detail')),
                vehicle_crop=dict(source=dict(version='a'*64),input_sha256='b'*64,box=dict(left=0,top=0,right=1,bottom=1)))])])],
        availability=dict(numeric='partial',visual='partial'),unresolved=dict(count=3,href='/settings/'),more=True)
    native['routes'][('GET',PATH)] = value
    token = _tokens(client,_register(client),'person-a')['access_token']
    assert _call(client,token,'get_winning_ads',BASE | dict(brand='brumela',format='vertical')) == value
    [request] = native['calls']
    assert request.method == 'GET' and request.url.path == PATH
    assert dict(request.url.params) == dict(brand='brumela',format='vertical',period='last_30_closed_days')
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize('level,requests',[('none',0),('read',1)])
def test_existing_analysis_read_consent_and_native_scope_errors(client,native,level,requests):
    from sqlmodel import Session,select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    token = _tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'analysis':level}); session.add(connection); session.commit()
    native['status'] = 404
    value = _rpc(client,token,'tools/call',dict(name='get_winning_ads',arguments=BASE)).json()['result']
    assert value['isError'] and len(native['calls']) == requests
    assert 'must not be disclosed' not in json.dumps(value)


@pytest.mark.parametrize('extra',[{'project_id':'bad'},{'brand':'UPPERCASE'},{'brand':''},{'format':'portrait'},
    {'period':'last_7_days'}])
def test_invalid_queries_do_not_reach_native_plane(client,native,extra):
    token = _tokens(client,_register(client),'person-a')['access_token']
    result = _rpc(client,token,'tools/call',dict(name='get_winning_ads',arguments=BASE | extra)).json()['result']
    assert result['isError'] and not native['calls']


def test_discovery_declares_read_only_free_read_and_current_image_tool(client,native):
    token = _tokens(client,_register(client),'person-a')['access_token']
    tools = _rpc(client,token,'tools/list').json()['result']['tools']
    tool = next(tool for tool in tools if tool['name'] == 'get_winning_ads')
    assert tool['annotations']['readOnlyHint'] and tool['annotations']['idempotentHint']
    assert not tool['annotations']['destructiveHint']
    assert set(tool['inputSchema']['required']) == {'workspace_slug','project_id'}
    assert all(word in tool['description'] for word in ('analysis:read','funcionó en','get_analysis_ad_image','free','no inference','never other clients'))


def test_unrecognized_threshold_arguments_never_reach_native_query(client,native):
    token = _tokens(client,_register(client),'person-a')['access_token']
    native['routes'][('GET',PATH)] = dict(policy=dict(win_ratio='0.8',minimum_leads=10))
    result = _call(client,token,'get_winning_ads',BASE | dict(win_ratio=0.9,minimum_leads=5))
    assert result['policy'] == dict(win_ratio='0.8',minimum_leads=10)
    assert dict(native['calls'][0].url.params) == dict(format='all',period='last_30_closed_days')
