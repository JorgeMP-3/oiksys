"""«Mi día» projects the native Nexo readers; consent, denial and absence stay explicit."""
import json

import httpx
import pytest
from sqlmodel import Session, select

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection
from test_oauth import _call, _register, _rpc, _tokens

ROOT = '/api/v1/workspaces/demo/nexo/'
PUBLIC = 'http://localhost:3000'
PIECE = {'id': 'p1', 'name': 'Story', 'client': {'id': 'c1', 'name': 'Cliente'},
         'href': '/demo/browse/NORTE-31/', 'date': '2026-10-21', 'start_date': None, 'target_date': '2026-10-21'}
OFFER = {'work_item': {'id': 'p3', 'key': 'NORTE-7', 'name': 'Oferta', 'href': '/demo/browse/NORTE-7/'},
         'project': {'id': 'c1', 'identifier': 'NORTE'}, 'state': 'vencida', 'valid_until': '2026-03-31',
         'active_ads': 2, 'ads': [{'id': 'a2', 'name': 'Anuncio', 'href': '/demo/projects/c1/analysis/?ad=a2'}]}
INTAKE = {'id': 'i1', 'channel': 'email', 'received_at': '2026-10-21T08:00:00Z', 'last_message_at': '2026-10-21T08:00:00Z',
          'title': 'Consulta', 'summary': None, 'sender': 'cliente.es', 'forwarded': False,
          'project': {'id': 'r1', 'identifier': 'RECEPAB12CD', 'name': 'Sin cliente'}, 'unassigned': True,
          'href': '/demo/projects/r1/intake/?currentTab=open&inboxIssueId=i1'}
RECEPTION = {'schema_version': 'nexo-recepcion.v1', 'generated_at': '2026-10-21T09:00:00Z', 'workspace_slug': 'demo',
             'filters': {'project_ids': []}, 'total': 3, 'items': [INTAKE], 'next_cursor': {'items': None}}
ALERT = {'project': {'id': 'c1', 'identifier': 'NORTE'}, 'ad': {'id': 'a1', 'name': 'Anuncio'},
         'verdict': 'mal', 'value': 0.8, 'since': '2026-10-20T08:00:00Z', 'href': '/demo/projects/c1/analysis/?ad=a1'}


def readers():
    return {
        'hoy': (200, {'schema_version': 'nexo-hoy.v1', 'workspace_slug': 'demo',
                      'today': {'total': 21, 'items': [PIECE]}}),
        'paid': (200, {'schema_version': 'nexo-paid.v1', 'generated_at': '2026-10-21T09:00:00+00:00',
                       'platforms': {'meta': 'available'}, 'ready_to_publish': [{'work_item': {'id': 'p2'}}],
                       'stats': [{'spend': '10.00'}], 'alerts': [ALERT], 'offer_alerts': [OFFER],
                       'next_cursor': {'ready_to_publish': None, 'stats': None, 'alerts': 'opaque', 'offer_alerts': None}}),
        'recepcion': (200, RECEPTION),
    }


@pytest.fixture
def day(client, monkeypatch):
    access = _tokens(client, _register(client), 'person-a')['access_token']
    original, answers, requests = plane.transport, readers(), []
    def respond(request):
        if not request.url.path.startswith(ROOT):
            return original.handler(request)
        requests.append(request)
        assert request.method == 'GET' and not request.url.query
        assert request.headers['X-Api-Key'].startswith('plane_api_')
        status, body = answers[request.url.path[len(ROOT):].rstrip('/')]
        return httpx.Response(status, json=body)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    return access, answers, requests


def levels(**values):
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(values)
        session.add(connection); session.commit()


