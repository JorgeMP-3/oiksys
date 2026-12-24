"""Sidecar writes must respect the archived piece's read-only UI state."""
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from test_m2_tools import fake, invoke, P, I, E, ROOT, ITEM
from plane_mcp.tools import work_items, cycles_modules


def operations():
    base = {'workspace_slug': 'demo', 'project_id': P, 'work_item_id': I}
    return [
        ('add_comment', {**base, 'fields': {'comment_html': '<p>Review</p>'}}),
        ('update_comment', {**base, 'comment_id': E, 'fields': {'comment_html': '<p>Edited</p>'}}),
        ('add_link', {**base, 'fields': {'url': 'https://example.com/reference', 'title': 'Reference'}}),
        ('update_link', {**base, 'link_id': E, 'fields': {'title': 'Updated reference'}}),
        ('add_cycle_items', {'workspace_slug': 'demo', 'project_id': P, 'cycle_id': E, 'work_item_ids': [I]}),
        ('add_module_items', {'workspace_slug': 'demo', 'project_id': P, 'module_id': E, 'work_item_ids': [I]}),
    ]


def register(fake):
    work_items.register(fake.registry, fake.bridge)
    cycles_modules.register(fake.registry, fake.bridge)
    fake.records[ITEM + f'comments/{E}/'] = {'id': E, 'comment_html': '<p>Before</p>'}
    fake.records[ITEM + f'links/{E}/'] = {'id': E, 'title': 'Reference', 'url': 'https://example.com/reference'}


@pytest.mark.parametrize('name,args', operations())
@pytest.mark.parametrize('state', ['archived', 'unavailable'])
def test_sidecar_write_rejects_archived_or_unavailable_piece_before_mutating(fake, name, args, state):
    register(fake)
    if state == 'archived':
        fake.records[ITEM]['archived_at'] = '2026-10-17T11:00:00Z'
    else:
        del fake.records[ITEM]
    with pytest.raises(ToolError):
        invoke(fake, name, **args)
    assert fake.mutations == []


@pytest.mark.parametrize('name,args', operations())
def test_sidecar_write_still_works_on_an_active_piece(fake, name, args):
    register(fake)
    invoke(fake, name, **args)
    assert len(fake.mutations) == 1


@pytest.mark.parametrize('kind', ['cycle', 'module'])
def test_mixed_batch_is_checked_before_adding_any_piece(fake, kind):
    register(fake)
    fake.collections[ROOT + 'work-items/archive/'] = {'results': [
        {'id': I, 'archived_at': None}, {'id': E, 'archived_at': '2026-10-17T11:00:00Z'}]}
    with pytest.raises(ToolError):
        invoke(fake, f'add_{kind}_items', workspace_slug='demo', project_id=P,
            **{f'{kind}_id': E, 'work_item_ids': [I, E]})
    assert fake.mutations == []


@pytest.mark.parametrize('kind', ['cycle', 'module'])
def test_active_batch_uses_one_complete_native_selection_read(fake, kind):
    register(fake)
    fake.collections[ROOT + 'work-items/archive/'] = {'results': [
        {'id': I, 'archived_at': None}, {'id': E, 'archived_at': None}]}
    invoke(fake, f'add_{kind}_items', workspace_slug='demo', project_id=P,
        **{f'{kind}_id': E, 'work_item_ids': [I, E]})
    reads = [request for request in fake.requests if request.method == 'GET']
    assert len(reads) == 1 and reads[0].url.params.get_list('issue_ids') == [I, E]
    assert len(fake.mutations) == 1


@pytest.mark.parametrize('row', [{}, {'results': []}, {'id': E}])
def test_link_preflight_rejects_missing_or_wrong_parent_identity(fake, row):
    register(fake)
    fake.records[ITEM] = row
    with pytest.raises(ToolError, match='Not every selected piece is available'):
        invoke(fake, 'add_link', workspace_slug='demo', project_id=P, work_item_id=I,
            fields={'url': 'https://example.com/reference'})
    assert fake.mutations == []
