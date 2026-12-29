"""A temporary bridge from the user Plane authenticated to the person in the portal."""
from collections import OrderedDict
from dataclasses import dataclass
from time import monotonic

import httpx

from plane_mcp import installation
from plane_mcp.oiksys_permissions import _uuid, MAX_AGE, MAX_ENTRIES


@dataclass(frozen=True)
class Person:
    user_id: str
    generation: str


@dataclass(frozen=True)
class PersonProfile:
    user_id: str
    member_type: str
    display_name: str
    plane_user_id: str | None
    generation: str | None
    # A connection is valid only while its person keeps the generation it was accepted with
    # (oiksys.agent-connections.v1). None never matches.
    agents_generation: str | None = None


class Unavailable(Exception):
    """The portal has not said who the person is: neither yes nor no."""


class IdentityClient:
    def __init__(self, http: httpx.AsyncClient, clock=monotonic):
        self._http = http
        self._clock = clock
        self._cache = OrderedDict()
        self._people = OrderedDict()

    async def person(self, user_id, *, fresh=False):
        """Read the current person; never authorize from an expired response."""
        try:
            return await self.current(user_id, fresh=fresh)
        except Unavailable:
            return None

    async def current(self, user_id, *, fresh=False):
        """The person now, None if the portal says that there is no such active person, or Unavailable."""
        user_id = _uuid(user_id)
        if not user_id:
            return None
        started = self._clock()
        previous = self._people.get(user_id)
        if not fresh and previous and started < previous[1]:
            self._people.move_to_end(user_id)
            return previous[0]
        try:
            response = await self._http.get('/internal/identity/v1/people/' + user_id + '/mcp',
                                            follow_redirects=False, timeout=3.0)
            if response.status_code == 404:
                self._people.pop(user_id, None)
                return None
            if response.status_code != 200 or len(response.content) > 4096:
                raise ValueError('person unavailable')
            body = response.json()
            if (not isinstance(body, dict) or body.get('schema_version') != 'oiksys.mcp-person.v1'
                    or _uuid(body.get('user_id')) != user_id or body.get('status') != 'active'
                    or body.get('member_type') not in ('team', 'client')
                    or not isinstance(body.get('display_name'), str) or len(body['display_name']) > 512):
                raise ValueError('invalid person')
            agents_generation = _uuid(body.get('agents_generation'))
            if not agents_generation:
                raise ValueError('invalid generation')
            plane = body.get('plane')
            if plane is None:
                plane_id = generation = None
            elif isinstance(plane, dict) and plane.get('linked') is True:
                plane_id, generation = _uuid(plane.get('plane_user_id')), _uuid(plane.get('generation'))
                if not plane_id or not generation:
                    raise ValueError('invalid Plane link')
            else:
                raise ValueError('invalid Plane link')
            if self._clock() >= started + MAX_AGE:
                raise ValueError('expired person')
            installation.called(body.get('company'))
            person = PersonProfile(user_id, body['member_type'], body['display_name'], plane_id, generation, agents_generation)
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            self._people.pop(user_id, None)
            raise Unavailable() from None
        self._people[user_id] = (person, started + MAX_AGE)
        self._people.move_to_end(user_id)
        if len(self._people) > MAX_ENTRIES:
            self._people.popitem(last=False)
        return person

    async def resolve(self, plane_user, *, fresh=False):
        plane_user = _uuid(plane_user)
        if not plane_user:
            return None
        started = self._clock()
        previous = self._cache.get(plane_user)
        if not fresh and previous and started < previous[1]:
            self._cache.move_to_end(plane_user)
            return previous[0]
        try:
            response = await self._http.get('/internal/identity/v1/plane/' + plane_user,
                                            follow_redirects=False, timeout=3.0)
            if response.status_code != 200 or len(response.content) > 4096:
                raise ValueError('identidad indisponible')
            body = response.json()
            if not isinstance(body, dict) or body.get('schema_version') != 'oiksys.plane-persona.v1':
                raise ValueError('identidad inválida')
            user_id, generation = _uuid(body.get('user_id')), _uuid(body.get('generation'))
            if not user_id or not generation or self._clock() >= started + MAX_AGE:
                raise ValueError('identidad inválida o vencida')
            person = Person(user_id, generation)
        except (httpx.HTTPError, ValueError, TypeError, RecursionError):
            self._cache.pop(plane_user, None)
            return None
        self._cache[plane_user] = (person, started + MAX_AGE)
        self._cache.move_to_end(plane_user)
        if len(self._cache) > MAX_ENTRIES:
            self._cache.popitem(last=False)
        return person
