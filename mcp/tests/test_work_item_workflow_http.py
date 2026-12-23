"""MCP workflows over HTTP to owned Django/Postgres and actual MinIO."""
import hashlib
import os
from uuid import uuid4
import httpx
import pytest
from test_m2_real_plane import real_plane
from plane_mcp.config import get_settings

pytestmark = pytest.mark.skipif(os.environ.get('PLANE_MCP_WORKFLOW_HTTP') != '1',
    reason='owned workflow Django/MinIO fixture required')


def common(real_plane):
    return {key: real_plane.fixture[key] for key in ('workspace_slug', 'project_id')}


def test_template_filter_cycle_module_and_exact_identifier_over_http(real_plane):
    args, call = common(real_plane), real_plane.call
    template = call('create_work_item_with_subitems', **args, fields={'name': 'Synthetic creative', 'priority': 'high'},
        subitems=['WhatsApp', {'name': 'Meta'}])
    parent_id = template['result']['id']
    steps = call('list_work_item_steps', **args, work_item_id=parent_id)['results']
    assert [row['title'] for row in steps] == ['WhatsApp', 'Meta']
    assert call('filter_work_items', **args, parent_id=parent_id)['results'] == []
    other = call('create_work_item', **args, fields={'name': 'Separate creative', 'priority': 'high'})
    work_ids = [parent_id, other['result']['id']]
    first = call('filter_work_items', **args, priority='high', limit=1)
    assert len(first['results']) == 1 and first['total_count'] == 2 and first['next_cursor']
    second = call('filter_work_items', **args, priority='high', limit=1, cursor=first['next_cursor'])
    assert {row['id'] for row in first['results'] + second['results']} == set(work_ids)
    assert second['next_cursor'] is None
    exact = call('search_work_items', workspace_slug=args['workspace_slug'], query=f'M2-{template["result"]["sequence_id"]}')
    assert [row['id'] for row in exact['results']] == [parent_id]
    call('update_project', **args, fields={'cycle_view': True, 'module_view': True})
    cycle = call('create_cycle', **args, fields={'name': 'Synthetic October', 'start_date': '2026-10-01',
        'end_date': '2026-10-31', 'owned_by': real_plane.fixture['user_id'], 'timezone': 'UTC'})
    cycle_id = cycle['result']['id']
    call('add_cycle_items', **args, cycle_id=cycle_id, work_item_ids=work_ids)
    assert {row['id'] for row in call('list_cycle_work_items', **args, cycle_id=cycle_id)['results']} == set(work_ids)
    module = call('create_module', **args, fields={'name': f'Synthetic creative module {uuid4().hex[:8]}'})
    module_id = module['result']['id']
    call('add_module_items', **args, module_id=module_id, work_item_ids=[parent_id])
    assert [row['id'] for row in call('list_module_work_items', **args, module_id=module_id)['results']] == [parent_id]


def test_duplicate_attachment_copies_bytes_to_independent_real_minio_object(real_plane):
    args, call = common(real_plane), real_plane.call
    original_id = real_plane.fixture['attachment_id']
    assignee = real_plane.fixture['user_id']
    call('update_work_item', **args, work_item_id=real_plane.fixture['attachment_work_item_id'],
         fields={'assignees': [assignee]})
    duplicate = call('duplicate_work_item', **args,
        work_item_id=real_plane.fixture['attachment_work_item_id'], copy_attachments=True)
    copied_id, = duplicate['created_attachment_ids']
    assert copied_id != original_id and duplicate['undoable'] is False
    copied_work_id = duplicate['result']['id']
    assert call('get_work_item', **args, work_item_id=copied_work_id)['assignees'] == [assignee]
    rows = call('list_work_item_attachments', **args, work_item_id=copied_work_id, detail=True)['results']
    assert [row['id'] for row in rows] == [copied_id] and rows[0]['is_uploaded'] is True
    with httpx.Client(base_url=get_settings().plane_base_url) as native:
        original = native.get(f'/__m2_storage/{original_id}')
        copied = native.get(f'/__m2_storage/{copied_id}')
    assert original.status_code == copied.status_code == 200
    assert original.json()['key'] != copied.json()['key']
    expected = {'size': 123, 'sha256': hashlib.sha256(b'X' * 123).hexdigest(), 'mime_type': 'text/plain'}
    for response in (original, copied):
        assert {key: response.json()[key] for key in expected} == expected
    original_rows = call('list_work_item_attachments', **args,
        work_item_id=real_plane.fixture['attachment_work_item_id'])['results']
    assert original_id in {row['id'] for row in original_rows}
