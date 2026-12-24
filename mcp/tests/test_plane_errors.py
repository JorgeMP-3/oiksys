"""Plane validation errors reach MCP clients with a bounded, safe cause."""
import httpx
import asyncio
import pytest
from sqlmodel import Session

from plane_mcp import plane
from plane_mcp.config import decrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentConnection, OAuthToken
from plane_mcp.tokens import digest
from test_oauth import _register, _rpc, _tokens

PROJECT = '11111111-1111-4111-8111-111111111111'
ITEM = '33333333-3333-4333-8333-333333333333'
AD = '44444444-4444-4444-8444-444444444444'
REQUEST = '55555555-5555-4555-8555-555555555555'
ROOT = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/'
BASE = {'workspace_slug':'synthetic','project_id':PROJECT}


def agent(client):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        token = session.get(OAuthToken, digest(access))
        connection = session.get(AgentConnection, token.connection_id)
        return AgentCall(token.user_id, token.auth_version, token.connection_id, token.client_id), decrypt(connection.plane_token_encrypted)


def test_work_item_validation_cause_reaches_the_mcp_client(client, monkeypatch):
    previous = plane.transport.handler
    def respond(request):
        if request.url.path.startswith('/auth/'):
            return previous(request)
        return httpx.Response(400, json={'target_date': ['must be after start_date']})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    access = _tokens(client, _register(client), 'person-a')['access_token']
    response = _rpc(client, access, 'tools/call', {'name': 'create_work_item', 'arguments': {
        'workspace_slug': 'synthetic', 'project_id': PROJECT,
        'fields': {'name': 'Synthetic', 'start_date': '2026-10-15', 'target_date': '2026-10-14'}}})
    result = response.json()['result']
    assert result['isError']
    assert '400' in str(result)
    assert 'target_date: must be after start_date' in str(result)


@pytest.mark.parametrize('entry',['api','service'])
def test_error_cause_never_echoes_credentials_or_headers(client,monkeypatch,entry):
    call, credential = agent(client)
    secret = get_settings().service_secret
    code = 'synthetic-one-use-code-credential'
    body = {'detail': f'Invalid date ({credential}; {secret}; {code})',
            'headers': {'X-Api-Key': credential,'Cookie':'synthetic-private-cookie',
                        'Authorization':'Bearer synthetic-other-bearer'},
            'password': 'synthetic-private-password'}
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request: httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        if entry=='api':
            asyncio.run(plane.call_api(call,'POST','/api/v1/workspaces/synthetic/',json={'token':code}))
        else:
            asyncio.run(plane.service_call('exchange',{'code':code,'state':'synthetic-browser-state'}))
    error = str(caught.value)
    assert 'Invalid date' in error and caught.value.status_code==400
    for private in (credential,secret,code,'synthetic-private-cookie','synthetic-other-bearer','synthetic-private-password'):
        assert private not in error


@pytest.mark.parametrize('body,expected',[
    ({'detail':['invalid period','choose a supported value']}, 'invalid period; choose a supported value'),
    ({'error':'Intake is disabled'}, 'Intake is disabled'),
    ({'message':'Revision conflict'}, 'Revision conflict'),
    ({'errors':{'target_date':['must be after start_date']}}, 'target_date: must be after start_date'),
    ({'non_field_errors':['invalid date range']}, 'non_field_errors: invalid date range'),
    ({'priority':['invalid choice'],'start_date':['use YYYY-MM-DD']}, 'priority: invalid choice; start_date: use YYYY-MM-DD'),
    ({'required_field':'This field is required.'}, 'required_field: This field is required.'),
])
def test_native_error_shapes_have_readable_causes(client,monkeypatch,body,expected):
    call,_ = agent(client)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/'))
    assert expected in str(caught.value)


@pytest.mark.parametrize('body,expected', [
    ({'code': 'capability_unavailable', 'detail': 'Readable cause'}, 'capability_unavailable'),
    ({'error': {'code': 'capability_unavailable', 'detail': 'Readable cause'}}, 'capability_unavailable'),
    ({'code': 'Invalid code', 'detail': 'Readable cause'}, None),
    ({'code': 'a' * 65, 'detail': 'Readable cause'}, None),
    ({'code': ['capability_unavailable'], 'detail': 'Readable cause'}, None),
    ({'code': 'private_marker', 'password': 'private_marker', 'detail': 'Readable cause'}, None),
])
def test_structured_error_code_is_independent_of_detail_and_respects_redaction(client, monkeypatch, body, expected):
    call, _ = agent(client)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(404, json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call, 'GET', '/api/v1/workspaces/synthetic/'))
    assert caught.value.code == expected and caught.value.status_code == 404
    assert 'Readable cause' in str(caught.value)


