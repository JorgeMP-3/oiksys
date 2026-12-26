"""The connector as a subscriber of Eventos: signature with the contract's vectors, idempotency, permission, flag and a
synthetic end-to-end test (signed delivery → tool filtered by permisos.v1)."""
import asyncio
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session, select

from plane_mcp import events
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentPolicy, EventNotice, ToolAudit

VECTORS = json.loads((Path(__file__).parent / 'fixtures' / 'event-signature-vectors.json').read_text())
SECRET = 'whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8='
ORIGIN = '192.0.2.57'
PLANE = '11111111-1111-4111-8111-111111111111'
PERSON = '22222222-2222-4222-8222-222222222222'
GEN = '33333333-3333-4333-8333-333333333333'
CL_A = 'cl_' + 'a' * 26
CL_B = 'cl_' + 'b' * 26
P_A = '44444444-4444-4444-8444-444444444444'
WORK_ITEM = '55555555-5555-4555-8555-555555555555'
SOURCE = '66666666-6666-4666-8666-666666666666'
CHANGE = '77777777-7777-4777-8777-777777777777'


def new_id():
    return 'ev_' + ''.join(secrets.choice('0123456789abcdefghjkmnpqrstvwxyz') for _ in range(26))


def now_iso(delta=timedelta()):
    return (datetime.now(timezone.utc) + delta).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def envelope(event_type='plane.pieza.revision_decidida', client_id=CL_A, entity=None, sequence=4, ident=None, when=None):
    data, ent = {
        'plane.pieza.revision_decidida': ({'decision': 'aprobada', 'version_video': 2, 'artefacto_sha256': 'a' * 64},
                                          ('pieza', 'plane:' + WORK_ITEM)),
        'crm.resultados.actualizados': ({'cambio': CHANGE, 'lote': None, 'origen': 'manual', 'desde': '2026-11-01',
                                         'hasta': '2026-11-04'}, ('fuente_crm', 'crm:' + SOURCE)),
        'oiksys.cliente.cambiado': ({'accion': 'client_renamed', 'estado': 'active', 'link_version': None,
                                     'proyecto_plane': None}, ('cliente', client_id)),
    }[event_type]
    return {'schema_version': 'oiksys.eventos.v1', 'id': ident or new_id(), 'tipo': event_type, 'version_tipo': 1,
            'emisor': event_type.split('.')[0], 'origen': 'salida',
            'entidad': {'tipo': ent[0], 'id': entity or ent[1], 'cliente': client_id},
            'secuencia': sequence, 'actor': {'tipo': 'persona', 'id': PERSON, 'via': 'web'},
            'ocurrido_en': when or now_iso(), 'correlacion': None, 'datos': data, 'campo_futuro': 1}


def delivery(s, *, secret=SECRET, timestamp=None, body=None, ident=None):
    body = body if body is not None else json.dumps(s, ensure_ascii=False, separators=(',', ':')).encode()
    timestamp = timestamp if timestamp is not None else int(time.time())
    ident = ident or s['id']
    return body, {'content-type': 'application/json', 'webhook-id': ident, 'webhook-timestamp': str(timestamp),
                    'webhook-signature': events.sign(secret, ident, timestamp, body),
                    'oiksys-evento-tipo': s['tipo'], 'oiksys-suscripcion': 'mcp-cambios'}


@pytest.fixture
def enabled(tmp_path, monkeypatch):
    path = tmp_path / 'secrets'
    path.write_text(SECRET + '\n')
    path.chmod(0o600)
    settings = get_settings().model_copy(update={'events_enabled': True, 'events_secrets_file': str(path),
                                                 'events_origins': ORIGIN})
    monkeypatch.setattr(events, 'get_settings', lambda: settings)
    from plane_mcp.tools import client_changes
    monkeypatch.setattr(client_changes, 'get_settings', lambda: settings)
    return path


