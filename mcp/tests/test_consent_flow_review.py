import asyncio,json,time
from uuid import uuid4
from types import SimpleNamespace
import pytest,httpx
from sqlmodel import Session,select
from test_consent_proof import proof
from test_consent_flow import flow,post
from test_connect import connect_fixture,portal_says
from plane_mcp import consent_proof,consent_outbox,revocations,tokens,connect
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import ConsentDelivery,ConsentOutbox,AgentConnection,PendingAuthorization

REAL_DELIVER = consent_outbox.deliver

@pytest.mark.parametrize('expired',[False,True])
def test_sol81_validate_proof_at_receive_time(proof,monkeypatch,expired):
    claims,sign=proof;clock=[1000];monkeypatch.setattr(time,'time',lambda:clock[0])
    signed=sign(iat=941,nbf=941,exp=1001) if expired else sign(iat=1001,nbf=1001,exp=1061)
    async def reply(request):
        clock[0]=1002;return httpx.Response(200,json={'proof':signed})
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid',transport=httpx.MockTransport(reply)) as http:
            args=dict(request=claims['request'],connection_id=claims['connection_id'],person_id=claims['sub'],workspace='synthetic',now=1000)
            if expired:
                with pytest.raises(consent_proof.InvalidProof): await consent_proof.acquire(http,**args)
            else:
                assert (await consent_proof.acquire(http,**args))[1]==claims['plane_user_id']
    asyncio.run(run())

@pytest.mark.parametrize('person_mode',[False,True])
def test_sol81_native_crm_reduction_revokes_old_connection(client,flow,monkeypatch,person_mode):
    request,form,person,plane,*_=flow
    monkeypatch.setattr(get_settings(),'principal_mode','person' if person_mode else 'plane')
    async def profile(_):return SimpleNamespace(member_type='team',plane_user_id=plane,generation='synthetic-generation',agents_generation='synthetic-agents')
    portal_says(monkeypatch,profile)
    assert post(client,request,form).status_code==303
    with Session(_engine) as session:
        delivery=session.get(ConsentDelivery,tokens.digest(request));old=session.get(AgentConnection,delivery.connection_id)
        levels=json.loads(old.levels);assert levels['crm']=='write' and levels['analysis']=='none'
        levels['crm']='read'
        changed=revocations.reduce_consent(session,plane,'agent',levels,True,exclude_connection_id=str(uuid4()),
            person_id=old.person_id,verified_plane=bool(old.person_id and old.plane_generation))
        session.commit();assert old.id in changed
        assert session.get(AgentConnection,old.id).revoked_at is not None

def test_sol81_reduction_waits_for_native_plane_revocation_ack(client,flow,monkeypatch):
    import base64,hashlib,secrets
    from urllib.parse import urlsplit,parse_qs
    from plane_mcp.models import ConnectConsent
    request,form,person,plane,*_=flow
    assert post(client,request,form).status_code==303
    with Session(_engine) as session:
        old=session.get(ConsentDelivery,tokens.digest(request));connection=old.connection_id
        data=json.loads(session.get(PendingAuthorization,tokens.digest(request)).request_data)
        new=secrets.token_urlsafe(32);verifier='s'*64
        data['code_challenge']=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        session.add(PendingAuthorization(id=tokens.digest(new),request_data=json.dumps(data),expires_at=int(time.time())+900))
        session.add(ConnectConsent(request_id=tokens.digest(new),user_id=person,csrf_hash=tokens.digest(form['csrf']),expires_at=int(time.time())+900))
        session.commit()
    newform={**form,'mcp':'read'}
    accepted=post(client,new,newform);assert accepted.status_code==303
    code=parse_qs(urlsplit(accepted.headers['location']).query)['code'][0]
    response=client.post('/oauth/token',data={'grant_type':'authorization_code','client_id':'agent',
        'redirect_uri':data['redirect_uri'],'code':code,'code_verifier':verifier,'resource':tokens.resource_url()})
    with Session(_engine) as session:
        assert session.get(AgentConnection,connection).revoked_at is not None
        event=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==tokens.digest(request),ConsentOutbox.kind=='revoke_plane')).one()
        assert not event.acknowledged
    assert response.status_code==503,'OAuth completed while old native Plane revocation was still pending'

