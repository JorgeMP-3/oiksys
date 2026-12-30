"""A company the day it is installed: the owner connects their agent, it says who they are, and nothing speaks of what the
company does not have. The whole way, from the registration of the program to the cut. Invented people."""
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import connect, installation, mcp_server, tokens
from plane_mcp.db import _engine
from plane_mcp.main import mcp
from plane_mcp.models import AgentConnection
from plane_mcp.oiksys_permissions import PermissionClient
from test_agent_connections import MARTA, Portal, ask, portal  # noqa: F401 (fixture)
from test_connect import connect_fixture  # noqa: F401 (fixture)
from test_oauth import _authorize_params, _pkce, _register

pytestmark = pytest.mark.oiksys_guard
LOOPBACK = 'http://127.0.0.1:4567/callback'
ELSEWHERE = r'(?i)plane|anuncios|\bads?\b|\bcrm\b|clickup|tableros'
HEADERS = {'Origin': tokens.issuer()}


@pytest.fixture
def company(client, portal, connect_fixture, monkeypatch):  # noqa: F811
    _, sign = connect_fixture
    monkeypatch.setattr(installation, 'PLANE', False)
    monkeypatch.setattr(mcp.server._lowlevel_server, 'instructions', mcp_server.instructions())
    given = {'mcp': {'leer': '*'}}

    async def permitted(person):
        async with httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(portal)) as http:
            snapshot = await PermissionClient(http).snapshot(person)
        return snapshot and type(snapshot)(snapshot.etag, given, snapshot.role)
    monkeypatch.setattr(connect, 'permitted', permitted)

    class Company:
        permissions = given

        def receive(self, name='Claude Code', person=MARTA):
            self.client_id = _register(client, ('http://127.0.0.1/callback',), name)
            self.verifier, challenge = _pkce()
            started = client.get('/oauth/authorize', params=_authorize_params(self.client_id, challenge, LOOPBACK), follow_redirects=False)
            request = parse_qs(urlsplit(started.headers['location']).query)['request'][0]
            client.cookies.clear()
            client.cookies.set('__Host-mcp-connect', request, path='/')
            return client.post('/oauth/connect/receive', json={'assertion': sign(request=request, sub=person)}, headers=HEADERS)

        def consent(self, csrf, **form):
            return client.post('/oauth/connect/consent', data={'csrf': csrf, 'decision': 'allow', 'mcp': 'read', 'context': 'read', **form}, headers=HEADERS)

        def exchange(self, accepted):
            code = parse_qs(urlsplit(accepted.headers['refresh'].split('url=', 1)[1]).query)['code'][0]
            return client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': self.client_id, 'code': code,
                'code_verifier': self.verifier, 'redirect_uri': LOOPBACK, 'resource': tokens.resource_url()}).json()

        def rpc(self, token, method, **params):
            answer = client.post('/mcp', json={'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}, headers={
                'Authorization': 'Bearer ' + token, 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18'})
            return answer if answer.status_code != 200 else answer.json()['result']
    return Company()


def test_the_whole_way_without_naming_what_the_company_does_not_have(client, company):
    import json
    import re
    page = company.receive()
    assert page.status_code == 200, page.text
    assert (page.json()['client_name'], page.json()['verified'], page.json()['areas']) == ('Claude Code', False, ['context', 'mcp'])
    accepted = company.consent(page.json()['csrf'])
    assert accepted.status_code == 200, accepted.text
    token = company.exchange(accepted)['access_token']

    hello = company.rpc(token, 'initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo={'name': 'x', 'version': '1'})
    assert 'whoami' in hello['instructions'] and installation.COMPANY in hello['instructions']
    listed = company.rpc(token, 'tools/list')
    assert sorted(tool['name'] for tool in listed['tools']) == ['ask_area', 'draft_answer', 'get_client_context', 'list_app_reads', 'my_requests', 'prepare_message', 'propose_client_facts', 'read_app', 'whoami']
    answers = [hello, listed, company.rpc(token, 'resources/list'), company.rpc(token, 'resources/templates/list'), company.rpc(token, 'prompts/list')]
    who = company.rpc(token, 'tools/call', name='whoami', arguments={})
    assert (who['isError'], who['structuredContent']['display_name']) == (False, 'Marta')
    # Not even when it asks for a tool that other companies have.
    for name in ('mi_dia', 'list_my_changes', 'list_client_changes', 'list_projects', 'undo_change', 'get_analysis_wall'):
        refused = company.rpc(token, 'tools/call', name=name, arguments={})
        assert refused['isError'] is True
        if name in ('mi_dia', 'list_projects'):
            assert 'OikSys no longer has this tool' in refused['content'][0]['text']
            assert 'list_app_reads' in refused['content'][0]['text']
        else:
            assert 'list_app_reads' not in refused['content'][0]['text']
        answers.append(refused)
    for answer in [*answers, who, page.json()]:
        assert not re.search(ELSEWHERE, json.dumps(answer, ensure_ascii=False).replace('list_projects', '')), answer
    assert not re.search(ELSEWHERE, re.sub(r'(href|content)="[^"]*"', '', accepted.text))

    connection, = ask(client, 'people/' + MARTA).json()['connections']
    assert (connection['program'], connection['goes_to'], connection['areas']['mcp'], connection['ended_at']) == ('Claude Code', None, 'read', None)
    assert ask(client, connection['id'] + '/end', body={'person_id': MARTA, 'by': 'person'}).status_code == 200
    assert company.rpc(token, 'tools/call', name='whoami', arguments={}).status_code == 401


def test_what_the_company_does_not_have_cannot_be_asked_for(client, company):
    csrf = company.receive().json()['csrf']
    for form in ({'plane': 'read'}, {'crm': 'write'}, {'allow_delete': 'yes'}, {'mcp': 'all'}, {'context': 'all'}):
        assert company.consent(csrf, **form).status_code == 400
    with Session(_engine) as db:
        assert db.exec(select(AgentConnection)).all() == []
    assert company.consent(csrf, plane='none').status_code == 200


def test_a_guest_and_whoever_lost_the_permission_cannot_connect(client, company, portal):  # noqa: F811
    portal.guests.add(MARTA)
    assert company.receive().status_code == 403
    portal.guests.clear()
    company.permissions.clear()
    assert company.receive().status_code == 403
    company.permissions['mcp'] = {'leer': '*'}
    # Also if they lose it while the page is open. If the portal does not say, it is not a no: it is not known.
    csrf = company.receive().json()['csrf']
    company.permissions.clear()
    assert company.consent(csrf).status_code == 403
    company.permissions['mcp'] = {'leer': '*'}
    portal.down = True
    assert company.consent(csrf).status_code == 503
    assert company.receive().status_code == 503
    with Session(_engine) as db:
        assert db.exec(select(AgentConnection)).all() == []


def test_only_the_applications_it_has_are_offered(monkeypatch):
    from plane_mcp import agent_connections
    from plane_mcp.config import get_settings
    assert agent_connections.offered() == tuple(a for a in agent_connections.AREAS if a != 'plane')
    monkeypatch.setattr(installation, 'PLANE', False)
    assert agent_connections.offered() == ('context', 'mcp')
    monkeypatch.setattr(get_settings(), 'capability_tools', '1')
    assert agent_connections.offered() == ('anuncios', 'crm', 'tableros', 'context', 'mcp')
    assert mcp_server.offered('list_my_changes') and not mcp_server.offered('list_projects') and not mcp_server.offered('mi_dia')


def test_example_grants_no_native_access_even_with_all_the_old_switches(company, monkeypatch, simulated_plane):
    import json
    from plane_mcp.config import get_settings
    from plane_mcp import plane, plane_credentials
    monkeypatch.setattr(installation, 'PLANE', True)
    for switch in ('connect_outbox_enabled', 'plane_credential_client_enabled'):
        monkeypatch.setattr(get_settings(), switch, True)
    page = company.receive(name='Codex').json()
    assert 'plane' not in page['areas']
    choices = {area: 'none' for area in page['areas'] if area not in ('context', 'mcp')}
    for level in ('read', 'write'):
        assert company.consent(page['csrf'], plane=level, **choices).status_code == 400
    token = company.exchange(company.consent(page['csrf'], **choices))['access_token']
    with Session(_engine) as db:
        connection = db.exec(select(AgentConnection)).one()
        assert connection.user_id == 'person:' + MARTA and not connection.plane_generation
        assert not connection.plane_token_encrypted and not connection.plane_token_id
        assert json.loads(connection.levels)['plane'] == 'none'
    names = {tool['name'] for tool in company.rpc(token, 'tools/list')['tools']}
    assert {'whoami', 'list_app_reads', 'read_app', 'get_client_context', 'ask_area'} <= names
    for name in ('list_projects', 'get_work_item', 'list_work_items', 'list_work_item_steps', 'get_work_item_by_identifier',
                 'set_work_item_audiovisual', 'create_work_item', 'delete_work_item', 'mi_dia', 'cap_plane.encargos_v1'):
        assert name not in names
        assert company.rpc(token, 'tools/call', name=name, arguments={})['isError']
    assert not hasattr(plane_credentials, 'issue') and not hasattr(plane_credentials, 'status')
    assert not hasattr(plane, 'call_api') and not hasattr(mcp, 'api')
    assert simulated_plane['requests'] == []


def test_write_connection_can_prepare_but_never_approve(company, monkeypatch):
    company.permissions['mcp']['editar'] = '*'
    snapshot = PermissionClient.snapshot

    async def current(self, person):
        photo = await snapshot(self, person)
        return type(photo)(photo.etag, company.permissions, photo.role)

    monkeypatch.setattr(PermissionClient, 'snapshot', current)
    csrf = company.receive().json()['csrf']
    accepted = company.consent(csrf, mcp='write')
    assert accepted.status_code == 200
    token = company.exchange(accepted)['access_token']
    tools = {t['name']: t for t in company.rpc(token, 'tools/list')['tools']}
    for name in ('prepare_task_finish', 'prepare_task_handover', 'prepare_change'):
        assert tools[name]['annotations']['readOnlyHint'] is False
    assert not any('approve' in name for name in tools)
    del company.permissions['mcp']['editar']
    assert not {'prepare_task_finish', 'prepare_task_handover', 'prepare_change'} & {t['name'] for t in company.rpc(token, 'tools/list')['tools']}


def test_a_full_door_keeps_a_consent_in_progress_and_a_working_connection(client, company, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from plane_mcp import oauth_storage as storage
    from plane_mcp.models import OAuthClient, PendingAuthorization
    from plane_mcp.pages import DOOR_FULL

    page = company.receive(name='First reader').json()
    first = company.client_id
    pair = company.exchange(company.consent(page['csrf']))
    waiting = company.receive(name='Second reader').json()
    with Session(_engine) as db:
        for program in (first, company.client_id):
            db.get(OAuthClient, program).created_at = datetime.now(timezone.utc) - timedelta(days=40)
        # The fixture also holds a place. A connected program no longer takes one.
        monkeypatch.setattr(storage, 'MAX_CLIENTS', len(db.exec(select(OAuthClient)).all()))
        monkeypatch.setattr(storage, 'MAX_REQUESTS', len(db.exec(select(PendingAuthorization)).all()) + 1)
        db.commit()
    storage.sweep()
    # Another visitor starts in a separate browser. Keep the consent cookie of the second reader.
    saved = client.cookies.get('__Host-mcp-connect')
    client.cookies.clear()
    visitor = _register(client, [LOOPBACK], 'Visiting reader')
    start = _authorize_params(visitor, _pkce()[1], LOOPBACK)
    assert client.get('/oauth/authorize', params=start, follow_redirects=False).status_code == 302
    full = client.post('/oauth/register', json={'redirect_uris': [LOOPBACK]})
    assert full.status_code == 503 and full.json() == {'error': 'temporarily_unavailable', 'error_description': DOOR_FULL}
    page = client.get('/oauth/authorize', params=start, follow_redirects=False)
    assert page.status_code == 503 and DOOR_FULL in page.text and 'location' not in page.headers
    assert page.headers['cache-control'] == full.headers['cache-control'] == 'no-store'

    client.cookies.clear()
    client.cookies.set('__Host-mcp-connect', saved, path='/')

    def still_works(credentials):
        who = company.rpc(credentials['access_token'], 'tools/call', name='whoami', arguments={})
        assert who['structuredContent']['display_name'] == 'Marta'

    still_works(pair)
    refresh = client.post('/oauth/token', data={'grant_type': 'refresh_token', 'client_id': first,
                           'refresh_token': pair['refresh_token'], 'resource': tokens.resource_url()})
    assert refresh.status_code == 200
    still_works(refresh.json())
    accepted = company.consent(waiting['csrf'])
    assert accepted.status_code == 200
    second = company.exchange(accepted)
    storage.sweep()
    still_works(second)
    still_works(refresh.json())
