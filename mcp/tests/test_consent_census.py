"""Census reads the real SQLite schema without changing the main database."""
import hashlib
import os
import sqlite3
import subprocess
import sys
import time

import pytest
from sqlmodel import SQLModel, create_engine

from plane_mcp import consent_rollback, models

MODELS = (models.ConsentDelivery, models.ConsentOutbox, models.PendingAuthorization,
          models.PendingConsentCancellation, models.ConsentCredential, models.ConnectConsent,
          models.AgentConnection)
LABELS = ('pending_authorization', 'connect_consent', 'delivery', 'outbox', 'pending_cancellation', 'credential')
ZERO = '\n'.join(f'{label} {kind}=0' for label in LABELS for kind in ('live', 'historical'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


@pytest.fixture
def database(tmp_path, monkeypatch):
    path = tmp_path / 'synthetic.sqlite3'
    engine = create_engine('sqlite:///' + str(path))
    SQLModel.metadata.create_all(engine)
    engine.dispose()
    monkeypatch.setenv('PLANE_MCP_DATABASE_URL', 'sqlite:///' + str(path))
    return path


def insert_row(db, table, **changes):
    info = db.execute(f'PRAGMA table_info("{table}")').fetchall()
    values = {row[1]: ('synthetic-private-id' if row[2].upper() in ('VARCHAR', 'TEXT') else 1) for row in info}
    values.update(changes)
    names = ','.join('"' + name + '"' for name in values)
    db.execute(f'INSERT INTO "{table}" ({names}) VALUES ({",".join("?" for _ in values)})', list(values.values()))


def test_hard_coded_schema_exactly_matches_real_model_metadata():
    expected = {model.__table__.name: frozenset(model.__table__.columns.keys()) for model in MODELS}
    assert consent_rollback.CENSUS_SCHEMA == expected


def test_empty_census_works_with_invalid_switch_combination(database):
    env = {**os.environ, 'PLANE_MCP_CONNECT_ENABLED': 'false', 'PLANE_MCP_CONNECT_OUTBOX_ENABLED': 'true',
           'PLANE_MCP_ENCRYPTION_KEY': 'invalid', 'PLANE_MCP_SERVICE_SECRET': 'invalid'}
    before = digest(database)
    result = subprocess.run([sys.executable, '-m', 'plane_mcp.consent_rollback', '--census'],
                            env=env, text=True, capture_output=True)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == ZERO and not result.stderr
    assert digest(database) == before


@pytest.mark.parametrize('table,label,live,historical', [
    ('pendingauthorization', 'pending_authorization', {'used': 0, 'expires_at': 1100}, {'used': 1, 'expires_at': 1100}),
    ('connectconsent', 'connect_consent', {'expires_at': 1100}, {'expires_at': 900}),
    ('consentdelivery', 'delivery', {'state': 'accepted'}, {'state': 'terminal', 'revocations_done_at': 900}),
    ('consentoutbox', 'outbox', {'acknowledged': 0}, {'acknowledged': 1}),
    ('pendingconsentcancellation', 'pending_cancellation', {'state': 'pending'}, {'state': 'terminal'}),
    ('consentcredential', 'credential', {'expires_at': 1100, 'renewal_id': None},
     {'expires_at': 900, 'renewal_id': None}),
])
def test_live_blocks_and_historical_does_not(database, monkeypatch, capsys, table, label, live, historical):
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: 1000)
    with sqlite3.connect(database) as db:
        if table == 'consentcredential':
            insert_row(db, 'agentconnection', id='synthetic-private-id', revoked_at=None)
        insert_row(db, table, **live)
    assert consent_rollback.main(['--census']) == 75
    output = capsys.readouterr().out
    assert f'{label} live=1' in output and f'{label} historical=0' in output
    assert 'synthetic-private-id' not in output
    with sqlite3.connect(database) as db:
        db.execute(f'DELETE FROM "{table}"')
        if table == 'consentcredential':
            db.execute("UPDATE agentconnection SET revoked_at = '2026-01-01'")
        insert_row(db, table, **historical)
    assert consent_rollback.main(['--census']) == 0
    output = capsys.readouterr().out
    assert f'{label} live=0' in output and f'{label} historical=1' in output


def test_expired_unused_handoff_linked_to_nonterminal_delivery_is_live(database, monkeypatch, capsys):
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: 1000)
    with sqlite3.connect(database) as db:
        insert_row(db, 'pendingauthorization', used=0, expires_at=900)
        insert_row(db, 'consentdelivery', state='accepted', request_hash='synthetic-private-id')
    assert consent_rollback.main(['--census']) == 75
    assert 'pending_authorization live=1' in capsys.readouterr().out


