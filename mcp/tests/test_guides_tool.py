"""The agent of a person says how and where something is done in OikSys: what the tool asks, what it says and what it never does. Invented people."""
import httpx
import json
import pytest

from plane_mcp import installation
from plane_mcp.main import mcp
from test_agent_connections import FIRST, MARTA, portal, rpc  # noqa: F401 (fixture)
from test_client_context import allow, ask, store  # noqa: F401 (fixtures)

pytestmark = pytest.mark.oiksys_guard
CLIENT = {'title': 'Añadir un cliente en Clientes', 'about': 'Y decir quién lo ve', 'steps': ['Abre Clientes y pulsa «Nuevo cliente».'], 'opens': {'name': 'Abrir Clientes', 'url': '/next/clientes/'}, 'url': '/next/guias/?abrir=alta'}
KIT = {'title': 'Crear una herramienta tú', 'about': 'Si trabajas con un agente', 'steps': [], 'opens': {'name': 'Abrir el kit', 'url': 'https://kit.example/devkit'}, 'whole': '/next/guias/movil/', 'url': '/next/guias/?abrir=crear'}
TITLES = ['Tu primer día', 'Añadir un cliente en Clientes']


@pytest.fixture
def guides(client, ask, monkeypatch):  # noqa: F811
    seen, answers = [], []

    def route(request):
        assert (request.method, request.url.path) == ('POST', '/internal/app-reads/v1/guides')
        seen.append(json.loads(request.content))
        answer = answers.pop(0)
        return answer if isinstance(answer, httpx.Response) else httpx.Response(200, json={'schema_version': 'oiksys.agent-guides.v1', 'found': answer, 'guides': TITLES})
    monkeypatch.setattr(mcp, '_apps', httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(route)))

    def guides(words, *given, **more):
        answers[:] = given
        result = rpc(client, ask.pair, 'tools/call', name='how_to_in_oiksys', arguments={'words': words, **more}).json()['result']
        assert answers == [], 'everything it was given was asked for'
        return result['content'][0]['text'] if result['isError'] else result['structuredContent']
    guides.seen, guides.connection = seen, ask.connection
    return guides


def test_the_steps_come_with_the_link_that_opens_the_place(guides):
    answer = guides('  cliente\n nuevo ', [CLIENT, KIT])
    here = installation.PORTAL_ORIGIN
    assert answer['found'] == [{**CLIENT, 'opens': {'name': 'Abrir Clientes', 'url': here + '/next/clientes/'}, 'url': here + '/next/guias/?abrir=alta'},
                               {**KIT, 'whole': here + '/next/guias/movil/', 'url': here + '/next/guias/?abrir=crear'}]
    assert (answer['result'], answer['guides']) == ('found', TITLES)
    assert 'in this same answer where it is and what to press' in answer['message'] and 'do not offer to ask another area' in answer['message']
    assert guides.seen == [{'person_id': MARTA, 'agents_generation': FIRST, 'connection_id': guides.connection, 'program': 'Claude Code', 'words': 'cliente nuevo'}]


def test_what_no_guide_explains_is_not_guessed(guides):
    nothing = guides('relámpago', [])
    assert (nothing['result'], nothing['found'], nothing['guides']) == ('nothing_found', [], TITLES)
    assert 'Never guess a button or a place' in nothing['message'] and 'search_oiksys' in nothing['message']
    # One 503 is a permission that changed meanwhile. An address that is not one is not given.
    assert guides('cliente', httpx.Response(503), [CLIENT])['result'] == 'found'
    for bad in ('//evil.example/', 'http://evil.example/', 'javascript:x'):
        assert 'could not be read now' in guides('cliente', [{**CLIENT, 'url': bad}]), bad
    for status, said in ((404, 'its access has ended'), (403, 'its access has ended'), (400, 'two or three key words'), (429, 'Too many at once')):
        assert said in guides('cliente', httpx.Response(status)), status
    for words, more in (('a', {}), ('x' * 101, {}), ('cliente', {'client': 'x'})):
        assert isinstance(guides(words, **more), str)
