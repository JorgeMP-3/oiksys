"""Deterministic small batches; reports and checkpoint contain only counts and IDs."""
from __future__ import annotations

import hashlib
import html
import json
import os
import tempfile
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .source import attachments
from .selection import ActiveWindow, read_active_pages
from .transport import ImportFailure
from .audiovisual import (FIELDS as AUDIOVISUAL_FIELDS, EMPTY as EMPTY_AUDIOVISUAL,
    recording_map, reconciliation, extract as audiovisual_fields)


def source_id(value):
    return 'sha256:' + hashlib.sha256(str(value).encode()).hexdigest()


def stamp(value):
    if value in (None, ''):
        return None
    return datetime.fromtimestamp(int(value) / 1000, timezone.utc).isoformat()


def escaped(value):
    return html.escape(str(value)).replace('\n', '<br>')


def madrid(moment):
    # The image has no tzdata: EU summer time runs between the last Sundays of
    # March and October at 01:00 UTC.
    def last_sunday(month):
        day = datetime(moment.year, month, 31, 1, tzinfo=timezone.utc)
        return day - timedelta(days=(day.weekday() + 1) % 7)
    return moment + timedelta(hours=2 if last_sunday(3) <= moment < last_sunday(10) else 1)


def readable_stamp(value):
    if value in (None, ''):
        return 'sin fecha'
    return madrid(datetime.fromtimestamp(int(value) / 1000, timezone.utc)).strftime('%d/%m/%Y %H:%M')


def clickup_link(tid, text, comment_id=None):
    url = 'https://app.clickup.com/t/' + str(tid) + ('?comment=' + str(comment_id) if comment_id else '')
    return '<a href="' + html.escape(url) + '">' + escaped(text) + '</a>'


def field_name(field):
    # ClickUp names often end in ':'; the separator is added here.
    return str(field['name']).strip().rstrip(':').rstrip()


def field_option(field, value):
    options = field.get('type_config', {}).get('options', [])
    matches = [o for o in options if str(o.get('id')) == str(value) or
        (field.get('type') == 'drop_down' and str(o.get('orderindex')) == str(value))]
    return matches[0] if len(matches) == 1 else None


def field_values(field):
    values = field['value'] if isinstance(field['value'], list) else [field['value']]
    if field.get('type') == 'date':
        return [readable_stamp(v)[:10] for v in values]
    if field.get('type') == 'location':
        values = [v.get('formatted_address') or v if isinstance(v, dict) else v for v in values]
    if field.get('type') in ('drop_down', 'labels'):
        options = [field_option(field, value) for value in values]
        if all(options):
            return [str(o.get('name', o.get('label', ''))) for o in options]
    return [v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for v in values]


def field_rows(task):
    return [field for field in task.get('custom_fields') or []
        if field.get('value') not in (None, '', [])]


def field_html(field):
    return '<p><strong>' + escaped(field_name(field)) + '</strong>: ' + escaped(', '.join(field_values(field))) + '</p>'


def provenance(external_id):
    return {'external_source': 'clickup', 'external_id': str(external_id)}


def folded(name):
    text = unicodedata.normalize('NFKD', str(name or ''))
    return ''.join(c for c in text if not unicodedata.combining(c)).strip().casefold()


def state_matches(states, name):
    # An exact name wins; otherwise 'revision' reuses a unique 'Revisión'.
    exact = [s for s in states if s['name'] == name]
    return exact or [s for s in states if folded(s['name']) == folded(name)]


def label_index(rows):
    index = {}
    for row in rows:
        index.setdefault(row['name'].strip().casefold(), []).append(row)
    return index


def label_matches(resource, name, legacy=None):
    matches = resource['label_index'].get(name.strip().casefold(), [])
    exact = [row for row in matches if row['name'] == name.strip()]
    # Earlier loads named option labels 'Field:: option'; reuse them.
    return exact or matches or (label_matches(resource, legacy) if legacy else [])


def assignment_notes(names):
    return ['Asignado en ClickUp: ' + name for name in dict.fromkeys(names)]


def description(task, unassigned_names=()):
    # Plain text is escaped; no remote HTML or Markdown is executed.
    parts = ['<p><em>ClickUp: datos importados, pendientes de revisión.</em></p>',
             '<p>' + escaped(task.get('description') or task.get('text_content') or task.get('markdown_description') or '') + '</p>']
    fields = field_rows(task)
    if fields:
        parts.append('<h2>Campos de ClickUp pendientes de revisión</h2>')
        parts.extend(field_html(field) for field in fields)
    parts.extend('<p>' + escaped(note) + '</p>' for note in assignment_notes(unassigned_names))
    parts.append('<p>' + clickup_link(task['id'], 'Abrir la tarea en ClickUp') +
        ' (clickup_task_id: ' + escaped(task['id']) + ')</p>')
    return ''.join(parts)


