"""A real SDK client over HTTP -> MCP -> Django/Postgres -> private Grapheus catalog."""
import asyncio
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import time
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from test_oauth import _register, _pkce, _authorize_params, RESOURCE, CLAUDE_CALLBACK

pytestmark = pytest.mark.skipif(not os.environ.get('MCP_GRAPHEUS_LIBRARY_E2E'),
                              reason='private Django + Grapheus HTTP catalog required')


def authorize(client, fixture):
    client_id = _register(client)
    verifier, challenge = _pkce()
    redirect = client.get('/oauth/authorize', params=_authorize_params(client_id, challenge), follow_redirects=False)
    assert redirect.status_code == 302
    consent_url = redirect.headers['location']
    with httpx.Client(timeout=30, trust_env=False, follow_redirects=False) as browser:
        browser.cookies.set(fixture['cookie_name'], fixture['session_cookie'])
        screen = browser.get(consent_url)
        assert screen.status_code == 200
        csrf = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', screen.text)[1]
        accepted = browser.post(consent_url, data={
            'request': parse_qs(urlsplit(consent_url).query)['request'][0],
            'csrfmiddlewaretoken': csrf, 'decision': 'allow', 'work': 'read',
            'structure': 'read', 'analysis': 'read', 'grapheus': 'write'})
        assert accepted.status_code == 200 and 'refresh' in accepted.headers
    callback = client.get(accepted.headers['refresh'].split('url=', 1)[1], follow_redirects=False)
    assert callback.status_code == 303
    minted = client.post('/oauth/token', data={
        'grant_type': 'authorization_code', 'code': parse_qs(urlsplit(callback.headers['location']).query)['code'][0],
        'code_verifier': verifier, 'client_id': client_id, 'redirect_uri': CLAUDE_CALLBACK, 'resource': RESOURCE})
    assert minted.status_code == 200
    return minted.json()['access_token']


async def journey(url, token, fixture):
    import httpx2
    from mcp import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    base = {'workspace_slug': fixture['workspace_slug'], 'project_id': fixture['project_id']}
    async with httpx2.AsyncClient(headers={'Authorization': 'Bearer ' + token}, trust_env=False) as http:
        async with streamable_http_client(url, http_client=http) as streams:
            async with ClientSession(streams[0], streams[1]) as sdk:
                await sdk.initialize()
                tools = await sdk.list_tools()
                assert 'register_grapheus_resource' in {tool.name for tool in tools.tools}

                async def call(name, args):
                    reply = await sdk.call_tool(name, args)
                    assert not reply.is_error, reply
                    return reply.structured_content

                args = {**base, 'source_asset_id': fixture['source_asset_id'], 'title': 'Synthetic design review',
                        'kind': 'template', 'tags': ['revisar-diseño']}
                resource = await call('register_grapheus_resource', args)
                replay = await call('register_grapheus_resource', args)
                version = resource['result']['resource']['version_id']
                assert replay['result']['resource']['version_id'] == version
                listing = await call('list_grapheus_resources', {**base, 'filters': {'tag': 'revisar-diseño', 'status': 'draft'}})
                assert [row['version_id'] for row in listing['results']] == [version]
                approval = {**base, 'version_id': version, 'action': 'approve', 'expected_status': 'draft'}
                for _ in range(2):
                    approved = await call('command_grapheus_resource', approval)
                    assert approved['result']['resource']['status'] == 'approved'
                kit_args = {**base, 'request_id': str(uuid4()), 'title': 'Synthetic kit', 'member_version_ids': [version]}
                kit = await call('create_grapheus_resource_kit', kit_args)
                kit_replay = await call('create_grapheus_resource_kit', kit_args)
                assert kit['result']['kit']['version_id'] == kit_replay['result']['kit']['version_id']
                config = await call('get_grapheus_project_settings', base)
                mapping = {**base, 'request_id': str(uuid4()), 'expected_revision': config['revision'],
                           'changes': {'workflow_mapping': {'briefing': fixture['state_id']}}}
                changed = await call('update_grapheus_project_settings', mapping)
                repeated = await call('update_grapheus_project_settings', mapping)
                assert repeated['result']['revision'] == changed['result']['revision']
                runner = {**base, 'request_id': str(uuid4()), 'expected_revision': changed['result']['revision'], 'runner_id': 'default'}
                selected = await call('set_grapheus_project_runner', runner)
                repeated = await call('set_grapheus_project_runner', runner)
                assert repeated['result']['revision'] == selected['result']['revision']
                assert selected['result']['settings']['workflow_mapping'] == mapping['changes']['workflow_mapping']
                assert (await call('undo_change', {'action_id': selected['action_id']}))['status'] == 'undone'
                after = await call('get_grapheus_project_settings', base)
                assert after['settings']['conversation_runner_id'] is None
                assert after['settings']['workflow_mapping'] == mapping['changes']['workflow_mapping']
                changes = await call('list_my_changes', {})
                assert {row['tool'] for row in changes['changes']} >= {
                    'register_grapheus_resource', 'command_grapheus_resource', 'create_grapheus_resource_kit',
                    'update_grapheus_project_settings', 'set_grapheus_project_runner'}


def test_sdk_library_configuration_and_undo_round_trip(client, monkeypatch):
    fixture = json.loads(Path(os.environ['MCP_M3_NATIVE_FIXTURE']).read_text())
    native_url = os.environ['MCP_M3_NATIVE_URL']
    monkeypatch.setattr(plane, 'transport', None)
    monkeypatch.setattr(get_settings(), 'plane_base_url', native_url)
    monkeypatch.setattr(get_settings(), 'plane_public_url', native_url)
    token = authorize(client, fixture)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    url = f'http://127.0.0.1:{port}'
    env = {**os.environ, 'PLANE_MCP_PLANE_BASE_URL': native_url, 'PLANE_MCP_PLANE_PUBLIC_URL': native_url}
    process = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'plane_mcp.main:app', '--host', '127.0.0.1',
                                '--port', str(port), '--no-access-log'], env=env)
    try:
        deadline = time.monotonic() + 20
        with httpx.Client(trust_env=False) as http:
            while True:
                try:
                    if http.get(url + '/.well-known/oauth-authorization-server').status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                assert process.poll() is None and time.monotonic() < deadline
                time.sleep(0.1)
        asyncio.run(journey(url + '/mcp', token, fixture))
    finally:
        process.terminate()
        process.wait(timeout=10)
