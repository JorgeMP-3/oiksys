"""A bounded task selection using the same planner, writer and resource identities."""
from __future__ import annotations

import re
from uuid import NAMESPACE_URL, uuid5
from urllib.parse import urlsplit

from .importer import Importer
from .planner import canonical
from .source import attachments
from .transport import ImportFailure


def task_id(value):
    value = value.strip()
    if value.startswith('https://'):
        url = urlsplit(value)
        if url.hostname != 'app.clickup.com' or url.port not in (None, 443) or url.username or url.password or url.query or url.fragment:
            raise ImportFailure('invalid_clickup_task')
        match = re.fullmatch(r'/t/(?:[0-9]+/)?([a-zA-Z0-9_-]{1,128})/?', url.path)
        if not match:
            raise ImportFailure('invalid_clickup_task')
        value = match[1]
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', value):
        raise ImportFailure('invalid_clickup_task')
    return value


class Selection:
    def __init__(self, clickup, tasks):
        self.tasks_by_id = tasks
        self.comments_by_id = {str(t['id']): clickup.comments(str(t['id'])) for t in tasks}

    def tasks(self, list_id):
        return iter(self.tasks_by_id)

    def comments(self, task_id):
        return self.comments_by_id[task_id]


def client_name(space, folder=None):
    """The client a ClickUp place belongs to: its space or, inside the audiovisual one, its folder."""
    if canonical(space['name']) not in ('producción audiovisual', 'produccion audiovisual'):
        return space['name']
    if not folder or not folder.get('id') or folder.get('hidden'):
        raise ImportFailure('client_folder_required')
    return folder['name']


def client_names(clickup, tasks, lists, spaces):
    """The clients a selection takes from. A subtask can live in another list than its parent, so each task counts.
    ``lists`` and ``spaces`` hold what has already been read, by ID."""
    names = set()
    for task in tasks:
        lid, sid = task_id(str(task['list']['id'])), task_id(str(task['space']['id']))
        if lid not in lists:
            lists[lid] = clickup.http.get(f'/list/{lid}')
        if sid not in spaces:
            spaces[sid] = clickup.http.get(f'/space/{sid}')
        names.add(client_name(spaces[sid], lists[lid].get('folder') or task.get('folder')))
    return sorted(names)


def projects_named(projects, name):
    return [p for p in projects if canonical(p['name']) == canonical(name)
            or canonical(p.get('identifier', '')) == canonical(name)]


def resolve_project(plane, space, folder=None, *, project_id=None, projects=None):
    """Shared client→project mapping; visibility is always checked as the caller."""
    source_name = client_name(space, folder)
    projects = list(plane.rows('/projects/')) if projects is None else projects
    candidates = [p for p in projects if str(p['id']) == project_id] if project_id else projects_named(
        projects, source_name)
    if len(candidates) != 1:
        raise ImportFailure('project_mapping_required')
    project = candidates[0]
    plane.http.get(plane.root + f'/projects/{project["id"]}/')
    return project, source_name


