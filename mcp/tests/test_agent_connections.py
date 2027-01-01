"""The agents of a person: they stop when their access ends, and the portal shows and ends them
(oiksys.agent-connections.v1). Invented people; the portal is simulated."""
import base64
import hashlib
import json
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import connect, tokens
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, OAuthClient, OAuthToken, User
from plane_mcp.oiksys_identity import IdentityClient
from plane_mcp.oiksys_permissions import PermissionClient

pytestmark = pytest.mark.oiksys_guard
MARTA, LUIS = '22222222-2222-4222-8222-222222222222', '66666666-6666-4666-8666-666666666666'
FIRST, SECOND = '55555555-5555-4555-8555-555555555555', '77777777-7777-4777-8777-777777777777'
SERVICE = 'synthetic-connections-credential-' + 'c' * 20
LEVELS = {'plane': 'none', 'anuncios': 'none', 'crm': 'none', 'tableros': 'none', 'context': 'none', 'mcp': 'read'}


class Portal:
    """What the portal answers now. `down`: it does not answer."""

    def __init__(self):
        self.people = {MARTA: FIRST, LUIS: FIRST}
        self.guests, self.down, self.asked = set(), False, 0

    def __call__(self, request):
        self.asked += 1
        if self.down:
            raise httpx.ConnectError('down', request=request)
        person = next((person for person in self.people if person in request.url.path), None)
        member = 'client' if person in self.guests else 'team'
        if request.url.path == '/internal/permisos/v1/comprobar':
            asked = request.url.params
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'fuente': 'rol',
                'permitido': asked['persona'] not in self.guests and (asked['app'], asked['accion']) == ('mcp', 'leer')})
        if request.url.path.startswith('/internal/permisos/'):
            return httpx.Response(200, headers={'etag': '"v1"'}, json={'schema_version': 'oiksys.permisos.v1', 'user_id': person,
                'member_type': member, 'role': 'direccion', 'permisos': {'mcp': {'leer': '*'}} if member == 'team' else {}})
        if person is None:
            return httpx.Response(404, json={'error': {'code': 'not_found'}})
        return httpx.Response(200, json={'schema_version': 'oiksys.mcp-person.v1', 'user_id': person, 'status': 'active',
            'member_type': member, 'display_name': 'Marta', 'agents_generation': self.people[person], 'plane': None})


@pytest.fixture
def portal(client, monkeypatch):
    from contextlib import asynccontextmanager
    from plane_mcp.main import mcp
    settings, portal = get_settings(), Portal()
    monkeypatch.setattr(settings, 'principal_mode', 'person')
    monkeypatch.setattr(settings, 'connect_enabled', True)
    monkeypatch.setattr(settings, 'connections_token', SERVICE)

    @asynccontextmanager
    async def ask():
        async with httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(portal)) as http:
            yield IdentityClient(http)
    monkeypatch.setattr(connect, 'portal', ask)
    http = httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(portal))
    monkeypatch.setattr(mcp, '_identity', IdentityClient(http))
    monkeypatch.setattr(mcp, '_permissions', PermissionClient(http))
    return portal


def connected(person=MARTA, generation=FIRST, name='Claude Code', verified=True, **more):
    """A connection with its tokens, as the consent and the exchange leave it."""
    with Session(_engine) as db:
        subject = 'person:' + person
        db.add(db.get(User, subject) or User(id=subject))
        db.add(db.get(OAuthClient, 'agent') or OAuthClient(client_id='agent', kind='dcr', client_name=name, redirect_uris='[]'))
        connection = AgentConnection(user_id=subject, person_id=person, client_id='agent', client_name=name,
            levels=json.dumps(LEVELS), allow_delete=False, agents_generation=generation, verified=verified, **more)
        db.add(connection)
        db.flush()
        pair = tokens.issue_tokens(db, user_id=subject, connection_id=connection.id, client_id='agent',
                                   resource=tokens.resource_url(), scope=tokens.SCOPE, auth_version=0)
        db.commit()
        return str(UUID(connection.id)), pair


