"""F5 separate read: opaque relay, same native bearer, no writes or arbitrary proxy."""
import json

import httpx
import pytest
from plane_mcp import plane
from test_nexo_oauth import exchange, nexo_enabled, INTERNAL  # noqa: F401

URL = INTERNAL + '/nexo/estudio-orientacion'


def test_orientation_passes_exact_metrics_and_filters_without_recalculation(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    payload = dict(schema_version='nexo-estudio-orientacion.v1', workspace_slug='demo',
        generated_at='2026-09-02T12:00:00Z', filters=dict(kind='video'), next_cursor={},
        **{'orientacion_creativa': {'schema_version': 'synthetic.orientation-metrics.v1',
            'revision': {'state': 'sin_datos', 'reason': 'insufficient_sample', 'unit': 'review_cycle',
                'primera_aprobacion': {'state': 'sin_datos', 'reason': 'insufficient_sample', 'unit': 'ratio', 'value': None}}}})
    sent = []
    def respond(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json=payload)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    query = dict(workspace='demo', project_id='22222222-2222-4222-8222-222222222222',
                 kind='video', mine='1', **{'from':'2026-09-01', 'to':'2026-09-02'})
    response = client.get(URL, params=query, headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == 200 and response.json() == payload
    assert response.headers['cache-control'] == 'no-store'
    assert sent[0]['section'] == 'estudio-orientacion' and sent[0]['workspace'] == 'demo'
    assert sent[0]['params'] == {k:v for k,v in query.items() if k != 'workspace'}
    assert 'user_id' not in sent[0]


@pytest.mark.parametrize('query', ['cursor_pending=x','cursor_stats=x','cursor_items=x','limit=5','offset=1',
    'user_id=other','view_as=other','kind=all&kind=video'])
def test_orientation_rejects_cursors_identity_overrides_and_duplicate_queries(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(URL+'?workspace=demo&'+query, headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == 400


@pytest.mark.parametrize('schema,workspace', [('nexo-estudio.v1','demo'),('nexo-estudio-orientacion.v1','other')])
def test_orientation_rejects_wrong_schema_or_workspace(client, nexo_enabled, monkeypatch, schema, workspace):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(200,
        json=dict(schema_version=schema, workspace_slug=workspace))))
    assert client.get(URL+'?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']}).status_code == 503


@pytest.mark.parametrize('status,code', [(401,'invalid_token'),(403,'forbidden'),(404,'not_found'),
    (409,'read_limit'),(429,'rate_limited'),(503,'section_unavailable')])
def test_orientation_preserves_native_closed_errors(client, nexo_enabled, monkeypatch, status, code):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(status,json={'error':{'code':code}})))
    response = client.get(URL+'?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == status and response.json() == {'error':{'code':code}}


def test_orientation_requires_bearer_and_refuses_writes_slash_and_public_origin(client, nexo_enabled):
    pair = exchange(client).json()
    assert client.get(URL+'?workspace=demo').status_code == 401
    assert client.get('/nexo/estudio-orientacion?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']}).status_code == 401
    for method in ('post','put','patch','delete'):
        assert getattr(client,method)(URL).status_code == 405
    assert client.get(URL+'/').status_code == 404
