"""The agent of a person reads the guides that this person has in Ayuda (oiksys.agent-guides.v1): how something is done in OikSys, and where.

The portal decides which ones they are, on every call, as it does for the page of that person. Nothing is remembered here."""
import asyncio
from typing import Annotated, Any

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from plane_mcp import installation
from plane_mcp.mcp_server import READ
from plane_mcp.oiksys_context import who
from plane_mcp.tools.client_context import PROFILE, connection_of

SCHEMA, PATH = 'oiksys.agent-guides.v1', '/internal/app-reads/v1/guides'
REFUSED = f'Not available for this connection: its access has ended. Say so, and that they can look in Ayuda themselves. They connect it again in «Mi perfil», «Tu agente», at {PROFILE}.'
UNAVAILABLE = 'Ayuda could not be read now. Say so, and that they can open it themselves in the portal. Do not guess where the thing is done.'
WORDS = 'Not searched. Give two or three key words, 2 to 100 characters in all and in one line.'
BUSY = 'Too many at once. Answer with what you already have, or tell the person that you can look again in a few seconds.'
FOUND = ('`found` is what Ayuda says to this person, in the words of their screen. If one of them is what they ask, tell them in this same answer where it is and what to press, with those exact names, and give the `url` of `opens`, that opens that place, or the one of the guide. '
         'Ayuda only has what is for them: do not add that they may lack a permission, unless the guide says it, do not offer to ask another area, and name no button nor place that is not here. '
         'If none of them is, look in `guides`, the titles of all the ones that they have, and call once more with that title.')
NOTHING = ('No guide has all those words. `guides` has the titles of all the ones that this person has in Ayuda: if one could be what they ask, call once more with its title. '
           'If none is, say only that what they can open in Ayuda does not explain it. Never guess a button or a place, nor whether somebody else can do it. ')
NOT_HERE = ' How the company itself does something, such as its holidays, is not here: search_oiksys.'


def address(url):
    """Where something opens: a page of the portal or, of what is outside, its whole address."""
    if not isinstance(url, str) or not (url.startswith('/') and not url.startswith(('//', '/\\')) or url.startswith('https://')):
        raise ValueError('address')
    return installation.PORTAL_ORIGIN + url if url.startswith('/') else url


def row(one):
    opens = {'opens': {'name': str(one['opens']['name']), 'url': address(one['opens']['url'])}} if 'opens' in one else {}
    return {'title': str(one['title']), 'about': str(one['about']), 'steps': [str(step) for step in one['steps']], **opens, **({'whole': address(one['whole'])} if 'whole' in one else {}), 'url': address(one['url'])}


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def how_to_in_oiksys(words: Annotated[str, Field(max_length=200)]) -> dict[str, Any]:
        """How and where the person does something themselves in OikSys: the steps of its Ayuda, with the names of the buttons and the link that opens the place. Use it for «¿dónde lo hago?» and «¿cómo se hace?», and whenever they ask for something that you cannot do or prepare, such as adding a client, changing who sees one or uploading a piece: then tell them where in that same answer. `words`: two or three key words of what is done, without names of people or clients («cliente nuevo», «quitar cliente»), or the title of one of its `guides`. It only reads, and says what this person can do."""
        connection, reads, _ = connection_of(bridge, ('mcp', 'read'))
        if not reads:
            raise ToolError(REFUSED)
        said = ' '.join(words.split())
        if not 2 <= len(said) <= 100:
            raise ToolError(WORDS)
        try:
            # A permission that changes while it is read gives one 503, and asking again works.
            for last in (False, True):
                response = await bridge._apps.post(PATH, json={**who(connection), 'words': said}, follow_redirects=False, timeout=20.0)
                if response.status_code != 503 or last:
                    break
                await asyncio.sleep(0.3)
            if response.status_code in (400, 429):
                raise ToolError(WORDS if response.status_code == 400 else BUSY)
            if response.status_code in (403, 404):
                raise ToolError(REFUSED)
            body = response.json() if len(response.content) <= 500_000 else {}
            if response.status_code != 200 or body['schema_version'] != SCHEMA:
                raise ToolError(UNAVAILABLE)
            found, noun = [row(one) for one in body['found']], {'client_noun': {key: str(body['client_noun'][key]) for key in ('singular', 'plural', 'gender')}} if 'client_noun' in body else {}
            return {'result': 'found' if found else 'nothing_found', 'message': (FOUND if found else NOTHING) + NOT_HERE, 'found': found, 'guides': [str(title) for title in body['guides']], **noun}
        except (httpx.HTTPError, AttributeError, KeyError, TypeError, ValueError, RecursionError):
            raise ToolError(UNAVAILABLE) from None
