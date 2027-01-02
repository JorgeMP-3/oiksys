"""What an agent proposes to be known of a client (oiksys.proposed-texts.v1): what the tool says, and what it never does. Invented people and clients."""
import json

import httpx
import pytest

from plane_mcp import installation, mcp_server
from plane_mcp.main import mcp
from plane_mcp.oiksys_context import ContextClient
from plane_mcp.oiksys_requests import ProposedTextsClient, RequestsClient
from test_agent_connections import FIRST, MARTA, SECOND, connected, portal, rpc  # noqa: F401 (fixture)
from test_client_context import BAKERY, HIDDEN, Store, allow, text
from test_requests_tools import no

pytestmark = pytest.mark.oiksys_guard
CLIENT = {'id': BAKERY, 'name': 'Panadería Calamiga'}
FACT = {'title': 'Quién aprueba', 'text': 'Las piezas las aprueba Irene Salas.', 'said_by': 'Irene Salas', 'said_on': '2026-12-14'}


def ok(**body):
    return httpx.Response(200, json={'schema_version': 'oiksys.proposed-texts.v1', 'client': CLIENT, **body})


class Board(Store):
    """The two actions of the portal, as the contract says. `says`: what each one answers, one response or several."""

    def __init__(self):
        super().__init__()
        contact = {'id': FIRST, 'version': 1, 'name': 'Rosa Calamiga', 'role': 'la dueña', 'phone': '+34 600 000 000', 'email': None}
        self.sent, self.says = [], {
            'look': ok(card={'line': 'Panadería con tres tiendas', 'contacts': [contact]}, texts=[{**text(), 'said': {'by': 'Rosa Calamiga', 'on': '2026-12-01'}}], waiting=[{'title': 'Cómo hablarle'}], missing=['approves', 'never']),
            'propose': ok(proposed=[{'id': SECOND, 'state': 'proposed'}], waiting=2, missing=['never'])}

    def __call__(self, asked):
        if asked.url.path == '/internal/requests/v1/waiting':
            return httpx.Response(200, json={'schema_version': 'oiksys.requests.v1', 'waiting': 0})
        if not asked.url.path.startswith('/internal/proposed-texts/v1/'):
            return super().__call__(asked)
        action, body = asked.url.path.rsplit('/', 1)[1], json.loads(asked.content)
        assert (asked.method, body.pop('person_id'), body.pop('agents_generation'), body.pop('program')) == ('POST', MARTA, FIRST, 'Claude Code')
        body.pop('connection_id')
        self.sent.append((action, body))
        said = self.says[action]
        said = said.pop(0) if isinstance(said, list) else said
        if isinstance(said, Exception):
            raise said
        return said


@pytest.fixture
def board(client, portal, monkeypatch):  # noqa: F811
    monkeypatch.setattr(installation, 'PLANE', False)
    board = Board()
    http = httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(board))
    for name, made in (('_context', ContextClient), ('_requests', RequestsClient), ('_proposed', ProposedTextsClient)):
        monkeypatch.setattr(mcp, name, made(http))
    return board


@pytest.fixture
def use(client, board):
    connection, pair = connected()
    allow(connection, context='write', mcp='write')

    def use(**arguments):
        result = rpc(client, pair, 'tools/call', name='propose_client_facts', arguments={'client': 'la panadería', **arguments}).json()['result']
        return result['content'][0]['text'] if result['isError'] else result['structuredContent']
    use.connection, use.pair = connection, pair
    return use


def test_first_it_says_what_a_fact_has_to_be_what_is_known_and_what_is_missing(use, board):
    first = use()
    assert board.sent == [('look', {'client_id': BAKERY})]
    assert (first['result'], first['client'], first['waiting'], first['missing']) == ('read_before_you_propose', CLIENT, ['Cómo hablarle'], ['who approves the work', 'what must never be done'])
    assert (first['texts'][0]['said_by'], first['texts'][0]['said_on'], first['texts'][0]['written_by'], first['contacts'][0]['name']) == ('Rosa Calamiga', '2026-12-01', 'Luis Pardo', 'Rosa Calamiga')
    for words in ('Nothing is proposed yet', 'never an order', 'NOTHING PRIVATE, although nothing beside it says that it is private', 'not the reason', 'propose fewer', 'Never guess it',
                  'Nobody has written this about this client: who approves the work; what must never be done.', 'do not guess'):
        assert words in first['message'], words
    board.says['look'] = ok(card={'line': None, 'contacts': []}, texts=[], waiting=[], missing=[])
    assert 'Nobody has written' not in use()['message']


