"""Proposal reads preserve native evidence and require Analysis consent."""
import json
import pytest
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call, _rpc

PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/proposals/'


def test_list_preserves_evidence_parameters_and_cursor(client, native):
    value = {'schema':'analysis.proposals.v1','project_id':PROJECT,'results':[
        {'id':'proposal','target_kind':'adset','target_id':'123','action':'set_adset_budget',
         'parameters':{'change_bps':-2000}, 'evidence':{'bad_share_bps':'6000','budget_ownership':'unknown'},
         'state':'proposed','rule':'P2','rule_version':'analysis.proposals.v1'}], 'next_cursor':'1'}
    native['routes'][('GET',PATH)] = value
    token = _tokens(client,_register(client),'person-a')['access_token']
    result = _call(client,token,'list_analysis_proposals',{**BASE,'limit':1,'cursor':'0'})
    assert result == value
    [call] = native['calls']
    assert call.url.path == PATH
    assert dict(call.url.params) == {'state':'proposed','limit':'1','cursor':'0'}


@pytest.mark.parametrize('level,allowed',[('none',False),('read',True)])
def test_read_consent_and_no_action_record(client,native,level,allowed):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    token = _tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        c = session.exec(select(AgentConnection)).one()
        c.levels = json.dumps({'analysis':level})
        session.add(c); session.commit()
    native['status'] = 404
    result = _rpc(client,token,'tools/call',{'name':'list_analysis_proposals','arguments':BASE}).json()['result']
    assert result['isError'] and len(native['calls']) == int(allowed)
    with Session(_engine) as session:
        assert session.exec(select(AgentAction)).all() == []


@pytest.mark.parametrize('status',[401,403,404,429])
def test_native_errors_are_sanitized_without_retry(client,native,status):
    token = _tokens(client,_register(client),'person-a')['access_token']
    native['status'] = status
    result = _rpc(client,token,'tools/call',{'name':'list_analysis_proposals','arguments':BASE}).json()['result']
    assert result['isError'] and 'must not be disclosed' not in json.dumps(result)
    assert len(native['calls']) == 1


@pytest.mark.parametrize('extra',[{'project_id':'bad'},{'account_id':'bad'},{'cursor':'bad'},
    {'cursor':'-1'},{'cursor':'100001'},{'state':'invented'},{'limit':101}])
def test_validation_precedes_native_request(client,native,extra):
    token = _tokens(client,_register(client),'person-a')['access_token']
    result = _rpc(client,token,'tools/call',{'name':'list_analysis_proposals','arguments':BASE|extra}).json()['result']
    assert result['isError'] and native['calls'] == []


def test_discovery_declares_read_only(client,native):
    token = _tokens(client,_register(client),'person-a')['access_token']
    catalog = _rpc(client,token,'tools/list').json()['result']['tools']
    tool = next(t for t in catalog if t['name']=='list_analysis_proposals')
    assert tool['annotations']['readOnlyHint'] and tool['annotations']['idempotentHint']
    assert not tool['annotations']['destructiveHint']
    assert tool['inputSchema']['required'] == ['workspace_slug','project_id']


def test_dismiss_uses_write_consent_and_records_action(client,native):
    from sqlmodel import Session,select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    proposal='33333333-3333-4333-8333-333333333333'
    path=PATH+proposal+'/dismiss/'
    native['routes'][('POST',path)]={'schema':'analysis.proposals.v1','proposal':{'id':proposal,'state':'dismissed','reason':'seasonal'}}
    token=_tokens(client,_register(client),'person-a')['access_token']
    result=_call(client,token,'dismiss_analysis_proposal',{**BASE,'proposal_id':proposal,'reason':'seasonal'})
    assert result['result']['proposal']['state']=='dismissed' and result['undoable'] is False
    [call]=native['calls'];assert call.method=='POST' and call.url.path==path
    assert json.loads(call.content)=={'reason':'seasonal'}
    with Session(_engine) as session:
        action=session.exec(select(AgentAction)).one()
        assert action.area=='analysis' and action.status=='applied'


def test_dismiss_rejects_read_only_consent_before_http(client,native):
    from sqlmodel import Session,select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection,AgentAction
    token=_tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        c=session.exec(select(AgentConnection)).one();c.levels=json.dumps({'analysis':'read'});session.add(c);session.commit()
    result=_rpc(client,token,'tools/call',{'name':'dismiss_analysis_proposal','arguments':{**BASE,'proposal_id':PROJECT,'reason':'other'}}).json()['result']
    assert result['isError'] and native['calls']==[]
    with Session(_engine) as session:assert session.exec(select(AgentAction)).all()==[]


def test_dismiss_forwards_optional_other_text(client,native):
    native['routes'][('POST',PATH+PROJECT+'/dismiss/')]={'proposal':{'state':'dismissed'}}
    token=_tokens(client,_register(client),'person-a')['access_token']
    _call(client,token,'dismiss_analysis_proposal',{**BASE,'proposal_id':PROJECT,'reason':'other','reason_text':'Synthetic context'})
    assert json.loads(native['calls'][0].content)=={'reason':'other','reason_text':'Synthetic context'}


@pytest.mark.parametrize('extra',[{'reason':'seasonal','reason_text':'wrong reason'},{'reason':'other','reason_text':'x'*1001}])
def test_dismiss_invalid_text_stops_before_http(client,native,extra):
    token=_tokens(client,_register(client),'person-a')['access_token']
    result=_rpc(client,token,'tools/call',{'name':'dismiss_analysis_proposal','arguments':{**BASE,'proposal_id':PROJECT,**extra}}).json()['result']
    assert result['isError'] and native['calls']==[]


