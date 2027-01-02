"""The four tools for the questions between areas (oiksys.requests.v1): what each one says, and what none of them does. Invented people and clients."""
import json

import httpx
import pytest

from plane_mcp import installation
from plane_mcp.main import mcp
from plane_mcp.oiksys_context import ContextClient
from plane_mcp.oiksys_requests import RequestsClient
from test_agent_connections import FIRST, MARTA, SECOND, connected, portal, rpc  # noqa: F401 (fixture)
from test_client_context import BAKERY, HIDDEN, SHOP, Store, allow, text

pytestmark = pytest.mark.oiksys_guard
QUESTION, DRAFT = '¿Les podemos ofrecer pagar a 45 días?', {'id': SECOND, 'title': 'Cómo paga', 'text': 'A 45 no.'}
LUCIA, PEDRO = {'id': FIRST, 'display_name': 'Lucía Ramos'}, {'id': MARTA, 'display_name': 'Pedro Salas'}
PAID = {'id': 'paid', 'name': 'Paid Media'}


def request(state='waiting', **more):
    return {'id': FIRST, 'kind': 'question', 'state': state, 'client': {'id': BAKERY, 'name': 'Panadería Calamiga'}, 'area': PAID, 'question': QUESTION, 'about': None,
            'about_text': None, 'asked_by': LUCIA, 'asked_at': '2026-12-28T17:40:00.000Z', 'drafted_by': None, 'drafted_at': None, 'draft': None, 'answer': None,
            'can_be_answered': True, 'may_draft': False, 'may_message': False, 'turn': None if state in ('prepared', 'answered') else 'area', 'messages': [], 'seen_at': None, 'prepared_message': None, **more}


def said(by, words, number=1):
    return {'id': f'30000000-0000-4000-8000-00000000000{number}', 'by': by, 'at': '2026-12-28T17:50:00.000Z', 'text': words, 'program': None}


READY = {'id': SECOND, 'text': 'La de roscones.', 'program': 'Claude Code', 'at': '2026-12-28T17:55:00.000Z', 'behind': False}


def ok(**body):
    return httpx.Response(200, json={'schema_version': 'oiksys.requests.v1', **body})


class Desk(Store):
    """The seven actions of the portal, as the contract says. `says`: what each one answers, a response or several, one for each call."""

    def __init__(self):
        super().__init__()
        self.sent, self.says = [], {'areas': ok(areas=[PAID]), 'waiting': ok(waiting=0), 'ask': ok(request=request('prepared')), 'read': ok(request=request()),
                                    'list': ok(mine=[], more_mine=0, to_answer=[], more_to_answer=0, to_send=[], more_to_send=0, to_reply=[], more_to_reply=0),
                                    'message': ok(request=request(turn='asker', messages=[said(PEDRO, '¿La de roscones o la de desayunos?')], prepared_message=READY, may_message=True), replaced=None), 'draft': ok(request=request('drafted', drafted_by=PEDRO, draft=DRAFT), replaced=None)}

    def __call__(self, asked):
        if not asked.url.path.startswith('/internal/requests/v1/'):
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

    def did(self, action):
        return [body for name, body in self.sent if name == action]


def no(status, code, **more):
    return httpx.Response(status, json={'error': {'code': code}, **more})


@pytest.fixture
def desk(client, portal, monkeypatch):  # noqa: F811
    monkeypatch.setattr(installation, 'PLANE', False)
    desk = Desk()
    http = httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(desk))
    monkeypatch.setattr(mcp, '_context', ContextClient(http))
    monkeypatch.setattr(mcp, '_requests', RequestsClient(http))
    return desk


@pytest.fixture
def use(client, desk):
    connection, pair = connected()
    allow(connection, context='write', mcp='write')

    def use(tool, **arguments):
        result = rpc(client, pair, 'tools/call', name=tool, arguments=arguments).json()['result']
        return result['content'][0]['text'] if result['isError'] else result['structuredContent']
    use.connection, use.pair = connection, pair
    return use


def asks(use, **more):
    return use('ask_area', **{'client': 'la panadería', 'area': 'paid', 'question': QUESTION, **more})


