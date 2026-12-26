import asyncio,json
import pytest
from sqlmodel import Session
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction,AgentConnection
from test_agent_connections_review import bridge_fixture,PLANE
pytestmark=pytest.mark.oiksys_guard
@pytest.mark.parametrize('checkbox',[True,False])
def test_owned_ads_creation_undo_keeps_write_consent_with_panel_delete(monkeypatch,checkbox):
 async def scenario():
  b,call=bridge_fixture(monkeypatch,{'plane':'none','anuncios':'write','crm':'none','tableros':'none','mcp':'write'})
  with Session(_engine) as db:
   connection=db.get(AgentConnection,call.connection_id);connection.allow_delete=checkbox;db.add(connection)
   action=AgentAction(user_id=call.user_id,person_id=call.person_id,connection_id=call.connection_id,client_name='Synthetic',tool='add_analysis_comment',area='analysis',summary='Synthetic',undo_kind='delete_created',projects=json.dumps([PLANE]),status='applied')
   db.add(action);db.commit();action_id=action.id
  person,allowed=await b.authorize(call,'undo_change',{'action_id':action_id})
  assert allowed,'write consent for an owned creation was changed into a global delete-checkbox requirement'
 asyncio.run(scenario())
