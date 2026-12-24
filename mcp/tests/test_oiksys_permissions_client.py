"""Synthetic permissions: errors and expired answers never authorize."""
import asyncio

import httpx

from plane_mcp.oiksys_permissions import PermissionClient

PERSON = '11111111-1111-4111-8111-111111111111'
CLIENT = '22222222-2222-4222-8222-222222222222'
CLIENT_OIKSYS = 'cl_0123456789abcdefghjkmnpqrs'


def test_resolucion_caché_revalidacion_y_fallo_cerrado():
    async def scenario():
        now = [0.0]
        calls = []
        state = {'mode': 'grant'}

        def respond(request):
            calls.append(request)
            if state['mode'] == 'down':
                raise httpx.ConnectError('unavailable', request=request)
            if state['mode'] == 'revalidate':
                return httpx.Response(304, headers={'ETag': '"v1"'})
            allowed = state['mode'] == 'grant'
            return httpx.Response(200, headers={'ETag': '"v1"' if allowed else '"v2"'},
                                  json={'schema_version': 'oiksys.permisos.v1',
                                        'permitido': allowed, 'fuente': 'rol' if allowed else 'persona'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            permissions = PermissionClient(http, clock=lambda: now[0])
            assert await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert dict(calls[-1].url.params) == {'persona': PERSON, 'app': 'plane', 'accion': 'leer', 'cliente': CLIENT}
            state['mode'] = 'down'
            now[0] = 14.9
            assert await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert len(calls) == 1
            now[0] = 15.0
            state['mode'] = 'revalidate'
            assert await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert calls[-1].headers['if-none-match'] == '"v1"'
            now[0] = 30.0
            state['mode'] = 'deny'
            assert not await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert calls[-1].headers['if-none-match'] == '"v1"'
            now[0] = 45.0
            state['mode'] = 'down'
            assert not await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert not await permissions.check(PERSON, 'plane', 'leer', CLIENT)
    asyncio.run(scenario())


def test_no_hay_permiso_con_entrada_o_respuesta_invalida():
    async def scenario():
        responses = iter([
            httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': 'true', 'fuente': 'rol'}),
            httpx.Response(200, json={'schema_version': 'otra', 'permitido': True, 'fuente': 'rol'}),
            httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': True, 'fuente': 'desconocida'}),
            httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': True, 'fuente': 'ninguna'}),
            httpx.Response(503, json={'error': {'code': 'unavailable'}}),
            httpx.Response(304, headers={'ETag': '"inventado"'}),
        ])
        calls = []

        def respond(request):
            calls.append(request)
            return next(responses)

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            permissions = PermissionClient(http)
            assert not await permissions.check('no-identidad', 'plane', 'leer', CLIENT)
            assert not await permissions.check(PERSON, 'desconocida', 'leer', CLIENT)
            assert not await permissions.check(PERSON, 'plane', 'desconocida', CLIENT)
            assert not await permissions.check(PERSON, 'mcp', 'leer', CLIENT)
            assert calls == []
            for _ in range(6):
                assert not await permissions.check(PERSON, 'plane', 'leer', CLIENT)
            assert len(calls) == 6
    asyncio.run(scenario())


def test_respuesta_que_tarda_15_segundos_no_autoriza():
    async def scenario():
        now = [0.0]

        def respond(request):
            now[0] = 15.0
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                                            'permitido': True, 'fuente': 'rol'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            assert not await PermissionClient(http, clock=lambda: now[0]).check(PERSON, 'mcp', 'leer')
    asyncio.run(scenario())


def test_nueva_generacion_del_vinculo_no_reutiliza_permiso_anterior():
    async def scenario():
        calls = []
        def respond(request):
            calls.append(request)
            granted = len(calls) == 1
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                'permitido': granted, 'fuente': 'rol' if granted else 'persona'})
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            client = PermissionClient(http)
            assert await client.check(PERSON, 'plane', 'leer', CLIENT, generation=PERSON)
            assert not await client.check(PERSON, 'plane', 'leer', CLIENT, generation=CLIENT)
            assert len(calls) == 2
    asyncio.run(scenario())


def test_permiso_agente_y_aplicacion_deben_coincidir():
    async def scenario():
        calls = []
        grants = {'mcp': False, 'plane': True}

        def respond(request):
            app = request.url.params['app']
            calls.append(app)
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                'permitido': grants[app], 'fuente': 'rol' if grants[app] else 'persona'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            permissions = PermissionClient(http)
            assert not await permissions.allows(PERSON, 'plane', 'editar', CLIENT)
            assert calls == ['mcp']
            grants['mcp'] = True
            grants['plane'] = False
            permissions = PermissionClient(http)
            assert not await permissions.allows(PERSON, 'plane', 'editar', CLIENT)
            grants['plane'] = True
            permissions = PermissionClient(http)
            assert await permissions.allows(PERSON, 'plane', 'editar', CLIENT)
    asyncio.run(scenario())


def test_cliente_oiksys_se_consulta_sin_confundirlo_con_el_proyecto():
    async def scenario():
        requests = []
        def respond(request):
            requests.append(request)
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': True, 'fuente': 'rol'})
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            assert await PermissionClient(http).check(PERSON, 'crm', 'leer', CLIENT_OIKSYS)
            assert requests[0].url.params['cliente'] == CLIENT_OIKSYS
    asyncio.run(scenario())
