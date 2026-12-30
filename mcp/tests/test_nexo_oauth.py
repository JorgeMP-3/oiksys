"""First-party Nexo isolation through the public OAuth and resource interfaces."""
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.permissions import LEGACY_APPROVAL_FIELD
from test_oauth import BASE, _pkce, _rpc, _tokens, _register, _authorize_params

INTERNAL = 'http://plane-mcp:8000'
RESOURCE = BASE + '/nexo'
CALLBACK = 'https://oiksys.example/auth/callback'
SECRET = 'synthetic-nexo-client-secret-32-characters'
PERSON = '11111111-1111-4111-8111-111111111111'


@pytest.fixture
def nexo_enabled(monkeypatch):
    monkeypatch.setattr(get_settings(), 'nexo_client_secret', SECRET)
    original = plane.transport
    pending = {}
    issued_levels = {}
    requests = []

    def respond(request):
        requests.append(request)
        if request.url.path.startswith('/auth/mcp/'):
            assert request.headers['authorization'] == 'Bearer ' + get_settings().service_secret
        if request.url.path == '/auth/mcp/nexo/requests/':
            data = json.loads(request.content)
            reference = 'synthetic-nexo-reference-' + data['state']
            pending[reference] = data
            return httpx.Response(201, json={'request': reference})
        if request.url.path == '/auth/mcp/exchange/':
            data = json.loads(request.content)
            if data['code'] in pending:
                grant = pending.pop(data['code'])
                assert grant['state'] == data['state']
                levels = {area: 'read' for area in ('work', 'structure', 'analysis', LEGACY_APPROVAL_FIELD)}
                if 'nexo.approve' in grant.get('scope', '').split():
                    levels[LEGACY_APPROVAL_FIELD] = 'approve'
                issued_levels.update(levels)
                return httpx.Response(200, json={'user_id': PERSON, 'token': 'synthetic-native-nexo',
                    'token_id': 'native-nexo-id', 'purpose': 'nexo',
                    'levels': levels,
                    'allow_delete': False})
        if request.url.path == '/auth/mcp/nexo/check/':
            return httpx.Response(200, json={'user_id': PERSON, 'can_approve': issued_levels.get(LEGACY_APPROVAL_FIELD) == 'approve'})
        if request.url.path == '/auth/mcp/nexo/section/':
            data = json.loads(request.content)
            assert request.headers['authorization'].startswith('Bearer ')
            assert data['token'] == 'synthetic-native-nexo' and data['token_id'] == 'native-nexo-id'
            return httpx.Response(200, json={'schema_version': 'nexo-me.v1',
                'user': {'id': PERSON, 'display_name': 'Native person', 'is_superuser': False},
                'workspace': {'slug': data['workspace'], 'role': 15}, 'projects': []})
        return original.handler(request)

    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return requests


def authorize(client, **overrides):
    verifier, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False, params={
        'response_type': 'code', 'client_id': 'nexo', 'redirect_uri': CALLBACK,
        'code_challenge': challenge, 'code_challenge_method': 'S256',
        'scope': 'nexo offline_access', 'resource': RESOURCE, 'state': 'nexo-browser-state', **overrides})
    return response, verifier


def exchange(client, **overrides):
    response, verifier = authorize(client, **overrides)
    assert response.status_code == 302, response.text
    reference = parse_qs(urlsplit(response.headers['location']).query)['request'][0]
    callback = client.get('/oauth/callback', follow_redirects=False, params={
        'state': client.cookies.get('plane_mcp_state'), 'code': reference})
    assert callback.status_code == 303, callback.text
    query = parse_qs(urlsplit(callback.headers['location']).query)
    assert query['iss'] == [BASE] and query['state'] == ['nexo-browser-state']
    return client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'authorization_code', 'code': query['code'][0], 'code_verifier': verifier,
        'redirect_uri': CALLBACK, 'resource': RESOURCE})


def test_fixed_confidential_client_gets_a_read_resource_token_not_a_mcp_token(client, nexo_enabled):
    response = exchange(client)
    assert response.status_code == 200, response.text
    pair = response.json()
    assert pair['scope'] == 'nexo' and pair['refresh_token']
    assert response.headers['cache-control'] == 'no-store'
    assert _rpc(client, pair['access_token'], 'tools/list').status_code in (401, 403)
    assert any(request.url.path == '/auth/mcp/nexo/requests/' for request in nexo_enabled)


