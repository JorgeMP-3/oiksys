"""Synthetic tests for OikSys agents as MCP principals (oiksys.agents.v2 §5, §8)."""
import base64
import hashlib
import json
import time
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from sqlmodel import Session, select

from plane_mcp import agent_assertion, agent_principal, delegation_assertion
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.models import AgentCallAudit

pytestmark = pytest.mark.oiksys_guard

AGENT = 'ag_' + 'a' * 20
OTHER_AGENT = 'ag_' + 'b' * 20
GENERATION = '11111111-1111-4111-8111-111111111111'
RUN = '22222222-2222-4222-8222-222222222222'
PERSON = '33333333-3333-4333-8333-333333333333'
BOT = '44444444-4444-4444-8444-444444444444'
PROJECT = '55555555-5555-4555-8555-555555555555'
OUTSIDE = '66666666-6666-4666-8666-666666666666'
ITEM = '77777777-7777-4777-8777-777777777777'
UNMAPPED = '88888888-8888-4888-8888-888888888888'
AMBIGUOUS = '99999999-9999-4999-8999-999999999990'
CL_A = 'cl_' + '0' * 26
CL_B = 'cl_' + '1' * 26


def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode()


class Signer:
    def __init__(self):
        self.key = Ed25519PrivateKey.generate()
        raw = self.key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.jwks = {'keys': [{'kid': 'k1', 'kty': 'OKP', 'crv': 'Ed25519', 'x': encode(raw)}]}

    def keys(self):
        return {'k1': self.key.public_key()}

    def sign(self, tool, arguments, *, typ='oiksys-agent+jwt', **overrides):
        now = int(time.time())
        claims = {'iss': 'oiksys-agent-bridge', 'aud': 'oiksys-mcp-agents-v2', 'agent_id': AGENT,
                  'generation_id': GENERATION, 'run_id': RUN, 'person': PERSON, 'jti': str(uuid4()),
                  'iat': now, 'exp': now + 60, 'tool': tool,
                  'arguments_sha256': hashlib.sha256(delegation_assertion._arguments(arguments)).hexdigest()}
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not ...}
        header = {'alg': 'EdDSA', 'typ': typ, 'kid': 'k1'}
        prefix = encode(json.dumps(header).encode()) + '.' + encode(json.dumps(claims).encode())
        return prefix + '.' + encode(self.key.sign(prefix.encode()))


# --- assertion ---------------------------------------------------------------------------------

def test_assertion_accepts_exact_claims_and_rejects_everything_else():
    signer = Signer()
    args = {'query': 'campaña'}
    claims = agent_assertion.verify(signer.sign('get_project_status', args), signer.keys(), 'get_project_status', args)
    assert claims['agent_id'] == AGENT and claims['person'] == PERSON
    background = agent_assertion.verify(signer.sign('get_project_status', args, person=None),
                                        signer.keys(), 'get_project_status', args)
    assert background['person'] is None
    now = int(time.time())
    bad = [
        signer.sign('get_project_status', args, typ='oiksys-agent-delegation+jwt'),  # a v1 assertion type
        signer.sign('get_project_status', args, aud='oiksys-mcp-agent-delegation-v1'),
        signer.sign('get_project_status', args, iss='someone-else'),
        signer.sign('get_project_status', args, agent_id='ag_SHORT'),
        signer.sign('get_project_status', args, generation_id='not-a-uuid'),
        signer.sign('get_project_status', args, person='not-a-uuid'),
        signer.sign('get_project_status', args, person=...),  # missing claim
        signer.sign('get_project_status', args, extra='x'),
        signer.sign('get_project_status', args, iat=now - 120, exp=now - 1),
        signer.sign('get_project_status', args, exp=now + 120),
        signer.sign('get_project_status', args, iat=now + 30, exp=now + 60),
        signer.sign('list_work_items', args),  # tool substitution
        signer.sign('get_project_status', {'query': 'otra cosa'}),  # argument substitution
    ]
    for token in bad:
        with pytest.raises(ValueError):
            agent_assertion.verify(token, signer.keys(), 'get_project_status', args)
    with pytest.raises(ValueError):  # outside the read-only ceiling, even if signed
        agent_assertion.verify(signer.sign('create_work_item', args), signer.keys(), 'create_work_item', args)
    with pytest.raises(ValueError):  # another key
        agent_assertion.verify(signer.sign('get_project_status', args), Signer().keys(), 'get_project_status', args)