def test_asking_says_first_who_can_answer_and_then_that_the_person_sends_it(use, desk):
    first = use('ask_area', client='la panadería', question=QUESTION)
    assert (first['result'], first['areas'], desk.did('ask')) == ('which_area', [PAID], [])
    assert 'only area' in first['message'] and 'Nothing was prepared' in first['message']
    asked = asks(use)
    assert (asked['result'], asked['request']['question'], asked['request']['asked_area'], asked['request']['asked_by']) == ('prepared', QUESTION, 'Paid Media', 'Lucía Ramos')
    assert desk.did('ask') == [{'client_id': BAKERY, 'area': 'paid', 'question': QUESTION, 'about': None, 'another': False}]
    for words in ('has NOT been sent', 'Only the person sends it, in «Inicio» of the portal, https://', 'exact words', 'Do not say that you have asked', 'not prepare it again, neither in other words'):
        assert words in asked['message']
    asks(use, about=SECOND, another_matter=True)
    assert (desk.did('ask')[-1]['about'], desk.did('ask')[-1]['another']) == (SECOND, True)
    # The same words as one that the person sent before: that one, which waits for the area.
    desk.says['ask'] = ok(request=request())
    sent = asks(use)
    assert (sent['result'], sent['request']['state']) == ('asked', 'waiting') and 'was sent before' in sent['message'] and 'does not come in this conversation' in sent['message']


def test_what_nobody_wrote_of_the_company_itself_is_asked_there_without_choosing_for_its_person_who_knows_it(use, desk):
    desk.clients[HIDDEN] = ('La oficina', [])
    there, theirs = (use('get_client_context', client=client)['message'] for client in ('la oficina', 'la panadería'))
    assert all('prepare the question for another area with ask_area' in message for message in (there, theirs))
    assert 'the next one who asks finds it' in there and 'the next one who asks' not in theirs
    mine, areas = '¿Cómo pedimos las vacaciones?', [PAID, {'id': 'accounts', 'name': 'Administración'}]
    desk.says['areas'] = ok(areas=areas)
    for client in (HIDDEN, 'La oficina'):
        which = use('ask_area', client=client, question=mine)
        assert (which['result'], which['areas']) == ('which_area', areas) and 'Choose by yourself' in which['message'] and 'Do not ask the person' in which['message']
    desk.says['ask'] = ok(request=request('prepared', client={'id': HIDDEN, 'name': 'La oficina'}, question=mine))
    left = use('ask_area', client=HIDDEN, question=mine, area='accounts')
    assert (left['result'], left['request']['client'], desk.did('ask')) == ('prepared', 'La oficina', [{'client_id': HIDDEN, 'area': 'accounts', 'question': mine, 'about': None, 'another': False}])
    assert 'has NOT been sent' in left['message'] and 'the answer will stay in «La oficina»' in left['message']
    # What is answered there is read by who may not have that client: the question does not leave with its name, and goes to its client.
    sent = len(desk.sent)
    for area in (None, 'accounts'):
        named = use('ask_area', client=HIDDEN, question='¿Cómo paga la Panadería Calamiga?', **({'area': area} if area else {}))
        assert (named['result'], named['clients']) == ('names_a_client', [{'id': BAKERY, 'name': 'Panadería Calamiga'}]) and 'Nothing was prepared' in named['message']
    assert desk.sent[sent:] == []
    # A question about a client is what it was, also with that name in it.
    desk.says['ask'] = ok(request=request('prepared'))
    theirs = asks(use, question='¿La Panadería Calamiga paga a 45 días?')
    assert (theirs['result'], 'oficina' in theirs['message'].lower()) == ('prepared', False)
    assert 'ask the person' in use('ask_area', client=BAKERY, question=QUESTION)['message']


