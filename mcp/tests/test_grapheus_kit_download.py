"""Complete kit receipts cross OAuth/MCP; capabilities never pass through compaction."""
import copy
import hashlib
import json
import time
import uuid

import pytest
from sqlmodel import Session, select
from test_m3_tools import native, BASE, AD  # noqa: F401
from test_oauth import _register, _tokens, _call, _rpc
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, AgentAction

PATH = f'/api/v1/workspaces/{BASE["workspace_slug"]}/projects/{BASE["project_id"]}/grapheus/resource-kits/{AD}/download-manifest/'
ARGS = {**BASE, 'version_id': AD}


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def receipt(count=1):
    now = int(time.time())
    members = sorted([{'version_id': str(uuid.uuid4()), 'title': f'Literal {i}', 'kind': 'reference',
        'status': 'approved', 'sha256': 'a' * 64, 'bytes': 10, 'mime': 'image/png',
        'allowed_uses': ['campaign'], 'distribution': 'downloadable', 'reason': None, 'label': None}
        for i in range(count)], key=lambda m: m['version_id'])
    manifest = {'schema_version': 'grapheus.resource-kit-download.v1', 'policy_version': 'grapheus.resource-export.v1',
        'scope': BASE, 'kit': {'kit_id': str(uuid.uuid4()), 'version_id': AD, 'title': 'Kit', 'client_ref': 'Cliente',
            'brand_ref': 'Marca', 'status': 'approved', 'resource_set_hash': digest(sorted([[m['version_id'], m['sha256']] for m in members]))},
        'members': members, 'offline_complete': True}
    return {'schema_version': manifest['schema_version'], 'download_id': str(uuid.uuid4()), 'issued_at': now,
        'expires_at': now + 120, 'expires_in': 120, 'manifest': manifest, 'manifest_sha256': digest(manifest),
        'downloads': [{'version_id': m['version_id'], 'download_path':
            f'/api/workspaces/{BASE["workspace_slug"]}/projects/{BASE["project_id"]}/grapheus/resources/{m["version_id"]}/download/?token=' + 's' * 1800 + '&kit=1',
            'expires_at': now + 120, 'expires_in': 120} for m in members]}


def test_eighty_members_and_long_signatures_survive_without_generic_compaction(client, native):
    value = receipt(80)
    native['routes'][('GET', PATH)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'download_grapheus_resource_kit', ARGS)
    assert result['manifest'] == value['manifest'] and result['manifest_sha256'] == value['manifest_sha256']
    assert len(result['downloads']) == 80
    for expected, projected in zip(value['downloads'], result['downloads']):
        assert projected['url'].endswith(expected['download_path']) and 'download_path' not in projected
    assert native['calls'][-1].url.path == PATH and native['calls'][-1].method == 'GET'
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


@pytest.mark.parametrize('level,allowed', [('none', False), ('read', True), ('write', True)])
def test_only_grapheus_read_consent_needed_and_checked_before_http(client, native, level, allowed):
    native['routes'][('GET', PATH)] = receipt()
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps({'work': 'none', 'grapheus': level})
        session.add(connection)
        session.commit()
    result = _rpc(client, token, 'tools/call', {'name': 'download_grapheus_resource_kit', 'arguments': ARGS}).json()['result']
    assert bool(result.get('isError')) is not allowed
    assert bool(native['calls']) is allowed


@pytest.mark.parametrize('change', ['scope', 'kit', 'hash', 'extra_bytes', 'duplicate', 'missing', 'foreign', 'external', 'expired', 'server_only_url', 'ttl', 'unordered'])
def test_malformed_foreign_or_partial_manifest_never_returns_capability(client, native, change):
    value = receipt(2)
    member = value['manifest']['members'][0]
    if change == 'scope':
        value['manifest']['scope'] = {**BASE, 'project_id': str(uuid.uuid4())}
    elif change == 'kit':
        value['manifest']['kit']['version_id'] = str(uuid.uuid4())
    elif change == 'hash':
        value['manifest_sha256'] = 'b' * 64
    elif change == 'extra_bytes':
        member['content_base64'] = 'never disclose'
    elif change == 'duplicate':
        value['downloads'][1] = copy.deepcopy(value['downloads'][0])
    elif change == 'missing':
        value['downloads'].pop()
    elif change == 'foreign':
        value['downloads'][0]['download_path'] = value['downloads'][0]['download_path'].replace(BASE['project_id'], str(uuid.uuid4()))
    elif change == 'external':
        value['downloads'][0]['download_path'] = 'https://untrusted.test/' + value['downloads'][0]['download_path']
    elif change == 'expired':
        value['expires_at'] = int(time.time()) - 1
    elif change == 'ttl':
        value['expires_in'] = 1000
    elif change == 'unordered':
        value['manifest']['members'].reverse()
    else:
        member.update(kind='font', mime='font/otf', allowed_uses=['render_internal'], distribution='server_only',
                      reason='render_internal', label='solo en el servidor', font_family=None)
        value['manifest']['offline_complete'] = False
    if change != 'hash':
        value['manifest_sha256'] = digest(value['manifest'])
    native['routes'][('GET', PATH)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _rpc(client, token, 'tools/call', {'name': 'download_grapheus_resource_kit', 'arguments': ARGS}).json()['result']
    assert result['isError']
    assert 'token=' not in json.dumps(result) and 'never disclose' not in json.dumps(result)


def test_mixed_server_only_font_is_complete_manifest_without_url_or_invented_license(client, native):
    value = receipt(2)
    member = value['manifest']['members'][0]
    member.update(kind='font', mime='font/otf', allowed_uses=['campaign'], distribution='server_only',
                  reason='font_install_permission_missing', label='solo en el servidor', font_family=None)
    value['manifest']['offline_complete'] = False
    value['downloads'].pop(0)
    value['manifest_sha256'] = digest(value['manifest'])
    native['routes'][('GET', PATH)] = value
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'download_grapheus_resource_kit', ARGS)
    assert result['manifest']['members'][0] == member and len(result['downloads']) == 1
    assert 'license' not in member and 'url' not in member
