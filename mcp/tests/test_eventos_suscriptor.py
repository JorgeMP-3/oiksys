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

from plane_mcp import eventos
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.models import AgentPolicy, EventoAviso, ToolAudit

VECTORES = json.loads((Path(__file__).parent / 'fixtures' / 'eventos-vectores-firma.json').read_text())
SECRETO = 'whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8='
ORIGEN = '192.0.2.57'
PLANE = '11111111-1111-4111-8111-111111111111'
PERSON = '22222222-2222-4222-8222-222222222222'
GEN = '33333333-3333-4333-8333-333333333333'
CL_A = 'cl_' + 'a' * 26
CL_B = 'cl_' + 'b' * 26
P_A = '44444444-4444-4444-8444-444444444444'
PIEZA = '55555555-5555-4555-8555-555555555555'
FUENTE = '66666666-6666-4666-8666-666666666666'
CAMBIO = '77777777-7777-4777-8777-777777777777'


def nuevo_id():
    return 'ev_' + ''.join(secrets.choice('0123456789abcdefghjkmnpqrstvwxyz') for _ in range(26))


def ahora_iso(delta=timedelta()):
    return (datetime.now(timezone.utc) + delta).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def sobre(tipo='plane.pieza.revision_decidida', cliente=CL_A, entidad=None, secuencia=4, ident=None, cuando=None):
    datos, ent = {
        'plane.pieza.revision_decidida': ({'decision': 'aprobada', 'version_video': 2, 'artefacto_sha256': 'a' * 64},
                                          ('pieza', 'plane:' + PIEZA)),
        'crm.resultados.actualizados': ({'cambio': CAMBIO, 'lote': None, 'origen': 'manual', 'desde': '2026-11-01',
                                         'hasta': '2026-11-04'}, ('fuente_crm', 'crm:' + FUENTE)),
        'oiksys.cliente.cambiado': ({'accion': 'client_renamed', 'estado': 'active', 'link_version': None,
                                     'proyecto_plane': None}, ('cliente', cliente)),
    }[tipo]
    return {'schema_version': 'oiksys.eventos.v1', 'id': ident or nuevo_id(), 'tipo': tipo, 'version_tipo': 1,
            'emisor': tipo.split('.')[0], 'origen': 'salida',
            'entidad': {'tipo': ent[0], 'id': entidad or ent[1], 'cliente': cliente},
            'secuencia': secuencia, 'actor': {'tipo': 'persona', 'id': PERSON, 'via': 'web'},
            'ocurrido_en': cuando or ahora_iso(), 'correlacion': None, 'datos': datos, 'campo_futuro': 1}


def entrega(s, *, secreto=SECRETO, instante=None, cuerpo=None, ident=None):
    cuerpo = cuerpo if cuerpo is not None else json.dumps(s, ensure_ascii=False, separators=(',', ':')).encode()
    instante = instante if instante is not None else int(time.time())
    ident = ident or s['id']
    return cuerpo, {'content-type': 'application/json', 'webhook-id': ident, 'webhook-timestamp': str(instante),
                    'webhook-signature': eventos.firma(secreto, ident, instante, cuerpo),
                    'oiksys-evento-tipo': s['tipo'], 'oiksys-suscripcion': 'mcp-cambios'}


@pytest.fixture
def encendido(tmp_path, monkeypatch):
    ruta = tmp_path / 'secretos'
    ruta.write_text(SECRETO + '\n')
    ruta.chmod(0o600)
    settings = get_settings().model_copy(update={'eventos_enabled': True, 'eventos_secretos_file': str(ruta),
                                                 'eventos_origenes': ORIGEN})
    monkeypatch.setattr(eventos, 'get_settings', lambda: settings)
    from plane_mcp.tools import eventos_cambios
    monkeypatch.setattr(eventos_cambios, 'get_settings', lambda: settings)
    return ruta


def post(cuerpo, cabeceras, origen=ORIGEN):
    app = FastAPI()
    app.include_router(eventos.router)

    async def run():
        transport = httpx.ASGITransport(app=app, client=(origen, 40000))
        async with httpx.AsyncClient(transport=transport, base_url='http://192.0.2.60:8095') as http:
            return await http.post(eventos.RUTA, content=cuerpo, headers=cabeceras)
    return asyncio.run(run())


