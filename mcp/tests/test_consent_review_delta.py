import asyncio,json,sys,sqlite3
import pytest
from sqlmodel import Session
from test_consent_review_regressions import setup_undo,ACTION
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from plane_mcp import consent_v2_backfill as migration
pytestmark=pytest.mark.oiksys_guard

@pytest.mark.parametrize('modern',[False,True])
@pytest.mark.parametrize('kind',['month_campaign','unlink_analysis_ad'])
def test_native_owned_undo_keeps_v1_write_consent(monkeypatch,modern,kind):
    async def scenario():
        bridge=setup_undo(monkeypatch,modern=modern,kind=kind,allow_delete=False)
        with Session(_engine) as db:
            action=db.get(AgentAction,ACTION)
            action.area='work' if kind=='month_campaign' else 'analysis'
            action.tool={'month_campaign':'clone_month_campaign','unlink_analysis_ad':'link_analysis_ad'}[kind]
            db.add(action);db.commit()
        if kind == 'unlink_analysis_ad':
            from plane_mcp.config import get_settings
            monkeypatch.setattr(get_settings(), 'anuncios_tools', 'link_analysis_ad')
            with Session(_engine) as db:
                action = db.get(AgentAction, ACTION)
                action.undo_data = json.dumps({'source': 'anuncios'})
                db.add(action)
                db.commit()
        if kind=='month_campaign':
            from plane_mcp.tools import _month_campaign as helper
            function='undo_month_campaign'
        else:
            from plane_mcp.tools import _analysis_link_undo as helper
            function='undo_link'
        invoked=[]
        async def native(*a,**kw):
            invoked.append(True)
            return {'status':'undone'}
        monkeypatch.setattr(helper,function,native)
        result=await bridge.server.call_tool('undo_change',{'action_id':ACTION})
        assert invoked and result['status'] == 'undone'
    asyncio.run(scenario())

def test_backup_retained_if_commit_starts_then_raises_before_completion(tmp_path,monkeypatch):
    path,backup=tmp_path/'state.sqlite',tmp_path/'backup.sqlite'
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE agentconnection(id TEXT PRIMARY KEY,client_id TEXT,levels TEXT)')
        db.execute('INSERT INTO agentconnection VALUES(?,?,?)',('synthetic','agent','{}'))
    real_open=migration._open
    class InterruptedCommit:
        def __init__(self,db):self.db=db
        def __getattr__(self,name):return getattr(self.db,name)
        def commit(self):raise KeyboardInterrupt('synthetic uncertain commit')
    def opened(p,mode):
        db=real_open(p,mode)
        return InterruptedCommit(db) if mode=='rw' else db
    monkeypatch.setattr(migration,'_open',opened)
    with pytest.raises(KeyboardInterrupt):migration.apply(path,backup)
    assert backup.is_file() and backup.stat().st_mode&0o777==0o600
    with sqlite3.connect(backup) as db:
        assert db.execute('PRAGMA integrity_check').fetchall()==[('ok',)]
        assert db.execute('SELECT levels FROM agentconnection').fetchone()[0]=='{}'