def test_sol81_deny_before_acceptance_durably_cancels_bff_binding(client,connect_fixture,monkeypatch):
    request,sign=connect_fixture;monkeypatch.setattr(get_settings(),'connect_outbox_enabled',True)
    client.cookies.set('__Host-mcp-connect',request,path='/')
    headers={'Origin':tokens.issuer()}
    response=client.post('/oauth/connect/receive',json={'assertion':sign()},headers=headers)
    assert response.status_code==200
    response=client.post('/oauth/connect/consent',data={'csrf':response.json()['csrf'],'decision':'deny'},headers=headers)
    assert response.status_code==200
    with Session(_engine) as session:
        assert session.get(PendingAuthorization,tokens.digest(request)).used
        events=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==tokens.digest(request))).all()
        assert any(e.kind=='request_cancel' for e in events),'no durable event cancels the binding BFF wrote before the handoff'


def test_unaccepted_expiry_queues_terminal_revocation_once(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', True)
    client.cookies.set('__Host-mcp-connect', request, path='/')
    response = client.post('/oauth/connect/receive', json={'assertion': sign()}, headers={'Origin': tokens.issuer()})
    assert response.status_code == 200
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(request))
        assert consent_outbox.expire_pending(session, pending.expires_at) == 1
        session.commit()
        assert consent_outbox.expire_pending(session, pending.expires_at) == 0
        events = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == tokens.digest(request))).all()
        assert {e.kind for e in events} == {'request_cancel'}



def test_request_cancel_retries_unavailable_and_lost_response_until_definitive(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', True)
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    response = client.post('/oauth/connect/receive', json={'assertion': sign()}, headers=headers)
    assert response.status_code == 200
    assert client.post('/oauth/connect/consent', data={'csrf': response.json()['csrf'], 'decision': 'deny'}, headers=headers).status_code == 200
    with Session(_engine) as session:
        event = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == tokens.digest(request), ConsentOutbox.kind == 'request_cancel')).one()
        event_id = event.receipt_id
    calls = []
    def responder(req):
        calls.append(json.loads(req.content))
        if len(calls) == 1:
            return httpx.Response(503, json={'error': 'unavailable'})
        if len(calls) == 2:
            raise httpx.ReadTimeout('synthetic lost reply', request=req)
        return httpx.Response(200, json={'status': 'no_binding'})
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid', transport=httpx.MockTransport(responder)) as http:
            assert not await consent_outbox.deliver_request_cancel(lambda: Session(_engine), event_id, http)
            assert not await consent_outbox.deliver_request_cancel(lambda: Session(_engine), event_id, http)
            assert await consent_outbox.deliver_request_cancel(lambda: Session(_engine), event_id, http)
    asyncio.run(run())
    from plane_mcp.models import PendingConsentCancellation
    with Session(_engine) as session:
        record = session.get(PendingConsentCancellation, tokens.digest(request))
        assert record.state == 'terminal' and record.final_result == 'no_binding'
        assert record.request_encrypted is None and record.user_id is None
        assert session.get(ConsentOutbox, event_id).acknowledged
        assert not session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == record.request_hash, ConsentOutbox.kind == 'plane_ack_bff')).all()
    assert calls == [{'request': request}] * 3


