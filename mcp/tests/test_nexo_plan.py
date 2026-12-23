"""The plan uses the same bearer, limits and native error boundaries as Nexo."""
import json

import httpx
import pytest
from plane_mcp import plane
from test_nexo_oauth import exchange, nexo_enabled, INTERNAL  # noqa: F401


def test_plan_passes_native_result_and_reducing_areas(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    sent = []
    payload = dict(schema_version='nexo-plan.v1', workspace_slug='demo', state='partial', items=[],
        sources={'jev': {'state': 'unavailable', 'reason': 'section_unavailable'}}, more=False)
    def respond(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json=payload)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    response = client.get(INTERNAL + '/nexo/plan?workspace=demo&areas=hoy,recepcion',
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 200 and response.json() == payload
    assert response.headers['cache-control'] == 'no-store'
    assert sent[0]['section'] == 'plan' and sent[0]['params'] == {'areas': 'hoy,recepcion'}
    assert 'user_id' not in sent[0]


@pytest.mark.parametrize('query', ['areas=', 'areas=hoy,hoy', 'areas=paid', 'areas=hoy&areas=jev',
    'user_id=other', 'limit=7', 'cursor_items=opaque', 'mine=1'])
def test_plan_rejects_invalid_queries_without_forwarding(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(INTERNAL + '/nexo/plan?workspace=demo&' + query,
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 400


@pytest.mark.parametrize('payload', [dict(schema_version='nexo-plan.v1', workspace_slug='other'),
    dict(schema_version='nexo-hoy.v1', workspace_slug='demo')])
def test_plan_rejects_foreign_workspace_or_schema(client, nexo_enabled, monkeypatch, payload):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(200, json=payload)))
    response = client.get(INTERNAL + '/nexo/plan?workspace=demo',
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == 503


@pytest.mark.parametrize('status,code', [(401, 'invalid_token'), (403, 'forbidden'),
    (404, 'not_found'), (409, 'read_limit'), (429, 'rate_limited'), (503, 'section_unavailable')])
def test_plan_preserves_closed_errors(client, nexo_enabled, monkeypatch, status, code):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(status, json={'error': {'code': code}})))
    response = client.get(INTERNAL + '/nexo/plan?workspace=demo',
        headers={'Authorization': 'Bearer ' + pair['access_token']})
    assert response.status_code == status and response.json() == {'error': {'code': code}}


def test_plan_requires_bearer_and_refuses_writes_or_slash(client, nexo_enabled):
    assert client.get(INTERNAL + '/nexo/plan?workspace=demo').status_code == 401
    assert client.post(INTERNAL + '/nexo/plan').status_code == 405
    assert client.get(INTERNAL + '/nexo/plan/').status_code == 404
