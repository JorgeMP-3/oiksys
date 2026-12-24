"""Thin guide across OAuth/MCP/Plane; authorization happens before any I/O."""
import ast
import json
from pathlib import Path

import pytest
from test_m3_tools import native, BASE, ITEM  # noqa: F401
from test_oauth import _call, _register, _tokens, _rpc

ARGS = {**BASE, 'work_item_id': ITEM}
PATH = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/issues/{ITEM}/grapheus/piece-guide/"


def test_read_tool_single_get_preserves_native_guide_and_never_records_action(client, native):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    literal = 'Revisión literal: CO₂, TAE y cifras sin traducir ni recortar. ' * 40
    guide = {'schema_version': 'grapheus.piece-guide.v1', 'legal': {'legal_status': 'descuadre'},
        'offer': {'revision': 7, 'doubt_fields': ['tae_pct'], 'checks': [{'code': 'provided_legal_mismatch'}]},
        'next_step_policy': 'grapheus.piece-guide.next-step.v2',
        'next_step': {'tool': 'get_offer_sheet', 'arguments': ARGS, 'por_qué': literal,
                      'kind': 'read', 'requires_person_confirmation': False}}
    native['routes'][('GET', PATH)] = guide
    token = _tokens(client, _register(client), 'person-a')['access_token']
    assert _call(client, token, 'get_piece_guide', ARGS) == guide
    assert [(r.method, r.url.path, r.url.query) for r in native['calls']] == [('GET', PATH, b'')]
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


@pytest.mark.parametrize('policy', [None, 'work-item-video-source.v1'])
@pytest.mark.parametrize('levels,allowed', [
    ({'work': 'read', 'grapheus': 'none'}, False),
    ({'work': 'none', 'grapheus': 'read'}, False),
    ({'work': 'none', 'grapheus': 'none'}, False),
    ({'work': 'read', 'grapheus': 'read'}, True)])
def test_conexiones_both_read_scopes_required_before_plane_io(client, native, levels, allowed, policy):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentConnection
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(levels)
        session.add(connection)
        session.commit()
    value = _rpc(client, token, 'tools/call', {'name': 'get_piece_guide', 'arguments': {**ARGS, **({'policy': policy} if policy else {})}}).json()['result']
    assert bool(value.get('isError')) is not allowed
    assert bool(native['calls']) is allowed


def test_conexiones_read_annotation_confirmation_description_and_readme(client):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tool = next(t for t in _rpc(client, token, 'tools/list').json()['result']['tools'] if t['name'] == 'get_piece_guide')
    assert tool['annotations']['readOnlyHint'] is True
    text = 'next_step es una sugerencia; la escritura solo tras confirmación explícita y con su preview'
    assert text in tool['description']
    assert set(tool['inputSchema']['properties']) == {'workspace_slug', 'project_id', 'work_item_id', 'policy'}
    assert text in (Path(__file__).parents[1] / 'README.md').read_text()


@pytest.mark.parametrize('tool', ['prepare_work_item_video_upload', 'prepare_work_item_video_source_upload',
                                'submit_work_item_video_for_review', 'decide_work_item_video_review'])
def test_video_write_hint_is_returned_without_executing_it(client, native, tool):
    from sqlmodel import Session, select
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentAction
    guide = {'schema_version': 'grapheus.piece-guide.v1', 'next_step_policy': 'grapheus.piece-guide.next-step.v2',
        'piece': {'kind': 'video', 'supported': True}, 'video': {'supported': True, 'complete': False},
        'next_step': {'tool': tool, 'arguments': ARGS, 'kind': 'write',
                      'requires_person_confirmation': True, 'por_qué': 'Confirmación humana requerida.'}}
    native['routes'][('GET', PATH)] = guide
    token = _tokens(client, _register(client), 'person-a')['access_token']
    assert _call(client, token, 'get_piece_guide', ARGS) == guide
    assert [(r.method, r.url.path) for r in native['calls']] == [('GET', PATH)]
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


def test_closed_next_step_tools_exist_and_match_read_write_policy(client):
    path = Path(__file__).resolve().parents[3] / 'plane/overlay-api/adds/apps/api/plane/utils/grapheus_piece_guide.py'
    if not path.exists():
        pytest.skip('cross-check with the Plane overlay needs the full repository checkout')
    tree = ast.parse(path.read_text())
    policy = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign)
                  and any(isinstance(t, ast.Name) and t.id == 'NEXT_STEPS' for t in n.targets))
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tools = {t['name']: t for t in _rpc(client, token, 'tools/list').json()['result']['tools']}
    for name, entry in policy.items():
        assert tools[name]['annotations']['readOnlyHint'] is (entry['kind'] == 'read')
        assert entry['requires_person_confirmation'] is (entry['kind'] == 'write')