def test_ceiling_is_read_only_and_exact():
    assert agent_assertion.CEILING == {
        'get_project_status', 'list_projects', 'get_project', 'list_work_items', 'filter_work_items',
        'search_work_items', 'get_work_item', 'get_work_item_by_identifier', 'list_work_item_steps', 'list_states'}


# --- authority ---------------------------------------------------------------------------------

def authority_body(**overrides):
    body = {'schema_version': 'oiksys.agents.v2', 'agent_id': AGENT, 'state': 'active',
            'generation_id': GENERATION, 'class': 'team', 'tools': ['get_project_status', 'list_work_items'],
            'run': {'run_id': RUN, 'open': True, 'person_id': PERSON, 'trigger_kind': 'message'}}
    body.update(overrides)
    return body


def test_authority_must_match_the_assertion():
    claims = {'agent_id': AGENT, 'generation_id': GENERATION, 'run_id': RUN, 'person': PERSON}
    assert agent_principal.parse_authority(authority_body(), claims) == {'get_project_status', 'list_work_items'}
    assert agent_principal.parse_authority(authority_body(tools=['get_project_status', 'create_work_item']),
                                           claims) == {'get_project_status'}
    run = authority_body()['run']
    for body in (authority_body(state='paused'), authority_body(state='paused_budget'),
                 authority_body(generation_id='99999999-9999-4999-8999-999999999999'),  # stale generation
                 authority_body(agent_id=OTHER_AGENT), authority_body(schema_version='other'),
                 authority_body(run={**run, 'open': False}), authority_body(run={**run, 'run_id': str(uuid4())}),
                 authority_body(run={**run, 'person_id': str(uuid4())}),
                 authority_body(run={**run, 'person_id': None}),  # a message run always has its interlocutor
                 authority_body(tools='get_project_status')):
        with pytest.raises(PermissionError):
            agent_principal.parse_authority(body, claims)
    background = {**claims, 'person': None}
    body = authority_body(run={**run, 'person_id': None, 'trigger_kind': 'schedule'})
    assert agent_principal.parse_authority(body, background)
    with pytest.raises(PermissionError):  # a scheduled run has no interlocutor
        agent_principal.parse_authority(authority_body(run={**run, 'trigger_kind': 'schedule'}), claims)


# --- HTTP, end to end with synthetic module, Permisos and Plane ---------------------------------

def secret_file(tmp_path, name, value):
    path = tmp_path / name
    path.write_text(value)
    path.chmod(0o600)
    return path