def rpc(client, pair, method='tools/list', **params):
    return client.post('/mcp', json={'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}, headers={
        'Authorization': 'Bearer ' + pair.access_token, 'Accept': 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18'})


def whoami(client, pair):
    return rpc(client, pair, 'tools/call', name='whoami', arguments={})


def renew(client, pair):
    return client.post('/oauth/token', data={'grant_type': 'refresh_token', 'client_id': 'agent',
        'refresh_token': pair.refresh_token, 'resource': tokens.resource_url()})


def ask(client, path, *, token=SERVICE, body=None):
    headers = {'Authorization': 'Bearer ' + token} if token else {}
    path = '/internal/connections/v1/' + path
    return client.post(path, json=body, headers=headers) if body is not None else client.get(path, headers=headers)


def row(connection_id):
    with Session(_engine) as db:
        return db.get(AgentConnection, UUID(connection_id).hex)


def test_whoami_answers_a_connected_agent(client, portal):
    _, pair = connected()
    answer = whoami(client, pair)
    assert answer.status_code == 200, answer.text
    body = answer.json()['result']['structuredContent']
    assert (body['display_name'], body['role'], body['permissions']) == ('Marta', 'direccion', {'mcp': {'leer': '*'}})


def test_a_new_generation_refuses_the_next_call_and_the_renewal_for_good(client, portal):
    connection, pair = connected()
    _, other = connected(LUIS)
    assert whoami(client, pair).status_code == 200
    portal.people[MARTA] = SECOND  # «Dar de baja» and activated again a moment later
    assert whoami(client, pair).status_code == 401  # at once: nothing remembers the answer of a moment ago
    assert renew(client, pair).json()['error'] == 'invalid_grant'
    assert row(connection).ended_by == 'access'
    portal.people[MARTA] = FIRST  # not even with the old one back
    assert whoami(client, pair).status_code == 401
    assert whoami(client, other).status_code == 200


def test_a_program_that_a_restored_backup_does_not_know_is_told_to_register_again(client, portal):
    connection, pair = connected()
    portal.people[MARTA] = SECOND
    known = renew(client, pair)
    assert (known.status_code, known.json()['error']) == (400, 'invalid_grant')
    with Session(_engine) as db:
        db.delete(db.get(AgentConnection, UUID(connection).hex))
        db.delete(db.get(OAuthClient, 'agent'))
        db.commit()
    for form in ({'grant_type': 'refresh_token', 'refresh_token': pair.refresh_token},
                 {'grant_type': 'authorization_code', 'code': 'synthetic', 'code_verifier': 'v' * 43}):
        unknown = client.post('/oauth/token', data={'client_id': 'agent', 'resource': tokens.resource_url(), **form})
        assert (unknown.status_code, unknown.json()['error']) == (401, 'invalid_client')


def test_somebody_removed_is_refused_while_they_are_out(client, portal):
    connection, pair = connected()
    del portal.people[MARTA]
    assert rpc(client, pair).status_code == 401
    assert whoami(client, pair).status_code == 401
    assert renew(client, pair).status_code == 400


def test_the_renewal_alone_notices_that_the_access_ended(client, portal):
    connection, pair = connected()
    portal.people[MARTA] = SECOND
    assert renew(client, pair).status_code == 400
    assert row(connection).ended_by == 'access'


def test_without_the_portal_nothing_is_given_and_nothing_is_ended(client, portal):
    connection, pair = connected()
    portal.down = True
    refused = whoami(client, pair)
    assert refused.json()['result']['isError'] is True and 'Marta' not in refused.text
    assert rpc(client, pair).json()['result']['tools'] == []
    assert renew(client, pair).status_code == 503
    portal.down = False
    assert row(connection).revoked_at is None
    assert whoami(client, pair).json()['result']['isError'] is False
    assert renew(client, pair).status_code == 200


def test_somebody_who_becomes_a_guest_gets_nothing(client, portal):
    _, pair = connected()
    portal.guests.add(MARTA)
    assert rpc(client, pair).json()['result']['tools'] == []
    assert whoami(client, pair).json()['result']['isError'] is True


def test_a_connection_from_before_the_generations_is_over(client, portal):
    connection, pair = connected(generation=None)
    assert whoami(client, pair).status_code == 401
    assert row(connection).ended_by == 'access'


def test_the_access_can_end_between_accepting_and_the_first_token(client, portal):
    verifier = 's' * 64
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    with Session(_engine) as db:
        user = User(id='person:' + MARTA)
        connection = AgentConnection(user_id=user.id, person_id=MARTA, client_id='agent', client_name='Codex',
                                     levels=json.dumps(LEVELS), agents_generation=FIRST)
        db.add(user); db.add(connection); db.flush()
        code = tokens.issue_code(db, user=user, connection=connection, redirect_uri='http://127.0.0.1/callback',
                                 code_challenge=challenge, resource=tokens.resource_url(), scope=tokens.SCOPE)
        db.commit()
    assert ask(client, 'all').json()['connections'] == []  # it has never entered
    portal.people[MARTA] = SECOND
    answer = client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': 'agent', 'code': code,
        'redirect_uri': 'http://127.0.0.1/callback', 'code_verifier': verifier, 'resource': tokens.resource_url()})
    assert answer.json()['error'] == 'invalid_grant'
    with Session(_engine) as db:
        assert db.exec(select(OAuthToken)).all() == []


