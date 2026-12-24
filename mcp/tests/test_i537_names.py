"""Names and validation at the native write boundary (#537, point 5b)."""
import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, action_rows, P, I, E, ITEM


@pytest.mark.parametrize('tool', ['create_work_item', 'update_work_item', 'create_work_item_with_subitems'])
@pytest.mark.parametrize('priority', ['critical', '', None, 1, ['high'], {'value': 'high'}])
def test_invalid_priority_fails_before_catalogs_or_writes(fake, tool, priority):
    work_items.register(fake.registry, fake.bridge)
    args = {'fields': {'name': 'Creative', 'priority': priority, 'state': 'Design'}}
    if tool == 'update_work_item':
        args['work_item_id'] = I
    if tool == 'create_work_item_with_subitems':
        args['subitems'] = ['Child']
    with pytest.raises(ToolError, match='priority.*urgent.*high.*medium.*low.*none'):
        invoke(fake, tool, workspace_slug='demo', project_id=P, **args)
    assert fake.requests == [] and not action_rows()


@pytest.mark.parametrize('tool', ['add_relation', 'remove_relation'])
def test_relation_log_names_the_source_and_keeps_direction_and_target(fake, tool):
    work_items.register(fake.registry, fake.bridge)
    args = {'work_item_ids': [E]} if tool == 'add_relation' else {'related_work_item_id': E}
    base = dict(workspace_slug='demo', project_id=P, work_item_id=I, relation_type='blocking', **args)
    if tool == 'remove_relation':
        fake.collections[ITEM + 'relations/manage/'] = {'blocking': [{'issue_id': E}]}
        preview = invoke(fake, tool, **base)
        base['confirm_token'] = preview['confirm_token']
    invoke(fake, tool, **base)
    row, = action_rows()
    assert 'Authorized work item' in row.summary
    assert 'blocking' in row.summary and E in row.summary and row.entity_id == I
    assert [r.method for r in fake.requests] == (['GET', 'POST'] if tool == 'add_relation' else ['GET', 'GET', 'GET', 'GET', 'DELETE'])


def test_complete_attachment_log_names_the_pending_file(fake):
    fake.collections[ITEM + 'attachments/'] = [{'id': E, 'attributes': {'name': 'creative.png'}, 'is_uploaded': False}]
    result = invoke(fake, 'complete_attachment_upload', workspace_slug='demo', project_id=P,
                    work_item_id=I, attachment_id=E)
    row, = action_rows()
    assert 'creative.png' in row.summary and row.entity_id == E and not result['undoable']
    assert [r.method for r in fake.requests] == ['GET', 'GET', 'PATCH']


def test_names_do_not_enable_writes_denied_by_native_permissions(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda r: httpx.Response(403)))
    with pytest.raises(plane.PlaneError):
        invoke(fake, 'add_relation', workspace_slug='demo', project_id=P, work_item_id=I,
               relation_type='blocking', work_item_ids=[E])
    assert not action_rows()
