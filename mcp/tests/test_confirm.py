from sqlmodel import Session
from plane_mcp.db import _engine
from plane_mcp import confirm


def test_confirmation_is_bound_expiring_and_single_use():
    args={'id':'one'}
    token=confirm.make('connection-a','delete_work_item',args,'state-a',now=1000)
    assert confirm.valid(token,'connection-a','delete_work_item',args,'state-a',now=1001)
    for connection,tool,data,state in [('b','delete_work_item',args,'state-a'),
                                      ('connection-a','other',args,'state-a'),
                                      ('connection-a','delete_work_item',{'id':'two'},'state-a'),
                                      ('connection-a','delete_work_item',args,'state-b')]:
        assert not confirm.valid(token,connection,tool,data,state,now=1001)
    assert not confirm.valid(token,'connection-a','delete_work_item',args,'state-a',now=1601)
    with Session(_engine) as session:
        assert confirm.consume(session,token,now=1001)
        assert not confirm.consume(session,token,now=1001)