# --- Firma ------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize('caso', VECTORES['casos'], ids=lambda c: c['nota'])
def test_firma_con_los_vectores_compartidos(caso):
    cuerpo = caso['cuerpo'].encode()
    esperada = ' '.join(eventos.firma(s, caso['id'], caso['timestamp'], cuerpo) for s in caso['secretos'])
    assert esperada == caso['firma']
    cabeceras = {'webhook-id': caso['id'], 'webhook-timestamp': str(caso['timestamp']), 'webhook-signature': caso['firma']}
    for secreto in caso['secretos']:  # knowing one of the two is enough while rotating
        eventos.verificar([secreto], cabeceras, cuerpo, caso['timestamp'] + 299)
    with pytest.raises(eventos.FirmaInvalida):
        eventos.verificar(caso['secretos'], cabeceras, cuerpo + b' ', caso['timestamp'])
    with pytest.raises(eventos.FirmaInvalida):
        eventos.verificar(caso['secretos'], cabeceras, cuerpo, caso['timestamp'] + 301)


def test_secretos_solo_de_fichero_privado(tmp_path):
    ruta = tmp_path / 's'
    ruta.write_text(SECRETO)
    ruta.chmod(0o644)
    with pytest.raises(ValueError):
        eventos.leer_secretos(str(ruta))
    ruta.chmod(0o600)
    assert eventos.leer_secretos(str(ruta)) == [SECRETO]
    enlace = tmp_path / 'enlace'
    enlace.symlink_to(ruta)
    with pytest.raises(ValueError):
        eventos.leer_secretos(str(enlace))


# --- Flag -------------------------------------------------------------------------------------------------------

def test_apagado_no_existen_ni_la_ruta_ni_la_herramienta(client):
    from plane_mcp.main import app
    from plane_mcp.mcp_server import PlaneMCP
    assert not get_settings().eventos_enabled
    assert eventos.RUTA not in {getattr(r, 'path', None) for r in app.routes}
    s = sobre()
    cuerpo, cabeceras = entrega(s)
    assert client.post(eventos.RUTA, content=cuerpo, headers=cabeceras).status_code == 404
    tools = asyncio.run(PlaneMCP().server.list_tools())
    assert 'list_client_changes' not in {t.name for t in tools}


def test_encendido_exige_secreto_origen_y_bff():
    base = {'oiksys_bff_url': 'http://192.0.2.57:8081', 'oiksys_bff_token': 'x' * 32}
    from plane_mcp.config import Settings
    with pytest.raises(ValueError):
        Settings(eventos_enabled=True, eventos_secretos_file='/run/s', **base)  # no origin
    with pytest.raises(ValueError):
        Settings(eventos_enabled=True, eventos_origenes='oiksys-app', eventos_secretos_file='/run/s', **base)
    with pytest.raises(ValueError):
        Settings(eventos_enabled=True, eventos_origenes=ORIGEN, **base)  # no secret
    assert Settings(eventos_enabled=True, eventos_origenes=ORIGEN, eventos_secretos_file='/run/s',
                    **base).eventos_origen_set == {ORIGEN}


# Receiving ------------------------------------------------------------------------------------------------------------

def test_solo_desde_oiksys_app_y_con_firma(encendido):
    s = sobre()
    cuerpo, cabeceras = entrega(s)
    assert post(cuerpo, cabeceras, origen='192.0.2.51').status_code == 404  # the public proxy
    assert post(cuerpo, {**cabeceras, 'webhook-signature': 'v1,' + 'A' * 44}).status_code == 401
    assert post(*entrega(s, secreto='whsec_ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=')).status_code == 401
    assert post(*entrega(s, instante=int(time.time()) - 600)).status_code == 401
    assert post(*entrega(s, ident=nuevo_id())).status_code == 400  # an id different from webhook-id
    grande = json.dumps({**s, 'relleno': 'x' * 17000}).encode()
    assert post(*entrega(s, cuerpo=grande)).status_code == 413
    encendido.unlink()
    assert post(cuerpo, cabeceras).status_code == 503  # without a secret nothing is accepted
    with Session(_engine) as session:
        assert session.exec(select(EventoAviso)).all() == []


