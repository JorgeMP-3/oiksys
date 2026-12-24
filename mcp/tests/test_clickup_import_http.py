"""Real MCP tools/call → personal v1 → synthetic Django/Postgres."""
import os
from uuid import uuid4

import pytest

from plane_mcp.config import get_settings
from plane_mcp.tools import clickup
from test_clickup_import import Archive
from test_m2_real_plane import real_plane

pytestmark = pytest.mark.skipif(os.environ.get('PLANE_MCP_CLICKUP_HTTP') != '1',
    reason='owned cx4-clickup-mcp Django fixture required')


@pytest.fixture(autouse=True)
def source_double(monkeypatch, tmp_path):
    source = Archive()
    source.root['id'] = 'root' + uuid4().hex
    source.child['id'] = 'child' + uuid4().hex
    source.child['parent'] = source.root['id']
    source.root['subtasks'] = [{'id': source.child['id']}]
    monkeypatch.setattr(clickup, 'source', lambda: source)
    monkeypatch.setattr(get_settings(), 'clickup_state_dir', str(tmp_path / 'state'))
    # Synthetic journey has many repeated native reads; quota enforcement has its
    # own native tests. No quota change is part of the deployed service.
    from plane_mcp import plane
    monkeypatch.setattr(plane, 'take_limit', lambda *a, **kw: True)
    return source


def test_import_archive_campaign_then_reconcile_without_child_pieces(real_plane, source_double):
    f, call = real_plane.fixture, real_plane.call
    args = {'workspace_slug': f['workspace_slug'], 'project_id': f['project_id'], 'task': source_double.root['id']}
    p = call('preview_clickup_import', **args)
    assert p['would_create'] == {'pieces': 1, 'steps': 1, 'comments': 3, 'attachments': 0}
    result = call('import_clickup_task', **args, confirm_token=p['confirm_token'])
    assert result['report']['complete']
    new = call('preview_clickup_import', **args)
    assert new['already_exists'] and new['would_create'] == {'pieces': 0, 'steps': 0, 'comments': 0, 'attachments': 0}
    call('import_clickup_task', **args, confirm_token=new['confirm_token'])
    item_args = {key: args[key] for key in ('workspace_slug', 'project_id')}
    item_args['work_item_id'] = new['work_item_id']
    steps = call('list_work_item_steps', **item_args)['results']
    assert len(steps) == 1 and steps[0]['title'] == 'Meta' and steps[0]['state'] == 'pending'
    assert call('filter_work_items', **{key: args[key] for key in ('workspace_slug', 'project_id')},
        parent_id=new['work_item_id'])['results'] == []
    comments = call('list_comments', **item_args, detail=True)['results']
    assert len(comments) == 3 and all(c['external_source'] == 'clickup' for c in comments)
    assert any('Original author' in c['comment_html'] and '14/11/2023 23:13' in c['comment_html'] for c in comments)
    deleted = call('delete_work_item_step', **item_args, step_id=steps[0]['id'])
    call('delete_work_item_step', **item_args, step_id=steps[0]['id'], confirm_token=deleted['confirm_token'])
    after_delete = call('preview_clickup_import', **args)
    skipped = call('import_clickup_task', **args, confirm_token=after_delete['confirm_token'])
    assert skipped['report']['complete'] and skipped['report']['totals']['steps_deleted_skipped'] == 1
    assert call('list_work_item_steps', **item_args)['results'] == []


@pytest.mark.parametrize('real_plane', ['guest'], indirect=True)
def test_native_guest_denied_even_with_mcp_write_consent(real_plane, source_double):
    f, call = real_plane.fixture, real_plane.call
    args = {'workspace_slug': f['workspace_slug'], 'project_id': f['project_id'], 'task': source_double.root['id']}
    # Native workspace membership listing is restricted for guests; the preview
    # is denied before it can expose the archive or offer an import token.
    error = call('preview_clickup_import', **args, expect_error=True)
    assert '403' in str(error)


def test_former_assignees_become_name_only_description_notes_over_real_http(real_plane, source_double):
    f, call = real_plane.fixture, real_plane.call
    source_double.root['assignees'] = [{'id': 'private-former-id', 'email': 'former@example.test', 'username': 'Persona histórica'}]
    source_double.child['assignees'] = [{'id': 'private-child-id', 'email': 'child@example.test', 'username': 'Persona de Paso'}]
    args = {'workspace_slug': f['workspace_slug'], 'project_id': f['project_id'], 'task': source_double.root['id']}
    preview = call('preview_clickup_import', **args)
    result = call('import_clickup_task', **args, confirm_token=preview['confirm_token'])
    assert result['report']['complete']
    current = call('preview_clickup_import', **args)
    item_args = {key: args[key] for key in ('workspace_slug', 'project_id')}
    item_args['work_item_id'] = current['work_item_id']
    item = call('get_work_item', **item_args, detail=True)
    assert item['assignees'] == []
    assert item['created_by'] == real_plane.identity['user_id']
    assert 'Asignado en ClickUp: Persona histórica' in item['description_html']
    assert 'Asignado en ClickUp: Persona de Paso' in item['description_html']
    assert 'former@example.test' not in item['description_html'] and 'private-former-id' not in item['description_html']
    assert call('list_work_item_steps', **item_args)['results'][0]['assignee_id'] is None