def test_me_uses_native_identity_and_rejects_mcp_tokens(client, nexo_enabled):
    pair = exchange(client).json()
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200, response.text
    assert response.json()['user']['id'] == PERSON
    assert response.json()['workspace'] == {'slug': 'demo', 'role': 15}
    assert response.headers['cache-control'] == 'no-store'
    mcp_pair = _tokens(client, _register(client), 'person-a')
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + mcp_pair['access_token']})
    assert response.status_code == 401


def test_private_resource_has_no_redirects_cookie_auth_or_person_selector(client, nexo_enabled):
    pair = exchange(client).json()
    headers = {'Authorization': 'Bearer ' + pair['access_token']}
    assert client.get('/nexo/me', params={'workspace': 'demo'}, headers=headers).status_code == 401
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}).status_code == 401
    for path in ('/nexo/me/', '/nexo/me////', '/nexo/panel/'):
        response = client.get(INTERNAL + path, headers=headers, follow_redirects=False)
        assert response.status_code == 404 and 'location' not in response.headers
    assert client.post(INTERNAL + '/nexo/me', headers=headers).status_code == 405
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo', 'user_id': 'person-b'}, headers=headers)
    assert response.status_code == 400, response.text
    response = client.get(INTERNAL + '/nexo/me?workspace=demo&workspace=other', headers=headers)
    assert response.status_code == 400


def test_dcr_with_nexo_name_and_callback_still_uses_ordinary_consent(client, nexo_enabled, monkeypatch):
    from plane_mcp.config import get_settings
    monkeypatch.setattr(get_settings(), 'connect_enabled', True)
    cid = _register(client, redirect_uris=[CALLBACK], name='Nexo')
    _, challenge = _pkce()
    response = client.get('/oauth/authorize', follow_redirects=False,
        params=_authorize_params(cid, challenge, CALLBACK, purpose='nexo', verified='true'))
    assert response.status_code == 302
    calls = [request.url.path for request in nexo_enabled if request.url.path.startswith('/auth/mcp/')]
    assert calls == []
    assert 'Nexo' not in cid and cid != 'nexo'
    response = client.get('/oauth/authorize', follow_redirects=False,
        params=_authorize_params(cid, challenge, CALLBACK, scope='nexo', resource=RESOURCE))
    assert response.status_code == 400  # A DCR cannot enter the first-party resource.


@pytest.mark.parametrize('overrides', [
    {'redirect_uri': CALLBACK + '?other=1'}, {'redirect_uri': CALLBACK + '/'},
    {'redirect_uri': 'http://127.0.0.1:8787/auth/callback'},
])
def test_fixed_callback_cannot_be_replaced_or_extended(client, nexo_enabled, overrides):
    response, _ = authorize(client, **overrides)
    assert response.status_code == 400 and 'location' not in response.headers
    assert nexo_enabled == []


def test_loopback_callback_is_opt_in_and_its_port_is_exact(client, nexo_enabled, monkeypatch):
    uri = 'http://127.0.0.1:8787/auth/callback'
    monkeypatch.setattr(get_settings(), 'nexo_loopback_redirect_uri', uri)
    assert authorize(client, redirect_uri=uri)[0].status_code == 302
    response, _ = authorize(client, redirect_uri=uri.replace('8787', '8788'))
    assert response.status_code == 400 and 'location' not in response.headers


@pytest.mark.parametrize('overrides,error', [
    ({'scope': 'plane offline_access'}, 'invalid_scope'), ({'scope': 'nexo plane'}, 'invalid_scope'),
    ({'resource': BASE + '/mcp'}, 'invalid_target'), ({'code_challenge_method': 'plain'}, 'invalid_request'),
])
def test_authorize_cannot_escalate_or_drop_pkce(client, nexo_enabled, overrides, error):
    response, _ = authorize(client, **overrides)
    assert parse_qs(urlsplit(response.headers['location']).query)['error'] == [error]
    assert nexo_enabled == []


@pytest.mark.parametrize('auth,form', [(None, {'client_id': 'nexo'}),
    (('nexo', 'wrong-synthetic-secret'), {}), (('nexo', SECRET), {'client_id': 'other'})])
def test_confidential_authentication_is_required_and_not_public(client, nexo_enabled, auth, form):
    response = client.post(INTERNAL + '/oauth/token', auth=auth, data={
        'grant_type': 'refresh_token', 'refresh_token': 'invented', 'resource': RESOURCE, **form})
    assert response.status_code == 401 and response.json()['error'] == 'invalid_client'
    assert response.headers['www-authenticate'].startswith('Basic ')
    assert SECRET not in response.text
    response = client.post('/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': 'invented', 'resource': RESOURCE})
    assert response.status_code == 401