@pytest.fixture
def agents(client, tmp_path, monkeypatch):
    from plane_mcp import plane
    from plane_mcp.main import mcp
    from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
    # The mTLS front dials the MCP on loopback (§5.1); only that ingress may carry agent calls.
    client.base_url = 'https://127.0.0.1:8000'
    settings = get_settings()
    signer = Signer()
    token = 'synthetic-agent-bridge-token-' + 'x' * 32
    monkeypatch.setattr(settings, 'agents_v2_enabled', True)
    monkeypatch.setattr(settings, 'oiksys_bff_url', 'http://synthetic.invalid')
    monkeypatch.setattr(settings, 'agent_bridge_token_file', str(secret_file(tmp_path, 'bridge', token)))
    keys = tmp_path / 'keys.json'
    keys.write_text(json.dumps(signer.jwks))
    monkeypatch.setattr(settings, 'agent_public_keys_file', str(keys))
    monkeypatch.setattr(settings, 'agentes_service_token_file',
                        str(secret_file(tmp_path, 'module', 'synthetic-module-token-' + 'm' * 32)))
    monkeypatch.setattr(settings, 'agent_plane_token_file',
                        str(secret_file(tmp_path, 'bot', 'synthetic-bot-credential')))
    monkeypatch.setattr(settings, 'agent_plane_user_id', BOT)
    state = {'authority': authority_body(), 'authority_calls': 0,
             'agent_scope': '*', 'person_scope': frozenset({PROJECT}), 'plane_requests': []}

    def module(request):
        assert request.headers['authorization'] == 'Bearer synthetic-module-token-' + 'm' * 32
        assert request.url.path == '/internal/agentes/v2/authority/' + AGENT
        state['authority_calls'] += 1
        if state['authority'] is None:
            return httpx.Response(503)
        return httpx.Response(200, json=state['authority'])
    monkeypatch.setattr(agent_principal, 'authority_client', lambda: httpx.AsyncClient(
        base_url='http://synthetic.invalid', transport=httpx.MockTransport(module)))

    async def agent_snapshot(agent_id):
        assert agent_id == AGENT
        scope = state['agent_scope']
        return PermissionSnapshot('"agent"', {'plane': {'leer': scope}} if scope else {})

    async def snapshot(person_id):
        assert person_id == PERSON
        scope = state['person_scope']
        # No ``mcp`` grant: talking to an OikSys agent does not require one.
        return PermissionSnapshot('"person"', {'plane': {'leer': scope}} if scope else {})

    async def registry():
        return RegistrySnapshot(1, frozenset({CL_A, CL_B}), {PROJECT: CL_A, OUTSIDE: CL_B, AMBIGUOUS: CL_A},
                                frozenset({AMBIGUOUS}))
    monkeypatch.setattr(mcp, '_permissions', SimpleNamespace(agent_snapshot=agent_snapshot, snapshot=snapshot,
                                                              registry=registry))
    monkeypatch.setattr(mcp, '_identity', None)

    def native(request):
        state['plane_requests'].append((request.method, request.url.path))
        assert request.method == 'GET'
        assert request.headers.get('X-Api-Key') == 'synthetic-bot-credential'
        # Echo the requested project so the boundary's consistency check passes.
        project = next((part for part in request.url.path.split('/')
                        if part in (PROJECT, OUTSIDE, UNMAPPED, AMBIGUOUS)), PROJECT)
        return httpx.Response(200, json={'results': [{'id': ITEM, 'project_id': project, 'name': 'Synthetic title',
                                                      'description': 'hidden', 'state': None}],
                                         'next_page_results': False})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(native))
    monkeypatch.setattr(agent_principal, 'bot_credential', agent_principal.bot_credential)

    from plane_mcp import project_status
    monkeypatch.setattr(project_status, 'read_snapshot',
                        lambda *a, **k: {'generated_at': '2026-11-16T00:00:00Z', 'count': 0, 'records': []})

    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json, text/event-stream',
               'MCP-Protocol-Version': '2025-11-25'}

    def call(tool, arguments, assertion=None, extra=None):
        assertion = signer.sign(tool, arguments) if assertion is None else assertion
        return client.post('/mcp', headers={**headers, 'Oiksys-Agent': assertion, **(extra or {})},
                           json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
                                 'params': {'name': tool, 'arguments': arguments}})

    return SimpleNamespace(client=client, signer=signer, state=state, call=call, headers=headers,
                           settings=settings, token=token)


def denied(response):
    if response.status_code != 200:
        return True
    body = response.json()
    return 'error' in body or body['result'].get('isError') is True


def allowed(response):
    assert response.status_code == 200, response.text
    body = response.json()
    assert 'error' not in body and not body['result'].get('isError'), body
    return body['result']


def reasons():
    with Session(_engine) as session:
        return [row.reason for row in session.exec(select(AgentCallAudit)).all()]