def test_request_cancel_binding_present_is_not_terminal(client, connect_fixture, monkeypatch):
    request, sign = connect_fixture
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', True)
    client.cookies.set('__Host-mcp-connect', request, path='/')
    headers = {'Origin': tokens.issuer()}
    response = client.post('/oauth/connect/receive', json={'assertion': sign()}, headers=headers)
    client.post('/oauth/connect/consent', data={'csrf': response.json()['csrf'], 'decision': 'deny'}, headers=headers)
    with Session(_engine) as session:
        event = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == tokens.digest(request), ConsentOutbox.kind == 'request_cancel')).one()
        event_id = event.receipt_id
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid', transport=httpx.MockTransport(lambda _: httpx.Response(409, json={'error': 'binding_present'}))) as http:
            assert not await consent_outbox.deliver_request_cancel(lambda: Session(_engine), event_id, http)
    asyncio.run(run())
    from plane_mcp.models import PendingConsentCancellation
    with Session(_engine) as session:
        assert session.get(PendingConsentCancellation, tokens.digest(request)).state == 'cancelling'
        assert not session.get(ConsentOutbox, event_id).acknowledged


def test_request_cancel_binding_present_reconciles_existing_connection(client, flow):
    from plane_mcp.models import PendingConsentCancellation
    request, form, person, *_ = flow
    assert post(client, request, form).status_code == 303
    request_hash = tokens.digest(request)
    with Session(_engine) as session:
        session.add(PendingConsentCancellation(request_hash=request_hash, request_encrypted='synthetic',
            user_id=person, deadline=int(time.time()) + 900, state='cancelling'))
        session.add(ConsentOutbox(receipt_id=str(uuid4()), request_hash=request_hash, kind='request_cancel'))
        session.commit()
        event = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash, ConsentOutbox.kind == 'request_cancel')).one()
        # Use the valid encrypted request already held by the accepted record.
        pending = session.get(PendingConsentCancellation, request_hash)
        pending.request_encrypted = session.get(ConsentDelivery, request_hash).request_encrypted
        event_id = event.receipt_id
        session.add(pending); session.commit()
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid', transport=httpx.MockTransport(lambda _: httpx.Response(409, json={'error': 'binding_present'}))) as http:
            assert not await consent_outbox.deliver_request_cancel(lambda: Session(_engine), event_id, http)
    asyncio.run(run())
    with Session(_engine) as session:
        record = session.get(ConsentDelivery, request_hash)
        assert record.state == 'terminal'
        assert session.get(PendingConsentCancellation, request_hash) is None
        events = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash)).all()
        assert {'revoke_bff', 'revoke_plane'} <= {e.kind for e in events}

def test_sol81_completed_native_connection_cannot_use_unbound_shortcut(client, flow):
    from plane_mcp.models import ConsentCredential
    request, form, *_ = flow
    assert post(client,request,form).status_code==303
    request_hash=tokens.digest(request)
    with Session(_engine) as session:
        record=session.get(ConsentDelivery,request_hash)
        assert record.completed_at is not None
        assert session.get(ConsentCredential,record.connection_id) is not None
        assert session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.kind=='accepted')).one().acknowledged
        consent_outbox.terminate(session,request_hash);session.commit()
        event=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.kind=='revoke_bff')).one();eid=event.receipt_id
    def respond(req):
        return httpx.Response(409,json={'error':'request_finalized'}) if req.url.path.endswith('/revoke') else httpx.Response(200,json={'status':'revoked'})
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid',transport=httpx.MockTransport(respond)) as http:
            return await REAL_DELIVER(lambda:Session(_engine),eid,http,None,None,int(time.time()))
    delivered=asyncio.run(run())
    with Session(_engine) as session:
        record=session.get(ConsentDelivery,request_hash)
        events=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash)).all()
        observed={'delivered':delivered,'completed_at_retained':record.completed_at is not None,'request_retained':bool(record.request_encrypted),'retention_clock_started':record.revocations_done_at is not None,'events':[(e.kind,e.acknowledged) for e in events]}
        print('COMPLETED-NATIVE',json.dumps(observed))
        assert not delivered and record.revocations_done_at is None and any(e.kind=='revoke_plane' and not e.acknowledged for e in events),observed

