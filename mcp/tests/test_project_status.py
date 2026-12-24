import importlib.util
import json
from pathlib import Path

import pytest
from sqlmodel import Session, select

pytestmark = pytest.mark.oiksys_guard


def generator():
    spec = importlib.util.spec_from_file_location('status_generator', Path(__file__).parents[1] / 'tools/project-status/generate.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize('text', [
    'New ACME MOTORS integration', 'Private alias of Lucas', 'flota', 'coordinador', 'sub',
    'terminal', 'term_abc', 'cc1', 'cc5', 'cx4', 'cx7', 'Orca', 'sesión', 'cuenta',
    'mail person@example.test', 'phone +34 600 123 456', '555-1234', 'id 12345678-1234-1234-1234-123456789abc',
    'x' * 4097,
])
def test_forbidden_records_are_dropped(text):
    mod = generator()
    assert not mod.allowed({'kind': 'summary', 'text': text}, ['acme motors', 'private alias of lucas'])
    assert mod.allowed({'kind': 'summary', 'text': 'A new module is in progress'}, ['acme motors', 'private alias of lucas'])
    assert not mod.allowed({'kind': 'unexpected', 'text': 'Safe'}, ['acme motors'])


@pytest.mark.parametrize('text,blocked', [
    ('hasta', False), ('Hastalavista', False), ('Solo sta.', True), ('(STA)', True), ('sta-2', True),
    ('with ABC.', True), ('(ABC)', True), ('ABC-2', True), ('xxABCyy', False),
    ('Acme  Motors', True), ('ACMÉ\tMOTORS.', True), ('Acme Motorsports', False),
    ('SuperAcme Motors', False), ('Solo Marta Pérez.', True), ('Marta Perezosa', False),
])
def test_private_terms_match_whole_words_and_phrases(text, blocked):
    mod = generator()
    assert mod.allowed({'kind': 'summary', 'text': text}, ['sta', 'abc', 'acme motors', 'marta perez']) is not blocked


def test_collection_only_selected_sources_and_fields(tmp_path, monkeypatch):
    mod = generator()
    docs = {'MAPA.md': '## Piezas\n| Pieza | Dónde | Función | Conexiones | Hoy |\n|---|---|---|---|---|\n| [Safe](apps/safe.md) | hidden location | A function | hidden connection | Building |\n\n## Next\n',
            'apps/safe.md': '---\nnombre: Safe\nestado: building\n---\n**Status:** Building.\nHidden body.',
            'apps/other.md': '---\nnombre: Other\nestado: planned\n---\n**Estado:** Ready.\n'}
    monkeypatch.setattr(mod, 'git', lambda repo, rev, name: docs[name])
    monkeypatch.setattr(mod, 'app_paths', lambda repo, rev: ['apps/safe.md', 'apps/other.md'])
    summary = tmp_path / 'summary.json'
    summary.write_text(json.dumps({'version': 1, 'summary': ['Ready']}))
    rows = mod.collect(tmp_path, 'a' * 40, summary)
    assert rows[0] == {'kind': 'piece', 'name': 'Safe', 'function': 'A function', 'today': 'Building'}
    assert [r['status'] for r in rows if r['kind'] == 'app'] == ['Building.', 'Ready.']
    assert rows[-1] == {'kind': 'summary', 'text': 'Ready'}
    assert 'hidden' not in json.dumps(rows).lower()


def test_missing_or_unsafe_denylist_blocks_generation(tmp_path, monkeypatch):
    import sys
    mod = generator()
    clients, personal, output = (tmp_path / name for name in ('clients', 'personal', 'output'))
    monkeypatch.setattr(sys, 'argv', ['generate', '--repo', str(tmp_path), '--revision', 'a' * 40,
                         '--summary', str(tmp_path / 'summary'), '--client-denylist', str(clients),
                         '--personal-denylist', str(personal), '--output', str(output)])
    with pytest.raises(FileNotFoundError):
        mod.main()  # client list missing
    clients.write_text('Synthetic client\n')
    clients.chmod(0o600)
    with pytest.raises(FileNotFoundError):
        mod.main()  # personal list missing
    assert not output.exists()
    personal.write_text('Synthetic private term\n')
    personal.chmod(0o644)
    with pytest.raises(ValueError):
        mod.main()
    personal.chmod(0o600)
    monkeypatch.setattr(mod, 'collect', lambda *args: [
        {'kind': 'summary', 'text': 'Safe update'}, {'kind': 'summary', 'text': 'synthetic CLIENT update'}])
    mod.main()
    assert json.loads(output.read_text())['records'] == [{'kind': 'summary', 'text': 'Safe update'}]
    assert output.stat().st_mode & 0o777 == 0o600


