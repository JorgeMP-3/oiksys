"""Confirmed unlinking shares pagination and preserves partial-write reconciliation."""
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import actions, confirm
from plane_mcp.tools._common import page, params, uuid


async def remove_items(bridge, *, tool, path, ids, confirm_token):
    call = bridge.check('work', 'delete')
    wanted = list(dict.fromkeys(ids))
    memberships, seen, cursor = [], set(), None
    while True:
        native = await bridge.api(path, params(50, cursor), area='work')
        if isinstance(native, dict) and native.get('next_page_results') and not native.get('next_cursor'):
            raise ToolError('Membership pagination incomplete; unlink was not attempted')
        chunk = page(native, True)
        memberships.extend(chunk['results'])
        cursor = chunk['next_cursor']
        if not cursor:
            break
        if cursor in seen:
            raise ToolError('Membership pagination incomplete; unlink was not attempted')
        seen.add(cursor)
    selected = {}
    for member in memberships:
        issue = member.get('issue')
        issue_id = issue.get('id') if isinstance(issue, dict) else issue
        if issue_id in wanted:
            selected[issue_id] = member
    removed = [ident for ident in wanted if ident in selected]
    missing = [ident for ident in wanted if ident not in selected]

    async def apply():
        action_id = actions.begin(call, tool=tool, area='work',
            summary=actions.summary(tool, path) + ': ' + ', '.join(wanted))
        result = []
        # Several native writes can partially apply; keep all failures pending.
        for ident in removed:
            result.append(await bridge.api(path + uuid(ident) + '/', area='work', access='delete', method='DELETE'))
        actions.finish(action_id)
        return {'result': result, 'action_id': action_id, 'undoable': False,
                'removed_ids': removed, 'not_member_ids': missing}

    return await bridge.structural(tool, {'path': path, 'work_item_ids': ids}, confirm_token,
        area='work', access='delete', state=confirm.state_of(selected), apply=apply,
        preview={'operation': tool, 'target': {'path': path, 'removed_ids': removed, 'not_member_ids': missing},
                 'note': 'Pieces survive. IDs in not_member_ids are successful no-ops.', 'undoable': False})
