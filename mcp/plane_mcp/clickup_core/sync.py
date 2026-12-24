"""Continuous one-way ClickUp → Plane sync over the idempotent importer.

A pass reads the tasks ClickUp changed since its cursor, minus an overlap, and
reconciles each campaign with the planner and writer of on-demand imports. On
top, it carries name, status and due date changes. ClickUp only receives GET;
the state keeps IDs and hashes only.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from uuid import NAMESPACE_URL, uuid5

from .importer import source_id, stamp, state_matches
from .single import prepare
from .transport import ImportFailure

CLOSED = ('done', 'closed')
OUTAGE = {'http_transport', 'rate_limit', 'invalid_json'}
IMPORTER_TOTALS = ('tasks_created', 'steps_created', 'steps_deleted_skipped', 'comments_created',
                   'attachments_created', 'attachments_skipped')


def millis(value):
    """ISO 8601 to epoch milliseconds; a bare date is UTC midnight."""
    try:
        moment = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except ValueError:
        raise ImportFailure('invalid_iso_date') from None
    if moment.tzinfo is None:
        if len(str(value)) != 10:
            raise ImportFailure('invalid_iso_date')
        moment = moment.replace(tzinfo=timezone.utc)
    return int(moment.timestamp() * 1000)


def piece_fields(task):
    status = task.get('status') or {}
    return {'name': source_id(task['name']),
            'status': str(status.get('id') or source_id(status.get('status', ''))),
            'due': stamp(task['due_date'])[:10] if task.get('due_date') else None}


def step_fields(task):
    return {'name': source_id(task['name']), 'done': (task.get('status') or {}).get('type') in CLOSED}


def known_state(record):
    if record['state_id']:
        return record['state_id']
    matches = state_matches(record['resource']['states'], (record['task'].get('status') or {}).get('status', ''))
    return str(matches[0]['id']) if len(matches) == 1 else None


class Sync:
    def __init__(self, clickup, checkpoint, *, team_id, space_ids=(), folder_ids=(), list_ids=(),
                 overlap_minutes=30, max_roots=25, max_attempts=8, now=time.time):
        if not (space_ids or folder_ids or list_ids):
            raise ImportFailure('space_selection_required')
        if overlap_minutes < 1 or max_roots < 1 or max_attempts < 1:
            raise ImportFailure('invalid_sync_limits')
        self.clickup, self.checkpoint, self.team_id, self.now = clickup, checkpoint, str(team_id), now
        # ClickUp calls folders "projects" in this filter.
        self.scope = {key: sorted(map(str, ids)) for key, ids in
            (('space_ids[]', space_ids), ('project_ids[]', folder_ids), ('list_ids[]', list_ids)) if ids}
        self.overlap_ms = overlap_minutes * 60_000
        self.max_roots, self.max_attempts = max_roots, max_attempts
        self.state = checkpoint.data
        for key, value in (('cursor_ms', None), ('retry', {}), ('pieces', {})):
            self.state.setdefault(key, value)
        self.keys, self.started_ms = {}, None
        self.explicit, self.unfinished = False, set()
        self.report = {'version': 1, 'apply': False, 'complete': False, 'roots': [], 'failures': [],
            'issue_counts': {}, 'totals': dict.fromkeys(('changed_tasks', 'roots', 'roots_created',
                'roots_reconciled', 'roots_skipped', 'roots_failed', 'roots_deferred', 'roots_stuck',
                'fields_updated', 'steps_updated', *IMPORTER_TOTALS), 0)}

    def count(self, code, amount=1):
        self.report['issue_counts'][code] = self.report['issue_counts'].get(code, 0) + amount

    def changed(self, since_ms):
        rows, seen, page, previous = [], set(), 0, None
        while True:
            response = self.clickup.http.get(f'/team/{self.team_id}/task', page=page, include_closed='true',
                subtasks='true', order_by='updated', date_updated_gt=since_ms, **self.scope)
            batch = response['tasks']
            signature = tuple(str(row['id']) for row in batch)
            if batch and signature == previous:
                raise ImportFailure('task_pagination_stalled')
            previous = signature
            for row in batch:
                if str(row['id']) not in seen:
                    seen.add(str(row['id']))
                    rows.append(row)
            if response.get('last_page') is True or not batch:
                return rows
            page += 1

    def collect(self, since_ms=None):
        """ClickUp only, before any Plane credential: retries first, then this window's changes."""
        self.started_ms = int(self.now() * 1000)
        cursor = self.state['cursor_ms']
        if cursor is None:
            if since_ms is None:
                raise ImportFailure('initial_cursor_required')
            cursor = since_ms
        # The overlap absorbs clock skew and edits made while the previous pass paginated.
        window = cursor - self.overlap_ms
        self.report['window'] = {'cursor_ms': self.state['cursor_ms'], 'from_ms': window, 'started_ms': self.started_ms}
        rows = self.changed(window)
        self.report['totals']['changed_tasks'] = len(rows)
        retry = self.state['retry']
        self.keys = {key: 'retry' for key, entry in retry.items() if entry['attempts'] < self.max_attempts}
        for row in rows:
            key = str(row.get('top_level_parent') or row.get('parent') or row['id'])
            if key in retry:
                # A new change in ClickUp re-arms a campaign that stopped retrying.
                retry[key]['attempts'] = 0
            self.keys[key] = 'changed'
        return self.keys

    def select(self, task_ids):
        """Explicit load of named campaigns, closed ones included. No ClickUp read, no cursor."""
        self.started_ms = int(self.now() * 1000)
        self.keys = dict.fromkeys(map(str, task_ids), 'load')
        self.explicit = True
        self.report['explicit'] = True
        return self.keys

    def apply(self, plane, *, files=None, recording_members=None, attachment_limit=5242880, deadline=None):
        retry, done, processed = self.state['retry'], set(), 0
        explicit = self.explicit
        for key in self.keys:
            if processed >= self.max_roots or (deadline is not None and self.now() >= deadline):
                if explicit:
                    # Never queued for the timer, which would skip a closed campaign: rerun the same load.
                    self.unfinished.add(key)
                else:
                    retry.setdefault(key, {'code': 'deferred', 'attempts': 0})
                self.report['totals']['roots_deferred'] += 1
                continue
            processed += 1
            try:
                self.campaign(key, plane, done, files, recording_members, attachment_limit, closed_ok=explicit)
            except (ImportFailure, KeyError, TypeError, ValueError) as exc:
                failure = exc if isinstance(exc, ImportFailure) else ImportFailure('invalid_source_or_destination')
                if failure.code in OUTAGE or failure.status in (401, 429) or (failure.status or 0) >= 500:
                    # An API outage fails the whole pass: the cursor stays and nothing is used up.
                    raise
                # One campaign's data never blocks the rest; it is retried on the next passes.
                if explicit:
                    self.unfinished.add(key)
                else:
                    attempts = retry.get(key, {}).get('attempts', 0) + 1
                    retry[key] = {'code': failure.code, 'attempts': attempts}
                self.report['totals']['roots_failed'] += 1
                self.report['failures'].append({'task_id': key, 'code': failure.code,
                    **({'http_status': failure.status} if failure.status else {})})
            else:
                retry.pop(key, None)
            if plane.apply:
                self.checkpoint.save()
        return self.finish(plane.apply, move_cursor=not explicit)

    def finish(self, apply, move_cursor=True):
        retry = self.state['retry']
        self.report['apply'] = apply
        self.report['totals']['roots_stuck'] = sum(entry['attempts'] >= self.max_attempts for entry in retry.values())
        self.report['pending_task_ids'] = sorted(self.unfinished if self.explicit else retry)
        if not apply:
            self.report['por_cliente'] = self.by_client()
        if apply:
            # Failed and deferred campaigns stay in retry, so the cursor can move on.
            if move_cursor:
                self.state['cursor_ms'] = self.started_ms
            self.checkpoint.save()
        self.report['complete'] = True
        return self.report

    def by_client(self):
        """Dry-run summary per Plane project: counts only, no task or person data."""
        clients = {}
        for row in self.report['roots']:
            client = clients.setdefault(row.get('project_name') or row['project_id'], {
                'campaigns': 0, 'actions': {}, 'would_create': {}, 'fields_to_update': 0, 'steps_to_update': 0})
            client['campaigns'] += 1
            client['actions'][row['action']] = client['actions'].get(row['action'], 0) + 1
            for kind, amount in (row.get('would_create') or {}).items():
                client['would_create'][kind] = client['would_create'].get(kind, 0) + amount
            client['fields_to_update'] += len(row.get('would_update') or [])
            client['steps_to_update'] += row.get('would_update_steps') or 0
        return clients

    def campaign(self, key, plane, done, files, recording_members, attachment_limit, closed_ok=False):
        runner, groups, records, preview, snapshot = prepare(self.clickup, plane, key,
            recording_members=recording_members)
        root_id, pid = preview['root_task_id'], preview['project_id']
        if root_id in done:
            return
        done.add(root_id)
        totals = self.report['totals']
        totals['roots'] += 1
        root = next(r for r in records if str(r['task']['id']) == root_id)
        item = snapshot['existing'].get(root_id)
        known = self.state['pieces'].get(root_id)
        row = {'task_id': root_id, 'project_id': pid}
        if not plane.apply:
            # Client (project) names are company names; only the dry run reports them, never the journal of real passes.
            row['project_name'] = preview['project_name']
        self.report['roots'].append(row)
        if item and item.get('archived_at'):
            row['action'] = 'destination_archived'
        elif known and known['project'] != pid:
            row['action'] = 'task_moved_project'
        elif not item and known:
            # Someone deleted or moved the piece in Plane; never resurrect it.
            row['action'] = 'destination_deleted'
        elif not item and (root['task'].get('status') or {}).get('type') in CLOSED and not closed_ok:
            # Only live campaigns are created; history stays an explicit import.
            row['action'] = 'closed_not_imported'
        else:
            row['action'] = 'reconciled' if item else 'created'
        if row['action'] not in ('reconciled', 'created'):
            totals['roots_skipped'] += 1
            return
        steps = {str(r['task']['id']): step_fields(r['task']) for r in records if str(r['task']['id']) != root_id}
        if not plane.apply:
            row['would_create'] = preview['would_create']
            if item:
                row['would_update'] = self.piece_changes(runner, root, item, known, write=False)
                row['would_update_steps'] = sum(steps.get(tid) != value
                    for tid, value in ((known or {}).get('steps') or {}).items() if tid in steps)
            return
        runner.files, runner.checkpoint, runner.attachment_limit = files, self.checkpoint, attachment_limit
        report = runner.run(groups, records=records)
        if not report['complete']:
            raise ImportFailure('campaign_incomplete')
        for name in IMPORTER_TOTALS:
            totals[name] += report['totals'][name]
        for issue in report['issues']:
            self.count(issue['code'])
        if item:
            totals['roots_reconciled'] += 1
            row['updated'] = self.piece_changes(runner, root, item, known, write=True)
            row['steps_updated'] = self.step_changes(plane, pid, str(item['id']), records,
                ((known or {}).get('steps') or {}))
        else:
            totals['roots_created'] += 1
        self.state['pieces'][root_id] = {'project': pid, 'fields': piece_fields(root['task']), 'steps': steps}

    def piece_changes(self, runner, root, item, known, *, write):
        task, current = root['task'], piece_fields(root['task'])
        last = (known or {}).get('fields')
        if last is not None:
            candidates = {key for key, value in current.items() if value != last.get(key)}
        elif self.plane_newer(item, task):
            # First sight of a piece loaded before the sync: the later edit wins.
            self.count('plane_edit_preserved')
            candidates = set()
        else:
            candidates = set(current)
        payload = {}
        if 'name' in candidates and item.get('name') != task['name']:
            payload['name'] = task['name']
        if 'due' in candidates and item.get('target_date') != current['due']:
            payload['target_date'] = current['due']
        if 'status' in candidates:
            state = runner.state_for(root) if write else known_state(root)
            if state is None or str(item.get('state')) != str(state):
                payload['state'] = state
        if write and payload:
            runner.plane.write('PATCH', f'/projects/{root["project"]}/work-items/{item["id"]}/', payload)
            self.report['totals']['fields_updated'] += len(payload)
        return sorted(payload)

    def plane_newer(self, item, task):
        try:
            return millis(item['updated_at']) > int(task['date_updated'])
        except (KeyError, TypeError, ValueError, ImportFailure):
            # Without both dates the edit order is unknown: keep Plane.
            return True

    def step_changes(self, plane, pid, item_id, records, known):
        # Steps without a baseline keep Plane's ticks; only later ClickUp changes move them.
        changes = {}
        for record in records:
            tid = str(record['task']['id'])
            if tid in known and step_fields(record['task']) != known[tid]:
                changes[tid] = record['task']
        if not changes:
            return 0
        path = f'/projects/{pid}/work-items/{item_id}/steps/'
        remote = {str(step['id']): step for step in plane.rows(path)}
        updated = 0
        for tid, task in changes.items():
            step = remote.get(str(uuid5(NAMESPACE_URL, f'clickup:{item_id}:{tid}')))
            if not step:
                continue
            current, last, payload = step_fields(task), known[tid], {}
            if current['name'] != last['name'] and step.get('title') != task['name']:
                payload['title'] = task['name']
            if current['done'] != last['done'] and step.get('state') != ('done' if current['done'] else 'pending'):
                payload['state'] = 'done' if current['done'] else 'pending'
            if payload:
                plane.write('PATCH', path + str(step['id']) + '/', payload)
                updated += 1
        self.report['totals']['steps_updated'] += updated
        return updated
