"""A saved MCP view must carry the filters consumed by the native UI."""
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from test_m2_tools import fake, invoke, P, I, E, ROOT


@pytest.mark.parametrize('tool', ['create_view', 'update_view'])
def test_label_view_uses_native_rich_filter_on_create_and_update(fake, tool):
    fake.records[ROOT + f'views/{I}/'] = {'id': I, 'name': 'Before', 'rich_filters': {}}
    invoke(fake, tool, workspace_slug='demo', project_id=P,
        **({'view_id': I} if tool == 'update_view' else {}),
        fields={'name': 'Campaign', 'filters': {'labels': [E]}})
    assert fake.mutations[-1][2]['rich_filters'] == {'label_id__in': E}


@pytest.mark.parametrize('key,native', [('state', 'state_id'), ('labels', 'label_id'),
    ('cycle', 'cycle_id'), ('module', 'module_id'), ('assignees', 'assignee_id'),
    ('mentions', 'mention_id'), ('created_by', 'created_by_id'), ('project', 'project_id')])
def test_uuid_filters_follow_the_pinned_native_converter(fake, key, native):
    invoke(fake, 'create_view', workspace_slug='demo', fields={'name': key, 'filters': {key: [I, E]}})
    assert fake.mutations[-1][2]['rich_filters'] == {native + '__in': I + ',' + E}


def test_multiple_simple_filters_use_native_and_format(fake):
    invoke(fake, 'create_view', workspace_slug='demo', fields={'name': 'High pending',
        'filters': {'priority': ['high'], 'state_group': 'unstarted'}})
    assert fake.mutations[-1][2]['rich_filters'] == {'and': [
        {'priority__in': 'high'}, {'state_group__exact': 'unstarted'}]}


def test_empty_simple_filters_clear_existing_native_filters(fake):
    fake.records[ROOT + f'views/{I}/'] = {'id': I, 'rich_filters': {'label_id__in': E}}
    invoke(fake, 'update_view', workspace_slug='demo', project_id=P, view_id=I, fields={'filters': {}})
    assert fake.mutations[-1][2]['rich_filters'] == {}


@pytest.mark.parametrize('fields', [
    {'filters': {'labels': ['bad-uuid']}}, {'filters': {'priority': ['bogus']}},
    {'filters': {'state_group': ['bogus']}}, {'filters': {'unknown': ['x']}},
    {'filters': {'target_date': ['2026-10-17']}}, {'filters': []},
    {'filters': {'labels': [I]}, 'rich_filters': {'priority__in': 'high'}},
    {'rich_filters': []}, {'filters': {'labels': [None]}}, {'filters': {'labels': 42}},
])
def test_unconvertible_or_ambiguous_filters_fail_before_any_write(fake, fields):
    with pytest.raises(ToolError):
        invoke(fake, 'create_view', workspace_slug='demo', fields={'name': 'Rejected', **fields})
    assert fake.mutations == []


def test_explicit_native_filters_and_presentation_edits_are_preserved(fake):
    native = {'or': [{'label_id__in': E}, {'priority__in': 'high'}]}
    invoke(fake, 'create_view', workspace_slug='demo', fields={'name': 'Rich', 'rich_filters': native})
    assert fake.mutations[-1][2]['rich_filters'] == native
    fake.records[ROOT + f'views/{I}/'] = {'id': I, 'rich_filters': native}
    invoke(fake, 'update_view', workspace_slug='demo', project_id=P, view_id=I, fields={'name': 'Renamed'})
    assert fake.mutations[-1][2] == {'name': 'Renamed'}
