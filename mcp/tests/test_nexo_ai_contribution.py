"""Deferred Estudio aggregates: exact native relay and unchanged Nexo authority."""
import json

import httpx
import pytest
from plane_mcp import plane
from test_nexo_oauth import exchange, nexo_enabled, INTERNAL  # noqa: F401

URL = INTERNAL + '/nexo/estudio-aporta-ia'


def test_ai_contribution_relays_exact_three_keys_and_same_filters(client, nexo_enabled, monkeypatch):
    pair = exchange(client).json()
    payload = dict(schema_version='nexo-estudio-aporta-ia.v1', workspace_slug='demo',
        **{'aporta_ia': {'state': 'sin_datos', 'memoria_creativa': {'primera_aprobacion': {'con': None, 'sin': None}},
                         'qa_visual': {'state': 'unavailable', 'reason': 'analysis_not_available'}}})
    sent = []
    def respond(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json=payload)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    query = dict(workspace='demo', project_id='22222222-2222-4222-8222-222222222222',
        kind='video', mine='1', **{'from':'2026-09-01', 'to':'2026-09-02'})
    response = client.get(URL, params=query, headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == 200 and response.json() == payload
    assert set(response.json()) == {'schema_version', 'workspace_slug', 'aporta_ia'}
    assert response.headers['cache-control'] == 'no-store'
    assert sent[0]['section'] == 'estudio-aporta-ia' and sent[0]['workspace'] == 'demo'
    assert sent[0]['params'] == {k:v for k,v in query.items() if k != 'workspace'}
    assert 'user_id' not in sent[0]


@pytest.mark.parametrize('query', ['cursor_pending=x','cursor_stats=x','cursor_items=x','limit=5',
    'offset=1','user_id=other','view_as=other','kind=all&kind=video'])
def test_ai_contribution_rejects_cursors_impersonation_and_duplicates(client, nexo_enabled, monkeypatch, query):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: pytest.fail('forwarded')))
    response = client.get(URL+'?workspace=demo&'+query, headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == 400


@pytest.mark.parametrize('schema,workspace', [('nexo-estudio.v2','demo'), ('nexo-estudio-aporta-ia.v1','other')])
def test_ai_contribution_rejects_wrong_schema_or_workspace(client, nexo_enabled, monkeypatch, schema, workspace):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(200,
        json=dict(schema_version=schema, workspace_slug=workspace))))
    assert client.get(URL+'?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']}).status_code == 503


@pytest.mark.parametrize('status,code', [(401,'invalid_token'),(403,'forbidden'),(404,'not_found'),
    (409,'read_limit'),(429,'rate_limited'),(503,'section_unavailable')])
def test_ai_contribution_preserves_native_errors(client, nexo_enabled, monkeypatch, status, code):
    pair = exchange(client).json()
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request:
        httpx.Response(status, json={'error':{'code':code}})))
    response = client.get(URL+'?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']})
    assert response.status_code == status and response.json() == {'error':{'code':code}}


def test_ai_contribution_requires_bearer_and_internal_origin_and_refuses_writes(client, nexo_enabled):
    pair = exchange(client).json()
    assert client.get(URL+'?workspace=demo').status_code == 401
    assert client.get('/nexo/estudio-aporta-ia?workspace=demo', headers={'Authorization':'Bearer '+pair['access_token']}).status_code == 401
    for method in ('post','put','patch','delete'):
        assert getattr(client,method)(URL).status_code == 405
    assert client.get(URL+'/').status_code == 404
