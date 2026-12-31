"""What an agent leaves in the Inicio of its person: what the tool sends, what it says of each one, and when read_app asks for it. Invented people and letters."""
import httpx
import json
import pytest

from plane_mcp import installation
from plane_mcp.main import mcp
from plane_mcp.tools.left_waiting import LEAVE
from test_agent_connections import FIRST, MARTA, portal, rpc  # noqa: F401 (fixture)
from test_client_context import allow, ask, store  # noqa: F401 (fixtures)

pytestmark = pytest.mark.oiksys_guard
ONE, TWO = '57f02ec8113f', '9f7d186a14f6'
WAITS = {'item': ONE, 'about': 'Invitaciones para 60 personas'}
LETTER = {'id': 'x', 'mailbox': 'marta@tejado.example', 'date': '2026-12-31', 'time': '12:10', 'sender_check': 'sin comprobar', 'note': None,
          'written_outside': {'name': 'Julia Brizal', 'address': 'julia@brizal.example', 'subject': 'Invitaciones', 'text': 'Somos 60. ¿Llegan?'}}


@pytest.fixture
def door(client, ask, monkeypatch):  # noqa: F811
    seen, answers = [], []

    def route(request):
        seen.append((request.method, request.url.path, json.loads(request.content)))
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer if isinstance(answer, httpx.Response) else httpx.Response(200, json=answer)
    monkeypatch.setattr(mcp, '_apps', httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(route)))

    def door(tool, *given, **more):
        answers[:] = given
        result = rpc(client, ask.pair, 'tools/call', name=tool, arguments=more).json()['result']
        assert answers == [], 'everything it was given was asked for'
        return result['content'][0]['text'] if result['isError'] else result['structuredContent']
    door.seen, door.connection = seen, ask.connection
    return door


def said(*items, waiting=(WAITS,), others=0):
    return {'schema_version': 'oiksys.left-waiting.v1', 'items': [{'item': item, 'state': state} for item, state in items], 'waiting': list(waiting), 'others': others, 'limit': 5}


def test_what_waits_is_left_with_its_mark_what_it_is_about_and_its_day(door):
    answer = door('leave_in_home', said((TWO, 'answered'), (ONE, 'left')), waiting=[{**WAITS, 'until': '2027-01-08'}], answered=[TWO])
    [(method, path, sent)] = door.seen
    assert (method, path) == ('POST', '/internal/app-reads/v1/leave')
    assert sent == {'person_id': MARTA, 'agents_generation': FIRST, 'connection_id': door.connection, 'program': 'Claude Code', 'waiting': [{**WAITS, 'due': '2027-01-08'}], 'answered': [TWO]}
    assert answer['result'] == 'left' and [one['state'] for one in answer['items']] == ['answered', 'left'] and answer['waiting'] == [WAITS]
    # What it tells its person: where it is, that nobody else sees it, and that nothing was sent.
    assert installation.PORTAL_ORIGIN + '/next/' in answer['message'] and 'Only they see it' in answer['message'] and 'Nothing was sent' in answer['message']


def test_without_room_the_agent_is_told_which_ones_there_are_and_a_done_one_is_not_told_as_pending(door):
    five = [{'item': f'{n:012x}', 'about': f'Cosa {n}'} for n in range(5)]
    answer = door('leave_in_home', said((ONE, 'full'), waiting=five), waiting=[WAITS])
    assert answer['result'] == 'nothing_new' and '«Cosa 0»; «Cosa 1»' in answer['message'] and '«Cosa 4»' in answer['message'] and '`answered`' in answer['message']
    assert 'others' not in answer and 'Another agent' not in answer['message']
    # What another agent found where this one may not read is a number, and there is nothing to choose from.
    answer = door('leave_in_home', said((ONE, 'full'), waiting=five[:2], others=3), waiting=[WAITS])
    assert answer['others'] == 3 and 'Another agent left 3 of them' in answer['message'] and '«Cosa 1»' in answer['message']
    answer = door('leave_in_home', said((ONE, 'full'), waiting=(), others=5), waiting=[WAITS])
    assert (answer['waiting'], answer['others']) == ([], 5) and 'Do not try again' in answer['message'] and 'These are there' not in answer['message']
    answer = door('leave_in_home', said((ONE, 'done'), (TWO, 'unknown'), waiting=()), waiting=[WAITS, {'item': TWO, 'about': 'Otra'}])
    assert 'Do not tell it as pending' in answer['items'][0]['message'] and 'Read it again with read_app, once' in answer['items'][1]['message'] and answer['message'] == 'Nothing new was left.'


