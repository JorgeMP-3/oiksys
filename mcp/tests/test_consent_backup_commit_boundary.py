"""A delivery of Ctrl-C after SQLite commit must not destroy the verified backup."""
import inspect,sqlite3,sys
from plane_mcp import consent_v2_backfill as migration

def test_verified_backup_survives_interrupt_after_commit(tmp_path):
    path,backup=tmp_path/'state.sqlite',tmp_path/'backup.sqlite'
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE agentconnection(id TEXT PRIMARY KEY,client_id TEXT,levels TEXT)')
        db.execute('INSERT INTO agentconnection VALUES(?,?,?)',('synthetic','agent','{}'))
    lines,start=inspect.getsourcelines(migration.apply)
    target=start+next(i for i,s in enumerate(lines) if s.strip()=='return changed')
    def interrupt(frame,event,arg):
        if frame.f_code is migration.apply.__code__ and event=='line' and frame.f_lineno==target:
            raise KeyboardInterrupt('synthetic interrupt immediately after commit')
        return interrupt
    old=sys.gettrace();sys.settrace(interrupt)
    try:
        try:migration.apply(path,backup)
        except KeyboardInterrupt:pass
        else:assert False,'fault did not fire'
    finally:sys.settrace(old)
    with sqlite3.connect(path) as db:
        assert db.execute('SELECT levels FROM agentconnection').fetchone()[0]!='{}','commit must have happened'
    assert backup.is_file(),'committed migration lost its already-verified rollback backup'
