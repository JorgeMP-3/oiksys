from pathlib import Path
import os
os.umask(0o077)
import time

from sqlalchemy import event, text
from sqlmodel import SQLModel, Session, create_engine

from plane_mcp.config import get_settings
from plane_mcp import models

url = get_settings().database_url
if url.startswith('sqlite:///'):
    Path(url.removeprefix('sqlite:///')).parent.mkdir(parents=True, exist_ok=True)
_engine = create_engine(url, connect_args={'check_same_thread': False, 'timeout': 15})


@event.listens_for(_engine, 'connect')
def sqlite_setup(connection, _):
    connection.execute('PRAGMA journal_mode=WAL')
    connection.execute('PRAGMA foreign_keys=ON')


def init_db():
    SQLModel.metadata.create_all(_engine)
    from plane_mcp.migrations import action_error_column, action_projects_column, audit_confirmation_column, connection_door_columns, connection_elicitation_column, principal_columns
    principal_columns(_engine)
    action_error_column(_engine)
    action_projects_column(_engine)
    audit_confirmation_column(_engine)
    connection_elicitation_column(_engine)
    connection_door_columns(_engine)


def get_session():
    with Session(_engine) as session:
        yield session


def take_limit(session, namespace, identity, limit, window=3600):
    key = f'{namespace}:{identity}:{int(time.time()) // window}'
    now = int(time.time())
    session.exec(text('DELETE FROM ratebucket WHERE expires_at < :now').bindparams(now=now))
    row = session.exec(text('INSERT INTO ratebucket (id, count, expires_at) VALUES (:key, 1, :expiry) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bindparams(key=key, expiry=now+window)).first()
    return row[0] <= limit