def test_sol81_genuine_unacknowledged_preaccept_legacy_event_can_reconcile(client, flow):
    request,form,*_=flow;request_hash=tokens.digest(request)
    areas={a:{'level':form[a],'allow_delete':form[a]=='write'} for a in consent_outbox.AREAS}
    with Session(_engine) as session:
        record=consent_outbox.accept(session,request,form['csrf'],areas,'v1',int(time.time()))
        assert record.completed_at is None
        consent_outbox.terminate(session,request_hash);session.commit()
        event=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.kind=='revoke_bff')).one();eid=event.receipt_id
    def respond(req):
        return httpx.Response(409,json={'error':'request_finalized'}) if req.url.path.endswith('/revoke') else httpx.Response(200,json={'status':'revoked'})
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid',transport=httpx.MockTransport(respond)) as http:
            assert await REAL_DELIVER(lambda:Session(_engine),eid,http,None,None,int(time.time()))
    asyncio.run(run())
    with Session(_engine) as session:
        assert not session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.acknowledged.is_(False))).all()
        assert not session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.kind=='plane_ack_bff')).all()

def test_sol81_request_cancel_rejects_duplicate_status_response(client,connect_fixture,monkeypatch):
    from plane_mcp.models import PendingConsentCancellation
    request,sign=connect_fixture;monkeypatch.setattr(get_settings(),'connect_outbox_enabled',True)
    client.cookies.set('__Host-mcp-connect',request,path='/');headers={'Origin':tokens.issuer()}
    response=client.post('/oauth/connect/receive',json={'assertion':sign()},headers=headers);assert response.status_code==200
    assert client.post('/oauth/connect/consent',data={'csrf':response.json()['csrf'],'decision':'deny'},headers=headers).status_code==200
    request_hash=tokens.digest(request)
    with Session(_engine) as session:
        event=session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash==request_hash,ConsentOutbox.kind=='request_cancel')).one();eid=event.receipt_id
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid',transport=httpx.MockTransport(lambda req:httpx.Response(200,content=b'{"status":"binding_present","status":"no_binding"}',headers={'Content-Type':'application/json'}))) as http:
            return await consent_outbox.deliver_request_cancel(lambda:Session(_engine),eid,http)
    delivered=asyncio.run(run())
    with Session(_engine) as session:
        record=session.get(PendingConsentCancellation,request_hash);event=session.get(ConsentOutbox,eid)
        observed={'delivered':delivered,'acknowledged':event.acknowledged,'state':record.state,'request_retained':bool(record.request_encrypted)}
        print('AMBIGUOUS-RESPONSE',json.dumps(observed))
        assert not delivered and not event.acknowledged and record.request_encrypted,observed


@pytest.mark.parametrize('ambiguous_hop', ['legacy', 'request'])
def test_legacy_reconciliation_rejects_duplicate_json_in_either_response(client, flow, ambiguous_hop):
    request, form, *_ = flow
    request_hash = tokens.digest(request)
    areas = {a: {'level': form[a], 'allow_delete': form[a] == 'write'} for a in consent_outbox.AREAS}
    with Session(_engine) as session:
        consent_outbox.accept(session, request, form['csrf'], areas, 'v1', int(time.time()))
        consent_outbox.terminate(session, request_hash); session.commit()
        event = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash, ConsentOutbox.kind == 'revoke_bff')).one()
        event_id = event.receipt_id
    def respond(req):
        if req.url.path.endswith('/revoke'):
            if ambiguous_hop == 'legacy':
                return httpx.Response(409, content=b'{"error":"other","error":"request_finalized"}')
            return httpx.Response(409, json={'error': 'request_finalized'})
        return httpx.Response(200, content=b'{"status":"binding_present","status":"revoked"}')
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid', transport=httpx.MockTransport(respond)) as http:
            assert not await REAL_DELIVER(lambda: Session(_engine), event_id, http, None, None, int(time.time()))
    asyncio.run(run())
    with Session(_engine) as session:
        record = session.get(ConsentDelivery, request_hash)
        assert record.request_encrypted and record.revocations_done_at is None
        assert not session.get(ConsentOutbox, event_id).acknowledged
        assert session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
            ConsentOutbox.kind == 'revoke_plane', ConsentOutbox.acknowledged.is_(False))).one()
