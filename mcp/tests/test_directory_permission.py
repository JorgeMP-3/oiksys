"""A directory grant is read-only and cannot stand in for access to an application."""
import asyncio

import httpx

from plane_mcp.oiksys_permissions import PermissionClient


PERSON = '11111111-1111-4111-8111-111111111111'
PROJECT = '22222222-2222-4222-8222-222222222222'
CLIENT = 'cl_0123456789abcdefghjkmnpqrs'
OTHER = 'cl_0123456789abcdefghjkmnpqrt'


def test_directory_grants_coexist_with_application_scopes():
    async def scenario():
        requests = []
        grants = {'mcp': {'leer': '*'}, 'plane': {'leer': [PROJECT]}, 'clientes': {'leer': [CLIENT]}}

        def reply(request):
            body = {'schema_version': 'oiksys.permisos.v1'}
            if request.url.path.endswith('/personas/' + PERSON):
                body.update(user_id=PERSON, member_type='team', permisos=grants)
            else:
                assert request.url.path.endswith('/comprobar')
                params = dict(request.url.params)
                requests.append(params)
                body.update(permitido=params.get('cliente') == CLIENT, fuente='persona')
            return httpx.Response(200, json=body, headers={'etag': '"v1"'})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(reply)) as http:
            service = PermissionClient(http)
            photo = await service.snapshot(PERSON)
            assert photo is not None
            assert photo.scopes['plane']['leer'] == {PROJECT}
            assert photo.scopes['clientes']['leer'] == {CLIENT}
            assert await service.check(PERSON, 'clientes', 'leer', CLIENT)
            assert not await service.check(PERSON, 'clientes', 'leer', OTHER)
            assert not await service.check(PERSON, 'clientes', 'leer', PROJECT)
            assert not await service.check(PERSON, 'clientes', 'editar', CLIENT)
            assert requests == [dict(persona=PERSON, app='clientes', accion='leer', cliente=client)
                                for client in (CLIENT, OTHER)]
            for malformed in [{'editar': '*'}, {'leer': [PROJECT]}]:
                grants['clientes'] = malformed
                assert await service.snapshot(PERSON) is None

    asyncio.run(scenario())
