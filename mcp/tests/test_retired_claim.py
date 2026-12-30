"""The old offer history survives startup and is readable on rollback."""


def test_history_survives_startup(monkeypatch):
    from sqlmodel import create_engine
    from plane_mcp import db

    engine = create_engine("sqlite://")
    monkeypatch.setattr(db, "_engine", engine)
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE monthofferclaim (id TEXT PRIMARY KEY, user_id TEXT, payload_hash TEXT, token_hash TEXT, plan TEXT, results TEXT, status TEXT)")
        conn.exec_driver_sql("INSERT INTO monthofferclaim VALUES ('a','u','p','t','plan','[]','preview')")
    db.init_db()
    db.init_db()
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT * FROM monthofferclaim").all() == [('a', 'u', 'p', 't', 'plan', '[]', 'preview')]
