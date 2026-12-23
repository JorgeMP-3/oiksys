"""Name and relation tools over real HTTP to the owned CE fixture."""
import os
from uuid import uuid4

import pytest
from test_m2_real_plane import real_plane

pytestmark = pytest.mark.skipif(os.environ.get('PLANE_MCP_REFERENCE_HTTP') != '1',
    reason='owned reference Django fixture required')


def test_names_filters_templates_and_project_settings_over_http(real_plane):
    call, fixture = real_plane.call, real_plane.fixture
    args = {key: fixture[key] for key in ('workspace_slug', 'project_id')}
    suffix = uuid4().hex[:8]
    state_name, label_name = f'Design {suffix}', f'Meta {suffix}'
    state = call('create_state', **args, fields={'name': state_name, 'group': 'started', 'color': '#123456'})
    label = call('create_label', **args, fields={'name': label_name, 'color': '#123456'})
    created = call('create_work_item_with_subitems', **args,
        fields={'name': 'Named creative', 'state': state_name, 'assignees': ['me'], 'labels': [label_name]},
        subitems=[{'name': 'Meta', 'assignees': ['me']}])
    item_id = created['result']['id']
    assert created['result']['state'] == state['result']['id']
    assert created['result']['assignees'] == [fixture['user_id']]
    steps = call('list_work_item_steps', **args, work_item_id=item_id)['results']
    assert len(steps) == 1 and steps[0]['assignee_id'] == fixture['user_id']
    filtered = call('filter_work_items', **args, state_ids=[state_name], assignee_ids=['me'], label_ids=[label_name])
    assert {row['id'] for row in filtered['results']} == set(created['created_work_item_ids'])
    profile = call('whoami', detail=True)
    project = call('update_project', **args, fields={'intake_view': True, 'page_view': False, 'issue_views_view': True,
        'project_lead': profile['email'], 'default_assignee': profile['email']})
    assert project['result']['project_lead'] == project['result']['default_assignee'] == fixture['user_id']
    assert project['result']['intake_view'] is True and project['result']['page_view'] is False
    edited = call('update_work_item', **args, work_item_id=item_id, fields={'assignees': [profile['email']]})
    assert edited['result']['assignees'] == [fixture['user_id']]


def test_every_relation_direction_roundtrips_and_unlink_keeps_both_items_over_http(real_plane):
    call, fixture = real_plane.call, real_plane.fixture
    args = {key: fixture[key] for key in ('workspace_slug', 'project_id')}
    source = call('create_work_item', **args, fields={'name': 'Relation source'})['result']['id']
    target = call('create_work_item', **args, fields={'name': 'Relation target'})['result']['id']
    for kind in ('blocking', 'blocked_by', 'duplicate', 'relates_to', 'start_before', 'start_after', 'finish_before', 'finish_after'):
        added = call('add_relation', **args, work_item_id=source, relation_type=kind, work_item_ids=[target])
        assert added['result'] == [{'issue_id': target, 'project_id': args['project_id'], 'relation_type': kind}]
        listed = call('list_relations', **args, work_item_id=source)
        assert listed['results'][kind] == [{'issue_id': target, 'project_id': args['project_id']}]
        preview = call('remove_relation', **args, work_item_id=source, related_work_item_id=target, relation_type=kind)
        removed = call('remove_relation', **args, work_item_id=source, related_work_item_id=target, relation_type=kind, confirm_token=preview['confirm_token'])
        assert removed['undoable'] is False
        assert call('list_relations', **args, work_item_id=source)['total_count'] == 0
    assert call('get_work_item', **args, work_item_id=source)['id'] == source
    assert call('get_work_item', **args, work_item_id=target)['id'] == target