def test_idempotencia_por_id_y_atrasados_por_secuencia(encendido):
    s = sobre(secuencia=4)
    respuesta = post(*entrega(s))
    assert (respuesta.status_code, respuesta.json()) == (200, {'estado': 'guardado'})
    assert post(*entrega(s)).json() == {'estado': 'repetido'}  # a retry from Eventos, with another timestamp
    assert post(*entrega(sobre(secuencia=3))).json() == {'estado': 'atrasado'}
    assert post(*entrega(sobre(secuencia=4))).json() == {'estado': 'atrasado'}
    assert post(*entrega(sobre(secuencia=5))).json() == {'estado': 'guardado'}
    assert post(*entrega(sobre('oiksys.cliente.cambiado', secuencia=1))).json() == {'estado': 'ignorado'}
    with Session(_engine) as session:
        filas = session.exec(select(EventoAviso)).all()
    assert sorted(f.secuencia for f in filas) == [4, 5]
    assert all('campo_futuro' not in f.datos and f.app == 'plane' for f in filas)


def test_sin_secuencia_o_sin_cliente_es_400_y_no_500(encendido):
    # Required and nullable (§2): they have to be there, even if null. If they are missing, a clear 400 and Eventos does
    # not retry.
    sin_secuencia = sobre()
    del sin_secuencia['secuencia']
    sin_cliente = sobre()
    del sin_cliente['entidad']['cliente']
    for s in (sin_secuencia, sin_cliente):
        respuesta = post(*entrega(s))
        assert (respuesta.status_code, respuesta.json()) == (400, {'estado': 'invalid_request'})
    assert post(*entrega(sobre(cliente=None, secuencia=None))).json() == {'estado': 'guardado'}


def _aviso(cliente, momento):
    return EventoAviso(id=nuevo_id(), tipo='crm.resultados.actualizados', version_tipo=1, app='crm',
                       entidad_tipo='fuente_crm', entidad_id='crm:' + FUENTE, cliente=cliente, actor_tipo='servicio',
                       actor_via='servicio', ocurrido_en=momento.replace(tzinfo=None), datos='{}',
                       recibido_en=datetime.now(timezone.utc))


def _cambios(**kw):
    from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
    registro = RegistrySnapshot(1, frozenset({CL_A, CL_B}), {}, frozenset(), {CL_A: P_A})
    foto = PermissionSnapshot('"e"', {'crm': {'leer': [CL_A]}})
    args = {'desde': datetime.now(timezone.utc) - timedelta(days=7), 'cliente': None, 'limite': 50, 'cursor': None,
            **kw}
    with Session(_engine) as session:
        return eventos.cambios(session, photo=foto, registry=registro, niveles={'analysis': 'read'}, **args)


def test_mas_de_un_lote_de_avisos_ajenos_no_esconde_el_propio(monkeypatch):
    # A failure found in review: 5001 notices of CL_B more recent than the only one of CL_A returned [] without a
    # cursor.
    monkeypatch.setattr(eventos, 'LOTE', 50)
    ahora = datetime.now(timezone.utc)
    with Session(_engine) as session:
        session.add_all(_aviso(CL_B, ahora - timedelta(minutes=i + 1)) for i in range(5001))
        session.add(_aviso(CL_A, ahora - timedelta(days=6)))
        session.commit()
    r = _cambios()
    assert [c['client_id'] for c in r['cambios']] == [CL_A] and r['next_cursor'] is None
    assert r['cambios'][0]['leer_con'] is None
    monkeypatch.setattr(get_settings(), 'anuncios_tools', 'get_analysis_dealer_results')
    assert _cambios()['cambios'][0]['leer_con'] == {'herramienta': 'get_analysis_dealer_results',
                                           'argumentos': {'project_id': P_A}}


