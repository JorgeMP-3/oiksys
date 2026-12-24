"""Repair what earlier ClickUp loads wrote, only where nobody changed it.

A row qualifies only when it still holds exactly what the importer wrote; any
other row is skipped and counted by reason. Applying saves each change to the
backup before the next one; rollback restores a row only while it still holds
the repaired value. The backup holds customer text: keep it private, outside git.
"""
from __future__ import annotations

import html
import json
import re
from datetime import datetime
from uuid import NAMESPACE_URL, uuid5

from .importer import (clickup_link, escaped, field_html, field_rows, folded, readable_stamp,
    stamp, step_details)
from .transport import ImportFailure

IMPORT_COLOR = '#60646c'
FIELDS_HEADING = '<h2>Campos de ClickUp pendientes de revisión</h2>'
LEGACY_DETAILS = re.compile(r'<p><em>ClickUp · [^<]*</em></p><p>(\{.*\})</p>', re.S)
LEGACY_HEADER = re.compile(r'<p><em>([^<]*?) · (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?\+00:00)'
    r'(?: · ClickUp reply: ([^<]+?))?</em></p>')
PARAGRAPH = re.compile(r'<p>(.*?)</p>', re.S)


def moment(value):
    return datetime.fromisoformat(str(value).replace('Z', '+00:00'))


def millis(value):
    return str(int(moment(value).timestamp() * 1000))


def text_of(fragment):
    return html.unescape(re.sub(r'<[^>]+>', '', fragment.replace('<br>', '\n')))


def legacy_field_text(field):
    return str(field['name']) + ': ' + json.dumps(field['value'], ensure_ascii=False)


def legacy_details(data, date):
    return ('<p><em>ClickUp · ' + escaped(stamp(date)) + '</em></p><p>' +
        escaped(json.dumps(data, ensure_ascii=False, default=str)) + '</p>')


