"""Isolated, revocable service credential and a pre-published status snapshot."""
import hmac
import json
import os
import stat
import re
import unicodedata
from datetime import date
from pathlib import Path

from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.config import get_settings


def valid_token(token):
    path = get_settings().whatsapp_agent_token_file
    if not path or not isinstance(token, str):
        return False
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as f:
            info = os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.geteuid():
                return False
            secret = f.read(513).strip()
        return 32 <= len(secret) <= 512 and hmac.compare_digest(token.encode('utf-8'), secret)
    except (OSError, UnicodeError, ValueError):
        return False


def is_principal(access):
    return bool(access and access.claims and access.claims.get('service_principal') == 'whatsapp-agent')


def _normalize(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', value.casefold()) if not unicodedata.combining(c))


def _date(value):
    try:
        if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
            raise ValueError
        return date.fromisoformat(value)
    except ValueError:
        raise ToolError('Dates must use YYYY-MM-DD') from None


def read_snapshot(query=None, project=None, app=None, topic=None, due_after=None, due_before=None, limit=10):
    try:
        path = Path(get_settings().project_status_file)
        if path.stat().st_size > 1024 * 1024:
            raise ValueError
        result = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(result, dict) or result.get('version') != 1:
            raise ValueError
        records = result.get('records')
        if not isinstance(records, list) or any(not isinstance(r, dict) for r in records):
            raise ValueError
        if type(limit) is not int or not 1 <= limit <= 25:
            raise ToolError('Limit must be between 1 and 25')
        if topic is not None and topic not in ('piece', 'app', 'summary', 'board'):
            raise ToolError('Invalid topic')
        after, before = _date(due_after) if due_after else None, _date(due_before) if due_before else None
        if after and before and after > before:
            raise ToolError('Invalid due date interval')
        words = _normalize(query).split() if query else []
        matches = []
        for index, record in enumerate(records):
            if topic and record.get('kind') != topic:
                continue
            searchable = _normalize(' '.join(str(v) for v in record.values() if isinstance(v, str)))
            if words and not all(word in searchable for word in words):
                continue
            if any(term and _normalize(term) not in searchable for term in (project, app)):
                continue
            if after or before:
                try:
                    due = _date(record.get('target_date'))
                except ToolError:
                    continue
                if (after and due < after) or (before and due > before):
                    continue
            score = sum(searchable.count(word) for word in words)
            matches.append((record, score, index))
        unfiltered = not any((query, project, app, topic, due_after, due_before))
        if words:
            matches.sort(key=lambda item: (-item[1], item[2]))
        elif unfiltered:
            matches.sort(key=lambda item: (item[0].get('kind') != 'summary', item[2]))
        return {'version': result['version'], 'generated_at': result.get('generated_at'),
                'records': [item[0] for item in matches[:limit]], 'total': len(matches),
                'returned': min(len(matches), limit)}
    except (OSError, ValueError, UnicodeError):
        raise ToolError('Project status is unavailable') from None
