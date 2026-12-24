"""Personal consent, native errors and partial audiovisual updates through MCP."""
import json

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import ValidationError
from sqlmodel import Session

from plane_mcp import plane, tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy
from plane_mcp.tools import audiovisual
from test_m2_tools import fake, invoke, action_rows, P, I, ITEM

ARGS = dict(workspace_slug='demo', project_id=P, work_item_id=I)
EMPTY = {'recording_assignment': None, 'platforms': [], 'sharepoint_url': ''}


def setup(fake, monkeypatch):
    audiovisual.register(fake.registry, fake.bridge)
    current, requests = dict(EMPTY), []
    def respond(request):
        assert request.url.path == ITEM + 'audiovisual/'
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        requests.append(request)
        if request.method == 'PATCH':
            current.update(json.loads(request.content))
        return httpx.Response(200, json=current)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return current, requests


def test_read_partial_edit_and_explicit_clear_preserve_unmentioned_fields(fake, monkeypatch):
    current, requests = setup(fake, monkeypatch)
    assert invoke(fake, 'get_work_item_audiovisual', **ARGS) == EMPTY
    first = {'recording_assignment': {'kind': 'member', 'member_id': I},
        'platforms': ['instagram', 'youtube'], 'sharepoint_url': 'https://example.sharepoint.com/video'}
    result = invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges.model_validate(first))
    assert result['result'] == first and result['undoable'] is False
    assert json.loads(requests[-1].content) == first
    update = audiovisual.AudiovisualChanges(recording_assignment={'kind': 'other'})
    invoke(fake, 'set_work_item_audiovisual', **ARGS, changes=update)
    assert json.loads(requests[-1].content) == {'recording_assignment': {'kind': 'other'}}
    assert current['platforms'] == first['platforms'] and current['sharepoint_url'] == first['sharepoint_url']
    cleared = invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges.model_validate(EMPTY))
    assert cleared['result'] == EMPTY
    rows = action_rows()
    assert len(rows) == 3 and all(row.status == 'applied' and row.undo_kind is None for row in rows)
    assert all('example.sharepoint.com' not in row.summary for row in rows)


def test_empty_changes_never_send_a_request_or_create_an_action(fake, monkeypatch):
    _, requests = setup(fake, monkeypatch)
    with pytest.raises(ToolError, match='at least one audiovisual field'):
        invoke(fake, 'set_work_item_audiovisual', **ARGS, changes=audiovisual.AudiovisualChanges())
    assert not requests and not action_rows()


@pytest.mark.parametrize('payload', [
    {'unknown': 'value'}, {'platforms': None}, {'platforms': ['unknown']},
    {'sharepoint_url': None}, {'sharepoint_url': 42},
    {'sharepoint_url': 'x' * 2049}, {'recording_assignment': 'other'},
    {'video_type': 'reel'}, {'video_type': 'vertical'}, {'publication_status': 'other'}, {'formats': ['horizonta']},
    {'recording_assignment': {'kind': 'member'}},
    {'recording_assignment': {'kind': 'member', 'member_id': 'bad'}},
    {'recording_assignment': {'kind': 'other', 'member_id': I}},
])
def test_typed_input_does_not_advertise_ambiguous_or_unknown_values(payload):
    with pytest.raises(ValidationError):
        audiovisual.AudiovisualChanges.model_validate(payload)


@pytest.mark.parametrize('level', ['read', 'none'])
def test_write_consent_is_checked_before_http_and_action_creation(fake, monkeypatch, level):
    _, requests = setup(fake, monkeypatch)
    with Session(_engine) as session:
        policy = session.get(AgentPolicy, 'person-a')
        policy.levels = json.dumps({'work': level})
        session.add(policy); session.commit()
    if level == 'read':
        assert invoke(fake, 'get_work_item_audiovisual', **ARGS) == EMPTY
        requests.clear()
    with pytest.raises(ToolError):
        invoke(fake, 'set_work_item_audiovisual', **ARGS,
            changes=audiovisual.AudiovisualChanges(platforms=['web']))
    assert not requests and not action_rows()


@pytest.mark.parametrize('status', [400, 403, 404])
def test_native_validation_or_access_failure_does_not_report_a_success(fake, monkeypatch, status):
    audiovisual.register(fake.registry, fake.bridge)
    calls = []
    def respond(request):
        calls.append(request)
        return httpx.Response(status, json={'detail': 'native rejection', 'private': 'must-not-leak'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    with pytest.raises(ToolError) as caught:
        invoke(fake, 'set_work_item_audiovisual', **ARGS,
            changes=audiovisual.AudiovisualChanges(platforms=['web']))
    assert len(calls) == 1 and 'must-not-leak' not in str(caught.value)
    row, = action_rows()
    assert row.status != 'applied'


def test_catalog_exposes_nested_partial_changes_and_structured_output(fake, client):
    with Session(_engine) as session:
        pair = tokens.issue_tokens(session, user_id='person-a', connection_id='connection', client_id='client',
            resource='http://localhost:8000/mcp', scope=tokens.SCOPE, auth_version=0)
        session.commit()
    response = client.post('/mcp', headers={'Authorization': 'Bearer ' + pair.access_token,
        'MCP-Protocol-Version': '2025-11-25', 'Accept': 'application/json, text/event-stream',
        'Content-Type': 'application/json'}, json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    catalog = {row['name']: row for row in response.json()['result']['tools']}
    for name in ('get_work_item_audiovisual', 'set_work_item_audiovisual'):
        assert catalog[name]['outputSchema']['type'] == 'object'
        assert 'Example:' in catalog[name]['description']
    schema = json.dumps(catalog['set_work_item_audiovisual']['inputSchema'])
    assert all(field in schema for field in ('recording_assignment', 'member_id', 'platforms', 'sharepoint_url', 'dealer_screen'))


def test_extra_fields_are_passed_with_typed_values_and_explicit_date_clear(fake, monkeypatch):
    current, requests = setup(fake, monkeypatch)
    values = {'model_name': 'Modelo sintético', 'video_type': 'Reel',
              'publication_status': 'Publicado', 'formats': ['Horizontal', '1080x1920'],
              'recording_date': '2026-10-30'}
    result = invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges.model_validate(values))
    assert result['result'] == {**EMPTY, **values}
    assert json.loads(requests[-1].content) == values
    invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges(recording_date=None))
    assert json.loads(requests[-1].content) == {'recording_date': None}
    assert current['model_name'] == values['model_name']


def test_recording_location_partial_write_and_clear(fake, monkeypatch):
    current, requests = setup(fake, monkeypatch)
    invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges(recording_location='Calle Sintética 1'))
    assert json.loads(requests[-1].content) == {'recording_location': 'Calle Sintética 1'}
    invoke(fake, 'set_work_item_audiovisual', **ARGS,
        changes=audiovisual.AudiovisualChanges(recording_location=''))
    assert current['recording_location'] == ''
