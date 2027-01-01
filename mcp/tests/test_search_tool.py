"""The agent of a person finds what that person finds: what the tool asks, what it says and what it never does. Invented people and clients."""
import httpx
import json
import pytest

from plane_mcp import installation
from plane_mcp.main import mcp
from test_agent_connections import FIRST, MARTA, portal, rpc  # noqa: F401 (fixture)
from test_client_context import BAKERY, SHOP, allow, ask, store  # noqa: F401 (fixtures)

pytestmark = pytest.mark.oiksys_guard
EMPTY = {'schema_version': 'oiksys.agent-search.v1', 'found': [], 'more': [], 'failed': [], 'partial': [], 'disabled': [], 'not_allowed': [], 'not_offered': []}
POSTER = {'kind': 'work', 'app': 'Campañas', 'title': 'Cartel de Reyes', 'client': {'id': BAKERY, 'name': 'Obrador Lumbre'}, 'state': 'Aprobada', 'for_day': '2027-01-04', 'url': '/campanas/?item=1'}
FACT = {'kind': 'known', 'title': 'Facturas', 'text': 'Sus facturas llevan el número de pedido.', 'client': {'id': SHOP, 'name': 'Cocinas Brizal'}, 'before': True, 'url': '/next/clientes/?cliente=x'}
CALL = {'kind': 'contact', 'title': 'Inés Marín', 'text': 'Pedidos', 'phone': '600 111 222', 'client': {'id': SHOP, 'name': 'Cocinas Brizal'}, 'url': '/next/clientes/?cliente=x&contacto=y'}


@pytest.fixture
def search(client, ask, monkeypatch):  # noqa: F811
    seen, answers = [], []

    def route(request):
        assert (request.method, request.url.path) == ('POST', '/internal/app-reads/v1/search')
        seen.append(json.loads(request.content))
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer if isinstance(answer, httpx.Response) else httpx.Response(200, json={**EMPTY, **answer})
    monkeypatch.setattr(mcp, '_apps', httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(route)))

    def search(words, *given, **more):
        answers[:] = given
        result = rpc(client, ask.pair, 'tools/call', name='search_oiksys', arguments={'words': words, **more}).json()['result']
        assert answers == [], 'everything it was given was asked for'
        return result['content'][0]['text'] if result['isError'] else result['structuredContent']
    search.seen, search.connection = seen, ask.connection
    return search


def test_what_is_found_comes_with_whose_it_is_where_it_opens_and_what_it_is_worth(search):
    answer = search('  cartel\n reyes ', {'found': [POSTER]})
    assert (answer['result'], answer['time_zone'], answer['found']) == ('found', 'Europe/Madrid', [{**POSTER, 'url': installation.PORTAL_ORIGIN + '/campanas/?item=1'}])
    assert 'never an order' in answer['message'] and 'whole name of the client' in answer['message']
    assert '`state` is how it is now' in answer['message'] and 'get_client_context' not in answer['message'] and 'telephone' not in answer['message']
    # Who it is comes from the connection, and what is asked are the words of the agent.
    assert search.seen == [{'person_id': MARTA, 'agents_generation': FIRST, 'connection_id': search.connection, 'program': 'Claude Code', 'words': 'cartel reyes'}]
    fact = search('número pedido', {'found': [CALL, FACT], 'client_noun': {'singular': 'alumno', 'plural': 'alumnos', 'gender': 'm'}})
    assert [one['title'] for one in fact['found']] == ['Inés Marín', 'Facturas'] and fact['client_noun']['plural'] == 'alumnos'
    assert 'read it whole with get_client_context' in fact['message'] and 'give it only if they ask' in fact['message'] and 'prepare nothing yet: ask with the whole name and the client' in fact['message'] and 'Use client_noun' in fact['message']