def test_a_refusal_says_what_was_wrong_and_never_that_it_was_left(door):
    wrong = door('leave_in_home', httpx.Response(400, json={'error': {'code': 'invalid_request'}, 'place': 0, 'reason': 'address'}), waiting=[WAITS])
    assert 'number 1' in wrong and '80 characters' in wrong and 'Nothing was left' in wrong
    for status in (403, 404):
        assert '«Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta»' in door('leave_in_home', httpx.Response(status, json={'error': {'code': 'not_found'}}), waiting=[WAITS])
    assert 'too many times' in door('leave_in_home', httpx.Response(429, json={'error': {'code': 'try_later'}}), waiting=[WAITS])
    assert door('leave_in_home', httpx.Response(409, json={'error': {'code': 'program_off'}}), waiting=[WAITS])['result'] == 'program_off'
    # With no answer nobody knows, and asking again leaves nothing twice.
    for unknown in (httpx.ConnectError('x'), httpx.Response(503, json={'error': {'code': 'unavailable'}}), httpx.Response(200, json={'schema_version': 'other'}), httpx.Response(200, json=said((ONE, 'new')))):
        assert 'Nobody knows whether it was left' in door('leave_in_home', unknown, waiting=[WAITS])


def test_what_is_not_a_mark_or_a_day_is_not_even_asked(door):
    for wrong in ({'waiting': [{**WAITS, 'item': 'the letter of Julia'}]}, {'waiting': [{**WAITS, 'who': 'Julia'}]}, {'waiting': [{**WAITS, 'until': 'el viernes'}]}, {'waiting': [{**WAITS, 'about': 'x' * 81}]}, {'answered': ['x']}, {'waiting': []}):
        assert isinstance(door('leave_in_home', **wrong), str)
    assert door.seen == []


def test_my_home_says_how_a_letter_was_checked_only_when_there_is_one(door):
    empty = {'schema_version': 'oiksys.agent-home.v1', 'today': '2027-01-04', 'count': 1, 'more': 0, 'prepared_more': 0, **{key: [] for key in ('waits', 'day', 'next', 'notices', 'prepared', 'failed', 'partial', 'disabled', 'not_allowed', 'not_offered')}}
    left = {'title': 'El pago', 'says': 'Julia espera tu respuesta, en tu correo', 'from': 'Correo', 'since': 'Hoy a las 9:15', 'url': '/next/?abre=left%3A1'}
    answer = door('my_home', {**empty, 'waits': [{**left, 'checked': 'la firma no es válida'}]})
    assert answer['waits'][0]['checked'] == 'la firma no es válida' and 'anybody can write as somebody else' in answer['message']
    answer = door('my_home', {**empty, 'waits': [left]})
    assert 'checked' not in answer['waits'][0] and '`checked`' not in answer['message']


def test_read_app_asks_for_it_only_when_what_it_read_can_be_left(door):
    def read(**more):
        return door('read_app', {'schema_version': 'oiksys.app-reads.v1', 'operation': 'mail.written-by@1', 'status': 'complete', 'items': [{**LETTER, **more}]}, operation='mail.written-by@1', who='Julia')['message']
    assert LEAVE in read(item=ONE) and LEAVE in read(in_home='done') and 'leave_in_home' not in read()


def test_my_home_sends_it_to_look_where_somebody_may_be_waiting_only_when_it_may_leave_what_it_finds(door):
    empty = {'schema_version': 'oiksys.agent-home.v1', 'today': '2027-01-04', 'count': 0, 'more': 0, 'prepared_more': 0, **{key: [] for key in ('waits', 'day', 'next', 'notices', 'prepared', 'failed', 'partial', 'disabled', 'not_allowed', 'not_offered')}}
    told = door('my_home', {**empty, 'outside': ['Correo', 'Slack']})['message']
    assert '«Correo», «Slack»' in told and 'look there too before you answer' in told and 'leave_in_home' in told
    assert 'leave_in_home' not in door('my_home', empty)['message']
