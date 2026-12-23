"""MCP only relays authorized descriptive evidence; it never ranks or infers."""
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _register, _tokens, _call, _rpc


def test_patterns_preserve_native_cohorts_hash_coverage_and_read_only_discovery(client, native):
    value = {'schema':'analysis.creative-patterns.v1','scope':{'project_id':PROJECT,'business_line':'volkswagen:vn'},
        'evidence_hash':'a'*64,'snapshot':{'metrics':2},'validity':{'state':'current','reasons':[]},
        'ranking_allowed':False,'policy':{'interval':{'state':'method_pending'}},
        'cohorts':[{'id':'c','groups':[{'id':'g','metrics':{'cpl':None,'cpl_reason':'no_leads'},
            'evidence':{'state':'insufficient_evidence'},'sizes':{'designs':1},'examples':{'next_cursor':'opaque'}}],
            'coverage':{'eligible_spend':'0.00','excluded_known_spend':'100.00','total_spend':None}}]}
    path=f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/creative-patterns/'
    native['routes'][('GET',path)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args={**BASE,'business_line':'volkswagen:vn','from_date':'2026-10-01','to_date':'2026-10-02','feature':'vehicle'}
    for detail in (False,True):
        result = _call(client,token,'get_analysis_creative_patterns',{**args,'detail':detail})
        assert result['ranking_allowed'] is False and result['evidence_hash']==value['evidence_hash']
        assert result['cohorts']==value['cohorts']
    assert len(native['calls'])==2

    assert native['calls'][0].url.params['from']=='2026-10-01'
    tool=next(t for t in _rpc(client,token,'tools/list').json()['result']['tools'] if t['name']=='get_analysis_creative_patterns')
    assert tool['annotations']['readOnlyHint'] and tool['annotations']['idempotentHint']
    assert not tool['annotations']['destructiveHint']
    assert 'causal' in tool['description'] and 'line' in tool['description']
    for extra in ({'feature':'best'}, {'temporal_basis':'lifetime'}, {'business_line':''}, {'from_date':'bad'}):
        response=_rpc(client,token,'tools/call',{'name':tool['name'],'arguments':{**args,**extra}}).json()['result']
        assert response['isError']
    assert len(native['calls'])==2


def test_examples_follow_only_the_native_cursor_and_evidence(client,native):
    path=f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/creative-patterns/examples/'
    value={'schema':'analysis.creative-patterns.v1','evidence_hash':'a'*64,
        'examples':{'count':61,'returned_count':1,'items':[{'ad_id':'native-ad'}],'next_cursor':'native-next'}}
    native['routes'][('GET',path)]=value
    token=_tokens(client,_register(client),'person-a')['access_token']
    args={**BASE,'business_line':'volkswagen:vn','from_date':'2026-10-01','to_date':'2026-10-02','feature':'vehicle',
        'view':'examples','cohort_id':'b'*64,'group_id':'c'*64,'evidence_hash':'a'*64,'cursor':'native-cursor','limit':1}
    result=_call(client,token,'get_analysis_creative_patterns',args)
    assert result==value and len(native['calls'])==1
    assert native['calls'][0].url.params['cursor']=='native-cursor'
    result=_rpc(client,token,'tools/call',{'name':'get_analysis_creative_patterns','arguments':{**args,'view':'patterns'}}).json()['result']
    assert result['isError'] and len(native['calls'])==1


def test_compact_keeps_all_cohorts_and_only_omits_explicit_per_ad_context(client,native):
    value={'schema':'analysis.creative-patterns.v1','evidence_hash':'a'*64,'ranking_allowed':False,
        'cohorts':[{'id':str(i),'coverage':{'known_spend':'100.00','total_spend':None},
            'groups':[{'id':'group','metrics':{'cpl':None}}],
            'individual_context':[{'ad_id':'native-ad','reasons':['temporal_unresolved']}]} for i in range(61)]}
    path=f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/creative-patterns/'
    native['routes'][('GET',path)]=value
    token=_tokens(client,_register(client),'person-a')['access_token']
    args={**BASE,'business_line':'volkswagen:vn','from_date':'2026-10-01','to_date':'2026-10-02','feature':'vehicle'}
    compact=_call(client,token,'get_analysis_creative_patterns',args)
    assert len(compact['cohorts'])==61 and compact['cohorts'][-1]['id']=='60'
    assert compact['cohorts'][-1]['coverage']==value['cohorts'][-1]['coverage']
    assert compact['cohorts'][-1]['individual_context_read']=={'omitted_rows':1,'detail':True}
    detail=_call(client,token,'get_analysis_creative_patterns',{**args,'detail':True})
    assert detail==value


def test_consent_and_native_conflict_never_trigger_writes_or_retry(client,native):
    import json
    from sqlmodel import Session,select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection,AgentAction
    token=_tokens(client,_register(client),'person-a')['access_token']
    args={**BASE,'business_line':'volkswagen:vn','from_date':'2026-10-01','to_date':'2026-10-02','feature':'vehicle'}
    with Session(_engine) as session:
        connection=session.exec(select(AgentConnection)).one();connection.levels=json.dumps({'analysis':'none'});session.add(connection);session.commit()
    result=_rpc(client,token,'tools/call',{'name':'get_analysis_creative_patterns','arguments':args}).json()['result']
    assert result['isError'] and not native['calls']
    with Session(_engine) as session:
        connection=session.exec(select(AgentConnection)).one();connection.levels=json.dumps({'analysis':'read'});session.add(connection);session.commit()
    native['status']=409
    result=_rpc(client,token,'tools/call',{'name':'get_analysis_creative_patterns','arguments':args}).json()['result']
    assert result['isError'] and len(native['calls'])==1
    with Session(_engine) as session:assert session.exec(select(AgentAction)).all()==[]