def test_a_draft_uses_effective_access_of_its_writer(client, portal, monkeypatch):
    from plane_mcp.models import AgentPolicy

    monkeypatch.setattr(get_settings(), 'page_drafts', True)
    connection, _ = connected()
    read = lambda: ask(client, 'people/' + MARTA).json()['connections'][0]
    assert 'draft_clients' not in read()
    with Session(_engine) as db:
        row = db.get(AgentConnection, UUID(connection).hex)
        row.levels = json.dumps({**LEVELS, 'context': 'read'})
        db.add(row)
        db.commit()
        assert read()['draft_clients'] is True
        db.add(AgentPolicy(user_id=MARTA, levels='{"context": "none"}'))
        db.commit()
        assert 'draft_clients' not in read()
        db.delete(db.get(AgentPolicy, MARTA))
        db.commit()
        assert read()['draft_clients'] is True
    assert 'draft_clients' not in ask(client, 'all').json()['connections'][0]


def test_the_portal_reads_what_each_person_has(client, portal):
    older, _ = connected(created_at=datetime.now(timezone.utc) - timedelta(days=2))
    newer, pair = connected(name='Codex', goes_to='agents.example')
    of_luis, _ = connected(LUIS)
    whoami(client, pair)
    answer = ask(client, 'people/' + MARTA)
    assert answer.headers['cache-control'] == 'no-store'
    body = answer.json()
    assert body['schema_version'] == 'oiksys.agent-connections.v1'
    assert [one['id'] for one in body['connections']] == [newer, older]
    one = body['connections'][0]
    assert abs(one.pop('created_at') - time.time()) < 60 and abs(one.pop('last_used_at') - time.time()) < 60
    assert one == {'id': newer, 'person_id': MARTA, 'agents_generation': FIRST, 'program': 'Codex', 'verified': True,
                   'goes_to': 'agents.example', 'areas': LEVELS, 'allow_delete': False, 'ended_at': None, 'ended_by': None}
    assert body['connections'][1]['last_used_at'] is None
    assert {one['id'] for one in ask(client, 'all').json()['connections']} == {older, newer, of_luis}
    assert ask(client, 'people/' + str(uuid4())).json()['connections'] == []
    for secret in (pair.access_token, pair.refresh_token, tokens.digest(pair.access_token)):
        assert secret not in answer.text


@pytest.mark.parametrize('by', ['person', 'administrator'])
def test_ended_from_the_portal_the_next_call_is_refused_and_repeating_answers_the_same(client, portal, by):
    connection, pair = connected()
    _, other = connected(name='Codex')
    assert whoami(client, pair).status_code == 200
    first = ask(client, connection + '/end', body={'person_id': MARTA, 'by': by})
    assert first.status_code == 200 and first.json()['connection']['ended_by'] == by
    assert whoami(client, pair).status_code == 401
    assert renew(client, pair).json()['error'] == 'invalid_grant'
    # The answer of the first was lost and somebody asks again, even another person: the first one stays.
    for again in ('person', 'administrator'):
        assert ask(client, connection + '/end', body={'person_id': MARTA, 'by': again}).json() == first.json()
    assert whoami(client, other).status_code == 200


def test_nobody_ends_what_is_not_of_that_person(client, portal):
    connection, pair = connected()
    for target, person in ((connection, LUIS), (str(uuid4()), MARTA)):
        answer = ask(client, target + '/end', body={'person_id': person, 'by': 'administrator'})
        assert (answer.status_code, answer.json()) == (404, {'error': {'code': 'not_found'}})
    assert whoami(client, pair).status_code == 200


def test_the_credential_serves_for_this_and_nothing_else_opens_it(client, portal, monkeypatch):
    connection, pair = connected()
    paths = ['all', 'people/' + MARTA]
    for wrong in ('', 'x' * 53, pair.access_token, 'ñ'):
        header = {'Authorization': ('Bearer ' + wrong).encode()} if wrong else {}
        for path in paths:
            assert client.get('/internal/connections/v1/' + path, headers=header).status_code == 401
        assert client.post(f'/internal/connections/v1/{connection}/end', json={'person_id': MARTA, 'by': 'person'},
                           headers=header).status_code == 401
    assert client.post('/mcp', json={}, headers={'Authorization': 'Bearer ' + SERVICE}).status_code == 401
    settings = get_settings()
    for setting, closed in (('connections_token', ''), ('connect_enabled', False), ('principal_mode', 'plane')):
        with monkeypatch.context() as patch:
            patch.setattr(settings, setting, closed)
            for path in paths:
                assert ask(client, path).status_code == 404, setting
    assert whoami(client, pair).status_code == 200