def test_expired_renewal_and_orphan_credential_are_live(database, monkeypatch, capsys):
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: 1000)
    with sqlite3.connect(database) as db:
        insert_row(db, 'agentconnection', id='synthetic-private-id', revoked_at=None)
        insert_row(db, 'consentcredential', expires_at=900, renewal_id='pending')
    assert consent_rollback.main(['--census']) == 75
    assert 'credential live=1' in capsys.readouterr().out
    with sqlite3.connect(database) as db:
        db.execute('DELETE FROM agentconnection')
        db.execute('UPDATE consentcredential SET renewal_id=NULL')
    assert consent_rollback.main(['--census']) == 75
    assert 'credential live=1' in capsys.readouterr().out


@pytest.mark.parametrize('with_delivery', [False, True])
def test_expired_credential_without_pending_renewal_on_unrevoked_connection_is_live(database, monkeypatch, capsys, with_delivery):
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: 1000)
    with sqlite3.connect(database) as db:
        insert_row(db, 'agentconnection', id='synthetic-private-id', revoked_at=None)
        insert_row(db, 'consentcredential', expires_at=900, renewal_id=None)
        if with_delivery:
            insert_row(db, 'consentdelivery', state='completed')
    assert consent_rollback.main(['--census']) == 75
    output = capsys.readouterr().out
    assert 'credential live=1' in output and 'credential historical=0' in output


def test_revoked_credential_with_unacked_plane_revoke_is_gated_by_outbox(database, monkeypatch, capsys):
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: 1000)
    with sqlite3.connect(database) as db:
        insert_row(db, 'agentconnection', id='synthetic-private-id', revoked_at='2026-01-01')
        insert_row(db, 'consentcredential', expires_at=1100, renewal_id=None)
        insert_row(db, 'consentoutbox', acknowledged=0, kind='revoke_plane')
    assert consent_rollback.main(['--census']) == 75
    output = capsys.readouterr().out
    assert 'credential live=0' in output and 'credential historical=1' in output and 'outbox live=1' in output


def test_now_is_captured_once_for_the_snapshot(database, monkeypatch, capsys):
    times = iter((1000, 2000))
    monkeypatch.setattr(consent_rollback.time, 'time', lambda: next(times))
    with sqlite3.connect(database) as db:
        insert_row(db, 'pendingauthorization', used=0, expires_at=1500)
        insert_row(db, 'connectconsent', expires_at=1500)
    assert consent_rollback.main(['--census']) == 75
    output = capsys.readouterr().out
    assert 'pending_authorization live=1' in output and 'connect_consent live=1' in output


def test_read_only_connection_explicitly_denies_checkpoint(database, monkeypatch, capsys):
    connect = sqlite3.connect
    opened = []
    class Connection(sqlite3.Connection):
        def set_authorizer(self, authorizer):
            super().set_authorizer(authorizer)
            with pytest.raises(sqlite3.DatabaseError, match='authorized'):
                self.execute('PRAGMA wal_checkpoint(PASSIVE)')
    def check(database_uri, **kwargs):
        assert database_uri.endswith('?mode=ro') and kwargs['uri'] is True
        db = connect(database_uri, factory=Connection, **kwargs)
        with pytest.raises(sqlite3.OperationalError, match='readonly'):
            db.execute('CREATE TABLE not_allowed (id INTEGER)')
        opened.append(database_uri)
        return db
    monkeypatch.setattr(consent_rollback.sqlite3, 'connect', check)
    assert consent_rollback.main(['--census']) == 0
    assert len(opened) == 1 and capsys.readouterr().out.strip() == ZERO


def test_wal_obligation_visible_and_main_database_unchanged_as_app_user(database, capsys):
    assert os.getuid() == 10001 and os.getgid() == 10001
    writer = sqlite3.connect(database)
    try:
        assert writer.execute('PRAGMA journal_mode=WAL').fetchone() == ('wal',)
        writer.execute('PRAGMA wal_checkpoint(TRUNCATE)')
        before = digest(database)
        insert_row(writer, 'connectconsent', expires_at=int(time.time()) + 900)
        writer.commit()
        app_sidecars = [(os.stat(str(database) + suffix).st_uid, os.stat(str(database) + suffix).st_gid,
                         os.stat(str(database) + suffix).st_mode & 0o777) for suffix in ('-wal', '-shm')]
        assert consent_rollback.main(['--census']) == 75
        assert 'connect_consent live=1' in capsys.readouterr().out
        assert digest(database) == before
        assert app_sidecars == [(os.stat(str(database) + suffix).st_uid, os.stat(str(database) + suffix).st_gid,
                                 os.stat(str(database) + suffix).st_mode & 0o777) for suffix in ('-wal', '-shm')]
        assert all(uid == 10001 and gid == 10001 for uid, gid, _ in app_sidecars)
    finally:
        writer.close()