def test_catalogue_is_the_read_only_ceiling_without_me(agents):
    tools = agents.client.post('/mcp', headers=agents.headers,
                               json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'}).json()['result']['tools']
    assert {tool['name'] for tool in tools} == agent_assertion.CEILING
    for tool in tools:
        assert 'assignee' not in tool['inputSchema'].get('properties', {})


def test_project_status_for_an_agent_with_the_tool(agents):
    result = allowed(agents.call('get_project_status', {'query': 'campaña'}))
    assert result['structuredContent']['records'] == []
    assert reasons()[-1] == 'allowed'
    with Session(_engine) as session:
        row = session.exec(select(AgentCallAudit)).all()[-1]
        assert (row.agent_id, row.generation_id, row.run_id, row.person_id) == (AGENT, GENERATION, RUN, PERSON)
        assert row.correlation and 'campaña' not in json.dumps(row.model_dump(), default=str)


def test_plane_reads_are_narrowed_by_the_interlocutor_and_allowlisted(agents):
    args = {'workspace_slug': 'synthetic', 'project_id': PROJECT}
    result = allowed(agents.call('list_work_items', args))
    assert result['structuredContent']['results'][0]['name'] == 'Synthetic title'
    assert 'hidden' not in json.dumps(result)
    # The agent may read every project; the person who wrote may not read OUTSIDE.
    assert denied(agents.call('list_work_items', {'workspace_slug': 'synthetic', 'project_id': OUTSIDE}))
    # Revoking the person's grant between two messages denies the next call.
    agents.state['person_scope'] = None
    assert denied(agents.call('list_work_items', args))
    agents.state['person_scope'] = frozenset({PROJECT})
    agents.state['agent_scope'] = None
    assert denied(agents.call('list_work_items', args))
    assert all(method == 'GET' for method, _ in agents.state['plane_requests'])


def test_agent_bot_read_does_not_renew_a_person_connection(agents, monkeypatch):
    from plane_mcp import consent_renewal
    monkeypatch.setattr(agents.settings, 'connect_outbox_enabled', True)
    async def no_person_renewal(_connection_id):
        raise AssertionError('agent bot must not renew a person connection')
    monkeypatch.setattr(consent_renewal, 'ensure', no_person_renewal)
    allowed(agents.call('list_work_items', {'workspace_slug': 'synthetic', 'project_id': PROJECT}))
    assert agents.state['plane_requests']


def test_background_run_uses_only_the_agent_grants(agents):
    run = authority_body()['run']
    agents.state['authority'] = authority_body(run={**run, 'person_id': None, 'trigger_kind': 'event'})
    args = {'workspace_slug': 'synthetic', 'project_id': OUTSIDE}
    allowed(agents.call('list_work_items', args, agents.signer.sign('list_work_items', args, person=None)))
    # A forged interlocutor on a background run is refused.
    assert denied(agents.call('list_work_items', args, agents.signer.sign('list_work_items', args)))


def test_denials(agents):
    args = {'query': 'x'}
    token = agents.signer.sign('get_project_status', args)
    allowed(agents.call('get_project_status', args, token))
    assert denied(agents.call('get_project_status', args, token))  # replay
    assert 'replay' in reasons()
    # A tool in the ceiling but not given to this agent.
    assert denied(agents.call('search_work_items', {'workspace_slug': 's', 'query': 'x'}))
    # Writes are outside the ceiling whatever the agent's tools say.
    agents.state['authority'] = authority_body(tools=['create_work_item'])
    assert denied(agents.call('create_work_item', {'workspace_slug': 's', 'project_id': PROJECT, 'name': 'x'}))
    agents.state['authority'] = authority_body()
    # «me» does not exist for an agent.
    assert denied(agents.call('list_work_items', {'workspace_slug': 's', 'project_id': PROJECT, 'assignee': 'me'}))
    # Paused, stale generation, closed run, module down: the next call denies.
    for authority in (authority_body(state='paused'),
                      authority_body(generation_id='99999999-9999-4999-8999-999999999999'),
                      authority_body(run={**authority_body()['run'], 'open': False}), None):
        agents.state['authority'] = authority
        assert denied(agents.call('get_project_status', args))
    agents.state['authority'] = authority_body()
    # A v1 delegation assertion or header never passes on the agent path.
    assert denied(agents.call('get_project_status', args,
                              agents.signer.sign('get_project_status', args, typ='oiksys-agent-delegation+jwt')))
    assert agents.call('get_project_status', args, extra={'Oiksys-Delegation': 'x'}).status_code == 403
    # Missing assertion.
    missing = agents.client.post('/mcp', headers=agents.headers, json={
        'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
        'params': {'name': 'get_project_status', 'arguments': args}})
    assert denied(missing)
    # Plaintext transport and duplicate headers.
    insecure = agents.client.post('http://localhost:8000/mcp', headers={**agents.headers, 'Oiksys-Agent': token},
                                  json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    assert insecure.status_code == 403
    duplicate = agents.client.post('/mcp', headers=[*agents.headers.items(), ('Oiksys-Agent', 'a'), ('Oiksys-Agent', 'b')],
                                   json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    assert duplicate.status_code == 403
    # Public routes never accept the agent credential.
    assert agents.client.get('/health', headers=agents.headers).status_code == 403
    assert {'transport', 'headers'} <= set(reasons())


def test_plane_bot_missing_denies(agents, tmp_path, monkeypatch):
    monkeypatch.setattr(agents.settings, 'agent_plane_token_file', str(tmp_path / 'absent'))
    assert denied(agents.call('list_work_items', {'workspace_slug': 's', 'project_id': PROJECT}))
    assert 'plane_unavailable' in reasons()
    assert agents.state['plane_requests'] == []


def test_flag_off_rejects_the_credential(agents, monkeypatch):
    monkeypatch.setattr(agents.settings, 'agents_v2_enabled', False)
    assert agents.call('get_project_status', {}).status_code in (401, 403)


def test_agent_credential_is_distinct(tmp_path, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, 'agents_v2_enabled', True)
    shared = 'synthetic-shared-token-' + 's' * 32
    bridge = secret_file(tmp_path, 'bridge', shared)
    monkeypatch.setattr(settings, 'agent_bridge_token_file', str(bridge))
    assert agent_principal.service_token_valid(shared)
    monkeypatch.setattr(settings, 'whatsapp_agent_token_file', str(secret_file(tmp_path, 'status', shared)))
    assert not agent_principal.service_token_valid(shared)
    bridge.chmod(0o644)
    monkeypatch.setattr(settings, 'whatsapp_agent_token_file', str(tmp_path / 'absent'))
    assert not agent_principal.service_token_valid(shared)
    assert not agent_principal.service_token_valid('plane_at_' + 'a' * 40)


def test_agent_reads_only_projects_with_one_registered_client(agents):
    """Review #90 finding 1: «*» never reaches an unmapped or ambiguous project."""
    run = authority_body()['run']
    for authority, person in ((authority_body(run={**run, 'person_id': None, 'trigger_kind': 'schedule'}), None),
                              (authority_body(), PERSON)):
        agents.state['authority'] = authority
        agents.state['person_scope'] = '*'
        for project in (UNMAPPED, AMBIGUOUS):
            args = {'workspace_slug': 'synthetic', 'project_id': project}
            assert denied(agents.call('list_work_items', args, agents.signer.sign('list_work_items', args, person=person)))
        args = {'workspace_slug': 'synthetic', 'project_id': PROJECT}
        allowed(agents.call('list_work_items', args, agents.signer.sign('list_work_items', args, person=person)))
    assert not any(UNMAPPED in path or AMBIGUOUS in path for _, path in agents.state['plane_requests'])


def test_public_https_ingress_denies_the_agent(agents):
    """Review #90 finding 2: HTTPS through the public route is not the mTLS front."""
    args = {'query': 'x'}
    for base in ('https://mcp.oiksys.example', 'https://192.0.2.60:8095', 'https://localhost:8000'):
        agents.client.base_url = base
        assert agents.call('get_project_status', args).status_code == 403
    assert reasons()[-1] == 'ingress'
    assert agents.state['authority_calls'] == 0
    agents.client.base_url = 'https://127.0.0.1:8000'
    allowed(agents.call('get_project_status', args))


@pytest.mark.parametrize('legacy', ['delegation', 'status'])
def test_shared_credential_fails_closed_for_every_principal(agents, tmp_path, monkeypatch, legacy):
    """Review #90 finding 3: a collision never falls through to a legacy principal."""
    from plane_mcp import delegated_plane, project_status
    if legacy == 'delegation':
        monkeypatch.setattr(delegated_plane, 'service_token_valid', lambda token: token == agents.token)
    else:
        monkeypatch.setattr(project_status, 'valid_token', lambda token: token == agents.token)
    args = {'query': 'x'}
    response = agents.client.post('/mcp', headers=agents.headers,  # no assertion: the legacy shape
                                  json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
                                        'params': {'name': 'get_project_status', 'arguments': args}})
    assert response.status_code in (401, 403)
    assert denied(agents.call('get_project_status', args))
    assert agents.state['authority_calls'] == 0
    from plane_mcp.mcp_server import TokenVerifier
    import asyncio
    assert asyncio.run(TokenVerifier().verify_token(agents.token)) is None


def test_preflight_failures_are_audited(agents, monkeypatch):
    """Review #90 finding 4: missing keys or Permisos still leave one audit row, without content."""
    from plane_mcp.main import mcp
    args = {'query': 'secret-words'}
    before = len(reasons())
    keys = agents.settings.agent_public_keys_file
    monkeypatch.setattr(agents.settings, 'agent_public_keys_file', '/nonexistent/keys.json')
    assert denied(agents.call('get_project_status', args))
    assert len(reasons()) == before + 1 and reasons()[-1] == 'preflight'
    monkeypatch.setattr(agents.settings, 'agent_public_keys_file', keys)
    monkeypatch.setattr(mcp, '_permissions', None)
    assert denied(agents.call('get_project_status', args))
    assert len(reasons()) == before + 2 and reasons()[-1] == 'preflight'
    with Session(_engine) as session:
        assert 'secret-words' not in json.dumps([r.model_dump() for r in session.exec(select(AgentCallAudit)).all()],
                                                default=str)
