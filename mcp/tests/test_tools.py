import json
import pytest
from typing import Any
from uuid import uuid4
from sqlmodel import Session, select

from test_oauth import _tokens,_register,_call,_rpc
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection

PROJECT='11111111-1111-4111-8111-111111111111'
PRIVATE='22222222-2222-4222-8222-222222222222'


def test_native_crud_and_undo_use_only_the_persons_plane_key(client,simulated_plane):
    access=_tokens(client,_register(client),'person-a')['access_token']
    args={'workspace_slug':'demo','project_id':PROJECT}
    created=_call(client,access,'create_work_item',{**args,'fields':{'name':'MCP item'}})
    assert created['undoable']
    item_id=created['result']['id']
    updated=_call(client,access,'update_work_item',{**args,'work_item_id':item_id,
                              'fields':{'state':str(uuid4()),'assignees':[str(uuid4())]}})
    assert updated['undoable']
    assert _call(client,access,'undo_change',{'action_id':updated['action_id']})['status']=='undone'
    current=_call(client,access,'get_work_item',{**args,'work_item_id':item_id})
    assert current['state'] is None and current['assignees']==[]
    assert _call(client,access,'undo_change',{'action_id':updated['action_id']})['status']=='already_undone'
    assert _call(client,access,'undo_change',{'action_id':created['action_id']})['status']=='undone'
    api_requests=[r for r in simulated_plane['requests'] if r.url.path.startswith('/api/v1/')]
    assert api_requests and all(r.headers['x-api-key'].startswith('plane_api_') for r in api_requests)
    assert all('authorization' not in r.headers for r in api_requests)
    assert all('-lite' not in r.url.path for r in api_requests)
    changes=_call(client,access,'list_my_changes')['changes']
    assert len(changes)==2 and all(row['undone'] for row in changes)


def test_undo_preserves_later_edits_and_other_connections(client,simulated_plane):
    first=_tokens(client,_register(client),'person-a')['access_token']
    second=_tokens(client,_register(client),'person-a')['access_token']
    args={'workspace_slug':'demo','project_id':PROJECT}
    created=_call(client,first,'create_work_item',{**args,'fields':{'name':'original'}})
    result=_rpc(client,second,'tools/call',{'name':'undo_change','arguments':{'action_id':created['action_id']}}).json()['result']
    assert result['isError']
    path=next(iter(simulated_plane['entities']))
    simulated_plane['entities'][path]['name']='later human edit'
    result=_rpc(client,first,'tools/call',{'name':'undo_change','arguments':{'action_id':created['action_id']}}).json()['result']
    assert result['isError'] and '409' in str(result)
    assert simulated_plane['entities'][path]['name']=='later human edit'


@pytest.mark.parametrize('later_change',['child_on_second_page','unrelated_first_page_edit'])
def test_creation_undo_checks_only_its_children_across_all_pages(client,simulated_plane,monkeypatch,later_change):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    root=f'/api/v1/workspaces/demo/projects/{PROJECT}/work-items/'
    rows=[{'id':str(uuid4()),'name':'unrelated','parent':None} for _ in range(51)]
    pages=[]
    def respond(request):
        if request.method=='GET' and request.url.path==root:
            cursor=request.url.params.get('cursor')
            pages.append(cursor)
            return httpx.Response(200,json={'results':rows[50:] if cursor else rows[:50],
                'next_page_results':not bool(cursor),'next_cursor':'50:1:0' if not cursor else None})
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    created=_call(client,access,'create_work_item',{'workspace_slug':'demo','project_id':PROJECT,'fields':{'name':'parent'}})
    parent_path=root+created['result']['id']+'/'
    if later_change=='child_on_second_page':
        rows[-1]['parent']=created['result']['id']
    else:
        rows[0]['name']='later unrelated edit'
    result=_rpc(client,access,'tools/call',{'name':'undo_change','arguments':{'action_id':created['action_id']}}).json()['result']
    if later_change=='child_on_second_page':
        assert result.get('isError') and '409' in str(result)
        assert parent_path in simulated_plane['entities']
        assert not any(r.method=='DELETE' for r in simulated_plane['requests'])
    else:
        assert not result.get('isError'),result
        assert result['structuredContent']['status']=='undone'
    assert pages==[None,'50:1:0']


def test_plane_denial_never_discloses_project_data(client,simulated_plane):
    access=_tokens(client,_register(client),'person-a')['access_token']
    response=_rpc(client,access,'tools/call',{'name':'list_work_items','arguments':{'workspace_slug':'demo','project_id':PRIVATE}})
    result=response.json()['result']
    assert result['isError'] and '403' in str(result)
    assert 'must never be disclosed' not in response.text