# Marks a comment rendered here. JSON objects only have string keys, so a
# ClickUp comment can never carry remote HTML into Plane unescaped.
RENDERED = ('clickup_core', 'rendered_html')


def step_details(task):
    # A subtask's own description and metadata, readable on its piece.
    status = (task.get('status') or {}).get('status')
    parts = ['<p><em>Paso importado de ClickUp · ' + escaped(readable_stamp(task.get('date_created'))) + '</em></p>',
             '<p><strong>' + escaped(task['name']) + '</strong>' +
             (' · estado en ClickUp: ' + escaped(status) if status else '') + '</p>']
    text = task.get('description') or task.get('text_content') or task.get('markdown_description')
    if text:
        parts.append('<p>' + escaped(text) + '</p>')
    if task.get('due_date'):
        parts.append('<p><strong>Fecha límite</strong>: ' + escaped(readable_stamp(task['due_date'])[:10]) + '</p>')
    parts.extend(field_html(field) for field in field_rows(task))
    tags = [tag['name'] for tag in task.get('tags') or []]
    if tags:
        parts.append('<p><strong>Etiquetas</strong>: ' + escaped(', '.join(tags)) + '</p>')
    parts.append('<p>' + clickup_link(task['id'], 'Abrir la subtarea en ClickUp') + '</p>')
    return ''.join(parts)


class Checkpoint:
    def __init__(self, path, scope):
        self.path = Path(path) if path else None
        self.data = {'version': 1, 'scope': scope, 'uploads': {}}
        if self.path and self.path.exists():
            if self.path.is_symlink() or self.path.stat().st_mode & 0o077:
                raise ImportFailure('checkpoint_permissions')
            self.data = json.loads(self.path.read_text())
            if self.data.get('version') != 1 or self.data.get('scope') != scope:
                raise ImportFailure('checkpoint_scope')

    def save(self):
        if not self.path:
            raise ImportFailure('checkpoint_required')
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent)
        try:
            with os.fdopen(fd, 'w') as handle:
                json.dump(self.data, handle)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)