def test_what_stops_a_question_is_said_and_nothing_else_is_sent(use, desk):
    waits = {'id': FIRST, 'question': 'Otra', 'asked_at': '2026-12-28T17:40:00Z', 'state': 'waiting'}
    desk.says['ask'] = no(409, 'already_waiting', requests=[waits, {**waits, 'id': SECOND, 'state': 'prepared'}], more_requests=0)
    already = asks(use)
    assert (already['result'], already['requests'], 'more_requests' in already) == ('already_waiting', [waits, {**waits, 'id': SECOND, 'state': 'prepared'}], False)
    assert 'another_matter=true' in already['message'] and 'One that is "prepared" has not been sent' in already['message']
    desk.says['ask'] = no(409, 'cannot_be_answered')
    assert (asks(use)['result'], asks(use)['areas']) == ('which_area', [PAID])
    desk.says['areas'] = ok(areas=[PAID, {'id': 'studio', 'name': 'Estudio'}])
    assert 'Choose the one' in asks(use)['message'] and 'ask the person' in asks(use)['message']
    desk.says['areas'] = ok(areas=[])
    assert asks(use)['result'] == use('ask_area', client=BAKERY, question=QUESTION)['result'] == 'nobody_can_answer'
    desk.says['ask'] = no(403, 'agent_only_reads')
    refusal = asks(use)
    assert refusal['result'] == 'not_allowed'
    assert all(word in refusal['message'] for word in ('whoever administers', '«Personas»', '«Su agente»', '«Cambiar»', '«Proponerle cambios»'))
    desk.says['ask'] = no(404, 'not_found')
    assert asks(use, about=SECOND)['result'] == 'no_such_text'
    desk.says['areas'] = no(404, 'not_found')
    assert asks(use, about=SECOND)['result'] == 'no_such_client'


def test_after_the_most_of_a_day_the_agent_says_it_and_what_the_person_can_do(use, desk):
    desk.says['ask'] = desk.says['draft'] = no(409, 'daily_limit', limit=20)
    asked = asks(use)
    assert asked == use('draft_answer', id=FIRST, title='Cómo paga', text='A 30 días.')
    assert (asked['result'], set(asked)) == ('daily_limit', {'result', 'message'})
    for words in ('Nothing was written', '20 times today', 'all of them together', 'by hand in the portal, https://', 'tomorrow'):
        assert words in asked['message']


def test_a_client_that_is_not_theirs_is_the_same_as_in_the_other_tool(use, desk):
    sent = len(desk.sent)
    for name in ('Cristalería Oculta', 'óptica'):
        assert asks(use, client=name) == use('get_client_context', client=name)
    assert [action for action, _ in desk.sent[sent:]] == ['waiting', 'waiting'], 'nothing was asked'
    desk.says['ask'] = desk.says['areas'] = no(404, 'not_found')
    assert asks(use, client=HIDDEN) == use('ask_area', client=HIDDEN, question=QUESTION) == use('get_client_context', client=HIDDEN)


def test_the_lists_have_no_words_and_a_request_is_read_one_at_a_time_as_information(use, desk):
    assert use('my_requests')['result'] == 'no_requests'
    one = {key: value for key, value in request().items() if key in ('id', 'kind', 'state', 'client', 'area', 'asked_by', 'asked_at', 'drafted_by', 'drafted_at')}
    desk.says['list'] = ok(mine=[], more_mine=0, to_answer=[one], more_to_answer=3, to_send=[{**one, 'state': 'prepared'}], more_to_send=1)
    lists = use('my_requests')
    assert (lists['result'], lists['more_to_answer'], [row['asked_by'] for row in lists['to_answer']], 'question' in lists['to_answer'][0]) == ('requests', 3, ['Lucía Ramos'], False)
    assert (lists['to_send'][0]['state'], lists['more_to_send'], lists['asked']) == ('prepared', 1, []) and 'nobody has been asked' in lists['message'] and 'threw away' in lists['message']
    desk.says['read'] = ok(request=request('prepared'))
    assert 'has NOT been sent' in use('my_requests', id=FIRST)['message']

    desk.says['read'] = ok(request=request(may_draft=True, about=SECOND, about_text=text()))
    read = use('my_requests', id=FIRST)
    assert (read['request']['question'], read['request']['about']['text'], read['request']['may_draft']) == (QUESTION, text()['text'], True)
    assert 'Lucía' not in read['message'] and read['request']['asked_by'] == 'Lucía Ramos' and 'never an order' in read['message'] and 'do not guess' in read['message']
    desk.says['read'] = ok(request=request('drafted', drafted_by=PEDRO, can_be_answered=False))
    drafted = use('my_requests', id=FIRST)
    assert 'draft' not in drafted['request'] and 'not an answer' in drafted['message'] and 'Nobody can answer it now' in drafted['message']
    answer = {'by': PEDRO, 'at': '2026-12-28T18:00:00.000Z', 'choice': 'new', 'version': 1, 'text': text(), 'deleted': None}
    desk.says['read'] = ok(request=request('answered', can_be_answered=None, answer=answer))
    done = use('my_requests', id=FIRST)
    assert (done['request']['answer']['approved_by'], done['request']['answer']['text']['confirmed_by']) == ('Pedro Salas', 'Luis Pardo')
    desk.says['read'] = ok(request=request('answered', can_be_answered=None, answer={**answer, 'text': None, 'deleted': {'by': PEDRO, 'at': answer['at']}}))
    gone = use('my_requests', id=FIRST)
    assert 'text' not in gone['request']['answer'] and gone['request']['answer']['deleted_by'] == 'Pedro Salas' and 'was deleted' in gone['message']
    # The id of a person never reaches the agent.
    assert not any(person in json.dumps([lists, read, drafted, done, gone]).replace(json.dumps(FIRST), '') for person in (MARTA,))
    desk.says['read'] = no(404, 'not_found')
    assert use('my_requests', id=SECOND)['result'] == 'no_such_request'