def post(body, headers, origin=ORIGIN):
    app = FastAPI()
    app.include_router(events.router)

    async def run():
        transport = httpx.ASGITransport(app=app, client=(origin, 40000))
        async with httpx.AsyncClient(transport=transport, base_url='http://192.0.2.60:8095') as http:
            return await http.post(events.ROUTE, content=body, headers=headers)
    return asyncio.run(run())


# --- Signature ------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize('case', VECTORS['casos'], ids=lambda c: c['nota'])
def test_signature_matches_shared_vectors(case):
    body = case['cuerpo'].encode()
    expected = ' '.join(events.sign(s, case['id'], case['timestamp'], body) for s in case['secretos'])
    assert expected == case['firma']
    headers = {'webhook-id': case['id'], 'webhook-timestamp': str(case['timestamp']), 'webhook-signature': case['firma']}
    for secret in case['secretos']:  # knowing one of the two is enough while rotating
        events.verify([secret], headers, body, case['timestamp'] + 299)
    with pytest.raises(events.InvalidSignature):
        events.verify(case['secretos'], headers, body + b' ', case['timestamp'])
    with pytest.raises(events.InvalidSignature):
        events.verify(case['secretos'], headers, body, case['timestamp'] + 301)


def test_secrets_require_private_regular_file(tmp_path):
    path = tmp_path / 's'
    path.write_text(SECRET)
    path.chmod(0o644)
    with pytest.raises(ValueError):
        events.read_secrets(str(path))
    path.chmod(0o600)
    assert events.read_secrets(str(path)) == [SECRET]
    link = tmp_path / 'link'
    link.symlink_to(path)
    with pytest.raises(ValueError):
        events.read_secrets(str(link))


# --- Flag -------------------------------------------------------------------------------------------------------

def test_disabled_has_neither_route_nor_tool(client):
    from plane_mcp.main import app
    from plane_mcp.mcp_server import PlaneMCP
    assert not get_settings().events_enabled
    assert events.ROUTE not in {getattr(r, 'path', None) for r in app.routes}
    s = envelope()
    body, headers = delivery(s)
    assert client.post(events.ROUTE, content=body, headers=headers).status_code == 404
    tools = asyncio.run(PlaneMCP().server.list_tools())
    assert 'list_client_changes' not in {t.name for t in tools}


def test_enabled_requires_secret_origin_and_bff():
    base = {'oiksys_bff_url': 'http://192.0.2.57:8081', 'oiksys_bff_token': 'x' * 32}
    from plane_mcp.config import Settings
    with pytest.raises(ValueError):
        Settings(PLANE_MCP_EVENTOS_ENABLED=True, PLANE_MCP_EVENTOS_SECRETOS_FILE='/run/s', **base)  # no origin
    with pytest.raises(ValueError):
        Settings(PLANE_MCP_EVENTOS_ENABLED=True, PLANE_MCP_EVENTOS_ORIGENES='oiksys-app', PLANE_MCP_EVENTOS_SECRETOS_FILE='/run/s', **base)
    with pytest.raises(ValueError):
        Settings(PLANE_MCP_EVENTOS_ENABLED=True, PLANE_MCP_EVENTOS_ORIGENES=ORIGIN, **base)  # no secret
    assert Settings(PLANE_MCP_EVENTOS_ENABLED=True, PLANE_MCP_EVENTOS_ORIGENES=ORIGIN, PLANE_MCP_EVENTOS_SECRETOS_FILE='/run/s',
                    **base).events_origin_set == {ORIGIN}


# Receiving ------------------------------------------------------------------------------------------------------------

def test_accepts_only_signed_events_from_the_configured_origin(enabled):
    s = envelope()
    body, headers = delivery(s)
    assert post(body, headers, origin='192.0.2.51').status_code == 404  # the public proxy
    assert post(body, {**headers, 'webhook-signature': 'v1,' + 'A' * 44}).status_code == 401
    assert post(*delivery(s, secret='whsec_ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=')).status_code == 401
    assert post(*delivery(s, timestamp=int(time.time()) - 600)).status_code == 401
    assert post(*delivery(s, ident=new_id())).status_code == 400  # an id different from webhook-id
    large = json.dumps({**s, 'relleno': 'x' * 17000}).encode()
    assert post(*delivery(s, body=large)).status_code == 413
    enabled.unlink()
    assert post(body, headers).status_code == 503  # without a secret nothing is accepted
    with Session(_engine) as session:
        assert session.exec(select(EventNotice)).all() == []


