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


@pytest.mark.parametrize('entry',['service'])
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
        asyncio.run(plane.service_call('nexo/section', {}))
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
        asyncio.run(plane.service_call('nexo/section', {}))
    assert caught.value.code == expected and caught.value.status_code == 404
    assert 'Readable cause' in str(caught.value)


@pytest.mark.parametrize('entry',['service'])
def test_error_messages_are_bounded_and_redacted_before_truncation(client,monkeypatch,entry):
    call,credential = agent(client)
    body = {'detail':'Invalid date '+credential+' '+('x'*1500),'headers':{'Cookie':'hidden'}}
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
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
        asyncio.run(plane.service_call('nexo/section', {}))
    assert caught.value.status_code==status
    assert not any(value in str(caught.value) for value in ('private','hidden','disclosed'))


@pytest.mark.parametrize('status',[400,403])
def test_non_json_errors_preserve_status_without_exposing_html(client,monkeypatch,status):
    call,_=agent(client)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:
        httpx.Response(status,text='<html>private internal body</html>',headers={'Content-Type':'application/json'})))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.service_call('nexo/section', {}))
    assert caught.value.status_code==status and 'private internal body' not in str(caught.value)


@pytest.mark.parametrize('entry',['service'])
def test_known_credential_in_error_field_name_is_not_echoed(client,monkeypatch,entry):
    call,credential=agent(client)
    secret='a'+('bd3914c7'*8)[:63]
    monkeypatch.setattr(get_settings(),'service_secret',secret)
    private=credential if entry=='api' else secret
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json={private:['Invalid value']})))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.service_call('exchange',{'code':'one-use-synthetic','state':'browser-synthetic'}))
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
        asyncio.run(plane.service_call('nexo/section', {**payload, **(params or {})}))
    assert marker not in str(caught.value),'Private value was disclosed despite its sensitive field'

@pytest.mark.parametrize('entry',['service'])
def test_deep_json_still_has_a_plane_error_and_http_status(client,monkeypatch,entry):
    call,_=agent(client)
    # Valid JSON, far below 64 KiB; it exceeds the JSON decoder's recursion limit.
    body='['*1500+'0'+']'*1500
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,text=body,headers={'Content-Type':'application/json'})))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.service_call('requests',{}))
    assert caught.value.status_code==400 and len(str(caught.value))<=500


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
        asyncio.run(plane.service_call('nexo/section', source))
    assert caught.value.status_code == 400
    assert str(caught.value) == 'Plane service exchange failed (400)'

@pytest.mark.parametrize('kind',['cookie','authorization','set_cookie'])
@pytest.mark.parametrize('entry', ['service'])
def test_composite_header_credentials_are_not_reflected(client,monkeypatch,kind,entry):
    call,_=agent(client);marker='opaqueSyntheticCompositeCredential98765'
    header={'cookie':{'Cookie':'session-id='+marker},'authorization':{'Authorization':'Bearer '+marker},'set_cookie':{'Set-Cookie':'session-id='+marker+'; Path=/; HttpOnly'}}[kind]
    body={'detail':'Invalid configuration: '+marker,'headers':header}
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(lambda request:httpx.Response(400,json=body)))
    with pytest.raises(plane.PlaneError) as caught:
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
        assert marker in request.content.decode()
        return httpx.Response(400, json={'detail': f'Invalid configuration: {marker}; {secret}'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.service_call('nexo/section', {'token': marker}))
    assert marker not in str(caught.value) and secret not in str(caught.value)
    assert 'Invalid configuration' in str(caught.value)


@pytest.mark.parametrize('fragment', ['Bearer {secret}', 'session-id={secret}', 'api_key="{secret}"'])
def test_secrets_detected_in_text_are_also_redacted_as_standalone_values(client, monkeypatch, fragment):
    call, _ = agent(client)
    secret = 'opaqueSyntheticTextCredential987654'
    body = {'detail': f'Invalid configuration: {secret}', 'errors': [fragment.format(secret=secret)]}
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(400, json=body)))
    with pytest.raises(plane.PlaneError) as caught:
        asyncio.run(plane.service_call('nexo/section', {}))
    assert secret not in str(caught.value)


@pytest.mark.parametrize('entry', ['service'])
def test_private_http_response_headers_cannot_be_reflected_in_the_body(client, monkeypatch, entry):
    call, _ = agent(client)
    secret = 'opaqueSyntheticResponseHeaderCredential987654'
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(
        400, json={'detail': 'Invalid configuration: ' + secret},
        headers={'Set-Cookie': 'session-id=' + secret + '; Path=/; HttpOnly'})))
    with pytest.raises(plane.PlaneError) as caught:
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
        asyncio.run(plane.service_call('nexo/section', excessive if source=='query' else {}))
    assert str(caught.value)=='Plane service exchange failed (400)'