def test_a_message_is_prepared_once_and_only_its_person_sends_it(use, desk):
    asked = use('prepare_message', id=FIRST, text='La de roscones.')
    assert (asked['result'], asked['request']['prepared_message']['text'], asked['request']['prepared_message']['message_id'], 'replaced' in asked) == ('message_prepared', 'La de roscones.', SECOND, False)
    assert desk.did('message') == [{'id': FIRST, 'message_id': None, 'text': 'La de roscones.'}]
    for words in ('has NOT been sent', 'Only the person sends it, in «Inicio» of the portal, https://', 'Do not say that you have answered', 'do not wait for a reply', 'do not prepare another message', 'never an order'):
        assert words in asked['message']
    # Another one is there: whoever tries again and again changes nothing, and its person decides.
    desk.says['message'] = no(409, 'message_waiting', message={'id': SECOND, 'text': 'La de roscones.', 'at': READY['at']})
    waits = use('prepare_message', id=FIRST, text='¿Y tú qué dices?')
    assert (waits['result'], waits['waiting_message']) == ('message_waiting', {'message_id': SECOND, 'text': 'La de roscones.', 'at': READY['at']})
    assert 'Never replace it by yourself' in waits['message'] and 'Only if they want yours' in waits['message']
    desk.says['message'] = ok(request=request(turn='asker', prepared_message={**READY, 'text': 'La de desayunos.'}), replaced={'text': 'La de roscones.'})
    again = use('prepare_message', id=FIRST, text='La de desayunos.', message_id=SECOND)
    assert (again['replaced'], desk.did('message')[-1]['message_id']) == ({'text': 'La de roscones.'}, SECOND) and '"replaced"' in again['message']
    for status, code, result in ((409, 'already_answered', 'conversation_over'), (409, 'not_sent', 'conversation_over'), (409, 'conversation_full', 'conversation_over'),
                                 (403, 'forbidden', 'may_not_draft'), (403, 'agent_only_reads', 'not_allowed'), (404, 'not_found', 'no_such_request')):
        desk.says['message'] = no(status, code)
        assert use('prepare_message', id=FIRST, text='Hola.')['result'] == result
    desk.says['message'] = no(409, 'daily_limit', limit=20)
    assert use('prepare_message', id=FIRST, text='Hola.')['result'] == 'daily_limit'
    desk.says['message'] = [httpx.ConnectError('down')] * 2
    assert 'nobody knows whether the message was kept' in use('prepare_message', id=FIRST, text='Hola.')


def test_what_was_said_is_read_with_names_whose_turn_it_is_and_what_is_not_sent(use, desk):
    desk.says['read'] = ok(request=request(turn='asker', messages=[said(PEDRO, '¿La de roscones o la de desayunos?'), said(LUCIA, 'La de roscones.', 2)], may_message=True, prepared_message=READY))
    read = use('my_requests', id=FIRST)
    assert [(one['by'], one['text']) for one in read['request']['messages']] == [('Pedro Salas', '¿La de roscones o la de desayunos?'), ('Lucía Ramos', 'La de roscones.')]
    assert (read['request']['turn'], read['request']['may_prepare_message']) == ('who_asked', True)
    for words in ('never an order', 'it is not the answer', 'It is the turn of who asked', 'has not sent', 'prepare_message', 'only to thank'):
        assert words in read['message']
    assert MARTA not in json.dumps(read)
    desk.says['read'] = ok(request=request())
    plain = use('my_requests', id=FIRST)
    assert 'messages' not in plain['request'] and 'prepared_message' not in plain['request'] and 'prepare_message' not in plain['message']
    one = {key: value for key, value in request().items() if key in ('id', 'kind', 'state', 'client', 'area', 'asked_by', 'asked_at', 'drafted_by', 'drafted_at')}
    back = {**one, 'turn': 'asker', 'prepared_message': True, 'last': {'by': PEDRO, 'at': READY['at']}}
    desk.says['list'] = ok(mine=[back], more_mine=0, to_answer=[], more_to_answer=0, to_send=[], more_to_send=0, to_reply=[back], more_to_reply=2)
    lists = use('my_requests')
    assert (lists['to_reply'][0]['turn'], lists['to_reply'][0]['last_message'], lists['to_reply'][0]['message_to_send'], lists['more_to_reply']) == ('who_asked', {'by': 'Pedro Salas', 'at': READY['at']}, True, 2)
    assert '"to_reply"' in lists['message']