def test_idempotent_ids_and_stale_sequences(enabled):
    s = envelope(sequence=4)
    response = post(*delivery(s))
    assert (response.status_code, response.json()) == (200, {'estado': 'guardado'})
    assert post(*delivery(s)).json() == {'estado': 'repetido'}  # a retry from Eventos, with another timestamp
    assert post(*delivery(envelope(sequence=3))).json() == {'estado': 'atrasado'}
    assert post(*delivery(envelope(sequence=4))).json() == {'estado': 'atrasado'}
    assert post(*delivery(envelope(sequence=5))).json() == {'estado': 'guardado'}
    assert post(*delivery(envelope('oiksys.cliente.cambiado', sequence=1))).json() == {'estado': 'ignorado'}
    with Session(_engine) as session:
        rows = session.exec(select(EventNotice)).all()
    assert sorted(f.sequence for f in rows) == [4, 5]
    assert all('campo_futuro' not in f.data and f.app == 'plane' for f in rows)


def test_missing_sequence_or_client_returns_400(enabled):
    # Required and nullable (§2): they have to be there, even if null. If they are missing, a clear 400 and Eventos does
    # not retry.
    missing_sequence = envelope()
    del missing_sequence['secuencia']
    missing_client = envelope()
    del missing_client['entidad']['cliente']
    for s in (missing_sequence, missing_client):
        response = post(*delivery(s))
        assert (response.status_code, response.json()) == (400, {'estado': 'invalid_request'})
    assert post(*delivery(envelope(client_id=None, sequence=None))).json() == {'estado': 'guardado'}


def _notice(client_id, moment):
    return EventNotice(id=new_id(), event_type='crm.resultados.actualizados', type_version=1, app='crm',
                       entity_type='fuente_crm', entity_id='crm:' + SOURCE, client_id=client_id, actor_type='servicio',
                       actor_via='servicio', occurred_at=moment.replace(tzinfo=None), data='{}',
                       received_at=datetime.now(timezone.utc))


def _changes(**kw):
    from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
    registry = RegistrySnapshot(1, frozenset({CL_A, CL_B}), {}, frozenset(), {CL_A: P_A})
    snapshot = PermissionSnapshot('"e"', {'crm': {'leer': [CL_A]}})
    args = {'since': datetime.now(timezone.utc) - timedelta(days=7), 'client_id': None, 'limit': 50, 'cursor': None,
            **kw}
    with Session(_engine) as session:
        return events.changes(session, photo=snapshot, registry=registry, levels={'analysis': 'read'}, **args)


def test_more_than_a_batch_of_other_notices_does_not_hide_own_notice(monkeypatch):
    # A failure found in review: 5001 notices of CL_B more recent than the only one of CL_A returned [] without a
    # cursor.
    monkeypatch.setattr(events, 'BATCH_SIZE', 50)
    now = datetime.now(timezone.utc)
    with Session(_engine) as session:
        session.add_all(_notice(CL_B, now - timedelta(minutes=i + 1)) for i in range(5001))
        session.add(_notice(CL_A, now - timedelta(days=6)))
        session.commit()
    r = _changes()
    assert [c['client_id'] for c in r['cambios']] == [CL_A] and r['next_cursor'] is None
    assert r['cambios'][0]['leer_con'] is None
    monkeypatch.setattr(get_settings(), 'anuncios_tools', 'get_analysis_dealer_results')
    assert _changes()['cambios'][0]['leer_con'] == {'herramienta': 'get_analysis_dealer_results',
                                           'argumentos': {'project_id': P_A}}


