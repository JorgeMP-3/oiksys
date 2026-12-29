import asyncio,base64,hashlib,json,time
from datetime import datetime,timezone
from urllib.parse import parse_qs,urlsplit
import pytest
from sqlmodel import Session
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import connect,tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentConnection,PendingAuthorization,User
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import PersonProfile
from plane_mcp.oiksys_permissions import PermissionSnapshot,RegistrySnapshot
from test_connect import AGENTS,connect_fixture,portal_says
pytestmark=pytest.mark.oiksys_guard
PERSON='22222222-2222-4222-8222-222222222222';PLANE='11111111-1111-4111-8111-111111111111';GEN='33333333-3333-4333-8333-333333333333'

def bridge_fixture(monkeypatch,levels,events=False):
    settings=get_settings();monkeypatch.setattr(settings,'principal_mode','person');monkeypatch.setattr(settings,'events_enabled',events)
    call=AgentCall('person:'+PERSON,0,'synthetic-person','agent',person_id=PERSON)
    with Session(_engine) as db:
        db.add(AgentConnection(id=call.connection_id,user_id=call.user_id,person_id=PERSON,client_id='agent',client_name='Synthetic',agents_generation=AGENTS,levels=json.dumps(levels)))
        db.commit()
    class Identity:
        async def person(self,p):return PersonProfile(PERSON,'team','Synthetic',None,None,AGENTS) if p==PERSON else None
    class Permissions:
        async def allows(self,*a,**kw):return True
        async def snapshot(self,p):return PermissionSnapshot('"synthetic"',{a:{'leer':'*','editar':'*','borrar':'*'} for a in ['plane','anuncios','crm','tableros','mcp']})
        async def registry(self):
            from test_event_subscription import CL_A
            return RegistrySnapshot(1,frozenset({CL_A}),{},frozenset())
    b=PlaneMCP();b._identity=Identity();b._permissions=Permissions();monkeypatch.setattr(b,'current_call',lambda:call)
    return b,call

@pytest.mark.parametrize('modern', [False, True])
@pytest.mark.parametrize('name',['get_analysis_dealer_results','get_analysis_crm_gap_alert'])
def test_combined_reports_do_not_read_crm_when_crm_consent_is_none(monkeypatch,name,modern):
    async def scenario():
        b,call=bridge_fixture(monkeypatch,{'plane':'none','anuncios':'read','crm':'none','tableros':'none','mcp':'read'})
        monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', modern)
        invoked=[]
        async def backend(*a,**kw):
            b.check('analysis','read');invoked.append(True);return {'synthetic_combined_report':True}
        monkeypatch.setattr(get_settings(), 'anuncios_tools', name)
        monkeypatch.setattr(b.server,'_call_authorized',backend)
        with pytest.raises(ToolError):await b.server.call_tool(name,{'project_id':PLANE})
        assert not invoked
    asyncio.run(scenario())

@pytest.mark.parametrize('modern', [False, True])
def test_event_notices_respect_new_connection_area_none(monkeypatch, modern):
    from test_event_subscription import _notice,CL_A
    async def scenario():
        b,call=bridge_fixture(monkeypatch,{'plane':'none','anuncios':'none','crm':'none','tableros':'none','mcp':'read'},events=True)
        monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', modern)
        with Session(_engine) as db:db.add(_notice(CL_A,datetime.now(timezone.utc)));db.commit()
        result=await b.server.call_tool('list_client_changes',{'since':datetime.now(timezone.utc).date().isoformat()})
        assert result.structured_content['cambios']==[], 'CRM notice escaped a crm=none connection'
    asyncio.run(scenario())

