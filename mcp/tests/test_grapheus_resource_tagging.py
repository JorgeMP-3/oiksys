"""Person-scoped optional reads and confirmed, audited draft decisions only."""
import hashlib
import json
from uuid import uuid4

from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import AgentAction
from test_m3_tools import native, BASE, PROJECT, EXECUTION  # noqa: F401
from test_oauth import _register, _tokens, _call, _rpc

PATH = f'/api/v1/workspaces/synthetic/projects/{PROJECT}/grapheus/resources/{EXECUTION}/'


def setup(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    suggestion = dict(status='draft', tags=[dict(value='color:red', field='color', question_ids=['color'])], kind='image')
    native['routes'][('GET', PATH)] = {'resource': {'version_id': EXECUTION, 'status': 'draft'}}
    report = dict(schema_version='grapheus.resource-tagging.v1', resource=dict(version_id=EXECUTION,
        source_sha256='a'*64, metadata_sha256='b'*64), suggestion=suggestion, state='suggested', calls=[],
        permissions=dict(can_accept=True, can_dismiss=True))
    native['routes'][('GET', PATH + 'tagging/')] = report
    body = dict(request_id=str(uuid4()), action='accept', expected_source_sha256='a'*64,
        expected_metadata_sha256='b'*64,
        expected_suggestion_sha256=hashlib.sha256(json.dumps(suggestion, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest(),
        selected_tags=['color:red'], selected_kind=None)
    return token, body, report


def test_optional_tagging_keeps_existing_read_and_full_evidence(client, native):
    token, _, report = setup(client, native)
    _call(client, token, 'get_grapheus_resource', {**BASE, 'version_id': EXECUTION})
    assert native['calls'][-1].url.path == PATH
    assert not any(call.url.path.endswith('/tagging/') for call in native['calls'])
    value = _call(client, token, 'get_grapheus_resource', {**BASE, 'version_id': EXECUTION, 'tagging': True})
    assert value['tagging'] == report
    assert [call.method for call in native['calls'][-2:]] == ['GET', 'GET']
    assert not any(call.method == 'POST' for call in native['calls'])


def test_person_confirmation_precedes_draft_write_and_action_is_audited(client, native):
    token, body, _ = setup(client, native)
    args = {**BASE, 'version_id': EXECUTION, 'body': body}
    preview = _call(client, token, 'decide_grapheus_resource_tagging', args)
    assert preview['status'] == 'preview' and preview['preview']['creates_draft'] is True
    assert not any(call.method == 'POST' for call in native['calls'])
    native['routes'][('POST', PATH + 'tagging/commands/')] = dict(schema_version='grapheus.resource-tagging.v1',
        action='accept', source_version_id=EXECUTION, resource=dict(version_id=str(uuid4()), status='draft'))
    value = _call(client, token, 'decide_grapheus_resource_tagging', {**args, 'confirm_token': preview['confirm_token']})
    assert value['result']['resource']['status'] == 'draft'
    assert json.loads(native['calls'][-1].content) == body
    assert native['calls'][-1].url.path == PATH + 'tagging/commands/'
    with Session(_engine) as session:
        action = session.exec(select(AgentAction)).one()
        assert action.user_id == 'person-a' and action.entity_id == EXECUTION and action.status == 'applied'


def test_stale_and_extra_fields_never_write(client, native):
    token, body, report = setup(client, native)
    args = {**BASE, 'version_id': EXECUTION, 'body': {**body, 'unknown': True}}
    value = _rpc(client, token, 'tools/call', dict(name='decide_grapheus_resource_tagging', arguments=args)).json()['result']
    assert value['isError'] is True
    value = _rpc(client, token, 'tools/call', dict(name='decide_grapheus_resource_tagging',
        arguments={**args, 'body': {**body, 'selected_tags': ['color:invented']}})).json()['result']
    assert value['isError'] is True
    report['resource']['source_sha256'] = 'c'*64
    value = _rpc(client, token, 'tools/call', dict(name='decide_grapheus_resource_tagging',
        arguments={**args, 'body': body})).json()['result']
    assert value['isError'] is True
    assert not any(call.method == 'POST' for call in native['calls'])