def test_al_tope_de_recorrido_devuelve_cursor_y_se_puede_seguir(monkeypatch):
    monkeypatch.setattr(eventos, 'LOTE', 40)
    monkeypatch.setattr(eventos, 'RECORRIDO', 100)
    ahora = datetime.now(timezone.utc)
    with Session(_engine) as session:
        session.add_all(_aviso(CL_B, ahora - timedelta(minutes=i + 1)) for i in range(250))
        session.add(_aviso(CL_A, ahora - timedelta(days=6)))
        session.commit()
    vistos, cursor, paginas = [], None, 0
    while True:
        r = _cambios(cursor=cursor)
        paginas += 1
        vistos += [c['client_id'] for c in r['cambios']]
        cursor = r['next_cursor']
        if cursor is None:
            break
    # Two empty pages with a cursor (they do not say «nothing») and the third brings the person's own notice.
    assert vistos == [CL_A] and paginas == 3


def test_paginacion_completa_sin_perder_ni_repetir(monkeypatch):
    monkeypatch.setattr(eventos, 'LOTE', 7)
    ahora = datetime.now(timezone.utc)
    mismo = ahora - timedelta(hours=1)  # ties in ocurrido_en: the id tells them apart
    with Session(_engine) as session:
        filas = [_aviso(CL_A if i % 3 == 0 else CL_B, mismo if i < 20 else ahora - timedelta(minutes=i))
                 for i in range(60)]
        session.add_all(filas)
        session.commit()
        propios = {f.id for f in filas if f.cliente == CL_A}
    vistos, cursor = [], None
    while True:
        r = _cambios(cursor=cursor, limite=3)
        vistos += [c['id'] for c in r['cambios']]
        cursor = r['next_cursor']
        if cursor is None:
            break
    assert len(vistos) == len(set(vistos)) and set(vistos) == propios


def test_retencion_poda_lo_que_pasa_de_30_dias(encendido):
    with Session(_engine) as session:
        session.add(EventoAviso(id=nuevo_id(), tipo='plane.pieza.revision_decidida', version_tipo=1, app='plane',
                                entidad_tipo='pieza', entidad_id='plane:x', cliente=CL_A, actor_tipo='persona',
                                actor_via='web', ocurrido_en=datetime.now(timezone.utc), datos='{}',
                                recibido_en=datetime.now(timezone.utc) - timedelta(days=31)))
        session.commit()
    assert post(*entrega(sobre())).json() == {'estado': 'guardado'}
    with Session(_engine) as session:
        assert [f.entidad_id for f in session.exec(select(EventoAviso)).all()] == ['plane:' + PIEZA]


# End to end: signed delivery → tool with permisos.v1 ------------------------------------------------------------------