def test_reduced_consent_revokes_previous_connection_after_plane_link_added(client,connect_fixture,monkeypatch):
    request,sign=connect_fixture;monkeypatch.setattr(get_settings(),'principal_mode','person')
    old_subject='person:'+PERSON
    old_levels={'plane':'none','anuncios':'write','crm':'write','tableros':'none','mcp':'write'}
    with Session(_engine) as db:
        db.add(User(id=old_subject));db.add(AgentConnection(id='old-unlinked',user_id=old_subject,person_id=PERSON,client_id='synthetic-client',client_name='Synthetic',levels=json.dumps(old_levels)))
        db.flush();pair=tokens.issue_tokens(db,user_id=old_subject,connection_id='old-unlinked',client_id='synthetic-client',resource=tokens.resource_url(),scope=tokens.SCOPE,auth_version=0)
        pending=db.get(PendingAuthorization,tokens.digest(request));data=json.loads(pending.request_data)
        verifier='s'*64;data.update(client_id='synthetic-client',code_challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode())
        pending.request_data=json.dumps(data);db.add(pending);db.commit()
    async def profile(p):return PersonProfile(PERSON,'team','Synthetic',PLANE,GEN,AGENTS)
    portal_says(monkeypatch,profile)
    client.cookies.set('__Host-mcp-connect',request,path='/');headers={'Origin':tokens.issuer()}
    received=client.post('/oauth/connect/receive',json={'assertion':sign(sub=PERSON)},headers=headers);assert received.status_code==200
    form={'plane':'none','anuncios':'read','crm':'read','tableros':'none','context':'none','mcp':'read','csrf':received.json()['csrf'],'decision':'allow'}
    accepted=client.post('/oauth/connect/consent',data=form,headers=headers);assert accepted.status_code==200
    code=parse_qs(urlsplit(accepted.headers['refresh'].removeprefix('0;url=')).query)['code'][0]
    exchanged=client.post('/oauth/token',data={'grant_type':'authorization_code','client_id':'synthetic-client','redirect_uri':data['redirect_uri'],'code':code,'code_verifier':verifier,'resource':tokens.resource_url()})
    assert exchanged.status_code==200,exchanged.text
    with Session(_engine) as db:
        assert tokens.verify_access(db,pair.access_token) is None,'old write token survived same-person reduced consent across a Plane link change'


def test_person_only_consent_is_independent_of_plane_link_changes(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    monkeypatch.setattr(get_settings(), 'principal_mode', 'person')
    verifier = 's' * 64
    with Session(_engine) as db:
        pending = db.get(PendingAuthorization, tokens.digest(request))
        data = json.loads(pending.request_data)
        data.update(client_id='synthetic-client', code_challenge=base64.urlsafe_b64encode(
            hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode())
        pending.request_data = json.dumps(data)
        db.add(pending)
        db.commit()
    generation = [GEN]
    async def profile(person):
        return PersonProfile(PERSON, 'team', 'Synthetic', PLANE, generation[0], AGENTS)
    portal_says(monkeypatch, profile)
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    received = client.post('/oauth/connect/receive', json={'assertion': sign(sub=PERSON)}, headers=headers)
    form = {'plane': 'none', 'anuncios': 'read', 'crm': 'read', 'tableros': 'none', 'context': 'none', 'mcp': 'read',
            'csrf': received.json()['csrf'], 'decision': 'allow'}
    accepted = client.post('/oauth/connect/consent', data=form, headers=headers)
    code = parse_qs(urlsplit(accepted.headers['refresh'].removeprefix('0;url=')).query)['code'][0]
    generation[0] = '44444444-4444-4444-8444-444444444444'
    exchanged = client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': 'synthetic-client',
        'redirect_uri': data['redirect_uri'], 'code': code, 'code_verifier': verifier, 'resource': tokens.resource_url()})
    assert exchanged.status_code == 200
    with Session(_engine) as db:
        access = tokens.verify_access(db, exchanged.json()['access_token'])
        connection = db.get(AgentConnection, access.connection_id)
        assert connection.user_id == 'person:' + PERSON
        assert not connection.plane_generation and not connection.plane_token_encrypted
