"""Synthetic consent migration: closed flag, restrictive merge, backup, and rollback."""
import json
import sqlite3
from pathlib import Path
from itertools import product

import pytest
from sqlmodel import Session

from plane_mcp import consent_migration as migration, permissions
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, AgentPolicy


def test_reader_flag_is_closed_and_modern_uses_the_most_restrictive(monkeypatch):
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', False)
    with Session(_engine) as session:
        c = AgentConnection(id='synthetic', user_id='person', client_id='agent', client_name='Agent',
            levels=json.dumps({'work': 'write', 'structure': 'read', 'analysis': 'write', 'grapheus': 'write',
                               'plane': 'none', 'anuncios': 'none'}))
        session.add(c)
        session.commit()
        before = permissions.effective_permissions(session, 'person', c.id)
        assert before.levels == {'work': 'write', 'structure': 'read', 'analysis': 'write'}
        monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
        after = permissions.effective_permissions(session, 'person', c.id)
        assert after.levels == {'work': 'none', 'structure': 'none', 'analysis': 'none'}
        for area in permissions.AREAS:
            assert permissions.LEVELS.index(after.levels[area]) <= permissions.LEVELS.index(before.levels[area])
        with pytest.raises(permissions.PermissionDenied):
            permissions.check(after, 'grapheus', 'read')


def test_modern_merge_includes_inherited_person_policy(monkeypatch):
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', True)
    with Session(_engine) as session:
        session.add(AgentPolicy(user_id='person', levels='{"work":"write","structure":"read"}'))
        session.add(AgentConnection(id='synthetic', user_id='person', client_id='agent', client_name='Agent',
                                    levels='{"work":"write"}'))
        session.commit()
        effective = permissions.effective_permissions(session, 'person', 'synthetic')
        assert effective.levels['work'] == effective.levels['structure'] == 'read'


@pytest.mark.parametrize('work,structure,expected', [
    ('write', 'read', 'read'), ('read', 'write', 'read'), ('write', 'none', 'none'),
    ('none', 'write', 'none'), ('read', 'read', 'read'), ('write', 'write', 'write')])
def test_mixed_legacy_levels_never_gain_access(work, structure, expected):
    raw = json.dumps({'work': work, 'structure': structure, 'analysis': 'read', 'grapheus': 'write'})
    migrated = json.loads(migration.migrate_levels(raw))
    assert migrated['plane'] == expected and migrated['anuncios'] == 'read'
    assert all(migrated[key] == val for key, val in json.loads(raw).items())
    parsed = permissions._parse(json.dumps(migrated), modern=True)
    assert parsed == {'work': expected, 'structure': expected, 'analysis': 'read'}
    assert permissions._parse(json.dumps(migrated)) == {'work': work, 'structure': structure, 'analysis': 'read'}


def test_every_legacy_level_combination_is_never_widened():
    options = (None, 'none', 'read', 'write')
    for values in product(options, repeat=len(permissions.AREAS)):
        original = {key: value for key, value in zip(permissions.AREAS, values) if value is not None}
        migrated = migration.migrate_levels(json.dumps(original))
        closed = permissions._parse(migrated)
        assert closed == original
        modern = permissions._parse(migrated, modern=True)
        for area in permissions.AREAS:
            before = original.get(area, permissions.DEFAULT_LEVEL)
            after = modern.get(area, permissions.DEFAULT_LEVEL)
            assert permissions.LEVELS.index(after) <= permissions.LEVELS.index(before), (original, area)


def test_conflicts_and_invalid_new_values_fail_closed():
    assert permissions._parse('{"plane":"write","work":"none","analysis":"write","anuncios":"read"}', modern=True) == {
        'work': 'none', 'structure': 'none', 'analysis': 'read'}
    assert permissions._parse('{"plane":"bad"}', modern=True)['work'] == 'none'
    for raw in ('{', '[]', '{"work":"bad"}', '{"work":"read","work":"write"}'):
        with pytest.raises(ValueError):
            migration.migrate_levels(raw)


