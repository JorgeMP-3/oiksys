import asyncio
import copy
import json
from pathlib import Path

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import ValidationError
from mcp_types import CallToolResult, TextContent
from sqlmodel import Session, select
from tools import generar_gemelas

from plane_mcp import anuncios, capacidades
from plane_mcp.config import Settings, get_settings
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import PermissionClient, PermissionSnapshot
from plane_mcp.db import _engine
from plane_mcp.models import ToolAudit

pytestmark = pytest.mark.oiksys_guard
PERSON = '55555555-5555-4555-8555-555555555555'
PERSON2 = '77777777-7777-4777-8777-777777777777'
GEN = '66666666-6666-4666-8666-666666666666'
CLIENT = 'cl_' + '1' * 26
CALL = AgentCall('11111111-1111-4111-8111-111111111111', 1, 'connection', 'client')
PUBLIC = '/api/anuncios/v1/clients/{client_id}/test'
SERVICE = '/api/anuncios/servicio/v1/clients/{client_id}/test'
META = {'id': 'anuncios.test', 'version': '1', 'dueno': 'anuncios', 'contrato': 'test.v1',
        'permisos': ['anuncios:leer'], 'por_cliente': True, 'tipo': 'lectura', 'visibilidad': 'equipo'}
ENTRY = {**META, 'metodo': 'GET', 'ruta': PUBLIC, 'descripcion': 'Prueba',
         'alcance': {'todos': True, 'clientes': []}}


def mock_twins():
    cat = {'paths': {PUBLIC: {'get': {'x-oiksys-capacidad': META}}}}
    owner = copy.deepcopy(cat)
    owner['paths'][PUBLIC]['get']['x-oiksys-capacidad']['puertas'] = [
        {'ruta': SERVICE, 'acceso': 'servicio', 'actuante': True}]
    owner['paths'][SERVICE] = {'get': {'x-oiksys-capacidad': META}}
    return generar_gemelas.extraer(cat, owner)


def test_foto_fijada_y_gemelas_contrastadas():
    assert capacidades.GEMELAS['oiksys_sha'] == generar_gemelas.SHA
    assert set(capacidades.twins()) == {'plane.encargos@1', 'plane.encargo@1'}
    twin = mock_twins()['anuncios.test@1']
    assert twin['servicio'] == SERVICE and twin['ruta'] == PUBLIC
    assert twin['meta'] == {k: META[k] for k in ('dueno', 'contrato', 'permisos', 'por_cliente')}
    assert capacidades.name_for('anuncios.totales@1') == 'cap_anuncios.totales_v1'


def test_flag_encendido_ofrece_las_dos_gemelas_reales(monkeypatch):
    async def scenario():
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            async def snapshot(self, _):
                return PermissionSnapshot('"photo"', {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'},
                                                       'plane': {'leer': '*'}})
        class Catalog:
            async def available(self, _):
                base = {'version': '1', 'dueno': 'anuncios', 'permisos': ['anuncios:leer', 'plane:leer'],
                        'por_cliente': True, 'metodo': 'GET', 'descripcion': 'Encargo',
                        'alcance': {'todos': True, 'clientes': []}}
                path = '/api/anuncios/v1/clients/{client_id}/encargos'
                return [dict(base, id='plane.encargos', contrato='oiksys-ads.encargos.v1', ruta=path),
                        dict(base, id='plane.encargo', contrato='oiksys-ads.encargo.v1',
                             ruta=path + '/{work_item_id}')]
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions, bridge._capacidades = Identity(), Permissions(), Catalog()
        monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
        monkeypatch.setattr(get_settings(), 'capacidades', '1')
        dynamic = {tool.name: tool for tool in await bridge.server.list_tools() if tool.name.startswith('cap_')}
        assert set(dynamic) == {'cap_plane.encargos_v1', 'cap_plane.encargo_v1'}
        assert dynamic['cap_plane.encargos_v1'].input_schema['required'] == ['client_id']
        assert dynamic['cap_plane.encargo_v1'].input_schema['required'] == ['client_id', 'work_item_id']
    asyncio.run(scenario())


