"""Reported MCP envelope/link failures reproduced through OAuth JSON-RPC."""
import json

import httpx
import pytest

from plane_mcp import plane
from test_oauth import _register, _tokens, _call, _rpc
from test_m3_tools import native, PROJECT, ITEM

BASE = {'workspace_slug':'synthetic', 'project_id':'11111111-1111-4111-8111-111111111111', 'work_item_id':'33333333-3333-4333-8333-333333333333'}


@pytest.mark.parametrize('tool,fields', [
    ('start_grapheus_http_tracer', ('expected_revision','fields')),
    ('save_grapheus_briefing', ('request_id','expected_revision','expected_issue_revision','resource_version_id','format','briefing_text','confirmed_fields','attachment_ids')),
    ('prepare_grapheus_proposal', ('expected_revision','pipeline_version','provider','transition','briefing','briefing_hash','asset_ids')),
    ('command_grapheus_briefing', ('request_id','expected_revision','action')),
])
def test_missing_envelope_fields_are_advertised_and_rejected_before_plane(client, native, tool, fields):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = {t['name']:t for t in _rpc(client, token, 'tools/list').json()['result']['tools']}
    schema = catalog[tool]['inputSchema']
    body = schema['$defs'][schema['properties']['body']['$ref'].rsplit('/',1)[-1]]
    assert set(fields) <= set(body['required'])
    result = _rpc(client,token,'tools/call', {'name':tool,'arguments':{**BASE,'body':{}}}).json()['result']
    assert result['isError'] and all(f in str(result) for f in fields)
    assert native['calls'] == []


@pytest.mark.parametrize('detail', [True,False])
def test_list_links_omits_inline_favicon_without_mutating_native_data(client,monkeypatch,detail):
    original = {'id':ITEM,'url':'https://synthetic.invalid/', 'title':'Title',
                'metadata':{'title':'Auto title','favicon':'data:image/png;base64,'+'a'*10000,'favicon_url':'https://synthetic.invalid/icon'}}
    token = _tokens(client,_register(client),'person-a')['access_token']
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda r:httpx.Response(200,json={'results':[original]})))
    result = _call(client,token,'list_links',{**BASE,'detail':detail})
    assert 'a'*1000 not in json.dumps(result)
    assert result['results'][0]['id'] == ITEM
    if detail:
        assert result['results'][0]['metadata']['title'] == 'Auto title'
        assert 'metadata.favicon' in result['results'][0]['omitted_fields']
    assert 'favicon' in original['metadata']


@pytest.mark.parametrize('edit,conflict', [('auto',False),('human',True),('url',True),('explicit',True)])
def test_link_undo_only_accepts_an_auto_title_for_a_creation_without_a_title(client,simulated_plane,edit,conflict):
    token = _tokens(client,_register(client),'person-a')['access_token']
    # A native detail GET returns the parent row, not the collection fallback
    # used by simulated_plane for an unknown URL. add_link preflights this row.
    parent_path = (f"/api/v1/workspaces/{BASE['workspace_slug']}/projects/{BASE['project_id']}/"
                   f"work-items/{BASE['work_item_id']}/")
    parent = {'id':BASE['work_item_id'], 'name':'Authorized piece', 'archived_at':None}
    simulated_plane['entities'][parent_path] = dict(parent)
    fields = {'url':'https://synthetic.invalid/'}
    if edit == 'explicit':
        fields['title']='User title'
    added = _call(client,token,'add_link',{**BASE,'fields':fields})
    link_path = parent_path + 'links/' + added['result']['id'] + '/'
    link = simulated_plane['entities'][link_path]
    link['metadata']={'title':'Automatic title','favicon':'data:image/png;base64,synthetic'}
    link['title'] = 'Automatic title' if edit in ('auto','explicit') else 'Human edit'
    if edit == 'url':
        link['url']='https://synthetic.invalid/edited'
    result = _rpc(client,token,'tools/call', {'name':'undo_change','arguments':{'action_id':added['action_id']}}).json()['result']
    assert bool(result.get('isError')) is conflict
    assert (link_path in simulated_plane['entities']) is conflict
    assert simulated_plane['entities'][parent_path] == parent


def test_workspace_cpl_sort_reaches_native_without_client_grouping(client,native):
    token = _tokens(client,_register(client),'person-a')['access_token']
    _call(client,token,'get_analysis_workspace_wall',{'workspace_slug':'synthetic','project_ids':[PROJECT],
        'filters':{'order':'cpl','group':''},'limit':10,'fields':['name','cpl','verdict']})
    request = native['calls'][-1]
    assert request.url.params['order'] == 'cpl' and request.url.params['group'] == ''
    assert request.url.params['limit'] == '10'
