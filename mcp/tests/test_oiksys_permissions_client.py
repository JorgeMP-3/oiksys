"""Synthetic permissions: errors and expired answers never authorize."""
import asyncio

import httpx

from plane_mcp.oiksys_permissions import PermissionClient

PERSON = '11111111-1111-4111-8111-111111111111'
CLIENT = '22222222-2222-4222-8222-222222222222'
CLIENT_OIKSYS = 'cl_0123456789abcdefghjkmnpqrs'


def test_wildcard_snapshots_keep_supported_grants_and_ignore_other_applications():
    async def scenario():
        agent = 'ag_' + 'a' * 20
        grants = {'crm': {'leer': [CLIENT_OIKSYS]}, 'cita': {'leer': '*'}, 'reception': {'leer': '*'}}

        def respond(request):
            body = {'schema_version': 'oiksys.permisos.v1', 'permisos': grants}
            if request.url.path.endswith(agent):
                body.update(agent_id=agent, state='active')
            else:
                body.update(user_id=PERSON, member_type='team', permisos={**grants, 'mcp': {'leer': '*'}})
            return httpx.Response(200, headers={'etag': '"current"'}, json=body)

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            permissions = PermissionClient(http)
            crm = {'leer': frozenset([CLIENT_OIKSYS])}
            assert (await permissions.snapshot(PERSON)).scopes == {'crm': crm, 'mcp': {'leer': '*'}}
            assert (await permissions.agent_snapshot(agent)).scopes == {'crm': crm}
            assert not await permissions.check(PERSON, 'cita', 'leer', CLIENT_OIKSYS)
            grants['crm'] = {'confirmar': '*'}
            assert await permissions.snapshot(PERSON) is None
            assert await permissions.agent_snapshot(agent) is None
            grants['crm'] = {'leer': ['not-a-client']}
            assert await permissions.snapshot(PERSON) is None
            assert await permissions.agent_snapshot(agent) is None

    asyncio.run(scenario())


def test_a_person_with_the_longest_list_is_read_and_one_beyond_the_limit_is_denied_and_logged(caplog):
    async def scenario():
        ids = ['cl_' + format(n, '026d') for n in range(10_001)]
        given = {}

        def respond(_request):
            return httpx.Response(200, headers={'etag': '"current"'}, json={'schema_version': 'oiksys.permisos.v1',
                'user_id': PERSON, 'member_type': 'team', 'role': 'paid', 'permisos': given})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            permissions = PermissionClient(http)
            # What the portal answers for a list of 1,000: the same one in every application and action that has «all».
            given.update({app: {action: ids[:1000] for action in ('leer', 'editar', 'borrar')} for app in ('plane', 'anuncios', 'crm', 'tableros')})
            given.update({'clientes': {'leer': ids[:1000]}, 'context': {'leer': ids[:1000]}, 'mcp': {'leer': '*'}})
            photo = await permissions.snapshot(PERSON)
            assert photo.scopes['crm']['borrar'] == photo.scopes['clientes']['leer'] == frozenset(ids[:1000])
            assert 'context' not in photo.scopes
            assert not caplog.records
            # Beyond what is taken here, everything is denied, and the log says why without saying who.
            given['crm']['leer'] = ids
            assert await permissions.snapshot(PERSON) is None
            given['crm']['leer'] = ids[:1000]
            given['context'] = {'leer': [client for client in ids for _ in range(20)]}
            assert await permissions.snapshot(PERSON) is None
            assert [record.levelname for record in caplog.records] == ['WARNING', 'WARNING']
            assert '10001 clients in crm' in caplog.text and 'bytes' in caplog.text
            assert PERSON not in caplog.text and ids[5] not in caplog.text

    asyncio.run(scenario())


def test_resolution_cache_revalidation_and_closed_failure():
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


def test_invalid_input_or_response_denies():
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


def test_delayed_response_cannot_authorize_after_fifteen_seconds():
    async def scenario():
        now = [0.0]

        def respond(request):
            now[0] = 15.0
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1',
                                            'permitido': True, 'fuente': 'rol'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            assert not await PermissionClient(http, clock=lambda: now[0]).check(PERSON, 'mcp', 'leer')
    asyncio.run(scenario())


def test_new_link_generation_drops_cached_permission():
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


def test_agent_and_application_permissions_must_match():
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


def test_lookup_uses_oiksys_client_id_instead_of_project_id():
    async def scenario():
        requests = []
        def respond(request):
            requests.append(request)
            return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': True, 'fuente': 'rol'})
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(respond)) as http:
            assert await PermissionClient(http).check(PERSON, 'crm', 'leer', CLIENT_OIKSYS)
            assert requests[0].url.params['cliente'] == CLIENT_OIKSYS
    asyncio.run(scenario())
