"""Library writes through OAuth/MCP, native person HTTP and signed storage."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection
from test_m3_tools import native, BASE, PROJECT, ITEM, AD, EXECUTION  # noqa: F401
from test_oauth import _register, _tokens, _call, _rpc

PREFIX = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/grapheus/'
REGISTER = dict(source_asset_id=AD, title='Offer template', kind='template')


def receipt(entity, status='draft'):
    return {entity: {'version_id': EXECUTION, 'status': status, 'title': 'Offer template'},
            'permissions': {'can_register': True, 'can_approve': True}}


@pytest.mark.parametrize('name,args,suffix,entity', [
    ('register_grapheus_resource', REGISTER, 'resources/', 'resource'),
    ('create_grapheus_resource_kit', dict(request_id=AD, title='Brand kit', member_version_ids=[EXECUTION]), 'resource-kits/', 'kit'),
    ('command_grapheus_resource', dict(version_id=EXECUTION, action='approve', expected_status='draft'), f'resources/{EXECUTION}/commands/', 'resource'),
    ('command_grapheus_resource', dict(version_id=EXECUTION, action='retire', expected_status='approved'), f'resources/{EXECUTION}/commands/', 'resource'),
    ('command_grapheus_resource_kit', dict(version_id=EXECUTION, action='approve', expected_status='draft'), f'resource-kits/{EXECUTION}/commands/', 'kit'),
])
def test_library_mutations_use_person_authority_and_record_version(client, native, name, args, suffix, entity):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('POST', PREFIX + suffix)] = receipt(entity)
    value = _call(client, token, name, {**BASE, **args})
    request = native['calls'][-1]
    assert request.method == 'POST' and request.url.path == PREFIX + suffix
    payload = json.loads(request.content)
    for key, expected in args.items():
        if key != 'version_id':
            assert payload[key] == expected
    assert value['undoable'] is False and 'immutable' in value['undo_reason']
    assert value['result'][entity]['version_id'] == EXECUTION
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.status == 'applied' and action.area == 'grapheus'
        assert action.entity_id == EXECUTION and action.user_id == 'person-a'
        assert action.id == value['action_id'] and action.undo_data is None
        assert session.exec(select(AgentConnection)).one().allow_delete is False


def test_registration_schema_contains_bounded_named_metadata(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tools = _rpc(client, token, 'tools/list').json()['result']['tools']
    definition = next(row for row in tools if row['name'] == 'register_grapheus_resource')
    fields = definition['inputSchema']['properties']
    assert fields['title']['maxLength'] == 160 and 'template' in fields['kind']['enum']
    assert fields['tags']['maxItems'] == 20
    assert definition['annotations']['readOnlyHint'] is False
    before = len(native['calls'])
    bad = _rpc(client, token, 'tools/call', {'name': 'register_grapheus_resource',
        'arguments': {**BASE, **REGISTER, 'kind': 'arbitrary', 'title': 'x' * 161}}).json()['result']
    assert bad['isError'] is True and len(native['calls']) == before


@pytest.mark.parametrize('status', [403, 409, 503])
def test_library_failure_is_not_retried_or_reported_as_success(client, native, status):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['status'] = status
    value = _rpc(client, token, 'tools/call', {'name': 'command_grapheus_resource',
        'arguments': {**BASE, 'version_id': EXECUTION, 'action': 'approve', 'expected_status': 'draft'}}).json()['result']
    assert value['isError'] is True and len(native['calls']) == 1
    assert 'must not be disclosed' not in str(value)
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.status == ('failed' if status == 403 else 'pending')




@pytest.mark.parametrize('tool,args', [
    ('register_grapheus_resource', REGISTER),
    ('create_grapheus_resource_kit', dict(request_id=AD, title='Brand kit', member_version_ids=[EXECUTION])),
    ('command_grapheus_resource', dict(version_id=EXECUTION, action='approve', expected_status='draft')),
    ('command_grapheus_resource_kit', dict(version_id=EXECUTION, action='approve', expected_status='draft')),
])
def test_library_requires_write_consent_before_io_or_action(client, native, tool, args):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'grapheus': 'read'})
        session.add(connection)
        session.commit()
    result = _rpc(client, token, 'tools/call', {'name': tool, 'arguments': {**BASE, **args}}).json()['result']
    assert result['isError'] is True and not native['calls']
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


def test_registration_preserves_design_review_tag_and_native_metadata_on_replay(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('POST', PREFIX + 'resources/')] = receipt('resource')
    args = {**BASE, **REGISTER, 'tags': ['revisar-diseño'],
            'metadata': {'template_family': {'family_id': 'synthetic', 'style_label': 'Synthetic',
                'format_key': '1080x1080', 'slots': [{'id': 'headline', 'tipo': 'texto'}], 'dependencies': []}}}
    first = _call(client, token, 'register_grapheus_resource', args)
    replay = _call(client, token, 'register_grapheus_resource', args)
    assert first['result'] == replay['result']
    bodies = [json.loads(r.content) for r in native['calls']]
    assert bodies[0] == bodies[1]
    assert bodies[0]['tags'] == ['revisar-diseño'] and bodies[0]['metadata'] == args['metadata']


def test_kit_supports_the_native_eighty_member_limit_and_rejects_duplicates(client, native):
    from uuid import UUID
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('POST', PREFIX + 'resource-kits/')] = receipt('kit')
    members = [str(UUID(int=i + 1)) for i in range(80)]
    args = {**BASE, 'title': 'Full kit', 'request_id': AD, 'member_version_ids': members}
    _call(client, token, 'create_grapheus_resource_kit', args)
    assert json.loads(native['calls'][-1].content)['member_version_ids'] == members
    before = len(native['calls'])
    for invalid in (members + [AD], [AD, AD]):
        error = _rpc(client, token, 'tools/call', {'name': 'create_grapheus_resource_kit',
            'arguments': {**args, 'member_version_ids': invalid}}).json()['result']
        assert error['isError'] is True and len(native['calls']) == before