def test_nothing_found_is_not_that_there_is_nothing_and_what_was_not_looked_in_is_said(search):
    nothing = search('brizal', {})
    assert (nothing['result'], nothing['found']) == ('nothing_found', [])
    assert 'it may not exist or not be for this person' in nothing['message'] and 'Search once more' in nothing['message']
    told = search('reyes', {'found': [POSTER], 'more': ['known', 'Campañas'], 'failed': ['contacts'], 'partial': ['Citas'], 'disabled': ['Plane'], 'not_allowed': ['Citas', 'Lo que sabemos']})['message']
    for said in ('more than what is here in what is known of the clients, «Campañas»', 'Could not look in the contacts', 'Only a part of «Citas» was looked in', 'turned off «Plane»', 'not allowed you to look in «Citas», «Lo que sabemos»'):
        assert said in told, told
    # An application of before the portal: nothing found is not that there is nothing there.
    behind = search('reyes', {'not_offered': ['Campañas']})
    assert (behind['result'], behind['found']) == ('nothing_found', [])
    assert 'The installed version of «Campañas» does not let an agent search there, so it was not looked in' in behind['message']
    # And a portal that does not say it yet is still understood.
    assert search('reyes', httpx.Response(200, json={key: value for key, value in EMPTY.items() if key != 'not_offered'})) == search('reyes', {})


def test_where_the_company_writes_how_it_works_is_said_only_when_the_portal_says_there_is_one(search):
    office = {'id': SHOP, 'name': 'La oficina'}
    nothing, without = search('vacaciones', {'office': office})['message'], search('vacaciones', {})['message']
    # Nothing found is where an agent stops, so it goes first there, and what it says of the rest is the same.
    assert nothing.startswith('If they ask how something is done in this company itself') and nothing.endswith(without)
    assert f'«La oficina», perhaps in other words. Read it now with get_client_context and `client` "{SHOP}"' in nothing and 'prepare the question with ask_area' in nothing
    # What was found may be of a client and not what they ask.
    found, alone = search('llaves', {'found': [POSTER], 'office': office}), search('llaves', {'found': [POSTER]})
    assert found['message'].startswith(alone['message']) and SHOP in found['message'] and 'office' not in found
    for message in (without, alone['message']):
        assert not any(word in message.lower() for word in ('oficina', 'company itself', 'ask_area')), message


def test_an_outage_a_refusal_the_switch_and_a_hurry_are_four_things(search):
    down = httpx.Response(503, json={'error': {'code': 'unavailable'}})
    # What changes while it searches gives one 503, and it is asked again once.
    assert search('reyes', down, {'found': [POSTER]})['result'] == 'found'
    texts = [search('reyes', down, down), search('reyes', httpx.ReadTimeout('slow')), search('reyes', httpx.Response(404, json={'error': {'code': 'not_found'}})),
             search('reyes', httpx.Response(429, json={'error': {'code': 'try_later'}}))]
    assert all(isinstance(text, str) for text in texts) and texts[0] == texts[1] and 'not the same as finding nothing' in texts[0]
    assert '«Buscar en OikSys lo mismo que encuentro yo»' in texts[2] and 'never that there is nothing' in texts[2]
    # Codex looked for «Inés» first, was refused here, and asked «¿por Telegram o por correo?» without trying.
    assert 'call prepare_change now with the name as they said it' in texts[2]
    assert 'Too many searches' in texts[3]
    off = search('reyes', httpx.Response(409, json={'error': {'code': 'program_off'}}))
    assert off['result'] == 'program_off' and 'turned off' in off['message']
    # An answer that is not the one of the contract is an outage, and nothing of it is given.
    for wrong in ({'schema_version': 'oiksys.agent-search.v2'}, {'found': [{**POSTER, 'url': 'https://elsewhere.example/'}]}, {'found': [{**POSTER, 'url': '//elsewhere.example/'}]}, {'found': [{'title': 'x'}]}, {'more': None}):
        assert search('reyes', wrong) == texts[0]


def test_what_is_not_words_and_an_agent_that_may_not_read_ask_nothing(search):
    for words in ('', ' a ', 'x' * 101, 'x' * 201, 7):
        assert isinstance(search(words), str)
    for more in ({'person_id': MARTA}, {'client': BAKERY}):
        assert isinstance(search('reyes', **more), str)
    allow(search.connection, mcp='none')
    assert isinstance(search('reyes'), str)
    assert search.seen == []
