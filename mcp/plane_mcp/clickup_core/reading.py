"""Read-only archive queries with current personal Plane authorization."""
from datetime import datetime, timezone

from plane_mcp.plane import PlaneError
from .single import client_place, task_id
from .transport import ImportFailure
from .privacy import sanitize, attachment


def iso_millis(value):
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if parsed.tzinfo is None:
            if len(value) != 10:
                raise ValueError()
            parsed = parsed.replace(tzinfo=timezone.utc)
        return int(parsed.timestamp() * 1000)
    except (ValueError, OverflowError):
        raise ImportFailure('invalid_iso_date') from None


def date_filters(**values):
    query = {}
    for prefix, native in (('due', 'due_date'), ('created', 'date_created'), ('updated', 'date_updated')):
        lower, upper = values.get(prefix + '_from'), values.get(prefix + '_to')
        start, end = iso_millis(lower) if lower else None, iso_millis(upper) if upper else None
        if start is not None and end is not None and start > end:
            raise ImportFailure('invalid_date_range')
        if start is not None:
            query[native + '_gt'] = start
        if end is not None:
            query[native + '_lt'] = end
    return query


class Reader:
    def __init__(self, source, plane, user_id, *, projects_of):
        """``projects_of(place, visible projects)``: the projects of the clients of a ClickUp space or folder that this
        person may read, or none if they may not (``oiksys_listings.clickup_projects``)."""
        self.source, self.plane, self.projects_of = source, plane, projects_of
        # Read through OAuth every invocation, including when ClickUp hits cache.
        members = list(plane.rows('/members/resolve/'))
        own = [m for m in members if str(m.get('id')) == user_id]
        if len(own) != 1:
            raise ImportFailure('clickup_access_denied')
        self.visible = [str(p['id']) for p in plane.rows('/projects/')]
        self.resolved = {}

    def project(self, space, folder=None):
        """The Plane project of the client this belongs to; None if it can be of several and the person may read them
        all; False if they may not read it."""
        key = (str(space['id']), str((folder or {}).get('id', '')))
        if key not in self.resolved:
            readable = [pid for pid in self.candidates(space, folder) if self.readable(pid)]
            self.resolved[key] = False if not readable else readable[0] if len(readable) == 1 else None
        return self.resolved[key]

    def candidates(self, space, folder):
        try:
            place = client_place(space, folder)
        except ImportFailure:
            return []  # The audiovisual space is of no client: each of its folders is.
        return self.projects_of(place, self.visible)

    def readable(self, pid):
        try:
            self.plane.http.get(self.plane.root + f'/projects/{pid}/')
        except PlaneError as exc:
            if exc.status_code not in (403, 404):
                raise
            return False
        return True

    def hierarchy(self, team_id):
        nodes, lists = [], {}
        for group in self.source.hierarchy(team_id):
            space, children = group['space'], []
            sid = str(space['id'])
            pid = self.project(space)
            for row in group['lists']:
                if pid is not False:
                    lid = str(row['id'])
                    lists[lid] = {'space_id': sid, 'folder_id': None, 'project_id': pid}
                    children.append({'kind': 'list', 'id': lid, 'name': row['name'], **lists[lid]})
            for entry in group['folders']:
                folder = entry['folder']
                fpid = self.project(space, folder)
                if fpid is False:
                    continue
                fid = str(folder['id'])
                children.append({'kind': 'folder', 'id': fid, 'name': folder['name'], 'space_id': sid, 'project_id': fpid})
                for row in entry['lists']:
                    lid = str(row['id'])
                    lists[lid] = {'space_id': sid, 'folder_id': fid, 'project_id': fpid}
                    children.append({'kind': 'list', 'id': lid, 'name': row['name'], **lists[lid]})
            if children or pid is not False:
                nodes.append({'kind': 'space', 'id': sid, 'name': space['name'], 'project_id': pid if pid is not False else None})
                nodes.extend(children)
        return nodes, lists

    def authorize(self, task):
        sid, lid = task_id(str(task['space']['id'])), task_id(str(task['list']['id']))
        space = self.source.http.get(f'/space/{sid}')
        source_list = self.source.http.get(f'/list/{lid}')
        pid = self.project(space, source_list.get('folder') or task.get('folder'))
        if pid is False:
            raise ImportFailure('clickup_access_denied')
        return pid

    def task_output(self, task, pid, *, detail=False):
        tid = task_id(str(task['id']))
        fields = {'id', 'name', 'status', 'assignees', 'due_date', 'date_created', 'date_updated', 'parent', 'priority'}
        if detail:
            fields |= {'description', 'text_content', 'markdown_description', 'custom_fields', 'attachments',
                       'tags', 'time_estimate', 'time_spent', 'start_date', 'list', 'folder', 'space'}
        output = {key: val for key, val in task.items() if key in fields}
        if 'attachments' in output:
            output['attachments'] = [attachment(row) for row in output['attachments']]
        for key in ('due_date', 'date_created', 'date_updated', 'start_date'):
            if output.get(key):
                try:
                    output[key] = datetime.fromtimestamp(int(output[key]) / 1000, timezone.utc).isoformat().replace('+00:00', 'Z')
                except (ValueError, TypeError, OverflowError, OSError):
                    output.pop(key, None)
        output['url'] = f'https://app.clickup.com/t/{tid}'
        output['plane_piece'] = None
        if pid:
            item = self.plane.item(pid, tid)
            if item:
                # The external lookup is scoped to the currently readable project.
                output['plane_piece'] = {'id': str(item['id']), 'project_id': pid,
                    'external_source': 'clickup', 'external_id': tid}
        return output

    def assignees(self, team_id, values):
        if all(value.isdigit() for value in values):
            return values
        teams = self.source.http.get('/team')['teams']
        team = next((t for t in teams if str(t['id']) == team_id), None)
        if team is None:
            raise ImportFailure('clickup_team_not_found')
        result = []
        for hint in values:
            if hint.isdigit():
                result.append(hint)
                continue
            matches = {str(row['user']['id']) for row in team.get('members', [])
                       if (row['user'].get('username') or '').strip().casefold() == hint.strip().casefold()}
            if len(matches) != 1:
                raise ImportFailure('clickup_assignee_ambiguous_or_missing')
            result.append(matches.pop())
        return result

    def clean(self, value, detail):
        return sanitize(value, secret=getattr(self.source.http, 'token', ''), detail=detail)
