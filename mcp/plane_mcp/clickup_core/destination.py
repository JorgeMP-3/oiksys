"""Plane v1 contract (pinned CE 1.3.1), without database access."""
from __future__ import annotations

from urllib.parse import quote
from .transport import ImportFailure


class Plane:
    def __init__(self, http, workspace, *, apply=False):
        self.http, self.apply = http, apply
        self.root = '/workspaces/' + quote(workspace, safe='')

    def rows(self, path, **query):
        cursor, seen = None, set()
        while True:
            page = self.http.get(self.root + path, **query, **({'cursor': cursor} if cursor else {}))
            if isinstance(page, list):
                yield from page
                return
            if 'id' in page:
                yield page
                return
            yield from page['results']
            if not page.get('next_page_results'):
                return
            cursor = page.get('next_cursor')
            if not cursor or cursor in seen:
                raise ImportFailure('plane_pagination_stalled')
            seen.add(cursor)

    def write(self, method, path, payload):
        if not self.apply:
            raise ImportFailure('dry_run_read_only')
        return self.http.request(method, self.root + path, payload)

    def create_external(self, path, payload):
        if not self.apply:
            raise ImportFailure('dry_run_read_only')
        result = self.http.request('POST', self.root + path, payload, accept=(200, 201, 409))
        if not result.get('id'):
            raise ImportFailure('plane_missing_id')
        return str(result['id'])

    def item(self, project, task_id):
        path = f'/projects/{project}/work-items/'
        try:
            rows = list(self.rows(path, external_source='clickup', external_id=task_id))
        except ImportFailure as exc:
            if exc.status == 404:
                return None
            raise
        rows = [r for r in rows if r.get('external_source') == 'clickup' and str(r.get('external_id')) == task_id]
        if len(rows) > 1:
            raise ImportFailure('duplicate_external_id')
        return rows[0] if rows else None