def test_consent_restrictions_and_native_revocation(client,simulated_plane):
    from plane_mcp.models import OAuthToken
    from plane_mcp.tokens import digest
    access=_tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        token=session.get(OAuthToken,digest(access))
        connection=session.get(AgentConnection,token.connection_id)
        connection.levels=json.dumps({'work':'read','analysis':'none'})
        session.add(connection)
        session.commit()
    count=len(simulated_plane['requests'])
    result=_rpc(client,access,'tools/call',{'name':'create_work_item','arguments':{'workspace_slug':'demo','project_id':PROJECT,'fields':{'name':'denied'}}}).json()['result']
    assert result['isError'] and len(simulated_plane['requests'])==count
    assert not _call(client,access,'list_my_changes')['changes']


def test_catalog_annotations_bounded_arguments_and_compact_output(client):
    access=_tokens(client,_register(client),'person-a')['access_token']
    catalog={row['name']:row for row in _rpc(client,access,'tools/list').json()['result']['tools']}
    expected={'whoami','whats_happening','list_members','list_my_changes','undo_change',
              'search_work_items','get_work_item_by_identifier','list_work_item_activity',
              'list_relations','add_relation','list_comments','add_comment','update_comment','list_links','add_link',
              'add_cycle_items','remove_cycle_items','transfer_cycle_items','add_module_items','remove_module_items'}
    for thing in ('project','cycle','module','work_item'):
        expected.update({'list_'+thing+'s','get_'+thing,'create_'+thing,'update_'+thing})
    for thing in ('state','label'):
        expected.update({'list_'+thing+'s','create_'+thing,'update_'+thing})
    assert expected <= set(catalog)
    assert catalog['whoami']['annotations']['readOnlyHint']
    assert catalog['undo_change']['annotations']['destructiveHint']
    assert catalog['undo_change']['annotations']['idempotentHint']
    assert catalog['list_work_items']['inputSchema']['properties']['limit']['maximum']==50
    result=_rpc(client,access,'tools/call',{'name':'list_work_items','arguments':{'workspace_slug':'demo','project_id':PROJECT,'limit':51}}).json()['result']
    assert result['isError']
    assert _call(client,access,'whoami')=={'id':'person-a','display_name':'Test Person'}


def test_snapshot_failure_reports_the_successful_creation(client,simulated_plane,monkeypatch):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    def respond(request):
        if request.method=='GET' and request.url.path in simulated_plane['entities']:
            return httpx.Response(503)
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    created=_call(client,access,'create_work_item',{'workspace_slug':'demo','project_id':PROJECT,'fields':{'name':'success'}})
    assert created['result']['id'] and created['undoable'] is False
    assert 'Mutation succeeded' in created['warning']
    changes=_call(client,access,'list_my_changes')['changes']
    assert changes[0]['status']=='applied' and changes[0]['undoable'] is False
    assert len([r for r in simulated_plane['requests'] if r.method=='POST' and r.url.path.startswith('/api/v1/')])==1


def test_context_returns_the_latest_activity_including_comments(client,simulated_plane,monkeypatch):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    item_id=str(uuid4())
    started_id=str(uuid4())
    def respond(request):
        path=request.url.path
        if path.endswith('/states/'):
            return httpx.Response(200,json=[{'id':started_id,'group':'started'}])
        if path.endswith('/work-items/'):
            return httpx.Response(200,json={'results':[{'id':item_id,'name':'in progress','state':started_id}, {'id':str(uuid4()),'name':'closed','state':'other-state'}]})
        if path.endswith('/activities/'):
            assert request.url.params['order_by']=='-created_at'
            return httpx.Response(200,json={'results':[{'id':'activity','field':'state','created_at':'2026-10-13T10:00:00Z'}]})
        if path.endswith('/comments/'):
            assert request.url.params['order_by']=='-updated_at'
            return httpx.Response(200,json={'results':[{'id':'comment','comment_html':'latest update',
                                   'created_at':'2026-10-13T10:01:00Z','updated_at':'2026-10-13T10:02:00Z'}]})
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    result=_call(client,access,'whats_happening',{'workspace_slug':'demo','project_id':PROJECT})
    assert len(result['results'])==1
    assert result['results'][0]['last_activity']['id']=='comment'
    assert result['results'][0]['last_activity']['field']=='comment'