def test_scan_limit_returns_a_resumable_cursor(monkeypatch):
    monkeypatch.setattr(events, 'BATCH_SIZE', 40)
    monkeypatch.setattr(events, 'SCAN_LIMIT', 100)
    now = datetime.now(timezone.utc)
    with Session(_engine) as session:
        session.add_all(_notice(CL_B, now - timedelta(minutes=i + 1)) for i in range(250))
        session.add(_notice(CL_A, now - timedelta(days=6)))
        session.commit()
    seen, cursor, pages = [], None, 0
    while True:
        r = _changes(cursor=cursor)
        pages += 1
        seen += [c['client_id'] for c in r['cambios']]
        cursor = r['next_cursor']
        if cursor is None:
            break
    # Two empty pages with a cursor (they do not say «nothing») and the third brings the person's own notice.
    assert seen == [CL_A] and pages == 3


def test_pagination_without_gaps_or_duplicates(monkeypatch):
    monkeypatch.setattr(events, 'BATCH_SIZE', 7)
    now = datetime.now(timezone.utc)
    same = now - timedelta(hours=1)  # ties in ocurrido_en: the id tells them apart
    with Session(_engine) as session:
        rows = [_notice(CL_A if i % 3 == 0 else CL_B, same if i < 20 else now - timedelta(minutes=i))
                 for i in range(60)]
        session.add_all(rows)
        session.commit()
        own = {f.id for f in rows if f.client_id == CL_A}
    seen, cursor = [], None
    while True:
        r = _changes(cursor=cursor, limit=3)
        seen += [c['id'] for c in r['cambios']]
        cursor = r['next_cursor']
        if cursor is None:
            break
    assert len(seen) == len(set(seen)) and set(seen) == own


def test_retention_prunes_notices_older_than_thirty_days(enabled):
    with Session(_engine) as session:
        session.add(EventNotice(id=new_id(), event_type='plane.pieza.revision_decidida', type_version=1, app='plane',
                                entity_type='pieza', entity_id='plane:x', client_id=CL_A, actor_type='persona',
                                actor_via='web', occurred_at=datetime.now(timezone.utc), data='{}',
                                received_at=datetime.now(timezone.utc) - timedelta(days=31)))
        session.commit()
    assert post(*delivery(envelope())).json() == {'estado': 'guardado'}
    with Session(_engine) as session:
        assert [f.entity_id for f in session.exec(select(EventNotice)).all()] == ['plane:' + WORK_ITEM]


# End to end: signed delivery → tool with permisos.v1 ------------------------------------------------------------------