def test_refresh_rotates_and_reuse_revokes_the_whole_nexo_connection(client, nexo_enabled):
    original = exchange(client).json()
    def refresh(token, **extra):
        return client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
            'grant_type': 'refresh_token', 'refresh_token': token, 'resource': RESOURCE, **extra})
    assert refresh(original['refresh_token'], resource=BASE + '/mcp').status_code == 400
    assert refresh(original['refresh_token'], scope='plane').status_code == 400
    updated = refresh(original['refresh_token'])
    assert updated.status_code == 200 and updated.json()['refresh_token'] != original['refresh_token']
    assert refresh(original['refresh_token']).json()['error'] == 'invalid_grant'
    assert refresh(updated.json()['refresh_token']).status_code == 400
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
        headers={'Authorization': 'Bearer ' + updated.json()['access_token']}).status_code == 401


def test_revocation_is_authenticated_and_delivered_without_affecting_mcp(client, nexo_enabled, simulated_plane):
    pair = exchange(client).json()
    assert client.post(INTERNAL + '/oauth/revoke', data={'token': pair['refresh_token']}).status_code == 401
    assert client.post('/oauth/revoke', auth=('nexo', SECRET), data={'token': pair['refresh_token']}).status_code == 401
    response = client.post(INTERNAL + '/oauth/revoke', auth=('nexo', SECRET), data={'token': pair['refresh_token']})
    assert response.status_code == 200
    assert 'native-nexo-id' in simulated_plane['revoked']
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
        headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401
    mcp_pair = _tokens(client, _register(client), 'person-a')
    client.post(INTERNAL + '/oauth/revoke', auth=('nexo', SECRET), data={'token': mcp_pair['access_token']})
    assert _rpc(client, mcp_pair['access_token'], 'tools/list').status_code == 200


@pytest.mark.parametrize('endpoint', ['nexo/check', 'nexo/section'])
def test_plane_revocation_cuts_refresh_and_reads(client, nexo_enabled, monkeypatch, endpoint):
    pair = exchange(client).json()
    original = plane.transport
    def respond(request):
        if request.url.path == '/auth/mcp/' + endpoint + '/':
            return httpx.Response(401, json={'error': {'code': 'invalid_token'}})
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    if endpoint == 'nexo/section':
        assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
            headers={'Authorization': 'Bearer ' + pair['access_token']}).status_code == 401
    response = client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE})
    assert response.status_code == 400 and response.json()['error'] == 'invalid_grant'


@pytest.mark.parametrize('name', ['resultados', 'estudio', 'paid', 'recepcion'])
def test_sections_forward_only_the_fixed_read_and_preserve_native_data(client, nexo_enabled, monkeypatch, name):
    pair = exchange(client).json()
    original = plane.transport
    sent = []
    native = {'schema_version': 'nexo-estudio.v2' if name == 'estudio' else f'nexo-{name}.v1', 'workspace_slug': 'demo',
              'native': {'amount': '17.23', 'missing': None, 'observed_zero': 0}}
    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/':
            sent.append(json.loads(request.content))
            return httpx.Response(200, json=native)
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/' + name,
        params={'workspace': 'demo', 'project_id': '22222222-2222-4222-8222-222222222222'},
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json() == native
    assert sent[0]['section'] == name and sent[0]['workspace'] == 'demo'
    assert sent[0]['params'] == {'project_id': '22222222-2222-4222-8222-222222222222'}


@pytest.mark.parametrize('native_status,status,code', [
    (400, 400, 'invalid_request'), (404, 404, 'not_found'), (405, 405, 'method_not_allowed'),
    (403, 403, 'forbidden'), (429, 429, 'rate_limited'), (500, 503, 'section_unavailable')])
def test_native_errors_are_bounded_and_never_reflect_credentials(client, nexo_enabled, monkeypatch, native_status, status, code):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(native_status, json={'error': SECRET + ' synthetic-native-nexo'})))
    response = client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == status and response.json() == {'error': {'code': code}}
    assert SECRET not in response.text and 'synthetic-native-nexo' not in response.text


