"""ClickUp discovery, including closed/archived tasks and comment history."""
from __future__ import annotations

from .transport import ImportFailure


def unique(rows):
    result = {}
    for row in rows:
        result[str(row['id'])] = row
    return list(result.values())


class ClickUp:
    def __init__(self, http):
        if not http.source:
            raise ImportFailure('clickup_read_only')
        self.http = http

    def hierarchy(self, team_id):
        """Hierarchy endpoints are unpaginated; retain empty folders and lists."""
        spaces = unique([s for archived in ('false', 'true')
            for s in self.http.get(f'/team/{team_id}/space', archived=archived)['spaces']])
        groups = []
        for space in spaces:
            sid = str(space['id'])
            folders = unique([f for archived in ('false', 'true')
                for f in self.http.get(f'/space/{sid}/folder', archived=archived)['folders']])
            loose = unique([row for archived in ('false', 'true')
                for row in self.http.get(f'/space/{sid}/list', archived=archived)['lists']])
            full = []
            for folder in folders:
                lists = unique([row for archived in ('false', 'true')
                    for row in self.http.get(f'/folder/{folder["id"]}/list', archived=archived)['lists']])
                full.append({'folder': folder, 'lists': lists})
            groups.append({'space': space, 'folders': full, 'lists': loose})
        return groups

    def discover(self, team_id, *, space_ids=(), space_name=None, list_ids=(), folder_ids=()):
        spaces = []
        for archived in ('false', 'true'):
            spaces.extend(self.http.get(f'/team/{team_id}/space', archived=archived)['spaces'])
        spaces = unique(spaces)
        selected = [s for s in spaces if (not space_name or s['name'].casefold() == space_name.casefold())
                    and (not space_ids or str(s['id']) in space_ids)]
        if not selected and not folder_ids:
            raise ImportFailure('space_not_found')
        full_space_ids = {str(s['id']) for s in selected} if (space_ids or space_name or not folder_ids) else set()
        if set(space_ids) - {str(s['id']) for s in selected}:
            raise ImportFailure('space_not_found')
        result = []
        found_folders = set()
        for space in spaces:
            full = str(space['id']) in full_space_ids
            if not full and not folder_ids:
                continue
            lists = []
            folders = []
            for archived in ('false', 'true'):
                if full:
                    lists.extend(self.http.get(f'/space/{space["id"]}/list', archived=archived)['lists'])
                folders.extend(self.http.get(f'/space/{space["id"]}/folder', archived=archived)['folders'])
            for folder in unique(folders):
                fid = str(folder['id'])
                if fid in folder_ids:
                    found_folders.add(fid)
                if not full and fid not in folder_ids:
                    continue
                for archived in ('false', 'true'):
                    lists.extend(dict(row, source_folder_id=fid, source_folder_name=folder.get('name', ''))
                                 for row in self.http.get(f'/folder/{fid}/list', archived=archived)['lists'])
            lists = unique(lists)
            if list_ids:
                lists = [row for row in lists if str(row['id']) in list_ids]
            if lists or (full and not list_ids):
                result.append({'space': space, 'lists': lists})
        if set(folder_ids) - found_folders:
            raise ImportFailure('folder_not_found')
        found = {str(row['id']) for group in result for row in group['lists']}
        if set(list_ids) - found:
            raise ImportFailure('list_not_found')
        return result

    def tasks(self, list_id, *, detail=True):
        seen = set()
        for archived in ('false', 'true'):
            page, previous = 0, None
            while True:
                response = self.http.get(f'/list/{list_id}/task', archived=archived,
                    page=page, include_closed='true', subtasks='true', include_timl='true',
                    include_markdown_description='true', order_by='id')
                rows = response['tasks']
                signature = tuple(str(row['id']) for row in rows)
                if rows and signature == previous:
                    raise ImportFailure('task_pagination_stalled')
                previous = signature
                for task in rows:
                    key = str(task['id'])
                    if key not in seen:
                        seen.add(key)
                        # The detail response is authoritative for attachments.
                        yield self.detail(key) if detail else task
                if response.get('last_page') is True or not rows:
                    break
                page += 1

    def detail(self, task_id):
        return self.http.get(f'/task/{task_id}', include_markdown_description='true')

    def comments(self, task_id):
        query, seen, previous = {}, set(), None
        result = []
        while True:
            rows = self.http.get(f'/task/{task_id}/comment', **query)['comments']
            if not rows:
                break
            cursor = (str(rows[-1]['date']), str(rows[-1]['id']))
            if cursor == previous:
                raise ImportFailure('comment_pagination_stalled')
            previous = cursor
            for comment in rows:
                if str(comment['id']) in seen:
                    continue
                seen.add(str(comment['id']))
                result.append(comment)
                if int(comment.get('reply_count') or 0):
                    replies = self.http.get(f'/comment/{comment["id"]}/reply')['comments']
                    if len(replies) != int(comment['reply_count']):
                        raise ImportFailure('comment_reply_count_mismatch')
                    for reply in replies:
                        reply = dict(reply, parent_comment_id=str(comment['id']))
                        if str(reply['id']) not in seen:
                            result.append(reply)
                            seen.add(str(reply['id']))
            query = {'start': cursor[0], 'start_id': cursor[1]}
        return result


def attachments(task, comments):
    rows = list(task.get('attachments') or [])
    for comment in comments:
        rows.extend(comment.get('attachments') or [])
        for part in comment.get('comment') or []:
            if isinstance(part, dict) and part.get('attachment'):
                rows.append(part['attachment'])
    for row in rows:
        if not row.get('id'):
            raise ImportFailure('attachment_missing_id')
    return unique(rows)