@pytest.mark.parametrize('tool,args,method,path,status,body,cause',[
    ('create_work_item',{'fields':{'name':'Synthetic','priority':'high','start_date':'2026-13-45'}},'POST',ROOT+'work-items/',400,
     {'priority':['invalid choice'],'start_date':['use YYYY-MM-DD']},'priority: invalid choice; start_date: use YYYY-MM-DD'),
    ('create_work_item',{'fields':{'name':'Synthetic','start_date':'2026-10-15','target_date':'2026-10-14'}},'POST',ROOT+'work-items/',400,
     {'target_date':['must be after start_date']},'target_date: must be after start_date'),
    ('create_work_item',{'fields':{'name':'Synthetic','parent':ITEM}},'POST',ROOT+'work-items/',400,
     {'parent':['must belong to this project']},'parent: must belong to this project'),
    ('create_intake_item',{'fields':{'name':'Synthetic intake'}},'POST',ROOT+'intake-issues/',400,
     {'error':'Intake is disabled'},'Intake is disabled'),
    ('add_relation',{'work_item_id':ITEM,'relation_type':'relates_to','work_item_ids':[AD]},'POST',ROOT+f'work-items/{ITEM}/relations/manage/',400,
     {'relation_type':['unsupported relation type']},'relation_type: unsupported relation type'),
    ('archive_work_item',{'work_item_id':ITEM},'POST',ROOT+f'work-items/{ITEM}/archive/',400,
     {'detail':'Complete or cancel the work item before archiving'},'Complete or cancel the work item before archiving'),
    ('link_analysis_ad',{'ad_id':AD,'work_item_id':ITEM,'expected_revision':0,'request_id':REQUEST},'POST',ROOT+f'analysis/user/ads/{AD}/link/',404,
     {'detail':'Work item not found in this project'},'Work item not found in this project'),
    ('link_analysis_ad',{'ad_id':AD,'work_item_id':ITEM,'expected_revision':0,'request_id':REQUEST},'POST',ROOT+f'analysis/user/ads/{AD}/link/',409,
     {'detail':'Link revision conflict'},'Link revision conflict'),
    ('update_analysis_verdict_settings',{'scope':'mine','values':{'warn_multiplier':-1}},'PUT',ROOT+'analysis/user/verdict-settings/',400,
     {'warn_multiplier':['must be at least 1']},'warn_multiplier: must be at least 1'),
    ('get_analysis_totals',{},'GET',ROOT+'analysis/user/totals/',409,
     {'detail':'Mixed timezones require an account_id'},'Mixed timezones require an account_id'),
    # A schema-valid input reaches the native error boundary; M3 covers invalid enums before HTTP.
    ('get_analysis_workspace_wall',{'project_ids':[PROJECT],'filters':{'ai':'disagree'}},'GET','/api/v1/workspaces/synthetic/analysis/user/wall/',400,
     {'ai':['unsupported filter value']},'ai: unsupported filter value'),
])
def test_issue_525_causes_reach_all_eleven_tool_calls(client,monkeypatch,tool,args,method,path,status,body,cause):
    previous = plane.transport.handler
    seen = []
    def respond(request):
        if (request.method,request.url.path)==(method,path):
            seen.append(request)
            return httpx.Response(status,json=body)
        if request.method=='GET' and request.url.path.endswith('/verdict-settings/'):
            return httpx.Response(200,json={'mine':{'warn_multiplier':1},'project':{'warn_multiplier':1}})
        return previous(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access = _tokens(client,_register(client),'person-a')['access_token']
    response = _rpc(client,access,'tools/call',{'name':tool,'arguments':{**BASE,**args}})
    result = response.json()['result']
    assert seen and result['isError'],result
    message = result['content'][0]['text']
    assert str(status) in message and cause in message


def test_retry_header_is_a_numeric_hint_and_cannot_echo_a_secret(client,monkeypatch):
    call,_ = agent(client)
    secret = get_settings().service_secret
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:
        httpx.Response(429,json={'detail':secret},headers={'Retry-After':secret})))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/'))
    assert caught.value.status_code==429 and secret not in str(caught.value)
    assert 'Retry after 60 seconds' in str(caught.value)


@pytest.mark.parametrize('entry',['api','service'])
def test_error_messages_are_bounded_and_redacted_before_truncation(client,monkeypatch,entry):
    call,credential = agent(client)
    body = {'detail':'Invalid date '+credential+' '+('x'*1500),'headers':{'Cookie':'hidden'}}
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        if entry=='api':
            asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/'))
        else:
            asyncio.run(plane.service_call('requests',{}))
    message=str(caught.value)
    assert message.startswith('Plane') and 'Invalid date' in message
    assert credential not in message and len(message)<=500