def test_one_call_returns_native_blocks_with_public_links_and_only_alerts_from_paid(client, day):
    access, _, requests = day
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value == {'workspace_slug': 'demo',
        'today': {'total': 21, 'items': [PIECE | {'href': PUBLIC + PIECE['href']}]},
        # The MCP output boundary writes UTC timestamps with Z.
        'paid_alerts': {'generated_at': '2026-10-21T09:00:00Z', 'has_more': True,
                        'items': [ALERT | {'href': PUBLIC + ALERT['href']}]},
        'offer_alerts': {'generated_at': '2026-10-21T09:00:00Z', 'has_more': False,
                         'items': [OFFER | {'work_item': OFFER['work_item'] | {'href': PUBLIC + '/demo/browse/NORTE-7/'},
                                            'ads': [OFFER['ads'][0] | {'href': PUBLIC + OFFER['ads'][0]['href']}]}]},
        'reception': RECEPTION | {'items': [INTAKE | {'href': PUBLIC + INTAKE['href']}]}}
    assert [r.url.path for r in requests] == [ROOT + 'hoy/', ROOT + 'paid/', ROOT + 'recepcion/']
    assert _call(client, access, 'list_my_changes')['changes'] == []


def test_each_block_needs_its_own_consent_and_is_not_read_without_it(client, day):
    access, _, requests = day
    levels(analysis='none')
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value['paid_alerts'] == value['offer_alerts'] == {'state': 'unavailable', 'reason': 'consent'}
    assert value['today']['total'] == 21 and ROOT + 'paid/' not in [r.url.path for r in requests]
    requests.clear(); levels(work='none')
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value['today'] == value['reception'] == {'state': 'unavailable', 'reason': 'consent'}
    assert [r.url.path for r in requests] == [ROOT + 'paid/']


@pytest.mark.parametrize('status,body,reason', [
    (403, {'error': {'code': 'forbidden'}}, 'forbidden'),
    (404, {'error': {'code': 'not_found'}}, 'not_found'),
    (409, {'error': {'code': 'read_limit'}}, 'read_limit'),
    (503, {'error': {'code': 'section_unavailable'}}, 'section_unavailable'),
])
def test_reader_failure_is_unavailable_never_zero(client, day, status, body, reason):
    access, answers, _ = day
    answers['paid'] = (status, body)
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value['paid_alerts'] == value['offer_alerts'] == {'state': 'unavailable', 'reason': reason}
    assert value['today']['total'] == 21 and value['reception']['total'] == 3


def test_hidden_wall_keeps_the_readers_own_unavailable_alerts(client, day):
    access, answers, _ = day
    answers['paid'][1]['alerts'] = {'state': 'unavailable', 'reason': 'not_found'}
    answers['paid'][1]['offer_alerts'] = {'state': 'unavailable', 'reason': 'not_found'}
    answers['paid'][1]['next_cursor'].update(alerts=None, offer_alerts=None)
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value['paid_alerts'] == value['offer_alerts'] == {'state': 'unavailable', 'reason': 'not_found'}


@pytest.mark.parametrize('status,body,reason', [
    (403, {'error': {'code': 'forbidden'}}, 'forbidden'),
    (503, {'error': {'code': 'section_unavailable'}}, 'section_unavailable'),
])
def test_reception_denial_or_missing_reader_is_unavailable(client, day, status, body, reason):
    access, answers, _ = day
    answers['recepcion'] = (status, body)
    value = _call(client, access, 'mi_dia', {'workspace_slug': 'demo'})
    assert value['reception'] == {'state': 'unavailable', 'reason': reason}


@pytest.mark.parametrize('status', [401, 429])
def test_reconnect_and_rate_limit_fail_the_whole_call(client, day, status):
    access, answers, _ = day
    answers['hoy'] = (status, {'error': {'code': 'invalid_token'}})
    result = _rpc(client, access, 'tools/call', {'name': 'mi_dia', 'arguments': {'workspace_slug': 'demo'}}).json()['result']
    assert result['isError']


def test_catalog_is_read_only_with_only_the_workspace_argument(client, day):
    access, _, _ = day
    catalog = {t['name']: t for t in _rpc(client, access, 'tools/list').json()['result']['tools']}
    tool = catalog['mi_dia']
    assert tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
    assert set(tool['inputSchema']['properties']) == {'workspace_slug'}
