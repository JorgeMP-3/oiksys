import sqlite3

import pytest

from plane_mcp import consent_migration, consent_v2_backfill


@pytest.mark.parametrize('migration', [consent_migration, consent_v2_backfill])
@pytest.mark.parametrize('failure', ['commit', 'migration', 'backup'])
def test_backup_survives_failure(tmp_path, monkeypatch, migration, failure):
    database = tmp_path / 'state.sqlite'
    backup = tmp_path / 'backup.sqlite'
    with sqlite3.connect(database) as db:
        db.execute('CREATE TABLE agentconnection(id TEXT PRIMARY KEY, client_id TEXT, levels TEXT)')
        db.execute('INSERT INTO agentconnection VALUES (?, ?, ?)', ('a', 'agent', '{"work":"read"}'))

    if failure == 'commit':
        original_open = migration._open

        class FailedCommit:
            def __init__(self, db):
                self.db = db

            def __getattr__(self, name):
                return getattr(self.db, name)

            def commit(self):
                raise RuntimeError('injected commit failure')

        def open_with_failed_commit(path, mode):
            db = original_open(path, mode)
            return FailedCommit(db) if mode == 'rw' else db

        monkeypatch.setattr(migration, '_open', open_with_failed_commit)
    elif failure == 'migration':
        def fail_migration(*args, **kwargs):
            raise RuntimeError('injected migration failure')

        monkeypatch.setattr(migration, 'migrate_levels', fail_migration)
    else:
        original_open = migration._open

        class FailedBackup:
            def __init__(self, db):
                self.db = db

            def __getattr__(self, name):
                return getattr(self.db, name)

            def backup(self, destination):
                raise RuntimeError('injected backup failure')

        def open_with_failed_backup(path, mode):
            db = original_open(path, mode)
            return FailedBackup(db) if mode == 'ro' else db

        monkeypatch.setattr(migration, '_open', open_with_failed_backup)

    with pytest.raises(RuntimeError, match='injected'):
        migration.apply(database, backup)
    assert backup.is_file()
    assert backup.stat().st_mode & 0o777 == 0o600
    if failure != 'backup':
        with sqlite3.connect(backup) as db:
            assert db.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
            assert db.execute('SELECT levels FROM agentconnection').fetchone() == ('{"work":"read"}',)