@pytest.mark.parametrize('status,body',[
    (400,{'private':'must never be disclosed','headers':{'Cookie':'hidden'}}),
    (403,{'detail':'private project data','secret':['hidden']}),
    (404,{'private':'must never be disclosed'}),
    (500,{'detail':'private internal traceback with hidden credentials'}),
])
def test_permission_and_internal_error_metadata_stay_private(client,monkeypatch,status,body):
    call,_=agent(client)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(status,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/'))
    assert caught.value.status_code==status
    assert not any(value in str(caught.value) for value in ('private','hidden','disclosed'))


@pytest.mark.parametrize('status',[400,403])
def test_non_json_errors_preserve_status_without_exposing_html(client,monkeypatch,status):
    call,_=agent(client)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:
        httpx.Response(status,text='<html>private internal body</html>',headers={'Content-Type':'application/json'})))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'POST','/api/v1/workspaces/synthetic/',json=[]))
    assert caught.value.status_code==status and 'private internal body' not in str(caught.value)


@pytest.mark.parametrize('entry',['api','service'])
def test_known_credential_in_error_field_name_is_not_echoed(client,monkeypatch,entry):
    call,credential=agent(client)
    secret='a'+('bd3914c7'*8)[:63]
    monkeypatch.setattr(get_settings(),'service_secret',secret)
    private=credential if entry=='api' else secret
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json={private:['Invalid value']})))
    with pytest.raises(plane.PlaneError) as caught:
        if entry=='api':asyncio.run(plane.call_api(call,'POST','/api/v1/workspaces/synthetic/',json={}))
        else:asyncio.run(plane.service_call('exchange',{'code':'one-use-synthetic','state':'browser-synthetic'}))
    assert private not in str(caught.value),'Known credential was disclosed through the JSON field name'

@pytest.mark.parametrize('location',['nested_request','query','response_metadata'])
def test_private_value_occurrences_are_removed(client,monkeypatch,location):
    call,_=agent(client);marker='opaqueSyntheticPrivateValue987654'
    payload={'settings':{'password':marker}} if location=='nested_request' else {}
    params={'api_key':marker} if location=='query' else None
    body={'detail':'Invalid configuration: '+marker}
    if location=='response_metadata':body['password']=marker
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'POST','/api/v1/workspaces/synthetic/',json=payload,params=params))
    assert marker not in str(caught.value),'Private value was disclosed despite its sensitive field'

@pytest.mark.parametrize('entry',['api','service'])
def test_deep_json_still_has_a_plane_error_and_http_status(client,monkeypatch,entry):
    call,_=agent(client)
    # Valid JSON, far below 64 KiB; it exceeds the JSON decoder's recursion limit.
    body='['*1500+'0'+']'*1500
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,text=body,headers={'Content-Type':'application/json'})))
    with pytest.raises(plane.PlaneError) as caught:
        if entry=='api':asyncio.run(plane.call_api(call,'POST','/api/v1/workspaces/synthetic/',json={}))
        else:asyncio.run(plane.service_call('requests',{}))
    assert caught.value.status_code==400 and len(str(caught.value))<=500

def test_credential_reflection_does_not_reach_the_mcp_client(client,monkeypatch):
    old=plane.transport.handler;seen=[]
    def response(request):
        if request.url.path.startswith('/auth/'):
            return old(request)
        credential=request.headers['x-api-key'];seen.append(credential)
        return httpx.Response(400,json={credential:['Invalid value']})
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(response))
    access=_tokens(client,_register(client),'person-a')['access_token']
    result=_rpc(client,access,'tools/call',{'name':'create_work_item','arguments':{'workspace_slug':'synthetic','project_id':'11111111-1111-4111-8111-111111111111','fields':{'name':'Synthetic'}}}).json()['result']
    assert seen and result['isError']
    assert seen[-1] not in str(result),'Native API credential reached the external MCP result'


@pytest.mark.parametrize('limit', ['depth', 'nodes', 'private_size'])
def test_incomplete_privacy_scan_keeps_only_the_http_error(client, monkeypatch, limit):
    call, _ = agent(client)
    private = 'opaqueSyntheticPrivateValue987654'
    if limit == 'depth':
        source = {'password': private}
        for _ in range(9):
            source = {'settings': source}
    elif limit == 'nodes':
        source = {'settings': [{} for _ in range(2048)], 'password': private}
    else:
        source = {'password': 'x' * 65537 + private}
    body = {'detail': 'Invalid configuration: ' + private}
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(400, json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call, 'POST', '/api/v1/workspaces/synthetic/', json=source))
    assert caught.value.status_code == 400
    assert str(caught.value) == 'Plane API returned 400'

