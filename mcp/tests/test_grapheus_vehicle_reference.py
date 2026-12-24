"""Vehicle identity is an optional, consented read, never an agent assertion."""
import json

import pytest
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_m3_tools import native, BASE, EXECUTION  # noqa: F401
from test_oauth import _register, _tokens, _call, _rpc

PATH = f'/api/v1/workspaces/synthetic/projects/{BASE["project_id"]}/grapheus/'
RESOURCE = PATH + f'resources/{EXECUTION}/'
REFERENCE = PATH + f'vehicle-references/{EXECUTION}/'


def setup(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['routes'][('GET', RESOURCE)] = {'resource': {'version_id': EXECUTION, 'sha256': 'a'*64}}
    value = dict(schema_version='grapheus.vehicle-reference.v1', resource_version_id=EXECUTION,
        source_sha256='a'*64, declaration=None, history=[], suggestion=None, reason=None,
        context_sha256='b'*64, permissions={'can_read': True})
    native['routes'][('GET', REFERENCE)] = value
    return token, value


def test_default_read_unchanged_and_opt_in_is_complete_read_only(client, native):
    token, block = setup(client, native)
    original = _call(client, token, 'get_grapheus_resource', {**BASE, 'version_id': EXECUTION})
    assert 'vehicle_reference' not in original
    assert len(native['calls']) == 1
    result = _call(client, token, 'get_grapheus_resource', {**BASE, 'version_id': EXECUTION, 'vehicle_reference': True})
    assert result['vehicle_reference'] == block
    assert all(call.method == 'GET' for call in native['calls'])
    assert not any(key in json.dumps(result) for key in ('confirm_token', 'download_url', 'content_base64'))


def test_work_only_consent_is_denied_before_any_io(client, native):
    token, _ = setup(client, native)
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': 'read', 'grapheus': 'none'})
        session.add(connection); session.commit()
    result = _rpc(client, token, 'tools/call', {'name': 'get_grapheus_resource',
        'arguments': {**BASE, 'version_id': EXECUTION, 'vehicle_reference': True}}).json()['result']
    assert result['isError'] and not native['calls']


@pytest.mark.parametrize('field,value', [('confirm_token','secret-token'),('url','https://private.test/photo'),
    ('source_sha256','c'*64),('resource_version_id',BASE['project_id'])])
def test_unknown_tokens_urls_or_wrong_resource_never_escape(client, native, field, value):
    token, block = setup(client, native)
    block[field] = value
    result = _rpc(client, token, 'tools/call', {'name': 'get_grapheus_resource',
        'arguments': {**BASE, 'version_id': EXECUTION, 'vehicle_reference': True}}).json()['result']
    assert result['isError']
    assert 'secret-token' not in json.dumps(result) and 'https://private.test' not in json.dumps(result)


def test_combined_tagging_preserves_both_independent_blocks(client, native):
    token, block = setup(client, native)
    tagging = {'schema_version': 'grapheus.resource-tagging.v1', 'state': 'disabled'}
    native['routes'][('GET', RESOURCE + 'tagging/')] = tagging
    result = _call(client, token, 'get_grapheus_resource', {**BASE, 'version_id': EXECUTION,
        'vehicle_reference': True, 'tagging': True})
    assert result['vehicle_reference'] == block and result['tagging'] == tagging
    assert [call.method for call in native['calls']] == ['GET', 'GET', 'GET']


def test_no_mcp_write_or_human_token_preparation_is_advertised(client, native):
    token, _ = setup(client, native)
    tools = _rpc(client, token, 'tools/list').json()['result']['tools']
    names = [row['name'] for row in tools if 'vehicle_reference' in row['name']]
    assert names == []
    read = next(row for row in tools if row['name'] == 'get_grapheus_resource')
    assert read['inputSchema']['properties']['vehicle_reference']['default'] is False
    assert read['annotations']['readOnlyHint'] is True