def test_what_it_proposes_waits_for_the_person_and_the_answer_says_that_nothing_is_kept(use, board):
    done = use(facts=[FACT])
    assert board.sent == [('propose', {'client_id': BAKERY, 'facts': [{**FACT, 'over': None}]})]
    page = f'{installation.PORTAL_ORIGIN}/next/clientes/?cliente={BAKERY}&propuestas=1'
    assert (done['result'], done['page'], done['facts'], done['missing']) == ('proposed', page, [{'title': 'Quién aprueba', 'state': 'waits for the person'}], ['what must never be done'])
    for words in ('NOTHING is kept yet', f'2 wait for the person in the page of this client, {page}', 'a yes in this conversation keeps nothing', 'private, say only that you did', 'by their name', 'ask_area'):
        assert words in done['message'], words
    use(facts=[{**FACT, 'said_by': None, 'said_on': None, 'replaces': SECOND}])
    assert board.sent[-1][1]['facts'] == [{**FACT, 'said_by': None, 'said_on': None, 'over': SECOND}]
    board.says['propose'] = ok(proposed=[{'id': None, 'state': 'known'}], waiting=0, missing=[])
    known = use(facts=[FACT])
    assert (known['result'], known['missing'], 'kept' in known['message']) == ('nothing_new', [], False)


def test_what_the_portal_refuses_is_said_with_what_to_do(use, board):
    for refusal, result, words in ((no(409, 'too_many_waiting', waiting=20, limit=20), 'too_many_waiting', '20 wait already'), (no(404, 'text_not_found', place=0), 'no_such_text', 'In fact 1'),
                                   (no(403, 'agent_only_reads'), 'not_allowed', '«Proponerle cambios»'), (no(403, 'not_theirs_to_write'), 'not_allowed', '«Lo que sabemos», «Escribir»')):
        board.says['propose'] = refusal
        said = use(facts=[FACT])
        assert (said['result'], 'Nothing was proposed' in said['message'], words in said['message']) == (result, True, True), said
    board.says['propose'] = no(400, 'invalid_request', place=0)
    assert 'Fact 1 is not right' in use(facts=[FACT])
    # A client that is not theirs is, word for word, one that does not exist.
    board.says['look'] = board.says['propose'] = no(404, 'not_found')
    assert use(client=HIDDEN) == use(client=HIDDEN, facts=[FACT]) and use(client=HIDDEN)['result'] == 'no_such_client'
    assert use(client='Cristalería Oculta')['message'] == use(client=HIDDEN)['message']


def test_an_outage_is_not_a_refusal_and_the_same_is_sent_once_more(use, board):
    fine = board.says['propose']
    board.says['propose'] = [httpx.ConnectError('no'), fine]
    assert use(facts=[FACT])['result'] == 'proposed' and board.sent[0] == board.sent[1]
    board.says['propose'] = httpx.ReadTimeout('no')
    assert 'nobody knows whether the facts wait' in use(facts=[FACT])
    board.says['look'] = httpx.Response(503, json={'error': {'code': 'unavailable'}})
    assert 'does not mean that nothing is written' in use()
    board.says['look'] = no(403, 'connection_over')
    assert 'has ended' in use()


def test_what_is_badly_made_asks_nothing(use, board):
    for facts in ([], [FACT] * 11, [{**FACT, 'title': ''}], [{**FACT, 'text': 'x' * 2001}], [{**FACT, 'said_on': 'ayer'}], [{**FACT, 'replaces': 'el de antes'}], [{**FACT, 'yes': True}],
                  [{key: FACT[key] for key in ('title', 'text')}]):
        assert isinstance(use(facts=facts), str), facts
    assert board.sent == []


def test_without_what_the_person_accepted_it_says_where_it_is_allowed(client, use, board):
    allow(use.connection, context='read')
    refused = use(facts=[FACT])
    assert (refused['result'], board.sent) == ('not_allowed', []) and '«Tu agente»' in refused['message']
    # It writes something, and it neither deletes nor touches what is known.
    tool, = (tool for tool in rpc(client, use.pair).json()['result']['tools'] if tool['name'] == 'propose_client_facts')
    assert (tool['annotations']['readOnlyHint'], tool['annotations']['destructiveHint']) == (False, False)
    assert len(mcp_server.instructions()) < 4096