def test_generador_exige_puerta_y_get_de_servicio_con_el_mismo_contrato():
    catalog = {'paths': {PUBLIC: {'get': {'x-oiksys-capacidad': META}}}}
    owner = copy.deepcopy(catalog)
    metadata = owner['paths'][PUBLIC]['get']['x-oiksys-capacidad']
    door = {'ruta': SERVICE, 'acceso': 'servicio', 'actuante': True}
    metadata['puertas'] = [door]
    assert generar_gemelas.extraer(catalog, owner) == {}
    owner['paths'][SERVICE] = {'get': {'x-oiksys-capacidad': copy.deepcopy(META)}}
    assert 'anuncios.test@1' in generar_gemelas.extraer(catalog, owner)
    door['actuante'] = False
    assert generar_gemelas.extraer(catalog, owner) == {}
    door['actuante'] = True
    owner['paths'][SERVICE]['get']['x-oiksys-capacidad']['contrato'] = 'otro'
    assert generar_gemelas.extraer(catalog, owner) == {}


def test_flag_apagado_contra_main_07e80a5c411812da406ff617758519f27f6bb226(monkeypatch):
    async def scenario():
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        class Permissions:
            allowed = True
            async def snapshot(self, _):
                return PermissionSnapshot('"photo"', {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}})
            async def allows(self, *args, **kwargs): return self.allowed
        bridge = PlaneMCP()
        bridge._identity, bridge._permissions = Identity(), Permissions()
        monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
        monkeypatch.setattr(get_settings(), 'capacidades', '0')
        rows = [tool.model_dump(mode='json', by_alias=True, exclude_none=True)
                for tool in await bridge.server.list_tools()]
        expected = json.loads((Path(__file__).parent / 'fixtures/catalogo/tools-list-main-07e80a5.json').read_text())
        # #70 deliberately extends the Ads read parameters; retain the historical snapshot for everything else.
        from plane_mcp.mcp_server import ADS_CLIENT_READS
        baseline = {tool['name']: tool for tool in expected}
        for tool in rows:
            if tool['name'] in ADS_CLIENT_READS:
                prop = tool['inputSchema']['properties']['project_id']
                schema = next((item for item in prop.get('anyOf', []) if item.get('type') == 'string'), prop)
                assert schema['minLength'] == 29 and 'cl_' in schema['description']
                tool['inputSchema']['properties']['project_id'] = baseline[tool['name']]['inputSchema']['properties']['project_id']
            elif tool['name'] == 'get_analysis_workspace_wall':
                prop = tool['inputSchema']['properties']['project_ids']
                assert prop['items']['minLength'] == 29 and 'cl_' in prop['description']
                tool['inputSchema']['properties']['project_ids'] = baseline[tool['name']]['inputSchema']['properties']['project_ids']
        assert rows == expected
        called = []
        async def execute(name, arguments, context):
            called.append(name)
            return CallToolResult(content=[TextContent(type='text', text='ok')])
        monkeypatch.setattr(bridge.server, '_call_authorized', execute)
        args = {'project_id': '11111111-1111-4111-8111-111111111111'}
        result = await bridge.server.call_tool('get_work_item', args)
        assert result.content[0].text == 'ok' and called == ['get_work_item']
        bridge._permissions.allowed = False
        with pytest.raises(ToolError, match='Permission denied'):
            await bridge.server.call_tool('get_work_item', args)
        assert called == ['get_work_item']
    asyncio.run(scenario())


def test_config_flag(monkeypatch):
    assert get_settings().capacidades == '0'
    monkeypatch.setenv('OIKSYS_MCP_CAPACIDADES', 'true')
    with pytest.raises(ValidationError):
        Settings()


def test_cache_por_persona_y_nunca_vencida():
    async def scenario():
        now = [0]
        status = [200]
        calls = []
        def respond(request):
            calls.append(request.url.path)
            return httpx.Response(status[0], json={'schema_version': 'oiksys.capacidades-disponibles.v1',
                                                  'capacidades': [ENTRY]})
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(respond)) as http:
            client = capacidades.Client(http, clock=lambda: now[0])
            assert await client.available(PERSON) == [ENTRY]
            assert await client.available(PERSON) == [ENTRY]
            assert await client.available(PERSON2) == [ENTRY]
            assert len(calls) == 2
            now[0] = 15
            status[0] = 503
            assert await client.available(PERSON) == []
            assert len(calls) == 3
    asyncio.run(scenario())


