"""Bounded grouped relations, with the related work item ID kept in every row."""
import re
from typing import Literal, get_args

from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.tools._common import compact

RelationType = Literal['blocking', 'blocked_by', 'duplicate', 'relates_to', 'start_before', 'start_after', 'finish_before', 'finish_after']


def relation_page(value, limit, cursor, detail):
    if cursor is not None and not re.fullmatch(r'offset:[0-9]+', cursor):
        raise ToolError('Invalid relation cursor; use the returned next_cursor')
    offset = int(cursor[7:]) if cursor else 0
    rows = [(kind, row) for kind in get_args(RelationType) for row in value.get(kind, [])]
    result = {kind: [] for kind in get_args(RelationType)}
    for kind, row in rows[offset:offset + limit]:
        result[kind].append(compact(row, detail, fields=('issue_id',)))
    return {'results': result, 'total_count': len(rows),
            'next_cursor': f'offset:{offset + limit}' if offset + limit < len(rows) else None}
