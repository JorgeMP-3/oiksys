"""What the company knows of a client, asked to the portal for the agent of a person (oiksys.context.v1).

The portal decides on every read and writes down who asked, so nothing here is remembered: not the texts, and not an
earlier yes."""
import logging
from uuid import UUID

import httpx

SCHEMA = 'oiksys.context.v1'
PATH = '/internal/context/v1/read'
MAX_ANSWER = 4_000_000


class Unreadable(Exception):
    """Nobody knows what is written: it is never the same as «nothing»."""


class NotTheirs(Exception):
    """The client does not exist, is archived or is not for this person. The portal does not say which."""


class Over(Exception):
    """The access with which the agent was connected has ended."""


def who(connection):
    """The four fields with which the portal knows for whom an agent asks. Never an argument of the agent."""
    return {'person_id': connection.person_id, 'agents_generation': connection.agents_generation,
            'connection_id': str(UUID(connection.id)), 'program': connection.client_name}


def said(version):
    """What an agent needs of a version of a text, with its confirmation in words that cannot be read in two ways."""
    confirmed = version['confirmed']
    return {'version': version['version'], 'title': str(version['title']), 'text': str(version['text']),
            # Only when somebody knows it: who said it, which may be a person of the client, and which day.
            **({'said_by': told['by'], 'said_on': told['on']} if (told := version.get('said')) else {}),
            'written_by': version['written_by']['display_name'] or None, 'written_at': version['written_at'],
            'confirmed': confirmed is not None,
            'confirmed_by': confirmed and (confirmed['by']['display_name'] or None), 'confirmed_at': confirmed and confirmed['at']}


def text(one):
    """A text as the agent gets it, with its `id`, to ask about it, and the last version that somebody confirmed."""
    before = one['last_confirmed']
    return {'id': str(one['id']), **said(one), **({'last_confirmed_version': said(before)} if before else {})}


def card(one):
    """What the client is, in one line, and who to talk to there. A portal from before has neither."""
    return {} if one is None else {'line': one['line'] and str(one['line']), 'contacts': [
        {'name': str(contact['name']), **{key: contact[key] and str(contact[key]) for key in ('role', 'phone', 'email')}} for contact in one['contacts']]}


def seen_by(one):
    """The other colleagues who see this client now, by their name. A portal from before does not say it, and that is not nobody."""
    if one is None:
        return {}
    names, administrators = ([str(name) for name in one[key]] for key in ('names', 'administer'))
    return {'seen_by': {'names': names, 'administrators': administrators, **({'more': int(one['more'])} if one['more'] else {})}}


class ContextClient:
    def __init__(self, http: httpx.AsyncClient):
        self._http = http

    async def read(self, connection, client_id=None):
        """The texts of one client, or the clients whose texts the person may read. `connection` says who it is."""
        body = {**who(connection), 'client_id': client_id}
        # A client renamed or archived while it is read gives one 503, and asking again works.
        for last in (False, True):
            try:
                response = await self._http.post(PATH, json=body, follow_redirects=False, timeout=5.0)
            except httpx.HTTPError as error:
                reason = type(error).__name__
            else:
                if response.status_code < 500:
                    return self._answer(response, client_id)
                reason = response.status_code
            if last:
                raise self._fault(reason)

    def _answer(self, response, client_id):
        try:
            if len(response.content) > MAX_ANSWER:
                raise self._fault(f'{len(response.content)} bytes')
            body = response.json()
            if response.status_code in (403, 404):
                code = body['error']['code']
                if code in ('not_found', 'forbidden'):
                    raise NotTheirs()
                if code == 'connection_over':
                    raise Over()
                raise self._fault(code)
            if response.status_code != 200 or body['schema_version'] != SCHEMA:
                raise self._fault(response.status_code)
            if client_id is None:
                return [{'id': str(one['id']), 'name': str(one['name']), 'texts': int(one['texts'])} for one in body['clients']]
            if body['client']['id'] != client_id:
                raise self._fault('another client')
            return {'client': {'id': client_id, 'name': str(body['client']['name'])}, **card(body.get('card')),
                    'texts': [text(one) for one in body['texts']], **seen_by(body.get('seen_by'))}
        except (ValueError, TypeError, KeyError, AttributeError, RecursionError):
            raise self._fault('an answer that is not understood') from None

    @staticmethod
    def _fault(reason):
        # Whoever administers finds why here. Neither the person nor the client.
        logging.getLogger(__name__).warning('context_unreadable: %s', reason)
        return Unreadable()