def test_service_http_is_confined_and_audited(client, tmp_path, monkeypatch):
    from plane_mcp.config import get_settings
    from plane_mcp.main import mcp
    from plane_mcp.db import _engine
    from plane_mcp.models import ToolAudit
    import asyncio
    from mcp.server.mcpserver import MCPServer
    token = 'synthetic-service-token-' + 'a' * 32
    path = tmp_path / 'token'
    path.write_text(token)
    path.chmod(0o600)
    snapshot = tmp_path / 'status.json'
    snapshot.write_text(json.dumps({'version': 1, 'records': [{'kind': 'summary', 'text': 'Ready'}]}))
    monkeypatch.setattr(get_settings(), 'whatsapp_agent_token_file', str(path))
    monkeypatch.setattr(get_settings(), 'project_status_file', str(snapshot))
    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json, text/event-stream',
               'Content-Type': 'application/json', 'MCP-Protocol-Version': '2025-11-25'}
    def rpc(method, params=None):
        response = client.post('/mcp', headers=headers, json={'jsonrpc':'2.0', 'id':1, 'method':method, 'params':params or {}})
        assert response.status_code == 200, response.text
        return response.json()
    listed = rpc('tools/list')['result']['tools']
    assert [item['name'] for item in listed] == ['get_project_status']
    schema = listed[0]['inputSchema']
    assert set(schema['properties']) == {'query', 'project', 'app', 'topic', 'due_after', 'due_before', 'limit'}
    assert schema['properties']['limit']['maximum'] == 25
    assert schema['properties']['limit']['default'] == 10
    assert rpc('resources/list')['result']['resources'] == []
    assert rpc('resources/templates/list')['result']['resourceTemplates'] == []
    assert rpc('prompts/list')['result']['prompts'] == []
    assert 'error' in rpc('resources/read', {'uri':'ui://oiksys/piezas.html'})
    assert 'error' in rpc('prompts/get', {'name':'anything'})
    invalid_type = rpc('tools/call', {'name': 'get_project_status', 'arguments': {'query': {'private': 'synthetic-sensitive-value'}}})['result']
    assert invalid_type.get('isError')
    assert 'synthetic-sensitive-value' not in json.dumps(invalid_type)
    assert 'Invalid project status arguments.' in json.dumps(invalid_type)
    invalid = rpc('tools/call', {'name':'get_project_status', 'arguments':{'extra': 'synthetic'}})['result']
    assert invalid.get('isError')
    result = rpc('tools/call', {'name':'get_project_status', 'arguments':{}})['result']
    assert result['structuredContent']['records'][0]['text'] == 'Ready'
    assert result['structuredContent']['total'] == 1
    filtered = rpc('tools/call', {'name':'get_project_status', 'arguments':{'query': 'missing'}})['result']
    assert filtered['structuredContent']['records'] == []
    assert filtered['structuredContent']['total'] == 0
    all_tools = asyncio.run(MCPServer.list_tools(mcp.server))
    for tool in all_tools:
        if tool.name == 'get_project_status':
            continue
        result = rpc('tools/call', {'name':tool.name, 'arguments':{}})
        assert result.get('result', {}).get('isError') or 'error' in result, tool.name
    with Session(_engine) as session:
        audits = session.exec(select(ToolAudit)).all()
        assert any(a.tool == 'get_project_status' and a.result == 'ok' and a.plane_user_id == 'whatsapp-agent' for a in audits)
        assert len(audits) == len(all_tools) + 3
        assert any(a.tool == 'get_project_status' and a.result == 'denied' for a in audits)
        assert all(a.result == 'denied' for a in audits if a.tool != 'get_project_status')
    path.chmod(0o644)
    assert client.post('/mcp', headers=headers, json={'jsonrpc':'2.0', 'id':1, 'method':'tools/list'}).status_code == 401


def test_board_uses_same_gate_and_allowed_sources():
    mod = generator()
    terms = ['acme motors', 'private alias']
    def item(title, *, repo='oiksys-app', number=42, status='En curso', flota=None):
        return {'content': {'type':'Issue', 'repository':'example/'+repo, 'number':number, 'title':title},
                'status':status, 'flota':flota}
    rows = [item('Build the portal'), item('ACMÉ MOTORS portal'), item('Private alias'),
            item('Coordinador terminal'), item('Review cuenta'), item('cx7 Orca dispatch'),
            item('Build panel', flota='active'), item('Build panel', repo='private-repo'),
            item('Build panel', status='Unknown'), item('Call 555-1234')]
    assert mod.board_candidates(rows, terms, 'example', mod.CORE_REPOS) == [
        {'kind':'board','repo':'oiksys-app','number':42,'title':'Build the portal','status':'In progress'}]
    with pytest.raises(ValueError):
        mod.board_candidates([{}] * 10000, terms, 'example', mod.CORE_REPOS)


def test_milestone_date_validation(monkeypatch):
    mod = generator()
    class Result:
        stdout = '{"milestone":{"due_on":"2026-11-11T00:00:00Z"}}'
    monkeypatch.setattr(mod.subprocess, 'run', lambda *args, **kwargs: Result())
    assert mod.milestone_due('example', 'oiksys-app', 42) == '2026-11-11'
    Result.stdout = '{"milestone":null}'
    assert mod.milestone_due('example', 'oiksys-app', 42) is None
    Result.stdout = '{"milestone":{"due_on":"not-a-date"}}'
    with pytest.raises(ValueError):
        mod.milestone_due('example', 'oiksys-app', 42)