@pytest.mark.parametrize('body', [{}, [], {'person_id': MARTA}, {'person_id': MARTA, 'by': 'program'},
    {'person_id': 'marta', 'by': 'person'}, {'person_id': MARTA, 'by': 'person', 'more': 1}, {'person_id': None, 'by': 'person'}])
def test_an_invalid_order_ends_nothing(client, portal, body):
    connection, _ = connected()
    assert ask(client, connection + '/end', body=body).json() == {'error': {'code': 'invalid_request'}}
    assert row(connection).revoked_at is None


def test_invalid_questions(client, portal):
    order = {'person_id': MARTA, 'by': 'person'}
    assert ask(client, 'people/marta').status_code == 400
    assert ask(client, 'people/' + MARTA + '?all=1').status_code == 400
    assert ask(client, 'marta/end', body=order).status_code == 400
    assert ask(client, str(uuid4()) + '/end', body={**order, 'by': 'person' + ' ' * 2000}).status_code == 400


def test_it_never_says_that_there_are_none_when_it_cannot_read(client, portal, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from plane_mcp import agent_connections
    connection, _ = connected()

    def broken(*_):
        raise OperationalError('select', {}, Exception('disk'))
    monkeypatch.setattr(agent_connections, 'Session', broken)
    assert ask(client, 'all').json() == {'error': {'code': 'unavailable'}}
    assert ask(client, connection + '/end', body={'person_id': MARTA, 'by': 'person'}).status_code == 503


def test_who_ended_it_and_for_how_long_it_is_shown(client, portal):
    now = datetime.now(timezone.utc)
    signed_out, pair = connected(name='Signed out')
    client.post('/oauth/revoke', data={'token': pair.refresh_token, 'client_id': 'agent'})
    unused, _ = connected(name='Not used for months')
    old, _ = connected(name='Ended long ago')
    with Session(_engine) as db:
        db.get(AgentConnection, UUID(unused).hex).expires_at = int(time.time()) - 60
        ended = db.get(AgentConnection, UUID(old).hex)
        ended.revoked_at, ended.ended_by = now - timedelta(days=31), 'person'
        db.commit()
    seen = {one['program']: one for one in ask(client, 'all').json()['connections']}
    assert seen['Signed out']['ended_by'] == 'program'
    assert seen['Not used for months']['ended_by'] == 'expired' and seen['Not used for months']['ended_at'] <= time.time()
    assert 'Ended long ago' not in seen
    # What has run out by itself is not ended again by somebody.
    assert ask(client, unused + '/end', body={'person_id': MARTA, 'by': 'administrator'}).json()['connection']['ended_by'] == 'expired'


def test_a_renewal_keeps_the_connection_and_moves_its_end(client, portal):
    connection, pair = connected()
    with Session(_engine) as db:
        db.get(AgentConnection, UUID(connection).hex).expires_at = int(time.time()) + 5
        db.commit()
    assert renew(client, pair).status_code == 200
    assert row(connection).expires_at > time.time() + 86400
    assert [one['id'] for one in ask(client, 'people/' + MARTA).json()['connections']] == [connection]


def test_the_state_of_before_gains_the_columns_without_losing_rows():
    from sqlalchemy import create_engine
    from plane_mcp.migrations import connection_door_columns
    engine = create_engine('sqlite:///:memory:')
    with engine.begin() as db:
        db.exec_driver_sql('CREATE TABLE agentconnection (id TEXT PRIMARY KEY)')
        db.exec_driver_sql("INSERT INTO agentconnection (id) VALUES ('synthetic')")
        db.exec_driver_sql('CREATE TABLE connectconsent (request_id TEXT PRIMARY KEY)')
        db.exec_driver_sql("INSERT INTO connectconsent (request_id) VALUES ('synthetic')")
    connection_door_columns(engine)
    connection_door_columns(engine)
    with engine.connect() as db:
        assert db.exec_driver_sql('SELECT id, agents_generation, ended_by, expires_at, verified, goes_to FROM agentconnection').one() \
            == ('synthetic', None, None, None, None, None)
        assert db.exec_driver_sql('SELECT request_id, agents_generation FROM connectconsent').one() == ('synthetic', None)


def test_the_credential_is_long_and_its_own(tmp_path, monkeypatch):
    from plane_mcp.config import Settings
    file = tmp_path / 'connections-token'
    monkeypatch.setenv('PLANE_MCP_CONNECTIONS_TOKEN_FILE', str(file))
    file.write_text(SERVICE + '\n')
    assert Settings().connections_token == SERVICE
    for wrong in ('short', get_settings().service_secret):
        file.write_text(wrong)
        with pytest.raises(ValueError, match='connections'):
            Settings()
