import asyncio,json,sqlite3
from pathlib import Path
import pytest
from sqlmodel import Session
from plane_mcp import actions,consent_v2_backfill as migration,permissions
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import AgentConnection,AgentAction
from plane_mcp.oiksys_identity import Person

pytestmark=pytest.mark.oiksys_guard
CALL=AgentCall('11111111-1111-4111-8111-111111111111',1,'sol-synthetic','agent')
ACTION='a'*32
PERSON=Person('55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666')

def setup_undo(monkeypatch,*,modern,kind,ads='write',allow_delete=False):
    monkeypatch.setattr(get_settings(),'consent_areas_v2_enabled',modern)
    bridge=PlaneMCP()
    monkeypatch.setattr(bridge,'current_call',lambda:CALL)
    with Session(_engine) as db:
        db.add(AgentConnection(id=CALL.connection_id,user_id=CALL.user_id,client_id='agent',client_name='Synthetic',
            levels=json.dumps({'work':'write','structure':'write','analysis':ads,'plane':'write','anuncios':ads,'crm':'write','mcp':'write','tableros':'none'}),allow_delete=allow_delete))
        db.add(AgentAction(id=ACTION,user_id=CALL.user_id,connection_id=CALL.connection_id,client_name="Synthetic",tool='create_work_item' if kind=='delete_created' else 'update_crm_mapping',
            area='work' if kind=='delete_created' else 'analysis',summary='synthetic',status='applied',undo_kind=kind,
            undo_data=json.dumps({'path':'/synthetic','expected':{'id':'synthetic'}})))
        db.commit()
    # The panel grants all requested operations. Keep the real consent guards,
    # action ownership/TTL checks and undo dispatcher; no HTTP is performed.
    async def authorize(*a):return PERSON,True
    async def native(name,args,context=None):return await actions.undo(bridge,args['action_id'])
    monkeypatch.setattr(bridge,'authorize',authorize)
    monkeypatch.setattr(bridge.server,'_call_authorized',native)
    return bridge

@pytest.mark.parametrize('modern',[False,True])
def test_own_creation_undo_without_delete_checkbox(monkeypatch,modern):
    async def scenario():
        bridge=setup_undo(monkeypatch,modern=modern,kind='delete_created')
        async def snapshot(*a,**kw):return {'id':'synthetic'}
        async def deleted(*a,**kw):return None
        monkeypatch.setattr(bridge,'api',snapshot)
        monkeypatch.setattr(actions,'call_api',deleted)
        async def no_children(*a):return None
        monkeypatch.setattr(actions,'_check_created_steps',no_children)
        result=await bridge.server.call_tool('undo_change',{'action_id':ACTION})
        assert result['status']=='undone'
    asyncio.run(scenario())

def test_crm_undo_does_not_require_anuncios_consent(monkeypatch):
    async def scenario():
        bridge=setup_undo(monkeypatch,modern=True,kind='crm_mapping',ads='none')
        from plane_mcp.tools import _crm_mapping
        async def preview(*a,**kw):return {'status':'preview'}
        monkeypatch.setattr(_crm_mapping,'undo_mapping',preview)
        result=await bridge.server.call_tool('undo_change',{'action_id':ACTION})
        assert result['status']=='preview'
    asyncio.run(scenario())

def seed(path):
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE agentconnection(id TEXT PRIMARY KEY,client_id TEXT,levels TEXT,token TEXT)')
        db.executemany('INSERT INTO agentconnection VALUES(?,?,?,?)',[
            ('a','agent','{"work":"write","structure":"read","analysis":"read"}','synthetic-token'),
            ('b','agent',None,'synthetic-token')])

def rows(path):
    with sqlite3.connect(path) as db:return db.execute('SELECT * FROM agentconnection ORDER BY id').fetchall()

def test_new_backfill_backup_includes_wal_and_restores_exactly(tmp_path):
    path=tmp_path/'state.sqlite';backup=tmp_path/'backup.sqlite';seed(path)
    with sqlite3.connect(path) as writer:
        writer.execute('PRAGMA journal_mode=WAL');writer.execute('PRAGMA wal_autocheckpoint=0')
        writer.execute('UPDATE agentconnection SET levels=? WHERE id=?',('{"analysis":"none"}','a'));writer.commit()
        assert Path(str(path)+'-wal').exists()
        before=rows(path)
        assert migration.apply(path,backup)==2
        assert rows(backup)==before
        assert backup.stat().st_mode&0o777==0o600
        assert json.loads(rows(path)[0][2])['crm']=='none'
        assert migration.restore(path,backup)==2
        assert rows(path)==before

@pytest.mark.parametrize('raw',['{','[]','{"analysis":"invalid"}','{"work":"none","work":"write"}'])
def test_new_backfill_invalid_input_is_atomic(tmp_path,raw):
    path=tmp_path/'state.sqlite';backup=tmp_path/'backup.sqlite';seed(path)
    with sqlite3.connect(path) as db:db.execute('UPDATE agentconnection SET levels=? WHERE id=?',(raw,'b'))
    before=rows(path)
    with pytest.raises(ValueError):migration.apply(path,backup)
    assert rows(path)==before and rows(backup)==before

def test_new_backfill_restore_refuses_consent_change_atomically(tmp_path):
    path=tmp_path/'state.sqlite';backup=tmp_path/'backup.sqlite';seed(path)
    migration.apply(path,backup)
    with sqlite3.connect(path) as db:db.execute('UPDATE agentconnection SET levels=? WHERE id=?',('{"crm":"none"}','b'))
    before=rows(path)
    with pytest.raises(ValueError,match='changed'):migration.restore(path,backup)
    assert rows(path)==before