@pytest.mark.oiksys_guard
def test_punta_a_punta_la_persona_solo_ve_lo_que_puede_leer(encendido, monkeypatch):
    for s in (sobre('plane.pieza.revision_decidida', CL_A),
              sobre('plane.pieza.revision_decidida', CL_B, entidad='plane:' + P_A),
              sobre('crm.resultados.actualizados', CL_B, secuencia=None),
              sobre('plane.pieza.revision_decidida', None, entidad='plane:' + GEN),
              sobre('crm.resultados.actualizados', CL_A, secuencia=None, cuando=ahora_iso(-timedelta(days=9)))):
        assert post(*entrega(s)).json() == {'estado': 'guardado'}

    permisos = {'mcp': {'leer': '*'}, 'plane': {'leer': [CL_A]}, 'crm': {'leer': '*'}}
    llamadas = []

    def bff(request):
        llamadas.append(request.url.path)
        if request.url.path.startswith('/internal/identity/'):
            return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON,
                                             'generation': GEN})
        if request.url.path == '/internal/permisos/v1/personas/' + PERSON:
            return httpx.Response(200, headers={'etag': '"e1"'}, json={
                'schema_version': 'oiksys.permisos.v1', 'user_id': PERSON, 'member_type': 'team',
                'permisos': permisos})
        if request.url.path == '/internal/client-registry/v1/clients':
            return httpx.Response(200, json={'schema_version': 'oiksys.client-registry.v1', 'revision': 3, 'clients': [
                {'id': CL_A, 'plane_history': [], 'plane': {'project_id': P_A}},
                {'id': CL_B, 'plane_history': [], 'plane': None}]})
        return httpx.Response(404)

    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import IdentityClient
    from plane_mcp.oiksys_permissions import PermissionClient

    async def escenario():
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(bff)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = IdentityClient(http), PermissionClient(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))

            async def leer(**args):
                result = await bridge.server.call_tool('list_client_changes', {'since': '2026-01-01', **args})
                return result.structured_content

            r = await leer()
            vistos = {(c['tipo'], c['client_id']) for c in r['cambios']}
            assert vistos == {('plane.pieza.revision_decidida', CL_A), ('crm.resultados.actualizados', CL_B)}
            pieza = next(c for c in r['cambios'] if c['client_id'] == CL_A)
            assert pieza['leer_con'] == {'herramienta': 'get_work_item',
                                         'argumentos': {'project_id': P_A, 'work_item_id': PIEZA}}
            assert pieza['datos'] == {'decision': 'aprobada', 'version_video': 2, 'artefacto_sha256': 'a' * 64}
            crm = next(c for c in r['cambios'] if c['client_id'] == CL_B)
            assert crm['leer_con'] is None  # CL_B has no Plane project: no read would work
            # Beyond 7 days back it is not shown, even if it is still kept.
            assert datetime.fromisoformat(r['desde'].replace('Z', '+00:00')) > datetime.now(timezone.utc) - timedelta(days=8)

            assert [c['client_id'] for c in (await leer(client_id=CL_B))['cambios']] == [CL_B]
            primera = await leer(limit=1)
            assert len(primera['cambios']) == 1 and primera['next_cursor']
            segunda = await leer(limit=1, cursor=primera['next_cursor'])
            assert len(segunda['cambios']) == 1 and segunda['next_cursor'] is None
            assert segunda['cambios'][0]['id'] != primera['cambios'][0]['id']

            # The permission is looked at again on each read: removed in the portal, it disappears at once.
            permisos['plane'] = {}
            assert {c['client_id'] for c in (await leer())['cambios']} == {CL_B}
            # And the connection's consent: without the analysis consent area, nothing from the CRM.
            with Session(_engine) as session:
                session.add(AgentPolicy(user_id=PLANE, levels=json.dumps({'analysis': 'none'}), allow_delete=False))
                session.commit()
            assert (await leer())['cambios'] == []
            # Without a global `mcp · leer`, the whole tool is denied.
            permisos['mcp'] = {}
            with pytest.raises(ToolError, match='Permission denied'):
                await leer()
            assert '/internal/permisos/v1/personas/' + PERSON in llamadas

    asyncio.run(escenario())
    with Session(_engine) as session:
        audit = session.exec(select(ToolAudit).where(ToolAudit.tool == 'list_client_changes')).all()
    assert [a.result for a in audit][-1] == 'denied'
    assert all(a.person_id == PERSON for a in audit)
    assert {a.registry_revision for a in audit if a.result == 'ok'} == {3}


@pytest.mark.oiksys_guard
def test_sin_registro_de_clientes_deniega(encendido, monkeypatch):
    from plane_mcp.mcp_server import PlaneMCP
    from plane_mcp.oiksys_identity import Person
    from plane_mcp.oiksys_permissions import PermissionSnapshot

    bridge = PlaneMCP()
    monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(PLANE, 1, 'connection', 'client'))

    async def listing(call, name):
        return Person(PERSON, GEN), PermissionSnapshot('"e"', {'mcp': {'leer': '*'}}), '*'

    async def sin_registro():
        return None
    monkeypatch.setattr(bridge, 'authorize_listing', listing)
    monkeypatch.setattr(bridge, 'registry_for_listing', sin_registro)
    with pytest.raises(ToolError, match='Permission denied'):
        asyncio.run(bridge.server.call_tool('list_client_changes', {'since': '2026-11-01'}))


def test_tipos_de_la_suscripcion():
    # The Eventos module declares `mcp-cambios` in its suscripciones.toml, not here: a single copy. This is what its
    # `tipos` field has to ask for.
    assert eventos.suscripcion_tipos() == [
        'anuncios.anuncio.detectado@1', 'anuncios.metricas.publicadas@1', 'crm.resultados.actualizados@1',
        'plane.pieza.asignada@1', 'plane.pieza.estado_cambiado@1', 'plane.pieza.revision_decidida@1']