def database(path):
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE agentconnection (id TEXT PRIMARY KEY, client_id TEXT, levels TEXT, token TEXT)')
        db.executemany('INSERT INTO agentconnection VALUES (?, ?, ?, ?)', [
            ('a', 'agent', '{"work":"write","structure":"read","analysis":"read","grapheus":"write"}', 'opaque'),
            ('b', 'nexo', '{"work":"read","structure":"write","analysis":"read","grapheus":"approve"}', 'opaque'),
            ('c', 'nexo-issues', '{}', 'opaque')])


def rows(path):
    with sqlite3.connect(path) as db:
        return db.execute('SELECT id, client_id, levels, token FROM agentconnection ORDER BY id').fetchall()


def test_apply_backup_and_safe_restore(tmp_path):
    path, backup = tmp_path / 'state.sqlite3', tmp_path / 'backup.sqlite3'
    database(path)
    before = rows(path)
    assert migration.apply(path, backup) == 2
    assert rows(backup) == before and backup.stat().st_mode & 0o777 == 0o600
    after = rows(path)
    assert json.loads(after[0][2])['plane'] == 'read'
    assert json.loads(after[1][2])['plane'] == 'read'
    assert json.loads(after[1][2])['grapheus'] == 'approve'
    assert after[2] == before[2] and after[0][3] == before[0][3]
    assert migration.restore(path, backup) == 2
    assert rows(path) == before
    with pytest.raises(FileExistsError):
        migration.apply(path, backup)


def test_backup_includes_committed_wal(tmp_path):
    path, backup = tmp_path / 'state.sqlite3', tmp_path / 'backup.sqlite3'
    database(path)
    db = sqlite3.connect(path)
    try:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('PRAGMA wal_autocheckpoint=0')
        db.execute("UPDATE agentconnection SET levels = '{\"work\":\"none\"}' WHERE id = 'a'")
        db.commit()
        assert Path(str(path) + '-wal').exists()
        assert migration.apply(path, backup) == 2
        assert json.loads(rows(backup)[0][2]) == {'work': 'none'}
        assert migration.restore(path, backup) == 2
        assert json.loads(rows(path)[0][2]) == {'work': 'none'}
    finally:
        db.close()


def test_apply_is_idempotent_and_invalid_input_rolls_back(tmp_path):
    path, backup = tmp_path / 'state.sqlite3', tmp_path / 'backup.sqlite3'
    database(path)
    assert migration.apply(path, backup) == 2
    before = rows(path)
    assert migration.apply(path, tmp_path / 'second.sqlite3') == 0
    assert rows(path) == before
    with sqlite3.connect(path) as db:
        db.execute("UPDATE agentconnection SET levels = '{invalid' WHERE id = 'a'")
    before = rows(path)
    bad_backup = tmp_path / 'bad.sqlite3'
    with pytest.raises(ValueError):
        migration.apply(path, bad_backup)
    assert rows(path) == before and rows(bad_backup) == before


def test_restore_refuses_concurrent_consent_changes(tmp_path):
    path, backup = tmp_path / 'state.sqlite3', tmp_path / 'backup.sqlite3'
    database(path)
    migration.apply(path, backup)
    with sqlite3.connect(path) as db:
        db.execute("UPDATE agentconnection SET levels = '{}' WHERE id = 'a'")
    before = rows(path)
    with pytest.raises(ValueError, match='changed since migration'):
        migration.restore(path, backup)
    assert rows(path) == before


@pytest.mark.parametrize('modern', [False, True])
def test_old_grants_do_not_give_access_to_another_area(monkeypatch, modern):
    monkeypatch.setattr(get_settings(), 'consent_areas_v2_enabled', modern)
    with Session(_engine) as session:
        session.add(AgentPolicy(user_id='person', levels='{"work":"read","analysis":"none","grapheus":"write"}'))
        session.add(AgentConnection(id='old', user_id='person', client_id='agent', client_name='Synthetic',
            levels='{"work":"none","structure":"read","analysis":"write","grapheus":"write"}'))
        session.commit()
        current = permissions.effective_permissions(session, 'person', 'old')
        assert current.levels == {'work': 'none', 'structure': 'none' if modern else 'read', 'analysis': 'none'}
        with pytest.raises(permissions.PermissionDenied):
            permissions.check(current, 'grapheus', 'read')
        with pytest.raises(ValueError):
            permissions.validate_levels({'grapheus': 'write'})