def test_census_created_sidecars_match_application_sidecars(database, tmp_path, capsys):
    assert os.getuid() == 10001 and os.getgid() == 10001
    control = tmp_path / 'application.sqlite3'
    app = sqlite3.connect(control)
    try:
        app.execute('PRAGMA journal_mode=WAL'); app.execute('CREATE TABLE sample (id INTEGER)'); app.commit()
        expected = [(os.stat(str(control) + suffix).st_uid, os.stat(str(control) + suffix).st_gid,
                     os.stat(str(control) + suffix).st_mode & 0o777) for suffix in ('-wal', '-shm')]
        db = sqlite3.connect(database)
        assert db.execute('PRAGMA journal_mode=WAL').fetchone() == ('wal',)
        db.close()
        assert not any(os.path.exists(str(database) + suffix) for suffix in ('-wal', '-shm'))
        before = digest(database)
        assert consent_rollback.main(['--census']) == 0
        assert capsys.readouterr().out.strip() == ZERO and digest(database) == before
        actual = [(os.stat(str(database) + suffix).st_uid, os.stat(str(database) + suffix).st_gid,
                   os.stat(str(database) + suffix).st_mode & 0o777) for suffix in ('-wal', '-shm')]
        assert actual == expected
    finally:
        app.close()


def test_schema_drift_or_view_fails_with_distinct_error(database, capsys):
    with sqlite3.connect(database) as db:
        db.execute('ALTER TABLE consentdelivery DROP COLUMN request_encrypted')
    assert consent_rollback.main(['--census']) == consent_rollback.SCHEMA_EXIT
    assert capsys.readouterr().out.strip() == 'schema_error=1'
    with sqlite3.connect(database) as db:
        db.execute('DROP TABLE consentdelivery')
        db.execute('CREATE VIEW consentdelivery AS WITH RECURSIVE x(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM x) SELECT n FROM x')
    assert consent_rollback.main(['--census', '--timeout', '1']) == consent_rollback.SCHEMA_EXIT
    assert capsys.readouterr().out.strip() == 'schema_error=1'


def test_missing_invalid_and_non_sqlite_database_fail_without_creating_files(tmp_path, monkeypatch, capsys):
    missing = tmp_path / 'missing.sqlite3'
    for url in ('sqlite:///' + str(missing), 'sqlite:///:memory:', 'postgresql://localhost/synthetic', 'invalid'):
        monkeypatch.setenv('PLANE_MCP_DATABASE_URL', url)
        assert consent_rollback.main(['--census']) == 1
        assert capsys.readouterr().out.strip() == 'census_error=1'
    assert not missing.exists()


def test_busy_database_obeys_total_budget(database, capsys):
    writer = sqlite3.connect(database)
    try:
        writer.execute('BEGIN EXCLUSIVE')
        start = time.monotonic()
        assert consent_rollback.main(['--census', '--timeout', '1']) == 1
        assert time.monotonic() - start < 1.8
        assert capsys.readouterr().out.strip() == 'census_error=1'
    finally:
        writer.rollback(); writer.close()


def test_progress_handler_interrupts_query_before_deadline(database, monkeypatch, capsys):
    with sqlite3.connect(database) as db:
        db.executemany('INSERT INTO pendingauthorization (id, request_data, expires_at, used) VALUES (?, ?, ?, ?)',
                       [(f'synthetic-{n}', '{}', 1, 1) for n in range(1000)])
    state = {'expired': False, 'called': False}
    connect = sqlite3.connect
    class Connection(sqlite3.Connection):
        def set_progress_handler(self, handler, count):
            def expire():
                state['called'] = True
                state['expired'] = True
                return handler()
            super().set_progress_handler(expire, count)
    monkeypatch.setattr(consent_rollback.sqlite3, 'connect',
                        lambda database_uri, **kw: connect(database_uri, factory=Connection, **kw))
    monkeypatch.setattr(consent_rollback.time, 'monotonic', lambda: 102 if state['expired'] else 100)
    assert consent_rollback.main(['--census', '--timeout', '1']) == 1
    assert state['called']
    assert capsys.readouterr().out.strip() == 'census_error=1'