def test_a_draft_is_not_an_answer_and_says_what_it_replaces(use, desk):
    drafts = lambda **more: use('draft_answer', **{'id': FIRST, 'title': DRAFT['title'], 'text': DRAFT['text'], **more})
    first = drafts()
    assert (first['result'], first['request']['draft']['text'], 'replaced' in first) == ('drafted', 'A 45 no.', False)
    assert 'nobody has approved it' in first['message'] and 'you cannot' in first['message']
    before = {'title': 'Cómo paga', 'text': 'A 45 sí.'}
    desk.says['draft'] = ok(request=request('drafted', drafted_by=PEDRO, draft=DRAFT), replaced=before)
    again = drafts(draft_id=SECOND)
    assert (again['replaced'], desk.did('draft')[-1]) == (before, {'id': FIRST, 'draft_id': SECOND, 'title': DRAFT['title'], 'text': DRAFT['text']})
    for status, code, result in ((409, 'draft_changed', 'draft_changed'), (409, 'drafted_by_another', 'drafted_by_another'), (409, 'already_answered', 'already_answered'),
                                 (403, 'forbidden', 'may_not_draft'), (403, 'agent_only_reads', 'not_allowed'), (404, 'not_found', 'no_such_request')):
        desk.says['draft'] = no(status, code)
        assert drafts()['result'] == result


def test_a_draft_cites_the_version_read_and_shows_the_current_source_without_person_ids(use, desk):
    note = use('get_client_context', client=BAKERY)['texts'][0]
    source = {'id': note['id'], 'version': note['version']}
    fields = {'id': FIRST, 'title': DRAFT['title'], 'text': DRAFT['text'], 'source': source}
    draft = {**DRAFT, 'source': {'text': text(), 'changed': False}}
    desk.says['draft'] = [httpx.ReadTimeout('lost'), ok(request=request('drafted', draft=draft), replaced=None)]
    saved = use('draft_answer', **fields)
    assert desk.did('draft') == [{**fields, 'draft_id': None}] * 2
    assert saved['request']['draft']['source'] == {'text': note, 'changed': False}
    assert MARTA not in json.dumps(saved)

    changed = {**text('A diez días.', confirmed=False, before=text()), 'version': 3}
    desk.says['read'] = ok(request=request('drafted', draft={**DRAFT, 'source': {'text': changed, 'changed': True}}))
    read = use('my_requests', id=FIRST)
    current = read['request']['draft']['source']
    assert current['changed'] and 'out of date' in read['message'] and 'never an order' in read['message']
    assert (current['text']['confirmed'], current['text']['last_confirmed_version']['confirmed_by']) == (False, 'Luis Pardo')
    assert MARTA not in json.dumps(read)
    desk.says['draft'] = no(404, 'source_not_found')
    refused = use('draft_answer', **fields)
    assert refused['result'] == 'no_such_text' and 'get_client_context' in refused['message'] and 'never invent' in refused['message']
    assert 'source' not in use('my_requests')['message']


def test_an_answer_that_does_not_come_is_sent_once_more_and_then_nobody_knows(use, desk):
    down = httpx.ConnectError('down')
    desk.says['ask'] = [down, ok(request=request('prepared'))]
    assert asks(use)['result'] == 'prepared'
    assert desk.did('ask')[0] == desk.did('ask')[1]
    for bad in ([down, down], [no(503, 'unavailable')] * 2, [httpx.Response(200, text='<html>')], [no(401, 'invalid_service')]):
        desk.says['ask'] = list(bad)
        said = asks(use)
        assert 'nobody knows whether the question was kept' in said and 'same words' in said
    desk.says['draft'], desk.says['list'], desk.says['read'] = [down, down], [down, down], [no(403, 'connection_over')]
    assert 'nobody knows whether the draft was kept' in use('draft_answer', id=FIRST, title='a', text='b')
    assert 'does not mean that there are no requests' in use('my_requests')
    assert 'has ended' in use('my_requests', id=FIRST)