@pytest.mark.oiksys_guard
def test_signed_delivery_exposes_only_readable_notices(enabled, monkeypatch):
    for s in (envelope('plane.pieza.revision_decidida', CL_A),
              envelope('plane.pieza.revision_decidida', CL_B, entity='plane:' + P_A),
              envelope('crm.resultados.actualizados', CL_B, sequence=None),
              envelope('plane.pieza.revision_decidida', None, entity='plane:' + GEN),
              envelope('crm.resultados.actualizados', CL_A, sequence=None, when=now_iso(-timedelta(days=9)))):
        assert post(*delivery(s)).json() == {'estado': 'guardado'}

    grants = {'mcp': {'leer': '*'}, 'plane': {'leer': [CL_A]}, 'crm': {'leer': '*'}}
    calls = []

    def bff(request):
        calls.append(request.url.path)
        if request.url.path.startswith('/internal/identity/'):
            return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON,
                                             'generation': GEN})
        if request.url.path == '/internal/permisos/v1/personas/' + PERSON:
            return httpx.Response(200, headers={'etag': '"e1"'}, json={
                'schema_version': 'oiksys.permisos.v1', 'user_id': PERSON, 'member_type': 'team',
                'permisos': grants})
        if request.url.path == '/internal/client-registry/v1/clients':
            return httpx.Response(200, json={'schema_version': 'oiksys.client-registry.v1', 'revision': 3, 'clients': [
                {'id': CL_A, 'plane_history': [], 'plane': {'project_id': P_A}},
                {'id': CL_B, 'plane_history': [], 'plane': None}]})
        return httpx.Response(404)

    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import IdentityClient
    from plane_mcp.oiksys_permissions import PermissionClient

    async def scenario():
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(bff)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = IdentityClient(http), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))

            async def read(**args):
                result = await bridge.server.call_tool('list_client_changes', {'since': '2026-01-01', **args})
                return result.structured_content

            r = await read()
            seen = {(c['tipo'], c['client_id']) for c in r['cambios']}
            assert seen == {('plane.pieza.revision_decidida', CL_A), ('crm.resultados.actualizados', CL_B)}
            item = next(c for c in r['cambios'] if c['client_id'] == CL_A)
            assert item['leer_con'] == {'herramienta': 'get_work_item',
                                         'argumentos': {'project_id': P_A, 'work_item_id': WORK_ITEM}}
            assert item['datos'] == {'decision': 'aprobada', 'version_video': 2, 'artefacto_sha256': 'a' * 64}
            crm = next(c for c in r['cambios'] if c['client_id'] == CL_B)
            assert crm['leer_con'] is None  # CL_B has no Plane project: no read would work
            # Beyond 7 days back it is not shown, even if it is still kept.
            assert datetime.fromisoformat(r['desde'].replace('Z', '+00:00')) > datetime.now(timezone.utc) - timedelta(days=8)

            assert [c['client_id'] for c in (await read(client_id=CL_B))['cambios']] == [CL_B]
            first = await read(limit=1)
            assert len(first['cambios']) == 1 and first['next_cursor']
            second = await read(limit=1, cursor=first['next_cursor'])
            assert len(second['cambios']) == 1 and second['next_cursor'] is None
            assert second['cambios'][0]['id'] != first['cambios'][0]['id']

            # The permission is looked at again on each read: removed in the portal, it disappears at once.
            grants['plane'] = {}
            assert {c['client_id'] for c in (await read())['cambios']} == {CL_B}
            # And the connection's consent: without the analysis consent area, nothing from the CRM.
            with Session(_engine) as session:
                session.add(AgentPolicy(user_id=PLANE, levels=json.dumps({'analysis': 'none'}), allow_delete=False))
                session.commit()
            assert (await read())['cambios'] == []
            # Without a global `mcp · leer`, the whole tool is denied.
            grants['mcp'] = {}
            with pytest.raises(ToolError, match='Permission denied'):
                await read()
            assert '/internal/permisos/v1/personas/' + PERSON in calls

    asyncio.run(scenario())
    with Session(_engine) as session:
        audit = session.exec(select(ToolAudit).where(ToolAudit.tool == 'list_client_changes')).all()
    assert [a.result for a in audit][-1] == 'denied'
    assert all(a.person_id == PERSON for a in audit)
    assert {a.registry_revision for a in audit if a.result == 'ok'} == {3}


@pytest.mark.oiksys_guard
def test_missing_client_registry_denies(enabled, monkeypatch):
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import Person
    from plane_mcp.oiksys_permissions import PermissionSnapshot

    bridge = PlaneMCP()
    monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))

    async def listing(call, name):
        return Person(PERSON, GEN), PermissionSnapshot('"e"', {'mcp': {'leer': '*'}}), '*'

    async def no_registry():
        return None
    monkeypatch.setattr(bridge, 'authorize_listing', listing)
    monkeypatch.setattr(bridge, 'registry_for_listing', no_registry)
    with pytest.raises(ToolError, match='Permission denied'):
        asyncio.run(bridge.server.call_tool('list_client_changes', {'since': '2026-11-01'}))


def test_subscription_types():
    # The Eventos module declares `mcp-cambios` in its suscripciones.toml, not here: a single copy. This is what its
    # `tipos` field has to ask for.
    assert events.subscription_types() == [
        'anuncios.anuncio.detectado@1', 'anuncios.metricas.publicadas@1', 'crm.resultados.actualizados@1',
        'plane.pieza.asignada@1', 'plane.pieza.estado_cambiado@1', 'plane.pieza.revision_decidida@1']
