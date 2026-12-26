#!/usr/bin/env python3
"""Publish a bounded status projection through a mandatory private-data gate."""
import argparse
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import unicodedata
from functools import lru_cache
from datetime import datetime, timezone

MAX_RECORD_BYTES = 4096
MAX_SNAPSHOT_BYTES = 900_000
FORBIDDEN = re.compile(
    r'flota|fleet|coordinador|coordinadora|coordinator|coordinacion|coordination|'
    r'\bsub(?:coordinador\w*)?\b|terminal|term_|\bcc[1-5]\b|\bcx[4-7]\b|'
    r'\borca\b|sesion|session|cuenta|account|'
    r'[\w.+-]+@[\w.-]+\.[a-z]{2,}|'
    r'(?<!\w)\+?\d(?:[\s().-]*\d){6,14}(?!\w)|'
    r'\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b', re.I)


def normalize(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', value.casefold()) if not unicodedata.combining(c))


def read_denylist(path):
    # A missing, unsafe or empty list is not evidence that no private terms exist.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.geteuid():
            raise ValueError('Deny lists must be private regular files owned by the generator user')
        raw = f.read(65537)
    if len(raw) > 65536:
        raise ValueError('Deny list is too large')
    entries = [normalize(line.strip()) for line in raw.decode('utf-8').splitlines() if line.strip()]
    if not entries or any(len(entry) > 200 for entry in entries):
        raise ValueError('Deny list is empty or invalid')
    return entries


@lru_cache(maxsize=4096)
def term_pattern(term):
    # Unicode letters and digits are word characters; underscore and punctuation are boundaries.
    parts = re.split(r'\s+', normalize(term.strip()))
    return re.compile(r'(?<![^\W_])' + r'\s+'.join(re.escape(part) for part in parts) + r'(?![^\W_])')


def allowed(record, terms):
    if not isinstance(record, dict) or record.get('kind') not in ('piece', 'app', 'summary', 'board'):
        return False
    payload = json.dumps(record, ensure_ascii=False, separators=(',', ':'))
    if len(payload.encode('utf-8')) > MAX_RECORD_BYTES:
        return False
    text = normalize(' '.join(value for value in record.values() if isinstance(value, str)))
    return not FORBIDDEN.search(text) and not any(term_pattern(term).search(text) for term in terms)


def git(repo, revision, path):
    return subprocess.run(['git', '-C', str(repo), 'show', f'{revision}:{path}'],
                          check=True, capture_output=True, text=True).stdout


def app_paths(repo, revision):
    result = subprocess.run(['git', '-C', str(repo), 'ls-tree', '-r', '--name-only', revision, '--', 'apps/'],
                            check=True, capture_output=True, text=True)
    return sorted(path for path in result.stdout.splitlines() if re.fullmatch(r'apps/[a-z0-9-]+\.md', path))


def collect(repo, revision, summary_path):
    map_page = git(repo, revision, 'MAPA.md')
    section = map_page.split('## Piezas\n', 1)[1].split('\n## ', 1)[0]
    records = []
    for line in section.splitlines():
        if not line.startswith('| ') or line.startswith('| Pieza '):
            continue
        cells = [part.strip() for part in line.strip().strip('|').split('|')]
        if len(cells) != 5:
            continue
        name, function, today = cells[0], cells[2], cells[4]
        link = re.fullmatch(r'\[([^]]+)\]\(apps/[a-z0-9-]+\.md\)', name)
        if link:
            name = link.group(1)
        records.append({'kind': 'piece', 'name': name, 'function': function, 'today': today})
    for path in app_paths(repo, revision):
        sheet = git(repo, revision, path)
        name = re.search(r'^nombre:[ \t]*(.+)$', sheet, re.M)
        state = re.search(r'^estado:[ \t]*(.+)$', sheet, re.M)
        status = re.search(r'^\*\*(?:Estado|Status):\*\*[ \t]*(.+)$', sheet, re.M | re.I)
        if name and (state or status):
            records.append({'kind': 'app', 'name': name.group(1),
                            'state': state.group(1) if state else '',
                            'status': status.group(1) if status else ''})
    summary = json.loads(Path(summary_path).read_text(encoding='utf-8'))
    if not isinstance(summary, dict) or summary.get('version') != 1 or not isinstance(summary.get('summary'), list):
        raise ValueError('Invalid summary')
    for line in summary['summary']:
        if not isinstance(line, str) or not line.strip():
            raise ValueError('Invalid summary entry')
        records.append({'kind': 'summary', 'text': line})
    return records



CORE_REPOS = frozenset({'oiksys', 'oiksys-app', 'oiksys-mcp', 'oiksys-correo-mcp', 'Plane-v2', 'oiksys-plane-gateway'})
BOARD_STATUS = {'Backlog': 'Backlog', 'Listo': 'Ready', 'En curso': 'In progress',
                'En revisión': 'In review', 'Bloqueado': 'Blocked',
                'Hecho': 'Done', 'En producción': 'In production'}


def board_candidates(items, terms, owner, repos):
    if not isinstance(items, list) or len(items) >= 10000:
        raise ValueError('Incomplete board')
    result = []
    for item in items:
        if not isinstance(item, dict) or item.get('flota'):
            continue
        content = item.get('content')
        if not isinstance(content, dict) or content.get('type') != 'Issue':
            continue
        repository = content.get('repository')
        if not isinstance(repository, str) or not repository.startswith(owner + '/'):
            continue
        repo = repository.removeprefix(owner + '/')
        title, number, state = content.get('title'), content.get('number'), item.get('status')
        if (repo not in repos or type(number) is not int or number < 1 or not isinstance(title, str)
                or not title.strip() or len(title) > 300 or state not in BOARD_STATUS):
            continue
        record = {'kind': 'board', 'repo': repo, 'number': number, 'title': title, 'status': BOARD_STATUS[state]}
        if allowed(record, terms):
            result.append(record)
    return result


def fetch_board(owner, number):
    result = subprocess.run(['gh', 'project', 'item-list', str(number), '--owner', owner,
                             '--format', 'json', '--limit', '10000'], check=True, capture_output=True, text=True)
    return json.loads(result.stdout)['items']


def milestone_due(owner, repo, number):
    result = subprocess.run(['gh', 'api', f'repos/{owner}/{repo}/issues/{number}'],
                            check=True, capture_output=True, text=True)
    issue = json.loads(result.stdout)
    due = (issue.get('milestone') or {}).get('due_on')
    if due is None:
        return None
    if not isinstance(due, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z', due):
        raise ValueError('Invalid milestone date')
    return due[:10]

def write_private(path, data):
    path = Path(path)
    encoded = (json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
    if len(encoded) > MAX_SNAPSHOT_BYTES:
        raise ValueError('Snapshot is too large')
    fd, temporary = tempfile.mkstemp(prefix='.project-status-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(encoded)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', type=Path, required=True)
    parser.add_argument('--revision', required=True, help='Immutable commit SHA')
    parser.add_argument('--summary', type=Path, required=True)
    parser.add_argument('--client-denylist', type=Path, required=True)
    parser.add_argument('--personal-denylist', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--include-board', metavar='OWNER/NUMBER', help='GitHub project to read, with the gh login of this user')
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.revision):
        parser.error('revision must be a full commit SHA')
    if args.include_board and not re.fullmatch(r'[A-Za-z0-9-]+/[1-9][0-9]*', args.include_board):
        parser.error('include-board must be OWNER/NUMBER')
    terms = read_denylist(args.client_denylist) + read_denylist(args.personal_denylist)
    records = collect(args.repo, args.revision, args.summary)
    chosen = [row for row in records if allowed(row, terms)]
    if args.include_board:
        owner, number = args.include_board.split('/')
        for item in board_candidates(fetch_board(owner, number), terms, owner, CORE_REPOS):
            chosen.append({**item, 'target_date': milestone_due(owner, item['repo'], item['number'])})
    write_private(args.output, {'version': 1, 'generated_at': datetime.now(timezone.utc).isoformat(),
                                'source_revision': args.revision, 'records': chosen})


if __name__ == '__main__':
    main()