@pytest.mark.parametrize('kind',['cookie','authorization','set_cookie'])
@pytest.mark.parametrize('entry', ['api', 'service'])
def test_composite_header_credentials_are_not_reflected(client,monkeypatch,kind,entry):
    call,_=agent(client);marker='opaqueSyntheticCompositeCredential98765'
    header={'cookie':{'Cookie':'session-id='+marker},'authorization':{'Authorization':'Bearer '+marker},'set_cookie':{'Set-Cookie':'session-id='+marker+'; Path=/; HttpOnly'}}[kind]
    body={'detail':'Invalid configuration: '+marker,'headers':header}
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        if entry == 'api':
            asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/'))
        else:
            asyncio.run(plane.service_call('requests', {}))
    assert marker not in str(caught.value),'A credential component of a private header was reflected'


def test_known_opaque_native_and_service_credentials_are_redacted_exactly(client, monkeypatch):
    from plane_mcp.config import encrypt
    call, _ = agent(client)
    marker = 'opaqueKnownNativeCredential987654'
    with Session(_engine) as session:
        connection = session.get(AgentConnection, call.connection_id)
        connection.plane_token_encrypted = encrypt(marker)
        session.add(connection)
        session.commit()
    secret = get_settings().service_secret
    def respond(request):
        assert request.headers['X-Api-Key'] == marker
        return httpx.Response(400, json={'detail': f'Invalid configuration: {marker}; {secret}'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call, 'GET', '/api/v1/workspaces/synthetic/'))
    assert marker not in str(caught.value) and secret not in str(caught.value)
    assert 'Invalid configuration' in str(caught.value)


@pytest.mark.parametrize('fragment', ['Bearer {secret}', 'session-id={secret}', 'api_key="{secret}"'])
def test_secrets_detected_in_text_are_also_redacted_as_standalone_values(client, monkeypatch, fragment):
    call, _ = agent(client)
    secret = 'opaqueSyntheticTextCredential987654'
    body = {'detail': f'Invalid configuration: {secret}', 'errors': [fragment.format(secret=secret)]}
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(400, json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call, 'GET', '/api/v1/workspaces/synthetic/'))
    assert secret not in str(caught.value)


@pytest.mark.parametrize('entry', ['api', 'service'])
def test_private_http_response_headers_cannot_be_reflected_in_the_body(client, monkeypatch, entry):
    call, _ = agent(client)
    secret = 'opaqueSyntheticResponseHeaderCredential987654'
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(
        400, json={'detail': 'Invalid configuration: ' + secret},
        headers={'Set-Cookie': 'session-id=' + secret + '; Path=/; HttpOnly'})))
    with pytest.raises(plane.PlaneError) as caught:
        if entry == 'api':
            asyncio.run(plane.call_api(call, 'GET', '/api/v1/workspaces/synthetic/'))
        else:
            asyncio.run(plane.service_call('requests', {}))
    assert secret not in str(caught.value)

@pytest.mark.parametrize('source',['query','response'])
def test_over_budget_sources_drop_the_cause(client,monkeypatch,source):
    call,_=agent(client);marker='opaqueSyntheticPrivateValue987654'
    excessive={'settings':[{} for _ in range(2048)],'password':marker}
    body={'detail':'Invalid configuration: '+marker}
    if source=='response':body.update(excessive)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.call_api(call,'GET','/api/v1/workspaces/synthetic/',params=excessive if source=='query' else None))
    assert str(caught.value)=='Plane API returned 400'

def test_cookie_component_does_not_reach_the_mcp_result(client,monkeypatch):
    old=plane.transport.handler;marker='opaqueSyntheticCompositeCredential98765';seen=[]
    def respond(request):
        if request.url.path.startswith('/auth/'):
            return old(request)
        seen.append(request)
        return httpx.Response(400,json={'detail':'Invalid configuration: '+marker,'headers':{'Cookie':'session-id='+marker}})
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    access=_tokens(client,_register(client),'person-a')['access_token']
    result=_rpc(client,access,'tools/call',{'name':'create_work_item','arguments':{'workspace_slug':'synthetic','project_id':'11111111-1111-4111-8111-111111111111','fields':{'name':'Synthetic'}}}).json()['result']
    assert seen and result['isError']
    assert marker not in str(result),'Private cookie component reached the external MCP result'
