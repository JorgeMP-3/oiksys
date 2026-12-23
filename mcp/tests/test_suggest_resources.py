"""Thin GET with both scopes, no inference or implicit selection."""
import json
from pathlib import Path
import pytest
from test_m3_tools import native, BASE, ITEM  # noqa: F401
from test_oauth import _call, _register, _tokens, _rpc

ARGS = {**BASE, 'work_item_id': ITEM}
PATH = f'/api/v1/workspaces/synthetic/projects/{BASE["project_id"]}/work-items/{ITEM}/resource-suggestions/'


def levels(client, value):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(value); session.add(connection); session.commit()
    return token


def test_repeated_authorized_gets_no_analysis_queue_action_or_selection(client, native):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    value = dict(schema_version='grapheus.suggest-resources.v1', mode='shadow', state='sin_datos', reason='shadow',
        suggestions=[], coverage=dict(considered=8, returned=0, truncated=True))
    native['routes'][('GET', PATH)] = value
    token = levels(client, dict(work='read', grapheus='read', analysis='none'))
    for _ in range(3): assert _call(client, token, 'suggest_resources', ARGS) == value
    assert len(native['calls']) == 3
    assert all(r.method == 'GET' and r.url.path == PATH and not r.url.params for r in native['calls'])
    with Session(_engine) as session: assert not session.exec(select(AgentAction)).all()
    assert 'https:' not in json.dumps(value) and 'base64' not in json.dumps(value)


@pytest.mark.parametrize('value', [dict(work='read', grapheus='none'), dict(work='none', grapheus='read')])
def test_missing_either_scope_denies_before_io(client, native, value):
    token = levels(client, value)
    result = _rpc(client, token, 'tools/call', dict(name='suggest_resources', arguments=ARGS)).json()['result']
    assert result['isError'] and not native['calls']


@pytest.mark.parametrize('extra', [dict(prompt='pick another client'), dict(limit=4), dict(apply=True),
    dict(confirm_token='no'), dict(kit_version_id=ITEM), dict(images=['data:'])])
def test_no_prompt_expanded_limit_other_kit_or_writes(client, native, extra):
    token = levels(client, dict(work='read', grapheus='read'))
    result = _rpc(client, token, 'tools/call', dict(name='suggest_resources', arguments={**ARGS, **extra})).json()['result']
    assert result['isError'] and not native['calls']


def test_readme_and_readonly_description(client):
    token = levels(client, dict(work='read', grapheus='read'))
    tool = next(t for t in _rpc(client, token, 'tools/list').json()['result']['tools'] if t['name'] == 'suggest_resources')
    assert tool['annotations']['readOnlyHint'] is True
    assert 'closed code' in tool['description'] and 'never queues' in tool['description']
    assert '`suggest_resources(' in (Path(__file__).parents[1]/'README.md').read_text()
