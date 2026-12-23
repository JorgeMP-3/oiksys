"""Select live campaign trees from list pages, before fetching task resources."""
from __future__ import annotations

import time

from .transport import ImportFailure


class ActiveWindow:
    def __init__(self, days):
        if type(days) is not int or days <= 0:
            raise ImportFailure('invalid_active_days')
        self.days = days
        self.reference_ms = int(time.time() * 1000)
        self.cutoff_ms = self.reference_ms - days * 86_400_000

    def select(self, rows):
        rows = {str(row['id']): row for row in rows}
        active = set()
        invalid_dates, future_dates = [], []
        for tid, row in rows.items():
            if row.get('parent') or (row.get('status') or {}).get('type') in ('done', 'closed'):
                continue
            value = str(row.get('date_updated') or '')
            if not value.isascii() or not value.isdigit():
                invalid_dates.append(tid)
                continue
            updated = int(value)
            if updated > self.reference_ms:
                future_dates.append(tid)
            elif self.cutoff_ms <= updated:
                active.add(tid)

        roots = {}
        for tid in rows:
            path, seen, current = [], set(), tid
            while current in rows and current not in roots and current not in seen:
                path.append(current)
                seen.add(current)
                parent = rows[current].get('parent')
                if not parent:
                    roots[current] = current
                    break
                current = str(parent)
            root = roots.get(current)
            for member in path:
                roots[member] = root
        selected = {tid for tid, root in roots.items() if root in active}
        report = {'active_days': self.days, 'reference_time_ms': self.reference_ms, 'cutoff_ms': self.cutoff_ms,
            'scanned_tasks': len(rows), 'selected_tasks': len(selected), 'selected_top_level': len(active),
            'selected_subtasks': len(selected) - len(active), 'excluded_tasks': len(rows) - len(selected),
            'invalid_updated_task_ids': sorted(invalid_dates), 'future_updated_task_ids': sorted(future_dates),
            'unresolved_parent_task_ids': sorted(tid for tid, root in roots.items() if root is None)}
        return selected, report


def read_active_pages(clickup, groups, window):
    """Read each list once; parents may occur after children or in another list."""
    cache = {}
    keys = ('id', 'parent', 'status', 'date_updated', 'assignees', 'tags', 'custom_fields', 'custom_item_id')
    for group in groups:
        for source_list in group['lists']:
            lid = str(source_list['id'])
            if lid in cache:
                continue
            routes = clickup.http.metrics['by_route']
            start = routes.get('task_pages', 0)
            rows = [{k: row[k] for k in keys if k in row} for row in clickup.tasks(lid, detail=False)]
            cache[lid] = {'rows': rows, 'pages': routes.get('task_pages', 0) - start}
    selected, report = window.select(row for entry in cache.values() for row in entry['rows'])
    for entry in cache.values():
        entry['rows'] = [row for row in entry['rows'] if str(row['id']) in selected]
    return cache, report