class Repair:
    def __init__(self, plane, project_id, *, clickup=None, backup=None, save=None):
        self.plane, self.project, self.clickup = plane, project_id, clickup
        self.root = f'/projects/{project_id}'
        self.backup = backup if backup is not None else {'version': 1, 'project_id': project_id, 'changes': []}
        self.save = save or (lambda value: None)
        self.report = {'version': 1, 'mode': 'repair', 'apply': plane.apply, 'project_id': project_id,
            'complete': False, 'totals': {key: 0 for key in ('step_comments', 'comment_headers',
                'descriptions', 'steps_done', 'labels_renamed', 'states_merged', 'pieces_moved')},
            'skipped': {}}

    def skip(self, reason):
        self.report['skipped'][reason] = self.report['skipped'].get(reason, 0) + 1

    def change(self, kind, method, path, payload, record, field=None):
        self.report['totals'][kind] += 1
        if not self.plane.apply:
            return
        result = self.plane.write(method, path, payload)
        if field:
            record['after'] = result.get(field) if isinstance(result, dict) else None
        self.backup['changes'].append(record)
        self.save(self.backup)

    def run(self):
        self.actor = str(self.plane.http.get('/users/me/')['id'])
        items = list(self.plane.rows(self.root + '/work-items/'))
        for item in items:
            if item.get('external_source') == 'clickup':
                self.piece(item)
        self.labels()
        self.states(items)
        self.report['complete'] = True
        return self.report

    def piece(self, item):
        root = self.root + '/work-items/' + str(item['id'])
        comments = list(self.plane.rows(root + '/comments/'))
        steps = {str(s['id']): s for s in self.plane.rows(root + '/steps/')}
        for comment in comments:
            if comment.get('external_source') != 'clickup':
                continue
            if comment.get('edited_at'):
                self.skip('comment_edited')
            elif str(comment.get('external_id', '')).endswith(':comment:details'):
                self.step_comment(item, root, comment, steps)
            elif ':comment:attachment-over-plane-limit:' not in str(comment.get('external_id', '')):
                self.comment_header(root, comment)
        self.description(item, root)

    def step_comment(self, item, root, comment, steps):
        body = comment.get('comment_html') or ''
        match = LEGACY_DETAILS.fullmatch(body)
        if not match:
            self.skip('step_comment_not_legacy')
            return
        try:
            data = json.loads(html.unescape(match.group(1).replace('<br>', '\n')))
        except ValueError:
            self.skip('step_comment_not_legacy')
            return
        if legacy_details(data, data.get('date_created') or '0') != body:
            self.skip('step_comment_not_legacy')
            return
        # The Paso first: once the comment is readable its source state is no longer JSON.
        if (data.get('status') or {}).get('type') in ('done', 'closed'):
            step = steps.get(str(uuid5(NAMESPACE_URL, f'clickup:{item["id"]}:{data["id"]}')))
            if not step:
                self.skip('step_missing')
            elif step.get('state') != 'pending' or step.get('closed_at') or step.get('title') != data.get('name') \
                    or abs((moment(step['updated_at']) - moment(step['created_at'])).total_seconds()) > 2:
                self.skip('step_changed')
            else:
                self.change('steps_done', 'PATCH', root + '/steps/' + str(step['id']) + '/', {'state': 'done'},
                    {'kind': 'step', 'issue': str(item['id']), 'id': str(step['id']), 'before': 'pending', 'after': 'done'})
        new = step_details(data)
        self.change('step_comments', 'PATCH', root + '/comments/' + str(comment['id']) + '/', {'comment_html': new},
            {'kind': 'comment', 'issue': str(item['id']), 'id': str(comment['id']), 'before': body}, 'comment_html')

    def comment_header(self, root, comment):
        body = comment.get('comment_html') or ''
        match = LEGACY_HEADER.match(body)
        if not match:
            self.skip('comment_not_legacy')
            return
        author, iso, reply = match.groups()
        if moment(iso) != moment(comment['created_at']):
            self.skip('comment_not_legacy')
            return
        tid = str(comment['external_id']).split(':comment:')[0]
        header = author + ' · ' + escaped(readable_stamp(millis(iso)))
        if reply:
            header += ' · ' + clickup_link(tid, 'respuesta en ClickUp', html.unescape(reply))
        new = '<p><em>' + header + '</em></p>' + body[match.end():]
        self.change('comment_headers', 'PATCH', root + '/comments/' + str(comment['id']) + '/', {'comment_html': new},
            {'kind': 'comment', 'issue': str(comment['issue']), 'id': str(comment['id']), 'before': body}, 'comment_html')

    def description(self, item, root):
        body = item.get('description_html') or ''
        tid = str(item['external_id'])
        if 'class=' in body or 'ClickUp: datos importados' not in body:
            self.skip('description_changed')
            return
        replacements = {'clickup_task_id: ' + tid:
            '<p>' + clickup_link(tid, 'Abrir la tarea en ClickUp') + ' (clickup_task_id: ' + escaped(tid) + ')</p>'}
        if self.clickup and '<strong>' in body:
            try:
                fields = [f for f in self.clickup.detail(tid).get('custom_fields') or [] if 'value' in f]
            except ImportFailure:
                fields = []
                self.skip('description_source_unavailable')
            for field in fields:
                new = field_html(field) if field in field_rows({'custom_fields': [field]}) else ''
                # Same text as before: nothing to repair, and rewriting it would never settle.
                if text_of(new) != legacy_field_text(field):
                    replacements[legacy_field_text(field)] = new
        found = 0

        def swap(match):
            nonlocal found
            new = replacements.get(text_of(match.group(1)))
            if new is None:
                return match.group(0)
            found += 1
            return new
        new = PARAGRAPH.sub(swap, body)
        new = re.sub(re.escape(FIELDS_HEADING) + r'(?!<p><strong>)', '', new)
        if not found or new == body:
            self.skip('description_without_legacy_text')
            return
        self.change('descriptions', 'PATCH', root + '/', {'description_html': new},
            {'kind': 'description', 'id': str(item['id']), 'before': body}, 'description_html')

    def own(self, row):
        return str(row.get('color', '')) == IMPORT_COLOR and str(row.get('created_by')) == self.actor

    def labels(self):
        rows = list(self.plane.rows(self.root + '/labels/'))
        names = {folded(r['name']) for r in rows}
        for row in rows:
            if '::' not in row['name']:
                continue
            new = row['name'].replace('::', ':', 1)
            if not self.own(row):
                self.skip('label_not_imported')
            elif folded(new) in names:
                self.skip('label_target_exists')
            else:
                names.add(folded(new))
                self.change('labels_renamed', 'PATCH', self.root + '/labels/' + str(row['id']) + '/', {'name': new},
                    {'kind': 'label', 'id': str(row['id']), 'before': row['name']}, 'name')

    def states(self, items):
        rows = list(self.plane.rows(self.root + '/states/'))
        for row in rows:
            targets = [s for s in rows if s is not row and folded(s['name']) == folded(row['name']) and not self.own(s)]
            if not self.own(row) or len(targets) != 1:
                continue
            using = [i for i in items if str(i.get('state')) == str(row['id'])]
            if any(i.get('external_source') != 'clickup' for i in using):
                self.skip('state_used_by_people')
                continue
            target = str(targets[0]['id'])
            self.report['totals']['pieces_moved'] += len(using)
            self.report['totals']['states_merged'] += 1
            if not self.plane.apply:
                continue
            record = {'kind': 'state', 'id': str(row['id']), 'target': target, 'issues': [],
                'state': {key: row.get(key) for key in ('name', 'color', 'group', 'description', 'sequence')}}
            self.backup['changes'].append(record)
            for issue in using:
                self.plane.write('PATCH', self.root + '/work-items/' + str(issue['id']) + '/', {'state': target})
                record['issues'].append(str(issue['id']))
                self.save(self.backup)
            try:
                # Plane refuses while an archived piece still uses it; the state stays, empty.
                self.plane.write('DELETE', self.root + '/states/' + str(row['id']) + '/', None)
            except ImportFailure as error:
                if error.status != 400:
                    raise
                self.skip('state_delete_refused')
            else:
                record['deleted'] = True
            self.save(self.backup)


