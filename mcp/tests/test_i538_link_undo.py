"""Only the exact unchanged ad association can be removed by its owning action."""
import json

import httpx
import pytest

from plane_mcp import plane
from test_m3_totals_links import analysis_native, PROJECT, AD, ITEM, REQUEST, BASE
from test_oauth import _register, _tokens, _call, _rpc


def test_link_action_can_undo_only_its_unchanged_revision(client,analysis_native,monkeypatch):
    original = plane.transport.handler
    state = {'work':None,'undone':0}
    def respond(request):
        if request.url.path.endswith('/link/'):
            if request.method == 'GET':
                return httpx.Response(200,json={'current_revision':analysis_native['revision'],'work_item':state['work']})
            body = json.loads(request.content)
            if body['action'] == 'unlink':
                assert body['expected_revision'] == analysis_native['revision']
                state['work'] = None
                state['undone'] += 1
                analysis_native['revision'] += 1
                return httpx.Response(200,json={'revision':analysis_native['revision'],'current_revision':analysis_native['revision'],'work_item':None})
            replayed = body["request_id"] in analysis_native["replays"]
            response = original(request)
            if response.status_code == 200 and not replayed:
                state['work'] = response.json()['work_item']
            return response
        return original(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    token = _tokens(client,_register(client),'person-a')['access_token']
    added = _call(client,token,'link_analysis_ad',{**BASE,'ad_id':AD,'work_item_id':ITEM,'expected_revision':7,'request_id':REQUEST})
    assert added['undoable'] is True
    result = _call(client,token,'undo_change',{'action_id':added['action_id']})
    assert result['status'] == 'undone' and state['work'] is None and state['undone'] == 1
    assert _call(client,token,'undo_change',{'action_id':added['action_id']})['status'] == 'already_undone'
    # Replaying the original native command cannot reopen the undone action.
    replay = _call(client,token,'link_analysis_ad',{**BASE,'ad_id':AD,'work_item_id':ITEM,'expected_revision':7,'request_id':REQUEST})
    assert replay['undoable'] is False and state['work'] is None
    assert _call(client,token,'list_my_changes')['changes'][0]['status'] == 'undone'


@pytest.mark.parametrize('changed', ['revision','target'])
def test_later_mapping_changes_block_undo_before_a_post(client,analysis_native,monkeypatch,changed):
    original = plane.transport.handler
    posts = []
    def respond(request):
        if request.method == 'POST':
            posts.append(request)
        if request.method == 'GET' and request.url.path.endswith('/link/'):
            return httpx.Response(200,json={'current_revision':9 if changed == 'revision' else 8,
                'work_item':{'id':REQUEST if changed == 'target' else ITEM}})
        return original(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    token = _tokens(client,_register(client),'person-a')['access_token']
    added = _call(client,token,'link_analysis_ad',{**BASE,'ad_id':AD,'work_item_id':ITEM,'expected_revision':7,'request_id':REQUEST})
    before = len(posts)
    result = _rpc(client,token,'tools/call',{'name':'undo_change','arguments':{'action_id':added['action_id']}}).json()['result']
    assert result['isError'] and '409' in str(result) and len(posts) == before


@pytest.mark.parametrize('failure,status', [('timeout','undoing'),('500','undoing'),('409','applied')])
def test_uncertain_undo_is_not_reopened_for_a_blind_retry(client,analysis_native,monkeypatch,failure,status):
    original = plane.transport.handler
    def respond(request):
        if request.url.path.endswith('/link/'):
            if request.method == 'GET':
                return httpx.Response(200,json={'current_revision':8,'work_item':{'id':ITEM}})
            body = json.loads(request.content)
            if body['action'] == 'unlink':
                if failure == 'timeout':
                    raise httpx.ReadTimeout('Synthetic lost unlink response',request=request)
                return httpx.Response(int(failure))
        return original(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    token = _tokens(client,_register(client),'person-a')['access_token']
    added = _call(client,token,'link_analysis_ad',{**BASE,'ad_id':AD,'work_item_id':ITEM,'expected_revision':7,'request_id':REQUEST})
    result = _rpc(client,token,'tools/call',{'name':'undo_change','arguments':{'action_id':added['action_id']}}).json()['result']
    assert result['isError']
    assert _call(client,token,'list_my_changes')['changes'][0]['status'] == status