def test_context_scans_past_a_native_page_without_active_items(client,simulated_plane,monkeypatch):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    state_id=str(uuid4())
    item_id=str(uuid4())
    def respond(request):
        path=request.url.path
        if path.endswith('/states/'):
            return httpx.Response(200,json=[{'id':state_id,'group':'started'}])
        if path.endswith('/work-items/'):
            if 'cursor' not in request.url.params:
                return httpx.Response(200,json={'results':[{'id':str(uuid4()),'state':'completed'}],
                                             'next_page_results':True,'next_cursor':'10:1:0'})
            assert request.url.params['cursor']=='10:1:0'
            return httpx.Response(200,json={'results':[{'id':item_id,'state':state_id}], 'next_page_results':False})
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    result=_call(client,access,'whats_happening',{'workspace_slug':'demo','project_id':PROJECT})
    assert [row['id'] for row in result['results']]==[item_id]
    assert result['next_cursor'] is None


def test_native_search_and_grouped_relations_keep_their_results(client,simulated_plane,monkeypatch):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    item_id=str(uuid4())
    def respond(request):
        path=request.url.path
        if path.endswith('/search/'):
            assert request.url.params['limit']=='50'
            return httpx.Response(200,json={'issues':[{'id':item_id,'name':'found','project_id':PROJECT}]})
        if path.endswith('/relations/manage/'):
            return httpx.Response(200,json={'blocked_by':[{'issue_id':item_id,'project_id':PROJECT}],'blocking':[]})
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    found=_call(client,access,'search_work_items',{'workspace_slug':'demo','query':'found','project_id':PROJECT})
    assert found['results'][0]['id']==item_id
    related=_call(client,access,'list_relations',{'workspace_slug':'demo','project_id':PROJECT,'work_item_id':str(uuid4())})
    assert related['results']['blocked_by'][0]=={'issue_id':item_id,'project_id':PROJECT}


@pytest.mark.parametrize('area',['work',None])
def test_extension_cannot_write_with_read_only_or_missing_area(client,simulated_plane,area):
    from plane_mcp.main import mcp
    from plane_mcp.models import OAuthToken
    from plane_mcp.tokens import digest
    access=_tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        token=session.get(OAuthToken,digest(access))
        connection=session.get(AgentConnection,token.connection_id)
        connection.levels=json.dumps({'work':'read'})
        session.add(connection)
        session.commit()
    async def contract_probe() -> dict[str,Any]:
        return await mcp.api('/api/v1/workspaces/demo/projects/'+PROJECT+'/work-items/',
                            area=area,method='POST',json={'name':'must be denied'})
    mcp.server.add_tool(contract_probe,name='contract_probe',structured_output=True)
    before=len(simulated_plane['requests'])
    try:
        result=_rpc(client,access,'tools/call',{'name':'contract_probe','arguments':{}}).json()['result']
        assert result['isError']
        assert len(simulated_plane['requests'])==before
    finally:
        mcp.server.remove_tool('contract_probe')


@pytest.mark.parametrize('access,method',[('read','DELETE'),('write','DELETE'),('write','delete')])
def test_extension_delete_requires_delete_consent_even_with_write_access(client,simulated_plane,access,method):
    from plane_mcp.main import mcp
    from plane_mcp.models import OAuthToken
    from plane_mcp.tokens import digest
    token=_tokens(client,_register(client),'person-a')['access_token']
    async def delete_probe() -> dict[str,Any]:
        return await mcp.api(f'/api/v1/workspaces/demo/projects/{PROJECT}/work-items/{uuid4()}/',
                            area='work',access=access,method=method)
    mcp.server.add_tool(delete_probe,name='delete_probe',structured_output=True)
    try:
        before=len(simulated_plane['requests'])
        result=_rpc(client,token,'tools/call',{'name':'delete_probe','arguments':{}}).json()['result']
        assert result.get('isError')
        assert len(simulated_plane['requests'])==before
        with Session(_engine) as session:
            connection=session.get(AgentConnection,session.get(OAuthToken,digest(token)).connection_id)
            connection.allow_delete=True
            session.add(connection)
            session.commit()
        _call(client,token,'delete_probe')
        assert simulated_plane['requests'][-1].method=='DELETE'
    finally:
        mcp.server.remove_tool('delete_probe')