@pytest.fixture
def fast_preview(monkeypatch):
    from plane_mcp.tools import analysis_meta_write
    async def no_sleep(*args): pass
    monkeypatch.setattr(analysis_meta_write,'sleep',no_sleep)


def test_apply_prepares_the_frozen_proposal_then_returns_the_full_existing_preview(client,native,fast_preview):
    proposal=PROJECT;preview='77777777-7777-4777-8777-777777777777'
    native['routes'][('POST',PATH+proposal+'/apply/') ]={'state':'queued','preview_id':preview,'proposal_state':'applying'}
    ready={'state':'ready','preview_id':preview,'proposal_id':proposal,'confirm_token':'mwc_'+'x'*43,
        'diff':[{'field':'daily_budget','before':2000,'after':1600}],'policy_check':{'allowed':True}}
    native['routes'][('GET',PATH.replace('analysis/user/proposals/','analysis/meta/write-previews/')+preview+'/')]=ready
    token=_tokens(client,_register(client),'person-a')['access_token']
    assert _call(client,token,'apply_analysis_proposal',{**BASE,'proposal_id':proposal})==ready
    assert [r.method for r in native['calls']]==['POST','GET']
    assert json.loads(native['calls'][0].content)=={}
    assert all('/writes/' not in r.url.path for r in native['calls'])


def test_apply_pending_preview_has_a_bounded_poll_without_recreating_it(client,native,fast_preview):
    preview=PROJECT;queued={'state':'queued','preview_id':preview}
    native['routes'][('POST',PATH+PROJECT+'/apply/')]=queued
    native['routes'][('GET',PATH.replace('analysis/user/proposals/','analysis/meta/write-previews/')+preview+'/')]=queued
    token=_tokens(client,_register(client),'person-a')['access_token']
    assert _call(client,token,'apply_analysis_proposal',{**BASE,'proposal_id':PROJECT})==queued
    assert [r.method for r in native['calls']]==['POST']+['GET']*5


def test_apply_poll_deadline_retains_the_durable_preview_without_another_post(client,native,monkeypatch):
    import asyncio
    from plane_mcp.tools import analysis_meta_write
    monkeypatch.setattr(analysis_meta_write,'timeout',lambda seconds:asyncio.timeout(.01))
    queued={'state':'queued','preview_id':PROJECT}
    native['routes'][('POST',PATH+PROJECT+'/apply/')]=queued
    token=_tokens(client,_register(client),'person-a')['access_token']
    assert _call(client,token,'apply_analysis_proposal',{**BASE,'proposal_id':PROJECT})==queued
    assert [r.method for r in native['calls']]==['POST']


def test_apply_needs_write_consent_and_advertises_preview_not_confirmation(client,native):
    from sqlmodel import Session,select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    token=_tokens(client,_register(client),'person-a')['access_token']
    catalog=_rpc(client,token,'tools/list').json()['result']['tools']
    tool=next(t for t in catalog if t['name']=='apply_analysis_proposal')
    assert not tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
    assert tool['annotations']['idempotentHint'] and tool['annotations']['openWorldHint']
    with Session(_engine) as session:
        c=session.exec(select(AgentConnection)).one();c.levels=json.dumps({'analysis':'read'});session.add(c);session.commit()
    result=_rpc(client,token,'tools/call',{'name':'apply_analysis_proposal','arguments':{**BASE,'proposal_id':PROJECT}}).json()['result']
    assert result['isError'] and native['calls']==[]


@pytest.mark.parametrize('rule,diff', [
    ('P1', [{'field': 'status', 'before': 'ACTIVE', 'after': 'PAUSED'}]),
    ('P2', [{'field': 'daily_budget', 'before': 2001, 'after': 1601}]),
])
def test_jev_apply_preserves_preview_and_needs_a_separate_human_confirmation(client, native, fast_preview, rule, diff):
    preview = '77777777-7777-4777-8777-777777777777'
    meta = PATH.replace('analysis/user/proposals/', 'analysis/meta/')
    ready = {'state': 'ready', 'preview_id': preview, 'proposal_id': PROJECT, 'confirm_token': 'mwc_' + 'x'*43,
        'diff': diff, 'policy_check': {'allowed': True, 'max_change_bps': 2000, 'max_daily_budget_minor': 5000},
        'expires_at': '2026-10-21T10:05:00Z', 'proposal_state': 'applying'}
    native['routes'][('POST', PATH + PROJECT + '/apply/')] = {'state': 'queued', 'preview_id': preview}
    native['routes'][('GET', meta + 'write-previews/' + preview + '/')] = ready
    token = _tokens(client, _register(client), 'person-a')['access_token']
    assert _call(client, token, 'apply_analysis_proposal', {**BASE, 'proposal_id': PROJECT}) == ready
    assert [(r.method, r.url.path) for r in native['calls']] == [
        ('POST', PATH + PROJECT + '/apply/'), ('GET', meta + 'write-previews/' + preview + '/')]
    assert json.loads(native['calls'][0].content) == {}
    operation = {'operation_id': PROJECT, 'state': 'queued'}
    native['routes'][('POST', meta + 'writes/')] = operation
    confirmation = {'request_id': PROJECT, 'preview_id': preview, 'confirm_token': ready['confirm_token']}
    assert _call(client, token, 'confirm_analysis_meta_write', BASE | confirmation) == operation
    assert json.loads(native['calls'][-1].content) == confirmation