def rollback(plane, backup, save=None):
    """Undo a repair in reverse order, leaving alone any row changed after it."""
    save = save or (lambda value: None)
    root = '/projects/' + backup['project_id']
    report = {'version': 1, 'mode': 'rollback', 'restored': 0, 'skipped': {}}

    def skip(reason):
        report['skipped'][reason] = report['skipped'].get(reason, 0) + 1
    for change in reversed(backup['changes']):
        if change.get('rolled_back'):
            continue
        kind = change['kind']
        if kind == 'comment':
            path = root + '/work-items/' + change['issue'] + '/comments/' + change['id'] + '/'
            current = plane.http.get(plane.root + path)
            if current.get('comment_html') != change.get('after') or current.get('edited_at'):
                skip('comment_changed_since')
                continue
            plane.write('PATCH', path, {'comment_html': change['before']})
        elif kind == 'description':
            path = root + '/work-items/' + change['id'] + '/'
            if plane.http.get(plane.root + path).get('description_html') != change.get('after'):
                skip('description_changed_since')
                continue
            plane.write('PATCH', path, {'description_html': change['before']})
        elif kind == 'step':
            path = root + '/work-items/' + change['issue'] + '/steps/' + change['id'] + '/'
            if plane.http.get(plane.root + path).get('state') != 'done':
                skip('step_changed_since')
                continue
            plane.write('PATCH', path, {'state': 'pending'})
        elif kind == 'label':
            path = root + '/labels/' + change['id'] + '/'
            if plane.http.get(plane.root + path).get('name') != change.get('after'):
                skip('label_changed_since')
                continue
            plane.write('PATCH', path, {'name': change['before']})
        elif kind == 'state':
            state = change['id']
            if change.get('deleted'):
                restored = plane.write('POST', root + '/states/', {key: value for key, value in change['state'].items()
                    if key in ('name', 'color', 'group', 'description') and value is not None})
                state = str(restored['id'])
                change['restored_id'] = state
            for issue in change['issues']:
                path = root + '/work-items/' + issue + '/'
                if str(plane.http.get(plane.root + path).get('state')) != change['target']:
                    skip('piece_moved_since')
                    continue
                plane.write('PATCH', path, {'state': state})
        change['rolled_back'] = True
        report['restored'] += 1
        save(backup)
    report['complete'] = True
    return report
