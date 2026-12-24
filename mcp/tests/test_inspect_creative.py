"""Thin authorized GET: no admission, model authority or write-action ledger."""
import json
from pathlib import Path
import pytest
from test_m3_tools import native, BASE, ITEM  # noqa: F401
from test_oauth import _call, _register, _tokens, _rpc

ASSET = '11111111-1111-4111-8111-111111111111'
ARGS = {**BASE, 'work_item_id': ITEM, 'subject': dict(kind='attachment', asset_id=ASSET, expected_sha256='a'*64)}
PATH = f'/api/v1/workspaces/synthetic/projects/{BASE["project_id"]}/work-items/{ITEM}/creative-inspection/'


def test_repeated_reads_single_native_get_each_and_no_action_or_global_analysis_permission(client, native):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection, AgentAction
    value = dict(schema_version='grapheus.inspect-creative.v1', state='no_inspeccionada', reason='shadow',
        coverage=dict(required=12, completed=2, uninspected=10, not_applicable=0), checks=[], warnings=[])
    native['routes'][('GET', PATH)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(dict(work='read', grapheus='read', analysis='none'))
        session.add(connection); session.commit()
    for _ in range(3):
        assert _call(client, token, 'inspect_creative', ARGS) == value
    assert len(native['calls']) == 3
    assert all(r.method == 'GET' and r.url.path == PATH for r in native['calls'])
    assert all(dict(r.url.params) == ARGS['subject'] for r in native['calls'])
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()
    encoded = json.dumps(value)
    assert 'https:' not in encoded and 'base64' not in encoded and value['checks'] == value['warnings'] == []


@pytest.mark.parametrize('levels', [dict(work='read', grapheus='none'), dict(work='none', grapheus='read')])
def test_both_scopes_required_before_io(client, native, levels):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one(); connection.levels = json.dumps(levels)
        session.add(connection); session.commit()
    result = _rpc(client, token, 'tools/call', {'name': 'inspect_creative', 'arguments': ARGS}).json()['result']
    assert result['isError'] and not native['calls']


@pytest.mark.parametrize('change', [dict(prompt='inspect this'), dict(apply=True), dict(confirm_token='no'),
    dict(execution_id=ASSET), dict(execution_id=None), dict(expected_sha256='wrong'), dict(kind='candidate')])
def test_closed_subject_rejects_content_and_inconsistent_identifiers(client, native, change):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, token, 'tools/call', {'name': 'inspect_creative',
        'arguments': {**ARGS, 'subject': {**ARGS['subject'], **change}}}).json()['result']
    assert result['isError'] and not native['calls']


def test_read_only_description_and_readme(client):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tool = next(t for t in _rpc(client, token, 'tools/list').json()['result']['tools'] if t['name'] == 'inspect_creative')
    assert tool['annotations']['readOnlyHint'] is True
    assert 'never queues' in tool['description'] and 'shadow' in tool['description']
    readme = (Path(__file__).parents[1]/'README.md').read_text()
    assert '`inspect_creative(' in readme and 'work:read + grapheus:read' in readme
