"""Actual MCP/OAuth -> Plane HTTP -> independent worker -> fake Graph for P2/P3."""
import json
import os
import re
import threading
import uuid
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
import httpx
import pytest
from plane_mcp import plane
from plane_mcp.config import get_settings
from test_oauth import _register,_pkce,_authorize_params,_call,RESOURCE,CLAUDE_CALLBACK

pytestmark=pytest.mark.skipif(not os.environ.get('PROPOSALS_NATIVE_E2E'),reason='owned A4 HTTP fixture required')


def test_apply_resolves_relative_budget_and_confirmation_executes_only_that_absolute(client,monkeypatch):
    fixture=json.loads(Path('/app/mcp-fixture/fixture.json').read_text())
    expected=fixture.get('expected_budget_minor',1600)
    delta=fixture.get('change_bps',-2000)
    monkeypatch.setattr(plane,'transport',None)
    settings=get_settings();native=os.environ['META_WRITE_PLANE_URL']
    monkeypatch.setattr(settings,'plane_base_url',native);monkeypatch.setattr(settings,'plane_public_url',native)
    client_id=_register(client);verifier,challenge=_pkce()
    redirect=client.get('/oauth/authorize',params=_authorize_params(client_id,challenge),follow_redirects=False)
    with httpx.Client(timeout=30,trust_env=False,follow_redirects=False) as browser:
        browser.cookies.set(fixture['cookie_name'],fixture['session_cookie'])
        screen=browser.get(redirect.headers['location'])
        assert screen.status_code==200
        csrf=re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"',screen.text)[1]
        reference=parse_qs(urlsplit(redirect.headers['location']).query)['request'][0]
        accepted=browser.post(redirect.headers['location'],data={'request':reference,'csrfmiddlewaretoken':csrf,
            'decision':'allow','work':'read','structure':'read','analysis':'write','grapheus':'read'})
        assert accepted.status_code==200 and 'refresh' in accepted.headers
    callback=client.get(accepted.headers['refresh'].split('url=',1)[1],follow_redirects=False)
    code=parse_qs(urlsplit(callback.headers['location']).query)['code'][0]
    minted=client.post('/oauth/token',data={'grant_type':'authorization_code','code':code,'code_verifier':verifier,
        'client_id':client_id,'redirect_uri':CLAUDE_CALLBACK,'resource':RESOURCE})
    assert minted.status_code==200
    token=minted.json()['access_token'];scope={k:fixture[k] for k in ('workspace_slug','project_id')}
    stop=threading.Event();errors=[]
    def pump():
        try:
            with httpx.Client(timeout=30,trust_env=False) as driver:
                while not stop.is_set():
                    response=driver.post(os.environ['META_WRITE_DRIVER_URL']+'/tick')
                    assert response.status_code==200,response.text
                    stop.wait(.1)
        except BaseException as exc:errors.append(exc)
    thread=threading.Thread(target=pump);thread.start()
    try:
        preview=_call(client,token,'apply_analysis_proposal',{**scope,'proposal_id':fixture['proposal_id']})
    finally:
        stop.set();thread.join(timeout=35)
    assert not thread.is_alive() and not errors
    assert preview['state']=='ready' and preview['proposal_state']=='applying'
    assert preview['diff']==[{'field':'daily_budget','before':2000,'after':expected}]
    with httpx.Client(timeout=30,trust_env=False) as driver:
        response=driver.post(os.environ['META_WRITE_DRIVER_URL']+'/tick')
        assert response.status_code==200 and response.json()['writes']==0
        replay=_call(client,token,'apply_analysis_proposal',{**scope,'proposal_id':fixture['proposal_id']})
        assert replay['preview_id']==preview['preview_id'] and replay['confirm_token']==preview['confirm_token']
        confirm={**scope,'request_id':str(uuid.uuid4()),'preview_id':preview['preview_id'],'confirm_token':preview['confirm_token']}
        operation=_call(client,token,'confirm_analysis_meta_write',confirm)
        assert operation['proposal_state']=='confirmed'
        response=driver.post(os.environ['META_WRITE_DRIVER_URL']+'/tick')
        assert response.status_code==200 and response.json()['writes']==1
        result=_call(client,token,'get_analysis_meta_write',{**scope,'operation_id':operation['operation_id']})
        assert result['state']=='succeeded' and result['proposal_state']=='executed'
        assert result['result']['after']['delivery']['budget_container']['daily_budget']==expected
        assert _call(client,token,'confirm_analysis_meta_write',confirm)['operation_id']==operation['operation_id']
        assert driver.post(os.environ['META_WRITE_DRIVER_URL']+'/tick').json()['writes']==1
        proposals=_call(client,token,'list_analysis_proposals',{**scope,'state':'executed'})
        [proposal]=proposals['results']
        assert proposal['write_job']==operation['operation_id'] and proposal['parameters']=={'change_bps':delta}
        assert proposal['rule']==fixture.get('rule','P2')