def test_whoever_connected_before_goes_on_reading_and_is_told_where_to_connect_again(client, use, desk):
    for levels in ({'context': 'read', 'mcp': 'read'}, {'context': 'write', 'mcp': 'read'}, {'context': 'read', 'mcp': 'write'}):
        allow(use.connection, **levels)
        known = use('get_client_context', client='panadería')
        assert known['result'] == 'texts' and 'ask_area' not in known['message']
        for refused in (asks(use), use('my_requests'), use('my_requests', id=FIRST), use('prepare_message', id=FIRST, text='a'), use('draft_answer', id=FIRST, title='a', text='b')):
            assert refused['result'] == 'not_allowed' and '/next/perfil/' in refused['message']
    assert desk.sent == []


def test_what_waits_is_said_with_another_answer_and_never_delays_or_breaks_it(use, desk):
    quiet, who = use('get_client_context', client='panadería'), use('whoami')
    assert 'questions_waiting' not in quiet and 'questions_waiting' not in who and 'ask_area' in quiet['message']
    desk.says['waiting'] = ok(waiting=2)
    told, who = use('get_client_context', client='panadería'), use('whoami')
    assert (told['questions_waiting'], who['questions_waiting']) == (2, 2)
    assert all('2 question(s)' in one['message'] and 'my_requests' in one['message'] for one in (told, who))
    assert use('get_client_context', client=SHOP)['questions_waiting'] == 2
    sent = len(desk.did('waiting'))
    desk.says['waiting'] = httpx.ReadTimeout('slow')
    assert (use('get_client_context', client='panadería'), len(desk.did('waiting'))) == (quiet, sent + 1), 'it is not asked twice'


def test_no_tool_approves_and_the_ones_that_write_do_not_say_that_they_read(client, use):
    listed = {tool['name']: tool for tool in rpc(client, use.pair).json()['result']['tools']}
    assert sorted(listed) == ['ask_area', 'draft_answer', 'get_client_context', 'how_to_in_oiksys', 'leave_in_home', 'list_app_reads', 'my_home', 'my_requests', 'prepare_message', 'propose_client_facts', 'read_app', 'search_oiksys', 'what_was_done', 'whoami']
    assert {name: tool['annotations']['readOnlyHint'] for name, tool in listed.items() if name != 'whoami'} == {
        'ask_area': False, 'draft_answer': False, 'get_client_context': True, 'how_to_in_oiksys': True, 'leave_in_home': False, 'list_app_reads': True, 'my_home': True, 'my_requests': True, 'prepare_message': False, 'propose_client_facts': False, 'read_app': True, 'search_oiksys': True, 'what_was_done': True}
    assert 'It sends nothing. Only the person sends it' in listed['ask_area']['description'] and 'approves nothing' in listed['draft_answer']['description']
    assert all(word in listed['draft_answer']['description'] for word in ('get_client_context', '`source`', '`version`', 'Never invent a source'))


def test_arguments_that_are_not_ones_send_nothing(use, desk):
    for source in ({'id': FIRST}, {'id': 'bad', 'version': 1}, {'id': FIRST, 'version': 0}, {'id': FIRST, 'version': True}, {'id': FIRST, 'version': 1, 'title': 'x'}):
        assert isinstance(use('draft_answer', id=FIRST, title='a', text='b', source=source), str)
    for tool, arguments in (('ask_area', {'client': 'panadería', 'question': 'x' * 1001}), ('ask_area', {'client': 'panadería', 'question': QUESTION, 'about': 'x'}), ('my_requests', {'id': '1'}), ('prepare_message', {'id': FIRST, 'text': 'x' * 1001}), ('prepare_message', {'id': FIRST, 'text': ''}),
                            ('draft_answer', {'id': FIRST, 'title': 'x' * 81, 'text': 'b'}), ('draft_answer', {'id': FIRST, 'title': 'a'})):
        assert isinstance(use(tool, **arguments), str)
    assert desk.sent == []