@pytest.mark.parametrize('name,query,payload', [
    ('hoy-jev', {'project_id': PERSON},
     {'schema_version': 'nexo-hoy-jev.v1', 'workspace_slug': 'demo', 'items': [], 'more': False,
      'availability': {'ad_review': {'state': 'unavailable', 'reason': 'read_limit'}}}),
    ('estudio', {'project_ids': '22222222-2222-4222-8222-222222222222', 'mine': '1',
                 'kind': 'video', 'cursor_pending': 'opaque-pending'},
     {'schema_version': 'nexo-estudio.v2', 'generated_at': '2026-10-21T00:00:00Z',
      'filters': {'project_ids': [], 'assignee_ids': [], 'kind': 'video'},
      'pending': [], 'to_review': [], 'performance': [],
      'next_cursor': {'pending': None, 'to_review': None, 'performance': None}}),
    ('paid', {'assignee_ids': PERSON, 'cursor_ready_to_publish': 'opaque-ready',
              'cursor_offer_alerts': 'opaque-offers:signed.-'},
     {'schema_version': 'nexo-paid.v1', 'generated_at': '2026-10-21T00:00:00Z',
      'platforms': {'meta': 'available', 'google': 'coming', 'tiktok': 'coming'},
      'ready_to_publish': [], 'stats': [], 'alerts': {'state': 'unavailable', 'reason': 'flag_disabled'},
      'offer_alerts': [{'work_item': {'id': PERSON, 'name': 'Oferta vencida'},
                        'state': 'vencida', 'valid_until': '2026-10-01', 'active_ads': 12,
                        'ads': [{'id': 'native-ad', 'name': 'Anuncio', 'href': '/anuncios/'}]}],
      'next_cursor': {'ready_to_publish': None, 'stats': None, 'alerts': None, 'offer_alerts': 'next-offers'}}),
    ('recepcion', {'project_ids': '22222222-2222-4222-8222-222222222222', 'cursor_items': 'opaque-items'},
     {'schema_version': 'nexo-recepcion.v1', 'generated_at': '2026-10-21T00:00:00Z', 'workspace_slug': 'demo',
      'filters': {'project_ids': ['22222222-2222-4222-8222-222222222222']}, 'total': 0, 'items': [],
      'next_cursor': {'items': None}}),
    ('resultados', {'project_id': '22222222-2222-4222-8222-222222222222', 'granularity': 'week'},
     {'schema_version': 'nexo-resultados.v1', 'workspace_slug': 'demo',
      'report': {'sources': [{'name': 'literal-source'}], 'totals': [{'unit': 'lead', 'series': {'current': []}}]}}),
    ('notificaciones', {},
     {'schema_version': 'nexo-notificaciones.v1', 'generated_at': '2026-10-21T00:00:00Z', 'workspace_slug': 'demo',
      'unread': {'total': 1, 'mentions': 0}, 'href': '/demo/notifications/',
      'items': [{'id': PERSON, 'kind': 'state', 'verb': 'updated', 'value': 'Revisión', 'actor': None,
                 'work_item': {'id': PERSON, 'key': 'ABC-1', 'name': 'Pieza', 'href': '/demo/browse/ABC-1/'},
                 'project': {'id': PERSON, 'identifier': 'ABC', 'name': 'Cliente'},
                 'created_at': '2026-10-21T00:00:00Z', 'read': False}]}),
    ('avisos', {},
     {'schema_version': 'nexo-avisos.v1', 'generated_at': '2026-10-21T00:00:00Z', 'workspace_slug': 'demo',
      'period': {'from': '2026-09-22', 'to': '2026-10-21'}, 'inbox': {'count': 4, 'more': False},
      'to_review': {'count': 50, 'more': True}, 'ready_to_publish': {'count': 0, 'more': False},
      'alerts': {'state': 'unavailable', 'reason': 'flag_disabled'}, 'offer_alerts': {'state': 'unavailable'}}),
])
def test_final_section_contracts_pass_through_without_wrapping_or_recalculation(client, nexo_enabled, monkeypatch, name, query, payload):
    pair = exchange(client).json()
    original, sent = plane.transport, []
    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/':
            sent.append(json.loads(request.content))
            return httpx.Response(200, json=payload)
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/' + name, params={'workspace': 'demo', **query},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json() == payload
    assert sent[0]['params'] == query and 'user_id' not in sent[0]


@pytest.mark.parametrize('query', [{'mine': '1'}, {'assignee_ids': PERSON}, {'from': '2026-10-01', 'to': '2026-10-02'},
    {'kind': 'all'}, {'cursor_pending': 'x'}, {'user_id': PERSON}])
