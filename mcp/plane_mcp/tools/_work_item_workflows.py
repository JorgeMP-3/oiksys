"""Bounded copy workflows using the person's native Plane bridge.

State/label mapping adapted from ItsJennyFiggy/plane-mcp, tools.go moveWorkItem
@ c7c5bb4979 (MIT), Copyright (c) 2026 ItsJennyFiggy.

See ../../THIRD_PARTY_NOTICES.md for the MIT terms.
"""
import httpx
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import actions
from plane_mcp._api_budget import reserve_requests
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import project, item, uuid, compact, params, clean_fields
from plane_mcp.tools._names import NameResolver

CREATE_FIELDS = 'name description_html priority state assignees labels start_date target_date parent estimate_point sort_order'.split()


async def write_plan(bridge, slug, target_project_id, plans, tool, summary, warnings=None, after_create=None,
                     request_count=None, after_plan=None):
    call = bridge.check('work', 'write')
    with reserve_requests(call, request_count or len(plans)):
        return await execute_plan(bridge, slug, target_project_id, plans, tool, summary,
                                  warnings, after_create, after_plan)


async def execute_plan(bridge, slug, target_project_id, plans, tool, summary, warnings, after_create, after_plan):
    """Record one bounded workflow; retain known IDs if a later native call fails."""
    call = bridge.check('work', 'write')
    action_id = actions.begin(call, tool=tool, area='work', summary=summary)
    created_ids, mapping, attachment_ids, step_ids = [], {}, [], []
    first = None
    try:
        for plan in plans:
            payload = dict(plan['payload'])
            if plan.get('parent_key') is not None:
                payload['parent'] = mapping[plan['parent_key']]
            endpoint = 'work-items/with-steps/' if 'steps' in payload else 'work-items/'
            result = await bridge.api(project(slug, target_project_id) + endpoint,
                area='work', access='write', method='POST', json=payload)
            new_id = uuid(result['id'])
            mapping[plan['key']] = new_id
            created_ids.append(new_id)
            step_ids.extend(uuid(row['id']) for row in result.get('steps', []) if row.get('id'))
            if first is None:
                first = result
            actions.finish(action_id, status='pending', entity_id=created_ids[0])
            if after_create is not None:
                await after_create(plan, new_id, attachment_ids)
        if after_plan is not None:
            await after_plan(mapping)
    except (ToolError, httpx.HTTPError, TimeoutError) as exc:
        known_failure = isinstance(exc, PlaneError) and exc.status_code < 500
        actions.finish(action_id, status='failed' if known_failure and not created_ids else 'pending', error=exc)
        detail = str(exc) if isinstance(exc, ToolError) else 'Native request outcome is uncertain'
        raise ToolError(f'{detail}. Workflow did not finish; inspect action {action_id} before repeating. '
                        f'Created work items: {created_ids}; attachments: {attachment_ids}') from exc
    actions.finish(action_id, entity_id=created_ids[0])
    return {'result': compact(first), 'created_work_item_ids': created_ids, 'created_attachment_ids': attachment_ids,
            'created_step_ids': step_ids, 'action_id': action_id, 'undoable': False, 'warnings': warnings or []}


async def create_template(bridge, slug, project_id, fields, subitems):
    bridge.check('work', 'write')
    resolver = NameResolver(bridge, slug, project_id)
    payload = await resolver.work_fields(clean_fields(fields, CREATE_FIELDS))
    if not payload.get('name'):
        raise ToolError('The parent requires a name')
    if not 1 <= len(subitems) <= 50:
        raise ToolError('Supply 1 to 50 subitems')
    steps = []
    for entry in subitems:
        value = {'name': entry} if isinstance(entry, str) else entry.model_dump(mode='json', exclude_none=True)
        if set(value) - {'name', 'assignees'}:
            raise ToolError('A subitem is a Paso: supply only name and at most one assignee')
        title = (value.get('name') or '').strip()
        if not title or len(title) > 255:
            raise ToolError('Every step requires a name of 1 to 255 characters')
        step = {'title': title}
        if 'assignees' in value:
            if len(value['assignees']) > 1:
                raise ToolError('A step has at most one assignee')
            people = await resolver.many('person', value['assignees'], eligible=True)
            step['assignee_id'] = people[0] if people else None
        steps.append(step)
    payload['steps'] = steps
    plans = [{'key': 'parent', 'payload': payload}]
    return await write_plan(bridge, slug, project_id, plans, 'create_work_item_with_subitems',
                            f'Create {payload["name"]} with {len(subitems)} Pasos')


