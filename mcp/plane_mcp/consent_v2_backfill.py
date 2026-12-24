"""Add the remaining v2 consent ceilings with a private SQLite backup."""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
from urllib.parse import quote

LEVELS = ('none', 'read', 'write')
APPROVAL_CLIENT = 'nexo'


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate consent area')
        result[key] = value
    return result


def migrate_levels(raw, *, approval_client=False):
    """Add explicit v2 areas without altering any previously stored value."""
    if raw is None:
        data = {}
    else:
        try:
            data = json.loads(raw, object_pairs_hook=_unique)
        except (TypeError, ValueError):
            raise ValueError('invalid consent JSON') from None
        if not isinstance(data, dict):
            raise ValueError('invalid consent JSON')
    for key in ('work', 'structure', 'analysis'):
        if key in data and data[key] not in LEVELS:
            raise ValueError('invalid legacy consent level')
    # No explicit legacy override means the maximum, as in the old reader.
    # The reader still takes the minimum against the person's own policy.
    data.setdefault('plane', min((data.get('work', 'write'), data.get('structure', 'write')), key=LEVELS.index))
    data.setdefault('anuncios', data.get('analysis', 'write'))
    data.setdefault('crm', data.get('analysis', 'write'))
    data.setdefault('mcp', 'write')  # v1 has no separate MCP ceiling
    data.setdefault('tableros', 'none')  # no Tableros tools exist in v1
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def _open(path, mode):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise ValueError('database must be an existing regular file')
    return sqlite3.connect('file:' + quote(str(path.resolve()), safe='/') + '?mode=' + mode, uri=True, timeout=15)


def _rows(db):
    return db.execute('SELECT id, client_id, levels FROM agentconnection ORDER BY id').fetchall()


def apply(database, backup):
    """Back up first, hold the write lock, and commit every connection change atomically."""
    backup = Path(backup)
    fd = os.open(backup, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    with closing(_open(database, 'rw')) as db:
        db.execute('BEGIN IMMEDIATE')
        with closing(_open(database, 'ro')) as reader, closing(sqlite3.connect(backup)) as copy:
            reader.backup(copy)
            if copy.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
                raise ValueError('backup integrity check failed')
        changed = 0
        for row_id, client, raw in _rows(db):
            new = migrate_levels(raw, approval_client=client == APPROVAL_CLIENT)
            if new != raw:
                db.execute('UPDATE agentconnection SET levels = ? WHERE id = ?', (new, row_id))
                changed += 1
        db.commit()
        return changed


def restore(database, backup):
    """Restore original consent only where the migration's output is still unchanged."""
    with closing(_open(database, 'rw')) as db, closing(_open(backup, 'ro')) as saved:
        db.execute('BEGIN IMMEDIATE')
        if saved.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
            raise ValueError('backup integrity check failed')
        current = {row_id: (client, raw) for row_id, client, raw in _rows(db)}
        changes = []
        for row_id, client, old in _rows(saved):
            migrated = migrate_levels(old, approval_client=client == APPROVAL_CLIENT)
            if migrated == old:
                continue
            if current.get(row_id) != (client, migrated):
                raise ValueError('connection changed since migration; restore refused')
            changes.append((old, row_id))
        db.executemany('UPDATE agentconnection SET levels = ? WHERE id = ?', changes)
        db.commit()
        return len(changes)


def main():
    parser = argparse.ArgumentParser(description='Backfill v2 consent ceilings offline; no tokens are printed.')
    parser.add_argument('operation', choices=('apply', 'restore'))
    parser.add_argument('--database', required=True)
    parser.add_argument('--backup', required=True)
    args = parser.parse_args()
    count = apply(args.database, args.backup) if args.operation == 'apply' else restore(args.database, args.backup)
    print(f'{args.operation}: {count} connection(s)')


if __name__ == '__main__':
    main()
