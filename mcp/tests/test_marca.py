"""Visible product name: read from Plane, kept 30 s, shown in new sessions and metadata."""
import pytest

from plane_mcp import marca
from test_oauth import CLAUDE_CODE_CIMD, _rpc, _tokens, cimd_document  # noqa: F401  (fixture)
from test_nexo_oauth import INTERNAL, RESOURCE, nexo_enabled  # noqa: F401  (fixture)

METADATA = ('/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp',
            '/.well-known/oauth-protected-resource/nexo', '/.well-known/oauth-protected-resource/nexo/issues')


@pytest.fixture(autouse=True)
def unread(simulated_plane):
    # These tests do read the name from the simulated Plane.
    marca.reset()


def initialize(client):
    issued = _tokens(client, CLAUDE_CODE_CIMD, 'person-a', redirect_uri='http://localhost:12345/callback')
    response = _rpc(client, issued['access_token'], 'initialize', {
        'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': {'name': 'test', 'version': '0'}})
    assert response.status_code == 200
    return response.json()['result']


def names(client):
    return [client.get(path).json()['resource_name'] for path in METADATA]


@pytest.mark.parametrize('nombre', marca.VALUES)
def test_both_names_reach_marca_metadata_and_new_sessions(client, cimd_document, simulated_plane, nombre):
    simulated_plane['marca']['nombre'] = nombre
    response = client.get('/marca')
    assert response.json() == {'nombre': nombre}
    assert response.headers['cache-control'] == 'public, max-age=30'
    assert names(client) == [nombre, nombre, nombre, f'{nombre} Issues identity']
    result = initialize(client)
    assert result['serverInfo']['name'] == result['serverInfo']['title'] == nombre
    assert result['instructions'].startswith(f'{nombre} is the Empresa Ejemplo hub for Plane, Analysis, Grapheus and CRM. ')
    assert 'Nexo' not in result['instructions'] if nombre == 'OikSys' else 'OikSys' not in result['instructions']


def test_name_is_read_once_per_ttl_and_switches_after_it(client, simulated_plane):
    requests = simulated_plane['requests']
    asked = lambda: sum(r.url.path == '/api/oiksys/marca/' for r in requests)
    assert client.get('/marca').json() == {'nombre': 'OikSys'}
    simulated_plane['marca']['nombre'] = 'Nexo'
    assert client.get('/marca').json() == {'nombre': 'OikSys'} and asked() == 1   # still within the TTL
    value, read_at = marca._cached
    marca._cached = (value, read_at - marca.TTL)                                    # the TTL has passed
    assert client.get('/marca').json() == {'nombre': 'Nexo'} and asked() == 2


@pytest.mark.parametrize('status, given', [(503, 'Nexo'), (200, 'nexo'), (200, None)])
def test_plane_down_or_odd_answer_reads_as_oiksys(client, simulated_plane, status, given):
    simulated_plane['marca'].update(status=status, nombre=given)
    assert client.get('/marca').json() == {'nombre': 'OikSys'}


def test_confidential_client_error_uses_the_last_name_read(client, nexo_enabled):
    import time
    marca._cached = ('Nexo', time.monotonic())
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', 'wrong-synthetic-secret'), data={
        'grant_type': 'refresh_token', 'refresh_token': 'invented', 'resource': RESOURCE})
    assert response.status_code == 401 and response.json()['error'] == 'invalid_client'
    assert response.headers['www-authenticate'] == 'Basic realm="Nexo"'
    assert response.json()['error_description'] == 'Nexo confidential client authentication required'
