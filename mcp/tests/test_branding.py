"""Visible product name: OikSys in the metadata, new sessions and errors. Plane is not asked for it."""
from test_oauth import CLAUDE_CODE_CIMD, _rpc, _tokens, cimd_document  # noqa: F401  (fixture)
from test_nexo_oauth import INTERNAL, RESOURCE, nexo_enabled  # noqa: F401  (fixture)

METADATA = ('/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp',
            '/.well-known/oauth-protected-resource/nexo', '/.well-known/oauth-protected-resource/nexo/issues')


def initialize(client):
    issued = _tokens(client, CLAUDE_CODE_CIMD, 'person-a', redirect_uri='http://localhost:12345/callback')
    response = _rpc(client, issued['access_token'], 'initialize', {
        'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': {'name': 'test', 'version': '0'}})
    assert response.status_code == 200
    return response.json()['result']


def names(client):
    return [client.get(path).json()['resource_name'] for path in METADATA]


def test_name_reaches_metadata_and_new_sessions(client, cimd_document, simulated_plane):
    response = client.get('/marca')
    assert response.json() == {'nombre': 'OikSys'}
    assert response.headers['cache-control'] == 'public, max-age=30'
    assert names(client) == ['OikSys', 'OikSys', 'OikSys', 'OikSys Issues identity']
    result = initialize(client)
    assert result['serverInfo']['name'] == result['serverInfo']['title'] == 'OikSys'
    assert result['instructions'].startswith('"¿Qué tengo hoy?", what became of what you prepared: my_home. ')
    assert 'OikSys is the way into Empresa Ejemplo for its people and their agents.' in result['instructions']
    assert 'Nexo' not in result['instructions']
    assert not [r for r in simulated_plane['requests'] if r.url.path == '/api/oiksys/marca/']


def test_confidential_client_error_names_the_product(client, nexo_enabled):
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', 'wrong-synthetic-secret'), data={
        'grant_type': 'refresh_token', 'refresh_token': 'invented', 'resource': RESOURCE})
    assert response.status_code == 401 and response.json()['error'] == 'invalid_client'
    assert response.headers['www-authenticate'] == 'Basic realm="OikSys"'
    assert response.json()['error_description'] == 'OikSys confidential client authentication required'
