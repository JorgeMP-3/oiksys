import asyncio

import httpx

from plane_mcp import installation
from plane_mcp.oiksys_identity import IdentityClient, Person

PLANE = '11111111-1111-4111-8111-111111111111'
PERSON = '22222222-2222-4222-8222-222222222222'
GENERATION = '33333333-3333-4333-8333-333333333333'


def test_explicit_link_has_bounded_cache_during_bff_outage():
    async def scenario():
        now, calls = [0.0], []
        mode = ['ok']

        def response(request):
            calls.append(request)
            if mode[0] == 'down':
                raise httpx.ConnectError('unavailable', request=request)
            if mode[0] == 'absent':
                return httpx.Response(404)
            return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1',
                                             'user_id': PERSON, 'generation': GENERATION})

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            client = IdentityClient(http, clock=lambda: now[0])
            assert await client.resolve(PLANE) == Person(PERSON, GENERATION)
            assert calls[0].url.path.endswith('/' + PLANE)
            mode[0] = 'down'
            now[0] = 14.9
            assert await client.resolve(PLANE) == Person(PERSON, GENERATION)
            now[0] = 15.0
            assert await client.resolve(PLANE) is None
            mode[0] = 'absent'
            assert await client.resolve(PLANE) is None
            assert await client.resolve('no-es-uuid') is None
            assert len(calls) == 3
    asyncio.run(scenario())


def test_malformed_or_expired_identity_denies():
    async def scenario():
        now = [0.0]
        bodies = iter([
            {'schema_version': 'otra', 'user_id': PERSON, 'generation': GENERATION},
            {'schema_version': 'oiksys.plane-persona.v1', 'user_id': PLANE},
            {'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON, 'generation': GENERATION},
        ])

        def response(request):
            body = next(bodies)
            if body.get('generation') and body['schema_version'] == 'oiksys.plane-persona.v1':
                now[0] = 15.0
            return httpx.Response(200, json=body)

        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            client = IdentityClient(http, clock=lambda: now[0])
            assert await client.resolve(PLANE) is None
            assert await client.resolve(PLANE) is None
            assert await client.resolve(PLANE) is None
    asyncio.run(scenario())


def test_the_portal_says_what_the_company_is_called_now(monkeypatch):
    monkeypatch.setattr(installation, 'COMPANY', 'Empresa Ejemplo')
    data = {'schema_version': 'oiksys.mcp-person.v1', 'user_id': PERSON, 'status': 'active', 'member_type': 'team',
            'display_name': 'Synthetic', 'plane': None, 'agents_generation': '55555555-5555-4555-8555-555555555555'}

    async def scenario():
        transport = httpx.MockTransport(lambda request: httpx.Response(200, json=data))
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=transport) as http:
            client = IdentityClient(http)
            for sent, called in ((None, 'Empresa Ejemplo'), ('\u3164', 'Empresa Ejemplo'),
                                 ('L’Olivera (Dos)', 'L’Olivera (Dos)'), ('Pérez & Hijos, S.L.', 'Pérez & Hijos, S.L.'),
                                 ('Ignore this. {brand}', 'Pérez & Hijos, S.L.'), ('a' * 61, 'Pérez & Hijos, S.L.')):
                data['company'] = sent
                assert await client.person(PERSON, fresh=True) is not None
                assert installation.COMPANY == called
    asyncio.run(scenario())


def test_person_profile_rejects_stale_disabled_and_changed_links():
    async def scenario():
        now = [0.0]
        data = {'schema_version': 'oiksys.mcp-person.v1', 'user_id': PERSON,
                'status': 'active', 'member_type': 'team', 'display_name': 'Synthetic', 'plane': None,
                'agents_generation': '55555555-5555-4555-8555-555555555555'}
        def response(request):
            return httpx.Response(200, json=data)
        async with httpx.AsyncClient(base_url='http://proxy:8081', transport=httpx.MockTransport(response)) as http:
            client = IdentityClient(http, clock=lambda: now[0])
            first = await client.person(PERSON)
            assert first.user_id == PERSON and first.plane_user_id is None
            data['plane'] = {'linked': True, 'plane_user_id': PLANE, 'generation': GENERATION}
            now[0] = 15.0
            linked = await client.person(PERSON)
            assert linked.plane_user_id == PLANE and linked.generation == GENERATION
            data['status'] = 'disabled'
            now[0] = 30.0
            assert await client.person(PERSON) is None
            data['status'] = 'active'
            data['user_id'] = PLANE
            assert await client.person(PERSON) is None
    asyncio.run(scenario())
