"""Archiving and owned undo obey write consent; deleting requires allow_delete."""
import json

import httpx
import pytest
from sqlmodel import Session
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy, AgentConnection
from plane_mcp.tools import cycles_modules, projects
from test_m2_tools import fake, invoke, P, I, E, ITEM, ROOT
from test_oauth import _tokens, _register, _rpc, _call


def no_delete(fake, *, level='write'):
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, 'person-a')
        policy.allow_delete = False
        connection = session.get(AgentConnection, 'connection')
        connection.levels = json.dumps({'work': level})
        session.add(policy)
        session.add(connection)
        session.commit()


def test_bulk_archive_uses_write_consent_and_one_native_post(fake):
    no_delete(fake)
    path = ROOT + 'work-items/archive/'
    fake.collections[path] = {'results': [fake.records[ITEM]]}
    result = invoke(fake, 'bulk_archive_work_items', workspace_slug='demo', project_id=P, work_item_ids=[I])
    assert result['action_id'] and result['undoable'] is False
    assert [(r.method, r.url.path) for r in fake.requests] == [('POST', path)]
    assert fake.mutations[0][2] == {'issue_ids': [I]}
    annotations = fake.registry.metadata['bulk_archive_work_items']['annotations']
    assert not annotations.destructive_hint and annotations.idempotent_hint


def test_bulk_archive_still_requires_area_write_consent(fake):
    no_delete(fake, level='read')
    with pytest.raises(ToolError):
        invoke(fake, 'bulk_archive_work_items', workspace_slug='demo', project_id=P, work_item_ids=[I])
    assert not fake.requests


def test_denied_deletion_explains_the_consent_in_one_language(fake):
    no_delete(fake)
    with pytest.raises(ToolError) as caught:
        invoke(fake, 'delete_work_item', workspace_slug='demo', project_id=P, work_item_id=I)
    message = str(caught.value)
    assert 'does not allow agents to delete' in message
    assert 'connects this agent again' in message and 'El usuario' not in message
    assert not fake.requests


def test_catalog_describes_delete_consent_and_owned_creation_undo(client):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = {row['name']: row for row in _rpc(client, access, 'tools/list').json()['result']['tools']}
    deletions = [tool for name, tool in catalog.items() if name.startswith('delete_')]
    assert len(deletions) >= 14
    for tool in deletions:
        assert 'allow_delete' in tool['description'] and 'Example:' in tool['description']
    undo = catalog['undo_change']['description']
    assert 'allow_delete' in undo and 'not required' in undo and 'Example:' in undo
    assert 'confirm_token' not in catalog['bulk_archive_work_items']['inputSchema']['properties']
    assert 'Example:' in catalog['bulk_archive_work_items']['description']


def test_default_consent_allows_reversing_this_connections_own_creation(client):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    created = _call(client, access, 'create_work_item', {'workspace_slug': 'demo', 'project_id': P,
                                                      'fields': {'name': 'Own creation'}})
    assert _call(client, access, 'undo_change', {'action_id': created['action_id']})['status'] == 'undone'


def test_project_update_compact_result_keeps_changed_description_and_emoji(fake):
    projects.register(fake.registry, fake.bridge)
    fake.records[ROOT] = {'id': P, 'name': 'Project', 'description': 'Before', 'emoji': '128640'}
    changed = {'description': 'New description', 'emoji': '128161'}
    result = invoke(fake, 'update_project', workspace_slug='demo', project_id=P, fields=changed)
    assert all(result['result'].get(key) == value for key, value in changed.items())


def test_estimate_assignment_compact_result_keeps_the_selected_point(fake):
    result = invoke(fake, 'set_work_item_estimate', workspace_slug='demo', project_id=P, work_item_id=I, point_id=E)
    assert result['result'].get('estimate_point') == E


def test_created_estimate_points_compact_result_keeps_keys_and_values(fake):
    result = invoke(fake, 'create_estimate_points', workspace_slug='demo', project_id=P, estimate_id=E,
                    points=[{'key': 0, 'value': 'Small'}, {'key': 1, 'value': 'Large'}])
    assert [(row.get('key'), row.get('value')) for row in result['result']] == [(0, 'Small'), (1, 'Large')]
    assert all(row['id'] for row in result['result'])


def test_module_update_compact_result_keeps_id_when_native_patch_omits_it(fake):
    cycles_modules.register(fake.registry, fake.bridge)
    path = ROOT + 'modules/' + I + '/'
    fake.records[path] = {'id': I, 'name': 'Module', 'status': 'backlog'}
    original = plane.transport.handler
    def respond(request):
        response = original(request)
        if request.method == 'PATCH':
            return httpx.Response(200, json={key: value for key, value in response.json().items() if key != 'id'})
        return response
    fake.monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'update_module', workspace_slug='demo', project_id=P, module_id=I, fields={'name': 'Renamed'})
    assert result['result'].get('id') == I and result['result']['name'] == 'Renamed'


def test_compact_intake_detail_keeps_the_underlying_items_name(fake):
    fake.records[ROOT + 'intake-issues/' + I + '/'] = {'id': E, 'issue': I, 'status': -2,
        'issue_detail': {'id': I, 'name': 'New request', 'description_html': 'x' * 2000}}
    result = invoke(fake, 'get_intake_item', workspace_slug='demo', project_id=P, work_item_id=I)
    assert result['issue'] == I and result.get('issue_detail', {}).get('name') == 'New request'
    assert 'description_html' not in result['issue_detail']