def prepare(clickup, plane, requested, *, project_id=None, subtasks='steps', checkpoint=None, files=None,
            recording_members=None, authorize_source=None):
    """Resolve the root campaign and descendants; never inventory an entire client.

    ClickUp is read with one credential for the whole company. Whoever imports for a person passes
    ``authorize_source(client names, visible projects)``, which raises if the person may not read those clients;
    it runs before the comments are read. The service that synchronizes acts for nobody and has none.
    """
    requested = task_id(requested)
    task = clickup.http.get(f'/task/{requested}', include_subtasks='true', include_markdown_description='true')
    ancestors = set()
    while task.get('parent'):
        identity = task_id(str(task['id']))
        if identity in ancestors or len(ancestors) >= 50:
            raise ImportFailure('parent_cycle')
        ancestors.add(identity)
        parent = task_id(str(task['parent']))
        task = clickup.http.get(f'/task/{parent}', include_subtasks='true', include_markdown_description='true')
    tasks, pending, seen = [], [task], set()
    while pending:
        current = pending.pop(0)
        identity = task_id(str(current['id']))
        if identity in seen:
            raise ImportFailure('subtask_cycle')
        seen.add(identity)
        tasks.append(current)
        if len(tasks) + len(pending) + len(current.get('subtasks') or []) > 100:
            raise ImportFailure('task_selection_too_large')
        for child in current.get('subtasks') or []:
            child_id = task_id(str(child['id']))
            detail = clickup.http.get(f'/task/{child_id}', include_subtasks='true', include_markdown_description='true')
            if str(detail.get('parent')) != identity:
                raise ImportFailure('subtask_parent_mismatch')
            pending.append(detail)
    list_id, space_id = task_id(str(task['list']['id'])), task_id(str(task['space']['id']))
    source_list, space = clickup.http.get(f'/list/{list_id}'), clickup.http.get(f'/space/{space_id}')
    projects = list(plane.rows('/projects/'))
    project, source_name = resolve_project(plane, space,
        source_list.get('folder') or task.get('folder'), project_id=project_id, projects=projects)
    if authorize_source:
        authorize_source(client_names(clickup, tasks, {list_id: source_list}, {space_id: space}), projects)
    selected = Selection(clickup, tasks)
    runner = Importer(selected, plane, checkpoint=checkpoint, files=files, batch_size=100,
        target_project=str(project['id']), subtasks=subtasks,
        mapping={'task_piece_types': {str(t['id']): 'none' for t in tasks},
                 'audiovisual': {'recording_members': recording_members or {}}})
    groups = [{'space': {**space, 'name': source_name}, 'lists': [source_list]}]
    records = runner.inventory(groups)
    runner.plan(records)
    existing = {str(t['id']): plane.item(str(project['id']), str(t['id'])) for t in tasks
                if subtasks == 'child_items' or not t.get('parent')}
    # Snapshot all imported-resource identities too; an interrupted apply can be
    # resumed with a fresh preview, while a stale preview never silently expands.
    destination = {}
    for identity, item in existing.items():
        if item:
            root = f'/projects/{project["id"]}/work-items/{item["id"]}/'
            destination[identity] = {kind: list(plane.rows(root + kind + '/'))
                                    for kind in ('comments', 'attachments', 'steps')}
    missing = {'pieces': sum(value is None for value in existing.values()),
        'steps': 0, 'comments': 0, 'attachments': 0}
    for source_task in tasks:
        tid = str(source_task['id'])
        owner = str(task['id']) if subtasks == 'steps' else tid
        remote = destination.get(owner, {})
        if subtasks == 'steps' and source_task.get('parent'):
            parent_item = existing.get(owner)
            step_id = str(uuid5(NAMESPACE_URL, f'clickup:{parent_item["id"]}:{tid}')) if parent_item else None
            missing['steps'] += int(not any(str(s['id']) == step_id for s in remote.get('steps', [])))
        comments = selected.comments(tid)
        desired_comments = [tid + ':comment:' + str(c['id']) for c in comments]
        if subtasks == 'steps' and source_task.get('parent'):
            desired_comments.append(tid + ':comment:details')
        for identity in desired_comments:
            missing['comments'] += int(not any(c.get('external_source') == 'clickup'
                and c.get('external_id') == identity for c in remote.get('comments', [])))
        for asset in attachments(source_task, comments):
            identity = tid + ':attachment:' + str(asset['id'])
            missing['attachments'] += int(not any(a.get('external_source') == 'clickup'
                and a.get('external_id') == identity for a in remote.get('attachments', [])))
    preview = {'requested_task_id': requested, 'root_task_id': str(task['id']),
        'project_id': str(project['id']), 'project_name': project['name'], 'subtasks': subtasks,
        'already_exists': bool(existing.get(str(task['id']))),
        'work_item_id': str(existing[str(task['id'])]['id']) if existing.get(str(task['id'])) else None,
        'would_reconcile': {'pieces': len(existing), 'steps': len(tasks) - 1 if subtasks == 'steps' else 0,
            'audiovisual_fields': sum(len(record.get('audiovisual') or {}) for record in records),
            'comments': sum(len(selected.comments(str(t['id']))) for t in tasks),
            'subtask_detail_comments': len(tasks) - 1 if subtasks == 'steps' else 0,
            'attachments': sum(len(attachments(t, selected.comments(str(t['id'])))) for t in tasks)},
        'would_create': missing,
        'audiovisual': runner.report.get('audiovisual', []),
        'task_ids': [str(t['id']) for t in tasks], 'issues': runner.report['issues'],
        'note': 'Existing pieces and resources are preserved; missing resources are completed. '
                'Piece type stays undecided; source fields remain in the description for review. '
                'Confirmed audiovisual fields fill empty target fields only; existing values are preserved.'}
    snapshot = {'tasks': tasks, 'comments': selected.comments_by_id, 'project': project,
        'records': records, 'existing': existing, 'destination': destination}
    return runner, groups, records, preview, snapshot