@pytest.mark.parametrize('kind',['cycle','module'])
def test_membership_unlink_requires_delete_consent_and_confirmation_and_keeps_the_piece(client,simulated_plane,monkeypatch,kind):
    import httpx
    from plane_mcp import plane
    original=plane.transport
    membership_id=str(uuid4())
    item_id=str(uuid4())
    path=f'/api/v1/workspaces/demo/projects/{PROJECT}/{kind}s/{membership_id}/{kind}-issues/'
    def respond(request):
        if request.method=='GET' and request.url.path==path:
            return httpx.Response(200,json={'results':[{'id':membership_id,'issue':item_id}],'next_page_results':False})
        return original.handler(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    token=_tokens(client,_register(client),'person-a')['access_token']
    args={'workspace_slug':'demo','project_id':PROJECT,kind+'_id':membership_id,'work_item_ids':[item_id]}
    from plane_mcp.models import AgentPolicy
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        policy = session.get(AgentPolicy, connection.user_id) or AgentPolicy(user_id=connection.user_id)
        connection.allow_delete = policy.allow_delete = True
        session.add(connection); session.add(policy); session.commit()
    preview=_call(client,token,f'remove_{kind}_items',args)
    assert not [r for r in simulated_plane['requests'] if r.method=='DELETE']
    result=_call(client,token,f'remove_{kind}_items',{**args,'confirm_token':preview['confirm_token']})
    deletes=[r for r in simulated_plane['requests'] if r.method=='DELETE']
    assert len(deletes)==1 and deletes[0].url.path==path+item_id+'/'
    assert result['undoable'] is False


@pytest.mark.parametrize('area,suffix',[('work','pages/item/archive/'),('work','work-items/item/archive/'),('work','archived-cycles/item/unarchive/')])
def test_module_declares_non_destructive_delete_but_still_needs_write_consent(client,simulated_plane,area,suffix):
    from plane_mcp.main import mcp
    from plane_mcp.models import OAuthToken
    from plane_mcp.tokens import digest
    access=_tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        connection_id=session.get(OAuthToken,digest(access)).connection_id
        connection=session.get(AgentConnection,connection_id)
        connection.levels=json.dumps({area:'read'})
        session.add(connection)
        session.commit()
    async def reset_probe() -> dict[str,Any]:
        # The module fixes the declaration; it is never a tool argument.
        return await mcp.api(f'/api/v1/workspaces/demo/projects/{PROJECT}/'+suffix,
                            area=area,method='DELETE',non_destructive_delete=True)
    mcp.server.add_tool(reset_probe,name='reset_probe',structured_output=True)
    try:
        before=len(simulated_plane['requests'])
        result=_rpc(client,access,'tools/call',{'name':'reset_probe','arguments':{}}).json()['result']
        assert result.get('isError') and len(simulated_plane['requests'])==before
        with Session(_engine) as session:
            connection=session.get(AgentConnection,connection_id)
            connection.levels=json.dumps({area:'write'})
            assert connection.allow_delete is False
            session.add(connection)
            session.commit()
        _call(client,access,'reset_probe')
        assert simulated_plane['requests'][-1].method=='DELETE'
    finally:
        mcp.server.remove_tool('reset_probe')


def test_explicit_delete_consent_enables_single_use_confirmation(client,simulated_plane):
    from plane_mcp.main import mcp
    from plane_mcp.models import OAuthToken,AgentPolicy
    from plane_mcp.tokens import digest
    access=_tokens(client,_register(client),'person-a')['access_token']
    with Session(_engine) as session:
        token=session.get(OAuthToken,digest(access))
        connection_id=token.connection_id
        user_id=token.user_id
    applied=[]
    async def apply():
        applied.append(True)
        return {'status':'applied'}
    async def contract_probe(confirm_token: str | None = None) -> dict[str,Any]:
        return await mcp.structural('contract_probe',{'id':'own-test'},confirm_token,
                    area='work',access='delete',preview={'id':'own-test'},state='same',apply=apply)
    mcp.server.add_tool(contract_probe,name='contract_probe',structured_output=True)
    try:
        denied=_rpc(client,access,'tools/call',{'name':'contract_probe','arguments':{}}).json()['result']
        assert denied['isError'] and not applied
        with Session(_engine) as session:
            connection=session.get(AgentConnection,connection_id)
            connection.allow_delete=True  # explicit Plane consent checkbox
            session.add(connection)
            session.commit()
        preview=_call(client,access,'contract_probe')
        assert preview['status']=='preview' and not applied
        assert _call(client,access,'contract_probe',{'confirm_token':preview['confirm_token']})['status']=='applied'
        reused=_rpc(client,access,'tools/call',{'name':'contract_probe','arguments':{'confirm_token':preview['confirm_token']}}).json()['result']
        assert reused['isError'] and len(applied)==1
        with Session(_engine) as session:
            session.add(AgentPolicy(user_id=user_id,allow_delete=False))
            session.commit()
        denied=_rpc(client,access,'tools/call',{'name':'contract_probe','arguments':{}}).json()['result']
        assert denied['isError'] and len(applied)==1
    finally:
        mcp.server.remove_tool('contract_probe')