class Importer:
    def __init__(self, clickup, plane=None, *, mapping=None, checkpoint=None, files=None, batch_size=10, target_project=None, subtasks="steps", active_days=None, attachment_limit=5242880):
        self.clickup, self.plane, self.files = clickup, plane, files
        self.mapping, self.checkpoint = mapping or {}, checkpoint
        self.recording_members = recording_map(self.mapping)
        self.batch_size = batch_size
        self.attachment_limit = attachment_limit
        if subtasks not in ('steps', 'child_items'):
            raise ImportFailure('invalid_subtask_mode')
        self.subtasks = subtasks
        self.active_window = ActiveWindow(active_days) if active_days is not None else None
        if self.active_window and subtasks != 'steps':
            raise ImportFailure('active_days_requires_steps')
        self.target_project = target_project
        self.projects = None
        self.workspace_members = []
        self.report = {'version': 1, 'apply': bool(plane and plane.apply), 'complete': False,
                       'spaces': [], 'issues': [], 'totals': {key: 0 for key in
                       ('steps_created', 'steps_existing', 'steps_deleted_skipped', 'steps_closed_in_source', 'tasks', 'open', 'closed', 'subtasks', 'comments', 'attachments',
                        'tasks_created', 'tasks_existing', 'tasks_completed', 'comments_created',
                        'comments_existing', 'attachments_created', 'attachments_existing', 'attachments_skipped')}}

    def issue(self, code, **ids):
        self.report['issues'].append({'code': code, **ids})

    def project(self, space):
        sid = str(space['id'])
        if not self.plane:
            return None
        if self.projects is None:
            self.projects = list(self.plane.rows('/projects/'))
            self.workspace_members = list(self.plane.rows('/members/'))
            workspace_ids = {str(p.get('workspace') or p.get('workspace_id')) for p in self.projects
                             if p.get('workspace') or p.get('workspace_id')}
            self.report['workspace_id'] = next(iter(workspace_ids)) if len(workspace_ids) == 1 else None
        wanted = (self.target_project or space['name']).strip().casefold()
        candidates = [p for p in self.projects if p['name'].strip().casefold() == wanted
                      or (self.target_project and (p.get('identifier', '').casefold() == wanted or str(p['id']) == wanted))]
        if len(candidates) == 1:
            if candidates[0].get('archived_at'):
                raise ImportFailure('target_project_archived')
            if candidates[0].get('module_view') is False:
                self.issue('project_modules_disabled', space_id=sid, project_id=str(candidates[0]['id']))
            return str(candidates[0]['id'])
        # Creating projects changes workspace structure; require an explicit mapping.
        self.issue('project_mapping_required', space_id=sid)
        return None

    def inventory(self, groups):
        seen, records = {}, []
        cache, details = None, {}
        if self.active_window:
            cache, self.report['selection'] = read_active_pages(self.clickup, groups, self.active_window)

        def tasks(lid):
            if cache is None:
                yield from self.clickup.tasks(lid)
                return
            for row in cache[lid]['rows']:
                tid = str(row['id'])
                if tid not in details:
                    details[tid] = self.clickup.detail(tid)
                yield details[tid]

        for group in groups:
            sid = str(group['space']['id'])
            pid = self.project(group['space'])
            space_report = {'space_id': sid, 'project_id': pid, 'lists': []}
            self.report['spaces'].append(space_report)
            for row in group['lists']:
                lid = str(row['id'])
                entry = {'list_id': lid, 'task_ids': [], 'tasks': 0, 'open': 0, 'closed': 0,
                         'subtasks': 0, 'comments': 0, 'attachments': 0, 'mapping': {
                             'states': [], 'members': [], 'labels': [], 'custom_fields': [], 'task_types': []}}
                space_report['lists'].append(entry)
                for task in tasks(lid):
                    tid = str(task['id'])
                    entry['task_ids'].append(tid)
                    if tid in seen:
                        previous = seen[tid]
                        if previous['project'] != pid:
                            self.issue('task_multiple_spaces', task_id=tid, space_id=sid)
                        previous['lists'].append(row)
                        previous['entries'].append(entry)
                        for key, count in previous['counts'].items():
                            entry[key] += count
                        continue
                    comments = self.clickup.comments(tid)
                    assets = attachments(task, comments)
                    closed = task.get('status', {}).get('type') in ('done', 'closed')
                    counts = {'tasks': 1, 'open': int(not closed), 'closed': int(closed),
                              'subtasks': int(bool(task.get('parent'))), 'comments': len(comments), 'attachments': len(assets)}
                    for key, count in counts.items():
                        entry[key] += count
                        self.report['totals'][key] += count
                    record = {'task': task, 'comments': comments, 'assets': assets, 'counts': counts, 'lists': [row], 'entries': [entry],
                                    'project': pid, 'space_id': sid, 'list_id': lid, 'list': row, 'entry': entry}
                    records.append(record)
                    seen[tid] = record
        return records

    def plan(self, records):
        resources = {}
        for record in records:
            pid, task = record['project'], record['task']
            if pid not in resources:
                resources[pid] = {kind: list(self.plane.rows(f'/projects/{pid}/{kind}/'))
                    if self.plane and pid else [] for kind in ('states', 'labels', 'members', 'modules', 'project-memberships')}
                resources[pid]['label_index'] = label_index(resources[pid]['labels'])
            resource = resources[pid]
            mapping = record['entry']['mapping']
            tid = str(task['id'])
            for source_list, list_entry in zip(record['lists'], record['entries']):
                modules = [m for m in resource['modules'] if
                    (m.get('external_source') == 'clickup' and str(m.get('external_id')) == str(source_list['id']))
                    or m['name'].casefold() == source_list['name'].casefold()]
                if len(modules) > 1:
                    self.issue('module_mapping_ambiguous', list_id=str(source_list['id']))
                list_entry['module_id'] = str(modules[0]['id']) if len(modules) == 1 else None
            status = task.get('status') or {}
            status_key = str(status.get('id') or source_id(status.get('status', '')))
            explicit = self.mapping.get('state_names', {}).get(status_key)
            states = state_matches(resource['states'], explicit or str(status.get('status', '')))
            record['state_id'] = str(states[0]['id']) if len(states) == 1 else None
            record['status_key'] = status_key
            record['state_group'] = {'open': 'unstarted', 'custom': 'started', 'done': 'completed', 'closed': 'completed'}.get(status.get('type'))
            if explicit and not record['state_id']:
                self.issue('state_mapping_invalid', task_id=tid, source_id=status_key)
            if not record['state_id'] and (not status.get('status') or not record['state_group']):
                self.issue('state_mapping_required', task_id=tid, source_id=status_key)
            mapping['states'].append({'source_id': status_key, 'target_id': record['state_id']})
            if not record['state_id'] and record['state_group'] and status.get('status'):
                self.issue('state_create_proposed', source_id=status_key, project_id=pid)
            record['assignees'] = []
            record['unassigned_names'] = []
            for assignee in task.get('assignees', []):
                matches = [m for m in self.workspace_members if m.get('email', '').casefold() == assignee.get('email', '').casefold() and m.get('email')]
                target = str(matches[0]['id']) if len(matches) == 1 else None
                # The native membership list filters active project/workspace
                # members but serializes only id/member/role (no is_active).
                in_project = target is not None and any(
                    str(m['member']['id'] if isinstance(m.get('member'), dict) else m.get('member')) == target
                    and m.get('is_active', True) is True and m.get('role', 0) >= 15
                    for m in resource['project-memberships'])
                mapping['members'].append({'source_id': str(assignee['id']), 'target_id': target, 'project_member': in_project})
                if in_project:
                    record['assignees'].append(target)
                else:
                    record['unassigned_names'].append(str(assignee.get('username') or assignee.get('name') or 'Nombre no disponible'))
                    self.issue('project_membership_missing' if target else 'member_mapping_required', task_id=tid, source_id=str(assignee['id']))
                    self.issue('clickup_assignee_left_unassigned', task_id=tid)
            if record['unassigned_names']:
                record['assignees'] = []
            # Labels identify source tags and selected custom-field options. Raw text
            # fields stay losslessly in the description instead of becoming huge labels.
            record['labels'] = {tag['name'] for tag in task.get('tags', [])}
            record['labels'].add('clickup-needs-review')
            record['label_aliases'] = {}
            record['audiovisual'] = audiovisual_fields(task, self.recording_members,
                self.workspace_members, resource['project-memberships'], self.issue) if not task.get('parent') else {}
            record['audiovisual_actions'] = {}
            if record['audiovisual'] and self.plane and pid and not self.report['apply']:
                existing = self.plane.item(pid, tid)
                current = (self.plane.http.get(self.plane.root + f'/projects/{pid}/work-items/{existing["id"]}/audiovisual/')
                    if existing else EMPTY_AUDIOVISUAL)
                _, record['audiovisual_actions'] = reconciliation(current, record['audiovisual'])
                self.audiovisual_preserved(record, record['audiovisual_actions'])
                self.audiovisual_report(record, record['audiovisual_actions'])
            for tag in task.get('tags', []):
                matches = label_matches(resource, tag['name'])
                mapping['labels'].append({'source_id': str(tag.get('id') or source_id(tag['name'])),
                    'target_id': str(matches[0]['id']) if len(matches) == 1 else None})
                if not matches:
                    self.issue('label_create_proposed', source_id=str(tag.get('id') or source_id(tag['name'])), project_id=pid)
            for field in task.get('custom_fields', []):
                if 'value' not in field:
                    continue
                field_mapping = {'source_id': str(field['id']), 'target_ids': []}
                mapping['custom_fields'].append(field_mapping)
                if not task.get('parent') and str(field['id']) in AUDIOVISUAL_FIELDS:
                    target = AUDIOVISUAL_FIELDS[str(field['id'])]
                    field_mapping['target_field'] = target
                    continue
                field_type = field.get('type')
                if field_type in ('drop_down', 'labels'):
                    values = field['value'] if isinstance(field['value'], list) else [field['value']]
                    for value in values:
                        option = field_option(field, value)
                        if option:
                            option_name = str(option.get('name', option.get('label', '')))
                            label = field_name(field) + ': ' + option_name
                            legacy = field['name'] + ': ' + option_name
                            record['labels'].add(label)
                            if legacy != label:
                                record['label_aliases'][label] = legacy
                            field_mapping['target_ids'].extend(str(l['id']) for l in label_matches(resource, label, legacy))
                        else:
                            self.issue('custom_field_option_unmapped', task_id=tid, source_id=str(field['id']))
                else:
                    self.issue('custom_field_preserved_in_description', task_id=tid, source_id=str(field['id']))
            type_key = str(task.get('custom_item_id', 0))
            record['piece_type'] = self.mapping.get('task_piece_types', {}).get(tid,
                self.mapping.get('piece_types', {}).get(type_key))
            if record['piece_type'] not in (None, 'none', 'vn', 'vo', 'video'):
                raise ImportFailure('invalid_piece_type_mapping')
            mapping['task_types'].append({'source_id': type_key, 'target_id': record['piece_type']})
            if not record['piece_type'] and not task.get('parent'):
                self.issue('piece_type_mapping_required', task_id=tid, source_id=type_key)
            record['resource'] = resource
            for extra_entry in record['entries'][1:]:
                for key, rows in mapping.items():
                    extra_entry['mapping'][key].extend(rows)
        for space in self.report['spaces']:
            for entry in space['lists']:
                for key, rows in entry['mapping'].items():
                    entry['mapping'][key] = list({json.dumps(r, sort_keys=True): r for r in rows}.values())
        return resources

    def upload(self, record, item_id, asset, remote):
        tid, aid = str(record['task']['id']), str(asset['id'])
        external_id = tid + ':attachment:' + aid
        if any(a.get('external_source') == 'clickup' and a.get('external_id') == external_id for a in remote):
            self.report['totals']['attachments_existing'] += 1
            return
        if asset.get('size') is not None and int(asset['size']) > self.attachment_limit:
            self.attachment_over_limit(record, item_id, asset, int(asset['size']))
            return
        path = f'/projects/{record["project"]}/work-items/{item_id}/attachments/'
        journal = self.checkpoint.data['uploads']
        state = journal.get(external_id, {})
        # Uploaded bytes may be confirmed again, but an uncertain transfer must not
        # be declared complete. Plane cannot reissue a pending presigned upload.
        if state and state.get('phase') != 'transferred':
            raise ImportFailure('pending_attachment_upload')
        if not state:
            import mimetypes
            name = str(asset.get('title') or asset.get('name') or aid)
            mime = asset.get('mimetype') or mimetypes.guess_type(name)[0] or 'application/octet-stream'
            if '\r' in mime or '\n' in mime:
                raise ImportFailure('invalid_attachment_mime')
            with tempfile.TemporaryFile() as raw:
                try:
                    size = self.files.download(asset.get('url') or asset.get('url_w_query') or '', raw, expected_mime=mime)
                except ImportFailure as error:
                    if error.code not in {'attachment_length_missing', 'attachment_length_invalid',
                            'attachment_length_mismatch', 'attachment_type_mismatch', 'attachment_too_large'}:
                        raise
                    self.issue('attachment_omitted', task_id=tid, attachment_id=aid, reason=error.code)
                    self.report['totals']['attachments_skipped'] += 1
                    return
                if not size:
                    raise ImportFailure('empty_attachment')
                if size > self.attachment_limit:
                    self.attachment_over_limit(record, item_id, asset, size)
                    return
                if asset.get('size') is not None and size != int(asset['size']):
                    self.issue('attachment_declared_size_mismatch', task_id=tid, attachment_id=aid,
                        declared_size=int(asset['size']), actual_size=size)
                journal[external_id] = {'phase': 'reserving', 'task_id': tid, 'attachment_id': aid}
                self.checkpoint.save()
                result = self.plane.http.request('POST', self.plane.root + path,
                    {'name': name, 'size': size, 'type': mime, **provenance(external_id)}, accept=(200, 201, 409))
                if 'upload_data' not in result:
                    # 409 can be an already uploaded asset after a lost response.
                    remote = list(self.plane.rows(path))
                    if any(a.get('external_id') == external_id and a.get('external_source') == 'clickup' for a in remote):
                        journal.pop(external_id, None)
                        self.checkpoint.save()
                        self.report['totals']['attachments_existing'] += 1
                        return
                    raise ImportFailure('pending_attachment_upload')
                state = journal[external_id] = {'phase': 'reserved', 'asset_id': str(result['asset_id']), 'task_id': tid, 'attachment_id': aid}
                self.checkpoint.save()
                self.files.upload(result['upload_data'], raw, size, mime)
                state['phase'] = 'transferred'
                self.checkpoint.save()
        self.plane.write('PATCH', path + state['asset_id'] + '/', {'is_uploaded': True})
        # Require the API to list the finalized asset before reporting success.
        visible = list(self.plane.rows(path))
        if not any(a.get('external_id') == external_id and a.get('external_source') == 'clickup' for a in visible):
            raise ImportFailure('attachment_not_visible')
        journal.pop(external_id, None)
        self.checkpoint.save()
        self.report['totals']['attachments_created'] += 1

    def attachment_over_limit(self, record, item_id, asset, size):
        tid, aid = str(record['task']['id']), str(asset['id'])
        self.issue('attachment_over_plane_limit', task_id=tid, attachment_id=aid,
            size=size, limit_bytes=self.attachment_limit)
        self.report['totals']['attachments_skipped'] += 1
        path = f'/projects/{record["project"]}/work-items/{item_id}/comments/'
        identity = tid + ':comment:attachment-over-plane-limit:' + aid
        if any(c.get('external_source') == 'clickup' and c.get('external_id') == identity for c in self.plane.rows(path)):
            self.report['totals']['comments_existing'] += 1
            return
        name = str(asset.get('title') or asset.get('name') or aid)
        body = ('<p>Adjunto omitido por el límite de Plane: ' + escaped(name) +
            f' · tamaño {size} bytes · límite {self.attachment_limit} bytes.</p>' +
            '<p>' + clickup_link(tid, 'Tarea original de ClickUp') + '</p>')
        self.plane.create_external(path, {'comment_html': body, **provenance(identity)})
        self.report['totals']['comments_created'] += 1

    def state_for(self, record):
        # Only exact source state names are created; existing state mappings are explicit.
        if record['state_id']:
            return record['state_id']
        resource = record['resource']
        matches = state_matches(resource['states'], record['task']['status']['status'])
        if len(matches) > 1:
            raise ImportFailure('state_mapping_ambiguous')
        if matches:
            return str(matches[0]['id'])
        value = self.plane.write('POST', f'/projects/{record["project"]}/states/',
            {'name': record['task']['status']['status'], 'group': record['state_group'], 'color': '#60646c'})
        resource['states'].append(value)
        return str(value['id'])

    def apply_record(self, record, item_ids):
        task, pid = record['task'], record['project']
        tid = str(task['id'])
        if not pid:
            raise ImportFailure('project_mapping_required')
        resource = record['resource']
        project_root = f'/projects/{pid}'
        state = self.state_for(record)
        labels = []
        for name in sorted(record['labels']):
            matches = label_matches(resource, name, record['label_aliases'].get(name))
            if not matches:
                try:
                    value = self.plane.write('POST', project_root + '/labels/', {'name': name.strip(), 'color': '#60646c'})
                except ImportFailure as error:
                    # CE can return 500 for a duplicate after trimming the name.
                    # Read once to prove the identity; never repeat the POST.
                    if error.status not in (400, 409, 500):
                        raise
                    resource['labels'] = list(self.plane.rows(project_root + '/labels/'))
                    resource['label_index'] = label_index(resource['labels'])
                    matches = label_matches(resource, name, record['label_aliases'].get(name))
                    if not matches:
                        raise
                else:
                    resource['labels'].append(value)
                    resource['label_index'].setdefault(value['name'].strip().casefold(), []).append(value)
                    matches = [value]
            if len(matches) != 1:
                raise ImportFailure('label_mapping_ambiguous')
            labels.append(str(matches[0]['id']))
        parent_id = None
        if task.get('parent'):
            parent_id = item_ids.get((pid, str(task['parent'])))
            if not parent_id:
                parent = self.plane.item(pid, str(task['parent']))
                parent_id = str(parent['id']) if parent else None
            if not parent_id:
                raise ImportFailure('parent_not_imported')
        existing = self.plane.item(pid, tid)
        if existing:
            item_id = str(existing['id'])
            self.report['totals']['tasks_existing'] += 1
            self.preserve_assignment_notes(record, item_id)
        else:
            payload = {'name': task['name'], 'description_html': description(task, record['unassigned_names']), 'state': state,
                'assignees': record['assignees'], 'labels': labels, **provenance(tid)}
            if parent_id:
                payload['parent'] = parent_id
            if task.get('date_created'):
                payload['created_at'] = stamp(task['date_created'])
            if task.get('due_date'):
                payload['target_date'] = stamp(task['due_date'])[:10]
            create_path = project_root + '/work-items/'
            if self.subtasks == 'steps':
                # Explicit empty steps suppress name-inferred defaults. Imported
                # subtasks append with their own stable source identities.
                payload['steps'] = []
                create_path += 'with-steps/'
            item_id = self.plane.create_external(create_path, payload)
            self.report['totals']['tasks_created'] += 1
            if not record['assignees']:
                # CE's create serializer applies a project default even for [].
                # Its PATCH serializer does honor an explicit empty assignment.
                self.plane.write('PATCH', project_root + '/work-items/' + item_id + '/', {'assignees': []})
        item_ids[(pid, tid)] = item_id
        root = project_root + '/work-items/' + item_id
        self.reconcile_audiovisual(record, root)
        # A list is a module, with an unambiguous external identity.
        for source_list in record['lists']:
            module_key = str(source_list['id'])
            modules = [m for m in resource['modules'] if m.get('external_source') == 'clickup' and str(m.get('external_id')) == module_key]
            if not modules:
                modules = [m for m in resource['modules'] if m['name'].casefold() == source_list['name'].casefold()]
            if len(modules) > 1:
                raise ImportFailure('module_mapping_ambiguous')
            if not modules:
                module_id = self.plane.create_external(project_root + '/modules/',
                    {'name': source_list['name'], **provenance(module_key)})
                modules = [{'id': module_id, 'name': source_list['name'], **provenance(module_key)}]
                resource['modules'].extend(modules)
            module_root = project_root + '/modules/' + str(modules[0]['id']) + '/module-issues/'
            members = list(self.plane.rows(module_root))
            if not any(str(m.get('issue_id') or m.get('issue') or m.get('id')) == item_id for m in members):
                self.plane.write('POST', module_root, {'issues': [item_id]})
        if record['piece_type'] not in (None, 'none') and not task.get('parent'):
            self.plane.write('POST', root + '/steps/apply-template/', {'piece_type': record['piece_type']})
            if record['piece_type'] in ('vn', 'vo'):
                preview = self.plane.write('POST', root + '/offer/import-description/', {'apply': False, 'offer_type': record['piece_type']})
                if preview.get('data'):
                    self.plane.write('POST', root + '/offer/import-description/', {'apply': True,
                        'expected_revision': preview['revision'], 'expected_description_hash': preview['description_hash'],
                        'offer_type': record['piece_type']})
        self.reconcile_resources(record, item_id)
        self.report['totals']['tasks_completed'] += 1

    def reconcile_audiovisual(self, record, root):
        desired = record.get('audiovisual') or {}
        if not desired:
            return
        current = self.plane.http.get(self.plane.root + root + '/audiovisual/')
        changes, actions = reconciliation(current, desired)
        self.audiovisual_preserved(record, actions)
        if changes:
            self.plane.write('PATCH', root + '/audiovisual/', changes)
        self.audiovisual_report(record, actions)

    def audiovisual_report(self, record, actions):
        rows = self.report.setdefault('audiovisual', [])
        identity = {'task_id': str(record['task']['id']), 'project_id': record.get('project')}
        row = next((row for row in rows if all(row[key] == value for key, value in identity.items())), None)
        if row is None:
            row = dict(identity)
            rows.append(row)
        row['fields'] = actions

    def audiovisual_preserved(self, record, actions):
        for field, action in actions.items():
            if action == 'preserve':
                self.issue('audiovisual_existing_value_preserved', task_id=str(record['task']['id']),
                    source_id=next(key for key, target in AUDIOVISUAL_FIELDS.items() if target == field))

    def reconcile_resources(self, record, item_id):
        tid = str(record['task']['id'])
        root = f'/projects/{record["project"]}/work-items/{item_id}'
        remote_comments = list(self.plane.rows(root + '/comments/'))
        for comment in sorted(record['comments'], key=lambda c: (int(c['date']), str(c['id']))):
            external_id = tid + ':comment:' + str(comment['id'])
            if any(c.get('external_source') == 'clickup' and c.get('external_id') == external_id for c in remote_comments):
                self.report['totals']['comments_existing'] += 1
                continue
            if RENDERED in comment:
                body = comment[RENDERED]
            else:
                author = comment.get('user') or {}
                header = escaped(author.get('username') or author.get('email') or author.get('id', '')) + ' · ' + escaped(readable_stamp(comment['date']))
                text = comment.get('comment_text') or ''.join(str(p.get('text', '')) for p in comment.get('comment', []) if isinstance(p, dict))
                if comment.get('parent_comment_id'):
                    header += ' · ' + clickup_link(tid, 'respuesta en ClickUp', comment['parent_comment_id'])
                body = '<p><em>' + header + '</em></p><p>' + escaped(text) + '</p>'
            self.plane.create_external(root + '/comments/', {'comment_html': body,
                'created_at': stamp(comment['date']), **provenance(external_id)})
            self.report['totals']['comments_created'] += 1
        remote_assets = list(self.plane.rows(root + '/attachments/'))
        for asset in record['assets']:
            self.upload(record, item_id, asset, remote_assets)

    def preserve_assignment_notes(self, record, item_id):
        notes = assignment_notes(record['unassigned_names'])
        if not notes:
            return
        path = f'/projects/{record["project"]}/work-items/{item_id}/'
        current = self.plane.http.get(self.plane.root + path)
        body = current.get('description_html') or ''
        missing = [note for note in notes if escaped(note) not in body]
        if missing:
            self.plane.write('PATCH', path, {'description_html': body + ''.join(
                '<p>' + escaped(note) + '</p>' for note in missing)})

    def apply_step(self, record, item_ids, parents):
        from uuid import NAMESPACE_URL, uuid5
        task, pid = record['task'], record['project']
        parent = str(task['parent'])
        while parents.get(parent):
            parent = parents[parent]
        item_id = item_ids.get((pid, parent))
        if not item_id:
            existing = self.plane.item(pid, parent)
            item_id = str(existing['id']) if existing else None
        if not item_id:
            raise ImportFailure('parent_not_imported')
        path = f'/projects/{pid}/work-items/{item_id}/steps/'
        step_id = str(uuid5(NAMESPACE_URL, f'clickup:{item_id}:{task["id"]}'))
        if any(str(s['id']) == step_id for s in self.plane.rows(path)):
            self.report['totals']['steps_existing'] += 1
        else:
            result = self.plane.http.request('POST', self.plane.root + path, {'title': task['name'],
                'assignee_id': record['assignees'][0] if len(record['assignees']) == 1 else None,
                **provenance(task['id'])}, accept=(200, 201, 409))
            if result.get('code') == 'step_deleted':
                self.report['totals']['steps_deleted_skipped'] += 1
                self.report['totals']['tasks_completed'] += 1
                self.issue('step_deleted', task_id=str(task['id']))
                return
            if result.get('code') == 'step_identity_conflict' or not result.get('id'):
                raise ImportFailure('step_identity_conflict', 409)
            self.report['totals']['steps_created'] += 1
            # Only a new Paso mirrors a closed subtask; existing ones keep Plane's edits.
            if (task.get('status') or {}).get('type') in ('done', 'closed'):
                self.plane.write('PATCH', path + str(result['id']) + '/', {'state': 'done'})
                self.report['totals']['steps_closed_in_source'] += 1
        self.preserve_assignment_notes(record, item_id)
        # Preserve the subtask's full source description and metadata as a comment
        # on its piece. Resource identities retain the original subtask ID.
        details = {'id': 'details', 'date': task.get('date_created') or '0', RENDERED: step_details(task)}
        self.reconcile_resources({**record, 'comments': [details, *record['comments']]}, item_id)
        self.report['totals']['tasks_completed'] += 1

    def run(self, groups, *, records=None):
        records = self.inventory(groups) if records is None else records
        self.plan(records)
        record_keys = {(r['project'], str(r['task']['id'])) for r in records}
        for record in records:
            parent = record['task'].get('parent')
            if parent and (record['project'], str(parent)) not in record_keys:
                found = self.plane.item(record['project'], str(parent)) if self.plane and record['project'] else None
                if not found:
                    self.issue('parent_not_imported', task_id=str(record['task']['id']), parent_id=str(parent))
        remaining = {str(r['task']['id']): str(r['task'].get('parent') or '') for r in records}
        while remaining:
            roots = [key for key, parent in remaining.items() if parent not in remaining]
            if not roots:
                self.issue('parent_cycle')
                break
            for key in roots:
                del remaining[key]
        if not self.report['apply']:
            self.report['complete'] = True
            return self.report
        # Validate all mappings before the first write. A missing piece type is a
        # visible anomaly; it must be resolved before importing campaign metadata.
        blocking = {'project_mapping_required', 'state_mapping_required', 'state_mapping_invalid',
                    'project_modules_disabled',
                    'audiovisual_field_duplicate', 'audiovisual_field_type_invalid', 'audiovisual_option_invalid',
                    'audiovisual_option_unmapped', 'audiovisual_platform_unmapped', 'audiovisual_link_invalid',
                    'piece_type_mapping_required', 'custom_field_option_unmapped', 'parent_not_imported',
                    'module_mapping_ambiguous', 'task_multiple_spaces', 'parent_cycle'}
        child_ids = {str(r['task']['id']) for r in records if r['task'].get('parent')}
        if any(i['code'] in blocking and not (self.subtasks == 'steps' and i.get('task_id') in child_ids
                and i['code'] in {'state_mapping_required', 'state_mapping_invalid'}) for i in self.report['issues']):
            raise ImportFailure('mapping_incomplete')
        pending, item_ids, completed = list(records), {}, 0
        # Topological order also handles nested subtasks and same-list pagination.
        while pending and completed < self.batch_size:
            available = {str(r['task']['id']) for r in pending}
            ready = [r for r in pending if not r['task'].get('parent') or str(r['task']['parent']) not in available]
            if not ready:
                raise ImportFailure('parent_cycle')
            for record in ready:
                if completed >= self.batch_size:
                    break
                is_step = self.subtasks == 'steps' and bool(record['task'].get('parent'))
                existing = True if is_step else self.plane.item(record['project'], str(record['task']['id']))
                # Reconcile child resources even when the work item already exists.
                if is_step:
                    self.apply_step(record, item_ids, {str(r['task']['id']): str(r['task'].get('parent') or '') for r in records})
                else:
                    self.apply_record(record, item_ids)
                pending.remove(record)
                # Already imported tasks do not consume the next batch: completeness
                # is determined remotely, never by a local "done" bit.
                if not existing:
                    completed += 1
        self.report['complete'] = not pending
        self.report['remaining_task_ids'] = [str(r['task']['id']) for r in pending]
        return self.report
