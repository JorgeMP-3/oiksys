"""Actual MCP tools/call → HTTP → native Django/Postgres Pasos."""
import json
import os
from pathlib import Path
import pytest
from test_m2_real_plane import real_plane

pytestmark = pytest.mark.skipif(os.environ.get('PLANE_MCP_STEPS_HTTP') != '1',
    reason='owned mcp_steps_plane.py HTTP fixture required')


def test_mcp_steps_roundtrip_and_cross_project_copy_reset(real_plane):
    fixture, call = real_plane.fixture, real_plane.call
    args = {key: fixture[key] for key in ('workspace_slug', 'project_id')}
    created = call('create_work_item_with_subitems', **args,
        fields={'name': 'Campaña de otoño · MCP', 'assignees': [fixture['member_id']],
                'description_html': '<p>Pieza creada por el MCP con Pasos ligeros.</p>'},
        subitems=[{'name': 'Diseño gráfico', 'assignees': ['Luis Diseño']},
                  {'name': 'Meta', 'assignees': ['me']}, 'WhatsApp'])
    source = created['result']['id']
    assert created['created_work_item_ids'] == [source] and len(created['created_step_ids']) == 3
    target = {**args, 'work_item_id': source}
    first = call('list_work_item_steps', **target, limit=2)
    second = call('list_work_item_steps', **target, limit=2, cursor=first['next_cursor'])
    rows = first['results'] + second['results']
    assert [row['title'] for row in rows] == ['Diseño gráfico', 'Meta', 'WhatsApp']
    assert [row['assignee_id'] for row in rows] == [fixture['member_id'], fixture['user_id'], None]
    call('set_work_item_step_state', **target, step_id=rows[0]['id'], state='done')
    call('set_work_item_step_state', **target, step_id=rows[1]['id'], state='na')
    call('assign_work_item_step', **target, step_id=rows[2]['id'], assignee='Luis Diseño')
    call('set_work_item_step_state', **target, step_id=rows[2]['id'], state='done')
    appended = call('create_work_item_step', **target, title='Revisión del cliente', assignee='me')
    assert appended['result']['state'] == 'pending'
    before = call('list_work_item_steps', **target)['results']
    assert before[0]['closed_by_id'] == fixture['user_id'] and before[0]['closed_at']
    copied = call('duplicate_work_item', **target, target_project_id=fixture['target_project_id'],
                  name='Campaña de otoño · copia MCP')
    clone = copied['result']['id']
    assert copied['created_work_item_ids'] == [clone] and len(copied['created_step_ids']) == 4
    after = call('list_work_item_steps', workspace_slug=args['workspace_slug'],
                 project_id=fixture['target_project_id'], work_item_id=clone)['results']
    assert [row['title'] for row in after] == [row['title'] for row in before]
    assert all(row['state'] == 'pending' and row['closed_at'] is None and row['closed_by_id'] is None
               and row['is_completed'] is False for row in after)
    assert [row['assignee_id'] for row in after] == [None, fixture['user_id'], None, fixture['user_id']]
    assert set(created['created_step_ids']).isdisjoint(copied['created_step_ids'])
    assert any(fixture['member_id'] in warning for warning in copied['warnings'])
    assert call('list_work_item_steps', **target)['results'] == before
    assert call('filter_work_items', **args, parent_id=source)['results'] == []
    assert call('filter_work_items', workspace_slug=args['workspace_slug'],
                project_id=fixture['target_project_id'], parent_id=clone)['results'] == []
    # Browser capture consumes IDs only. Session and native tokens stay private.
    Path('/app/export/result.json').write_text(json.dumps({'workspace': args['workspace_slug'],
        'project': args['project_id'], 'issue': source, 'target_project': fixture['target_project_id'], 'clone': clone}))


def test_legacy_parent_with_a_child_and_two_steps_copies_only_the_piece_and_steps(real_plane):
    fixture, call = real_plane.fixture, real_plane.call
    args = {key: fixture[key] for key in ('workspace_slug', 'project_id')}
    source = call('create_work_item_with_subitems', **args, fields={'name': 'Legacy parent'},
                  subitems=['Meta', 'Web'])['result']['id']
    child = call('create_work_item', **args, fields={'name': 'Legacy child', 'parent': source})['result']['id']
    before = call('list_work_item_steps', **args, work_item_id=source)['results']
    copied = call('duplicate_work_item', **args, work_item_id=source)
    clone = copied['result']['id']
    assert copied['created_work_item_ids'] == [clone] and len(copied['created_step_ids']) == 2
    assert '1 child work items were not copied; Pasos replace subitems' in copied['warnings']
    rows = call('list_work_item_steps', **args, work_item_id=clone)['results']
    assert [row['title'] for row in rows] == ['Meta', 'Web']
    assert all(row['state'] == 'pending' and row['closed_at'] is None for row in rows)
    assert call('filter_work_items', **args, parent_id=clone)['results'] == []
    assert [row['id'] for row in call('filter_work_items', **args, parent_id=source)['results']] == [child]
    assert call('list_work_item_steps', **args, work_item_id=source)['results'] == before