async def all_rows(bridge, path, query=None, maximum=500):
    rows, seen, cursor = [], set(), None
    while True:
        value = await bridge.api(path, {**(query or {}), **params(50, cursor)}, area='work')
        entries = value.get('results', []) if isinstance(value, dict) else value
        if not isinstance(entries, list):
            raise ToolError('Plane did not return a collection')
        rows.extend(entries)
        if len(rows) > maximum:
            raise ToolError(f'This copy exceeds the limit of {maximum} related entries')
        more = isinstance(value, dict) and value.get('next_page_results')
        cursor = value.get('next_cursor') if more else None
        if more and (not cursor or cursor in seen):
            raise ToolError('Plane pagination is incomplete; no copy was started')
        if not cursor:
            return rows
        seen.add(cursor)


def record_id(value):
    return value.get('id') if isinstance(value, dict) else value


def by_name(rows, name):
    matching = [row for row in rows if row.get('name', '').casefold() == name.casefold()]
    if len(matching) > 1:
        raise ToolError(f'Ambiguous target name: {name}')
    return matching[0] if matching else None


async def duplicate(bridge, slug, project_id, work_item_id, target_project_id, name,
                    copy_description, copy_labels, copy_subitems=True, copy_links=False,
                    copy_attachments=False, copy_cycle=False, copy_modules=False):
    bridge.check('work', 'write')
    source_root = project(slug, project_id)
    target_project_id = target_project_id or project_id
    target_root = project(slug, target_project_id)
    snapshot = await bridge.api(item(slug, project_id, work_item_id) + 'copy-source/',
        {'subitems': False, 'steps': copy_subitems, 'links': copy_links, 'attachments': copy_attachments,
         'memberships': copy_cycle or copy_modules, 'target_project_id': uuid(target_project_id)}, area='work')
    snapshot_nodes = snapshot['nodes']
    roots = [node for node in snapshot_nodes if node.get('work_item', {}).get('id') == uuid(work_item_id)]
    if len(roots) != 1:
        raise ToolError('Copy source does not contain the requested piece; no copy was started')
    nodes = [{**roots[0], 'parent_key': None}]
    source = nodes[0]['work_item']
    target_members = set(snapshot['target_member_ids'])
    warnings = []
    ignored_children = max(snapshot.get('child_work_item_count', 0), len(snapshot_nodes) - 1)
    if ignored_children:
        warnings.append(f'{ignored_children} child work items were not copied; Pasos replace subitems')
    catalogs = {}
    async def catalog(root, kind):
        path = root + kind + '/'
        if path not in catalogs:
            catalogs[path] = await all_rows(bridge, path)
        return catalogs[path]

    async def copy_payload(row, new_name):
        payload = {'name': new_name}
        assignees = [uuid(record_id(value)) for value in row.get('assignees', [])]
        payload['assignees'] = [value for value in assignees if value in target_members]
        for value in assignees:
            if value not in target_members:
                warnings.append(f'{row["name"]}: assignee {value} is not an eligible active member of the target project')
        for key in ('priority', 'start_date', 'target_date'):
            if row.get(key) is not None:
                payload[key] = row[key]
        if copy_description:
            payload['description_html'] = row.get('description_html') or '<p></p>'
        state_id = record_id(row.get('state'))
        label_ids = [record_id(value) for value in row.get('labels', [])] if copy_labels else []
        if source_root == target_root:
            if row.get('estimate_point'):
                payload['estimate_point'] = uuid(record_id(row['estimate_point']))
            if state_id:
                payload['state'] = uuid(state_id)
            payload['labels'] = [uuid(value) for value in label_ids]
            return payload
        states = await catalog(source_root, 'states')
        target_states = await catalog(target_root, 'states')
        source_state = next((value for value in states if value['id'] == state_id), None)
        chosen = by_name(target_states, source_state['name']) if source_state else None
        if chosen is None and source_state:
            group = [value for value in target_states if value.get('group') == source_state.get('group')]
            chosen = next((value for value in group if value.get('default')), group[0] if group else None)
        if chosen is None:
            chosen = next((value for value in target_states if value.get('default')), None)
        if chosen is None:
            chosen = next((value for value in target_states if value.get('group') in ('backlog', 'unstarted')),
                          target_states[0] if target_states else None)
        if chosen is None:
            raise ToolError('Target project has no states; no copy was started')
        payload['state'] = uuid(chosen['id'])
        if not source_state or chosen['name'] != source_state['name']:
            warnings.append(f'{row["name"]}: state mapped to {chosen["name"]}')
        payload['labels'] = []
        if label_ids:
            labels = await catalog(source_root, 'labels')
            target_labels = await catalog(target_root, 'labels')
            for label_id in label_ids:
                label = next((row for row in labels if row['id'] == label_id), None)
                matched = by_name(target_labels, label['name']) if label else None
                if matched:
                    payload['labels'].append(uuid(matched['id']))
                else:
                    warnings.append(f'{row["name"]}: label not available in target: {label["name"] if label else label_id}')
        return payload

    async def mapped_membership(kind, source_id):
        if not source_id or source_root == target_root:
            return source_id
        source_rows, target_rows = await catalog(source_root, kind), await catalog(target_root, kind)
        old = next((row for row in source_rows if row['id'] == source_id), None)
        matched = by_name(target_rows, old['name']) if old else None
        if not matched:
            warnings.append(f'{kind}: membership not available in target: {old["name"] if old else source_id}')
        return matched['id'] if matched else None

    plans, attachment_count, link_count = [], 0, 0
    seen = set()
    for node in nodes:
        row, parent_key = node['work_item'], node['parent_key']
        if row['id'] in seen or parent_key is not None and parent_key not in seen:
            raise ToolError('Subitem tree contains a cycle or missing parent; no copy was started')
        seen.add(row['id'])
        plan = {'key': row['id'], 'parent_key': parent_key,
                'payload': await copy_payload(row, name or (row['name'] + ' (copy)')[:255] if parent_key is None else row['name'])}
        steps = node.get('steps', []) if copy_subitems else []
        if len(steps) > 50:
            raise ToolError('A copy can include at most 50 steps; no copy was started')
        plan['payload']['order_type'] = 'clone'
        plan['payload']['steps'] = []
        for step in steps:
            assignee = step.get('assignee_id')
            if assignee and assignee not in target_members:
                warnings.append(f'{step["title"]}: step assignee {assignee} is not an eligible active member of the target project')
                assignee = None
            # No state, completion or closure audit is copied. Creation is pending.
            plan['payload']['steps'].append({'title': step['title'], 'assignee_id': assignee})
        if 'piece_type' in node:
            plan['payload']['piece_type'] = node['piece_type']
        plan['payload'].setdefault('description_html', '<p></p>')
        plan['links'] = node['links'] if copy_links else []
        link_count += len(plan['links'])
        if link_count > 50:
            raise ToolError('A copy can include at most 50 links; no copy was started')
        plan['attachments'] = node['attachments'] if copy_attachments else []
        plan['attachments'] = [asset for asset in plan['attachments'] if asset.get('is_uploaded')]
        attachment_count += len(plan['attachments'])
        if attachment_count > 50:
            raise ToolError('A copy can include at most 50 uploaded attachments; no copy was started')
        memberships = node['memberships'] if copy_cycle or copy_modules else {}
        plan['cycle_id'] = await mapped_membership('cycles', memberships.get('cycle_id')) if copy_cycle else None
        plan['module_ids'] = []
        if copy_modules:
            for module_id in memberships.get('module_ids', []):
                mapped = await mapped_membership('modules', module_id)
                if mapped:
                    plan['module_ids'].append(mapped)
        plans.append(plan)

    async def after_create(plan, new_id, attachment_ids):
        target_path = item(slug, target_project_id, new_id)
        for link in plan['links']:
            await bridge.api(target_path + 'links/', area='work', access='write', method='POST',
                json={key: link[key] for key in ('url', 'title') if key in link})
        for asset in plan['attachments']:
            result = await bridge.api(item(slug, project_id, plan['key']) + 'attachments/' + uuid(asset['id']) + '/copy/',
                area='work', access='write', method='POST',
                json={'target_project_id': uuid(target_project_id), 'target_work_item_id': new_id})
            if result.get('id'):
                attachment_ids.append(uuid(result['id']))
            if not result.get('is_uploaded'):
                raise ToolError('Attachment copy did not complete; inspect the reported pending reservation')
    cycle_ids = {plan['cycle_id'] for plan in plans if plan['cycle_id']}
    module_ids = {value for plan in plans for value in plan['module_ids']}
    async def after_plan(mapping):
        for cycle_id in sorted(cycle_ids):
            await bridge.api(target_root + 'cycles/' + uuid(cycle_id) + '/cycle-issues/',
                area='work', access='write', method='POST',
                json={'issues': [mapping[plan['key']] for plan in plans if plan['cycle_id'] == cycle_id]})
        for module_id in sorted(module_ids):
            await bridge.api(target_root + 'modules/' + uuid(module_id) + '/module-issues/',
                area='work', access='write', method='POST',
                json={'issues': [mapping[plan['key']] for plan in plans if module_id in plan['module_ids']]})

    request_count = len(plans) + link_count + attachment_count + len(cycle_ids) + len(module_ids)
    return await write_plan(bridge, slug, target_project_id, plans, 'duplicate_work_item',
                            f'Duplicate {source["name"]} ({len(plans)} work items)', warnings, after_create,
                            request_count=request_count, after_plan=after_plan)
