"""Call-local UUID/name lookup, adapted from ItsJennyFiggy/plane-mcp's
resolver.go @ c7c5bb4979 (MIT), Copyright (c) 2026 ItsJennyFiggy.
See ../../THIRD_PARTY_NOTICES.md. No cache crosses calls or identities.
"""
from uuid import UUID
from typing import Annotated

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from plane_mcp.tools._common import project, workspace, params, uuid, Name

References = Annotated[list[Name], Field(min_length=1, max_length=50)]


class NameResolver:
    def __init__(self, bridge, slug, project_id=None, *, area='work'):
        self.bridge, self.slug, self.project_id, self.area = bridge, slug, project_id, area
        self.catalogs = {}

    async def catalog(self, kind):
        if kind in self.catalogs:
            return self.catalogs[kind]
        if kind == 'person':
            path = (project(self.slug, self.project_id) + 'members/resolve/' if self.project_id
                    else workspace(self.slug) + 'members/resolve/')
        else:
            if self.project_id is None:
                raise ToolError('A project is required to resolve states or labels')
            path = project(self.slug, self.project_id) + {'state': 'states/', 'label': 'labels/'}[kind]
        rows, seen, cursor = [], set(), None
        while True:
            value = await self.bridge.api(path, params(50, cursor), area=self.area)
            entries = value.get('results', []) if isinstance(value, dict) else value
            if not isinstance(entries, list):
                raise ToolError('Plane did not return a name catalog')
            rows.extend(entries)
            if len(rows) > 500:
                raise ToolError('Name catalog exceeds 500 entries; use UUIDs')
            more = isinstance(value, dict) and value.get('next_page_results')
            cursor = value.get('next_cursor') if more else None
            if more and (not cursor or cursor in seen):
                raise ToolError('Name catalog pagination is incomplete; use UUIDs')
            if not cursor:
                break
            seen.add(cursor)
        self.catalogs[kind] = rows
        return rows

    async def resolve(self, kind, hint, *, eligible=False):
        if not isinstance(hint, str) or not 1 <= len(hint.strip()) <= 255:
            raise ToolError('A reference must be a UUID or a name of 1 to 255 characters')
        hint = hint.strip()
        try:
            return str(UUID(hint))
        except ValueError:
            pass
        if kind == 'person' and hint.casefold() == 'me':
            return self.bridge.current_call().user_id
        rows = await self.catalog(kind)
        if eligible:
            rows = [row for row in rows if row.get('role', 15) >= 15]
        text = hint.casefold()
        matches = []
        if kind == 'person':
            matches = [row for row in rows if (row.get('email') or '').casefold() == text]
        if not matches:
            for row in rows:
                names = [row.get('name') or ''] if kind != 'person' else [row.get('display_name') or '',
                    ' '.join(filter(None, (row.get('first_name'), row.get('last_name'))))]
                if any(name.strip().casefold() == text for name in names):
                    matches.append(row)
        ids = {uuid(row['id']) for row in matches}
        if len(ids) > 1:
            raise ToolError(f'Ambiguous {kind} name: {hint}; use a UUID')
        if not ids:
            raise ToolError(f'{kind.title()} not found in the authorized catalog: {hint}')
        return ids.pop()

    async def many(self, kind, values, *, eligible=False):
        if not isinstance(values, list) or len(values) > 50:
            raise ToolError('Supply a list of at most 50 references')
        result = [await self.resolve(kind, value, eligible=eligible) for value in values]
        return list(dict.fromkeys(result))

    async def work_fields(self, fields):
        payload = dict(fields)
        priorities = ('urgent', 'high', 'medium', 'low', 'none')
        if 'priority' in payload and payload['priority'] not in priorities:
            raise ToolError('priority must be one of: ' + ', '.join(priorities))
        if payload.get('state') is not None:
            payload['state'] = await self.resolve('state', payload['state'])
        for field, kind in (('assignees', 'person'), ('labels', 'label')):
            if field in payload:
                payload[field] = await self.many(kind, payload[field], eligible=field == 'assignees')
        return payload
