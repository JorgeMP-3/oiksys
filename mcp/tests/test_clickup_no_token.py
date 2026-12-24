"""The optional ClickUp credential must never gate MCP startup or unrelated tools."""
import pytest
from fastapi.testclient import TestClient

from plane_mcp.config import get_settings
from test_oauth import _call, _register, _rpc, _tokens


@pytest.mark.parametrize('path_kind', ['missing', 'directory'])
def test_mcp_starts_without_clickup_token_and_clickup_tools_fail_closed(
        monkeypatch, tmp_path, simulated_plane, path_kind):
    credential = tmp_path / 'clickup-token'
    if path_kind == 'directory':
        credential.mkdir()
    settings = get_settings()
    monkeypatch.setattr(settings, 'clickup_token_file', str(credential))
    monkeypatch.setattr(settings, 'clickup_state_dir', str(tmp_path / 'clickup-state'))
    # Enter lifespan after configuring the absent token: this exercises startup,
    # authenticated tool discovery and actual MCP calls with the production loader.
    from plane_mcp.main import app
    with TestClient(app, base_url='http://localhost:8000') as client:
        assert client.get('/healthz').json() == {'status': 'ok'}
        access = _tokens(client, _register(client), 'person-a')['access_token']
        catalog = _rpc(client, access, 'tools/list').json()['result']['tools']
        reads = {'list_clickup_hierarchy', 'list_clickup_tasks', 'get_clickup_task', 'list_clickup_task_comments'}
        assert {'preview_clickup_import', 'import_clickup_task', *reads} <= {t['name'] for t in catalog}
        for tool in catalog:
            if tool['name'] in reads:
                assert tool['annotations']['readOnlyHint'] is True
        before = len(simulated_plane['requests'])
        for name, extra in [('preview_clickup_import', {'task': 'abc809'}),
                            ('import_clickup_task', {'task': 'abc809', 'confirm_token': 'unused'}),
                            ('list_clickup_hierarchy', {'team_id': '1'}),
                            ('list_clickup_tasks', {'team_id': '1'}),
                            ('get_clickup_task', {'task': 'abc809'}),
                            ('list_clickup_task_comments', {'task': 'abc809'})]:
            result = _rpc(client, access, 'tools/call', {'name': name,
                'arguments': {'workspace_slug': 'demo', **extra}}).json()['result']
            assert result.get('isError') and 'clickup_credential_unavailable' in str(result)
            assert str(credential) not in str(result)
        assert len(simulated_plane['requests']) == before
        assert _call(client, access, 'whoami')['id'] == 'person-a'
        assert client.get('/healthz').status_code == 200
