"""The planner route forwards only its month, type, projects and cursors (nexo-planificador.v1)."""
import json

import httpx
import pytest
from plane_mcp import plane
from test_nexo_oauth import exchange, nexo_enabled, INTERNAL  # noqa: F401

UID = '11111111-1111-4111-8111-111111111111'


def test_planner_forwards_its_params_and_native_result(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    sent = []
    payload = dict(schema_version='nexo-planificador.v1', month='2026-11', current=[], previous=[],
        decision={'state': 'unavailable', 'reason': 'sin_fuente_en_plane'}, next_cursor={'current': None, 'previous': None})
    def respond(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json=payload)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + f'/nexo/planificador?workspace=demo&month=2026-11&type=vn&project_id={UID}'
        '&cursor_previous=opaque', headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json() == payload
    assert response.headers['cache-control'] == 'no-store'
    assert sent[0]['section'] == 'planificador'
    assert sent[0]['params'] == {'month': '2026-11', 'type': 'vn', 'project_id': UID, 'cursor_previous': 'opaque'}


@pytest.mark.parametrize('query', ['mine=1', f'assignee_ids={UID}', 'kind=video', 'from=2026-11-01',
    'cursor_pending=opaque', 'user_id=other', 'month=2026-11&month=2026-10'])
def test_planner_rejects_foreign_queries_without_forwarding(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/planificador?workspace=demo&' + query,
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400


def test_planner_rejects_another_schema(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(200, json={'schema_version': 'nexo-plan.v1'})))
    response = client.get(INTERNAL + '/nexo/planificador?workspace=demo',
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 503


def test_planner_requires_bearer_and_refuses_writes(client, nexo_enabled):
    assert client.get(INTERNAL + '/nexo/planificador?workspace=demo').status_code == 401
    assert client.post(INTERNAL + '/nexo/planificador').status_code == 405