@pytest.mark.parametrize('status', [200, 403, 404, 503])
def test_listado_y_llamada(status, monkeypatch, tmp_path):
    async def scenario():
        requests, ads_requests = [], []
        allow = [True]
        def bff(request):
            requests.append(request.url.path)
            if '/capacidades/' in request.url.path:
                return httpx.Response(status, json={'schema_version': 'oiksys.capacidades-disponibles.v1',
                    'capacidades': [ENTRY, {**ENTRY, 'id': 'otro.sin-gemela'}]})
            if request.url.path.endswith('/comprobar'):
                return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': allow[0], 'fuente': 'persona'})
            return httpx.Response(200, headers={'etag': '"photo"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'team', 'permisos': {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}}})
        def ads(request):
            ads_requests.append(request)
            return httpx.Response(200, json={'value': 1})
        class Identity:
            async def resolve(self, _): return Person(PERSON, GEN)
        token = tmp_path / 'token'
        token.write_text('test-token')
        settings = get_settings()
        monkeypatch.setattr(settings, 'capacidades', '0')
        monkeypatch.setattr(settings, 'anuncios_service_url', 'http://anuncios')
        monkeypatch.setattr(settings, 'anuncios_service_token_file', str(token))
        monkeypatch.setattr(anuncios, 'transport', httpx.MockTransport(ads))
        routes = mock_twins()
        monkeypatch.setattr(capacidades, 'twins', lambda: routes)
        async with httpx.AsyncClient(base_url='http://bff', transport=httpx.MockTransport(bff)) as http:
            bridge = PlaneMCP()
            bridge._identity, bridge._permissions = Identity(), PermissionClient(http)
            bridge._capacidades = capacidades.Client(http)
            monkeypatch.setattr(bridge, 'current_call', lambda: CALL)
            monkeypatch.setattr(bridge, 'check', lambda *args: CALL)
            before = [t.model_dump_json() for t in await bridge.server.list_tools()]
            assert not any('/capacidades/' in path for path in requests)
            monkeypatch.setattr(settings, 'capacidades', '1')
            after = await bridge.server.list_tools()
            assert [t.model_dump_json() for t in after[:len(before)]] == before
            dynamic = after[len(before):]
            assert len(dynamic) == (1 if status == 200 else 0)
            name = capacidades.name_for('anuncios.test@1')
            if status == 200:
                assert dynamic[0].name == name
                assert dynamic[0].input_schema['required'] == ['client_id']
                result = await bridge.server.call_tool(name, {'client_id': CLIENT})
                assert result.structured_content == {'value': 1}
                assert ads_requests[0].url.path == SERVICE.replace('{client_id}', CLIENT)
                assert ads_requests[0].headers['X-Oiksys-Actuante'] == PERSON
                with Session(_engine) as session:
                    audit = session.exec(select(ToolAudit).where(ToolAudit.tool == name)).one()
                    assert audit.person_id == PERSON and audit.permission_etag == '"photo"'
                    assert audit.result == 'ok' and json.loads(audit.target) == {'client_id': CLIENT}
                with pytest.raises(ToolError):
                    await bridge.server.call_tool(name, {'client_id': '../other'})
                allow[0] = False
                with pytest.raises(ToolError, match='Permission denied'):
                    await bridge.server.call_tool(name, {'client_id': 'cl_' + '2' * 26})
                assert len(ads_requests) == 1
                with Session(_engine) as session:
                    audits = session.exec(select(ToolAudit).where(ToolAudit.tool == name)).all()
                    assert any(a.target is None for a in audits)
            else:
                with pytest.raises(ToolError, match='Permission denied'):
                    await bridge.server.call_tool(name, {'client_id': CLIENT})
                assert not ads_requests
    asyncio.run(scenario())


def test_descubrimiento_exige_permiso_y_ficha_identica():
    from plane_mcp.oiksys_permissions import PermissionSnapshot
    routes = mock_twins()
    no_mcp = PermissionSnapshot('"x"', {'anuncios': {'leer': '*'}})
    allowed = PermissionSnapshot('"x"', {'mcp': {'leer': '*'}, 'anuncios': {'leer': '*'}})
    assert not capacidades.eligible([ENTRY], no_mcp, routes)
    for field, value in [('metodo', 'POST'), ('ruta', 'https://attacker.invalid/'),
                         ('permisos', []), ('dueno', 'otro')]:
        assert not capacidades.eligible([{**ENTRY, field: value}], allowed, routes)