def test_reception_accepts_only_projects_and_its_cursor(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/recepcion', params={'workspace': 'demo', **query},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400 and response.json() == {'error': {'code': 'invalid_request'}}


def test_reception_from_another_workspace_is_not_relayed(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    original = plane.transport
    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/':
            return httpx.Response(200, json={'schema_version': 'nexo-recepcion.v1', 'workspace_slug': 'other', 'items': []})
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/recepcion', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 503 and response.json() == {'error': {'code': 'section_unavailable'}}


@pytest.mark.parametrize('status,code', [(400, 'invalid_cursor'), (409, 'read_limit'), (409, 'read_conflict')])
def test_closed_native_errors_keep_their_code(client, nexo_enabled, monkeypatch, status, code):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(status, json={'error': {'code': code}})))
    response = client.get(INTERNAL + '/nexo/resultados', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == status and response.json() == {'error': {'code': code}}


def test_forbidden_department_does_not_revoke_identity_or_refresh(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    original = plane.transport
    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/' and json.loads(request.content)['section'] == 'paid':
            return httpx.Response(403, json={'error': {'code': 'forbidden'}})
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    headers = {'Authorization': 'Bearer ' + pair['access_token']}
    assert client.get(INTERNAL + '/nexo/paid', params={'workspace': 'demo'}, headers=headers).status_code == 403
    assert client.get(INTERNAL + '/nexo/me', params={'workspace': 'demo'}, headers=headers).status_code == 200
    assert client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data={
        'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE}).status_code == 200


def test_native_refresh_failure_is_fail_closed_without_consuming_the_refresh(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    original = plane.transport
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(503, json={'error': 'unavailable'})))
    form = {'grant_type': 'refresh_token', 'refresh_token': pair['refresh_token'], 'resource': RESOURCE}
    assert client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data=form).status_code == 503
    monkeypatch.setattr(plane, 'transport', original)
    assert client.post(INTERNAL + '/oauth/token', auth=('nexo', SECRET), data=form).status_code == 200


def test_secret_file_and_loopback_settings_fail_closed_without_printing_the_secret(tmp_path):
    from plane_mcp.config import Settings
    secret_file = tmp_path / 'nexo-secret'
    secret_file.write_text(SECRET)
    secret_file.chmod(0o600)
    settings = Settings(nexo_client_secret_file=str(secret_file))
    assert settings.nexo_client_secret == SECRET and SECRET not in repr(settings)
    for uri in ('https://evil.example/auth/callback', 'http://127.0.0.1:8787/auth/callback?x=1',
                'http://user@127.0.0.1/auth/callback', 'http://127.0.0.1:bad/auth/callback'):
        with pytest.raises(ValueError):
            Settings(nexo_loopback_redirect_uri=uri)


def test_old_today_read_has_retired(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/hoy', params={'workspace': 'demo'},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 410 and response.json() == {'error': {'code': 'section_retired'}}


@pytest.mark.parametrize('name', ['me', 'estudio', 'resultados', 'recepcion', 'notificaciones', 'avisos'])
def test_offer_alert_cursor_is_paid_only(client, nexo_enabled, monkeypatch, name):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/' + name,
        params={'workspace': 'demo', 'cursor_offer_alerts': 'opaque-offers:signed.-'},
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400 and response.json() == {'error': {'code': 'invalid_request'}}


@pytest.mark.parametrize('name', ['notificaciones', 'avisos'])
@pytest.mark.parametrize('query', [{'project_id': '22222222-2222-4222-8222-222222222222'}, {'mine': '1'}, {'user_id': PERSON}])
def test_home_reads_take_no_filters_and_forward_nothing(client, nexo_enabled, monkeypatch, name, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/' + name, params={'workspace': 'demo', **query},
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400 and response.json() == {'error': {'code': 'invalid_request'}}


@pytest.mark.parametrize('name', ['notificaciones', 'avisos', 'hoy-jev'])
def test_home_reads_from_another_workspace_are_not_relayed(client, nexo_enabled, monkeypatch, name):
    pair = exchange(client).json()
    original = plane.transport
    def respond(request):
        if request.url.path == '/auth/mcp/nexo/section/':
            return httpx.Response(200, json={'schema_version': f'nexo-{name}.v1', 'workspace_slug': 'other'})
        return original.handler(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/' + name, params={'workspace': 'demo'},
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 503 and response.json() == {'error': {'code': 'section_unavailable'}}


def test_offer_alert_cursor_cannot_be_repeated(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/paid?workspace=demo&cursor_offer_alerts=one&cursor_offer_alerts=two',
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400 and response.json() == {'error': {'code': 'invalid_request'}}


@pytest.mark.parametrize('query', [{'mine': '1'}, {'cursor_items': 'x'}, {'project_ids': PERSON}, {'user_id': PERSON}])
def test_today_jev_accepts_only_single_project(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/hoy-jev', params={'workspace': 'demo', **query},
                          headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400 and response.json() == {'error': {'code': 'invalid_request'}}
