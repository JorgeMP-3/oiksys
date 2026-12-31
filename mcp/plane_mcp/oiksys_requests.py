"""The questions between areas (oiksys.requests.v1) and what an agent proposes to be known of a client (oiksys.proposed-texts.v1), asked to the
portal for the agent of a person.

The portal decides on every call and writes down what it gives. Nothing here approves, and no action of the portal does."""
import logging

import httpx

from plane_mcp.oiksys_context import MAX_ANSWER, Over, Unreadable, who

SCHEMA = 'oiksys.requests.v1'
PATH = '/internal/requests/v1/'
# What the portal says instead of doing it, which the tools put in words. Anything else is that nobody knows.
REFUSALS = {403: {'forbidden', 'agent_only_reads'}, 404: {'not_found', 'source_not_found'}, 400: {'invalid_request'},
            409: {'already_waiting', 'cannot_be_answered', 'draft_changed', 'drafted_by_another', 'already_answered', 'daily_limit',
                  'message_waiting', 'not_sent', 'conversation_full'}}


class Refused(Exception):
    """The portal did nothing, and `code` says why. `body`: what came with it."""

    def __init__(self, code, body):
        super().__init__(code)
        self.code, self.body = code, body


class RequestsClient:
    schema, path, refusals, log = SCHEMA, PATH, REFUSALS, 'requests_unreadable'

    def __init__(self, http: httpx.AsyncClient):
        self._http = http

    async def call(self, connection, action, *, timeout=10.0, tries=2, **fields):
        """What the portal answers to one action. The same is sent once more when it does not answer: the same words are never kept twice."""
        for left in reversed(range(tries)):
            try:
                response = await self._http.post(self.path + action, json={**who(connection), **fields}, follow_redirects=False, timeout=timeout)
            except httpx.HTTPError as error:
                reason = type(error).__name__
            else:
                if response.status_code < 500:
                    return self._answer(response)
                reason = response.status_code
            if not left:
                raise self._fault(reason)

    async def waiting(self, connection):
        """How many questions wait for a draft of this person, or none if it is not known: it goes with another answer, which does not wait for it."""
        try:
            return max(0, int((await self.call(connection, 'waiting', timeout=2.0, tries=1))['waiting']))
        except (Refused, Over, Unreadable, KeyError, TypeError, ValueError):
            return 0

    def _answer(self, response):
        try:
            if len(response.content) > MAX_ANSWER:
                raise self._fault(f'{len(response.content)} bytes')
            body, status = response.json(), response.status_code
            if status == 200 and body['schema_version'] == self.schema:
                return body
            code = body['error']['code'] if status != 200 else 'another schema'
        except (ValueError, TypeError, KeyError, AttributeError, RecursionError):
            raise self._fault('an answer that is not understood') from None
        if status == 403 and code == 'connection_over':
            raise Over()
        if code in self.refusals.get(status, ()):
            raise Refused(code, body)
        raise self._fault(code)

    def _fault(self, reason):
        # Whoever administers finds why here. Neither the person nor the client, and no word of a question or of a proposal.
        logging.getLogger(__name__).warning('%s: %s', self.log, reason)
        return Unreadable()


class ProposedTextsClient(RequestsClient):
    schema, path, log = 'oiksys.proposed-texts.v1', '/internal/proposed-texts/v1/', 'proposed_texts_unreadable'
    refusals = {403: {'forbidden', 'agent_only_reads', 'not_theirs_to_write'}, 404: {'not_found', 'text_not_found'}, 400: {'invalid_request'}, 409: {'too_many_waiting'}}