def test_service_token_is_rejected_on_all_non_mcp_routes(client, tmp_path, monkeypatch):
    from plane_mcp.config import get_settings
    from plane_mcp.main import app
    from starlette.routing import Mount
    token = 'synthetic-service-token-' + 'b' * 32
    path = tmp_path / 'token'
    path.write_text(token)
    path.chmod(0o600)
    monkeypatch.setattr(get_settings(), 'whatsapp_agent_token_file', str(path))
    headers = {'Authorization': 'Bearer ' + token}
    checked = set()
    for route in app.routes:
        route_path = getattr(route, 'path', '')
        if not route_path or route_path == '/mcp':
            continue
        route_path = route_path.replace('{path:path}', 'synthetic')
        if isinstance(route, Mount):
            route_path += '/synthetic'
        for method in getattr(route, 'methods', None) or {'GET', 'POST'}:
            response = client.request(method, route_path, headers=headers)
            assert response.status_code == 403, (method, route_path, response.status_code)
            if method != 'HEAD':
                assert response.json() == {'detail': 'Permission denied'}
            checked.add(route_path)
    # Eventos is conditionally mounted; it must remain closed when enabled later too.
    response = client.post('/internal/eventos/v1/recibir', headers=headers)
    assert response.status_code == 403 and response.json() == {'detail': 'Permission denied'}
    assert {'/marca', '/healthz', '/oauth/token', '/nexo/me', '/nexo/issues/me'} <= checked


def test_status_query_limits_and_due_dates(tmp_path, monkeypatch):
    from plane_mcp import project_status
    from plane_mcp.config import get_settings
    snapshot = tmp_path / 'snapshot.json'
    records = ([{'kind': 'board', 'repo': 'sample', 'title': f'Portal work {n}',
                 'target_date': '2026-11-12' if n % 2 else '2026-11-20'} for n in range(40)]
               + [{'kind': 'summary', 'text': 'Overview'}])
    snapshot.write_text(json.dumps({'version': 1, 'records': records}))
    monkeypatch.setattr(get_settings(), 'project_status_file', str(snapshot))
    result = project_status.read_snapshot()
    assert len(result['records']) == 10 and result['total'] == 41
    assert result['records'][0]['kind'] == 'summary'
    result = project_status.read_snapshot(query='portal', project='sample', topic='board', due_before='2026-11-15', limit=25)
    assert result['total'] == 20 and len(result['records']) == 20
    assert all(r['target_date'] == '2026-11-12' for r in result['records'])
    assert project_status.read_snapshot(query='absent')['total'] == 0
    assert len(project_status.read_snapshot(limit=25)['records']) == 25


def test_status_returns_only_generator_approved_records(tmp_path, monkeypatch):
    from plane_mcp import project_status
    from plane_mcp.config import get_settings
    mod = generator()
    unsafe = ['Synthetic Client', 'Private Person', 'flota', 'person@example.test',
              '+34 600 123 456', '12345678-1234-1234-1234-123456789abc']
    candidates = [{'kind': 'summary', 'text': text} for text in unsafe + ['Safe update']]
    approved = [r for r in candidates if mod.allowed(r, ['synthetic client', 'private person'])]
    snapshot = tmp_path / 'snapshot.json'
    snapshot.write_text(json.dumps({'version': 1, 'records': approved}))
    monkeypatch.setattr(get_settings(), 'project_status_file', str(snapshot))
    for query in [None, 'safe', *unsafe]:
        result = project_status.read_snapshot(query=query)
        assert all(record in approved for record in result['records'])
        assert not any(term in json.dumps(result) for term in unsafe)


def test_status_relevance_and_invalid_inputs(tmp_path, monkeypatch):
    from plane_mcp import project_status
    from plane_mcp.config import get_settings
    from mcp.server.mcpserver.exceptions import ToolError
    records = [{'kind': 'app', 'name': 'Portal', 'status': 'Ready'},
               {'kind': 'app', 'name': 'Portal', 'status': 'Portal portal ready'}]
    snapshot = tmp_path / 'snapshot.json'
    snapshot.write_text(json.dumps({'version': 1, 'records': records}))
    monkeypatch.setattr(get_settings(), 'project_status_file', str(snapshot))
    assert project_status.read_snapshot(query='PORTAL')['records'] == list(reversed(records))
    assert project_status.read_snapshot(app='portal', topic='app')['total'] == 2
    for kwargs in ({'limit': 26}, {'limit': 0}, {'due_after': '2026-99-01'},
                   {'due_after': '2026-11-12', 'due_before': '2026-11-11'}, {'topic': 'other'}):
        with pytest.raises(ToolError):
            project_status.read_snapshot(**kwargs)
