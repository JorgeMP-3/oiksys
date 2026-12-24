"""Client of the Anuncios service for the analysis* reads.

The connector calls the proxy's internal listener (`/api/anuncios/servicio/v1`) with its `mcp` Bearer and, in
`X-Oiksys-Actuante`, the person who has just passed its guard. Anuncios checks `anuncios · leer` for that client again:
the connector does not rely only on itself, nor Anuncios only on the connector. A failure in Anuncios is always an error
for the agent, never empty data.
"""
from contextvars import ContextVar
from pathlib import Path

import httpx
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp.config import get_settings
from plane_mcp.oiksys_permissions import _client_id, _uuid

# The reads `oiksys-ads.v1` already serves. The other analysis* tools stay on Analysis.
READS = frozenset({
    'list_analysis_clients', 'get_winning_ads', 'list_analysis_history', 'get_analysis_ad', 'get_analysis_totals', 'get_analysis_series',
    'get_analysis_wall', 'get_analysis_heatmap', 'get_analysis_accuracy', 'get_analysis_ad_image',
    'get_analysis_wall_series', 'get_analysis_wall_readings', 'get_analysis_ingestion_health',
    'list_analysis_proposals', 'get_analysis_verdict_settings', 'list_analysis_comments',
    # The inventory of one client and the wall of several, both over the Anuncios wall.
    'list_analysis_ads', 'get_analysis_workspace_wall',
    # Creative patterns, in the same `analysis.creative-patterns.v1` shape, from Anuncios.
    'get_analysis_creative_patterns',
    'get_analysis_dealer_results', 'get_analysis_crm_gap_alert', 'get_analysis_ad_link',
})
# Writes with an acting person. Anuncios only accepts them with ANUNCIOS_SERVICIO_ESCRITURA on; while Analysis is the
# reference, their switch here stays off.
WRITES = frozenset({
    'create_analysis_comment', 'update_analysis_comment', 'delete_analysis_comment', 'dismiss_analysis_proposal',
    # The shadow plan. Calculating it and reading it by its id both need `anuncios · editar`; it never writes to Meta.
    'apply_analysis_proposal', 'get_analysis_meta_write_preview', 'update_analysis_verdict_settings',
    'link_analysis_ad', 'unlink_analysis_ad',
})
# What writes to Meta stays on Analysis and cannot be switched on here: the gateway is the only writer. The two tools of
# the shadow plan go together or not at all: with only the read, the previews Analysis still has queued would be looked
# up in Anuncios (404) and their confirm_token never read; with only the calculation, its id could not be read.
SHADOW_PAIR = frozenset({'apply_analysis_proposal', 'get_analysis_meta_write_preview'})
ANALYSIS_ONLY = frozenset({'preview_analysis_meta_write', 'confirm_analysis_meta_write', 'get_analysis_meta_write'})
ROOT = '/api/anuncios/servicio/v1'
PREFIX = ROOT + '/clients'
MAX_JSON = 4_000_000
MAX_IMAGE = 1_000_000

transport = None  # tests put the fake Anuncios here
# The person who passed the connector's guard in this call. `call_tool` sets it and it only lives as long as the call.
actuante = ContextVar('anuncios_actuante', default=None)


def parse_tools(raw):
    names = frozenset(part.strip() for part in (raw or '').split(',') if part.strip())
    meta = names & ANALYSIS_ONLY
    if meta:
        raise ValueError('ANUNCIOS_TOOLS cannot turn on Meta writes, which stay in Analysis: ' + ', '.join(sorted(meta)))
    unknown = names - READS - WRITES
    if unknown:
        raise ValueError('ANUNCIOS_TOOLS names tools that Anuncios does not serve: ' + ', '.join(sorted(unknown)))
    if names & SHADOW_PAIR and not SHADOW_PAIR <= names:
        raise ValueError('ANUNCIOS_TOOLS must turn on both or neither of: ' + ', '.join(sorted(SHADOW_PAIR)))
    return names


def enabled(tool):
    """The switch of each tool: off by default, turned on and off without changing the image."""
    return tool in get_settings().anuncios_tool_set


class AnunciosError(ToolError):
    def __init__(self, status_code, message, *, refused=False):
        self.status_code = status_code
        self.refused = refused or 400 <= status_code < 500  # a safe rejection: nothing was written
        super().__init__(message)


UNAVAILABLE = ('Anuncios is unavailable right now ({status}): it could not serve the read or verify the permission. '
               'No data was returned; this is not an empty result. Retry later.')
MESSAGES = {
    401: 'Anuncios rejected the MCP service credential (401). No data was returned; the MCP configuration must be fixed.',
    403: 'Anuncios refused this connection (403): it did not come from the MCP through the internal proxy. No data was returned.',
    404: 'Not found in Anuncios (404): the client or ad does not exist, is not on the wall, or this person cannot read it.',
    409: 'The cursor no longer matches these filters (stale_cursor). Restart from the first page without cursor.',
}
# The codes of the creative patterns: the same as in Analysis, so that the agent knows what to change.
PATTERN_MESSAGES = {
    (400, 'invalid_business_line'): ('Anuncios has no recognized business line with that key for this client '
                                     '(invalid_business_line). No data was returned.'),
    (400, 'invalid_patterns_query'): ('Anuncios rejected this patterns query (invalid_patterns_query): check the closed '
                                      'window (at most 366 days), the feature and the example identifiers. No data '
                                      'was returned.'),
    (409, 'stale_patterns'): ('The patterns reading changed since these example identifiers were issued '
                              '(stale_patterns). Read the root again and use its new evidence_hash, cohort_id and '
                              'group_id. No data was returned.'),
    (413, 'read_limit_exceeded'): ('This reading is larger than Anuncios serves at once (read_limit_exceeded). Narrow '
                                   'the window or add account_id. No data was returned; this is not an empty result.'),
}


def _error(response):
    status = response.status_code
    try:
        body = response.json()
    except ValueError:
        body = None
    error = body.get('error') if isinstance(body, dict) else None
    code = error.get('code') if isinstance(error, dict) else None
    if (status, code) in PATTERN_MESSAGES:
        return AnunciosError(status, PATTERN_MESSAGES[status, code])
    if status == 400:
        if code == 'invalid_actuante':
            return AnunciosError(400, 'Anuncios could not identify the person behind this call (invalid_actuante). No data was returned.')
        if code == 'invalid_cursor':
            return AnunciosError(400, 'Anuncios rejected the cursor (invalid_cursor). Restart from the first page without cursor.')
        return AnunciosError(400, 'Anuncios rejected these filters (invalid_filter). Check the period, from/to and filter values.')
    if status in MESSAGES:
        return AnunciosError(status, MESSAGES[status])
    return AnunciosError(503 if status >= 500 else 502, UNAVAILABLE.format(status=status))


def _token():
    path = get_settings().anuncios_service_token_file
    try:
        token = Path(path).read_text(encoding='utf-8').strip() if path else ''
    except OSError:
        token = ''
    if not token or any(ch.isspace() for ch in token):
        raise AnunciosError(503, 'The MCP has no Anuncios service credential configured. No data was returned.')
    return token


WRITE_MESSAGES = {
    403: ('Anuncios denied this write (403): this person lacks anuncios · editar on the client, the comment is not '
          'theirs, or the call did not come from the MCP. Nothing was written.'),
    404: 'Not found in Anuncios (404): the client, ad, comment or proposal does not exist or this person cannot see it. Nothing was written.',
    405: ('Anuncios does not accept this write (405): its MCP write channel is off. Nothing was written; '
          'turn this tool off in ANUNCIOS_TOOLS so it writes to Analysis again.'),
}


def _write_error(response):
    status = response.status_code
    try:
        body = response.json()
    except ValueError:
        body = None
    error = body.get('error') if isinstance(body, dict) else None
    code = error.get('code') if isinstance(error, dict) else None
    if status in WRITE_MESSAGES:
        return AnunciosError(status, WRITE_MESSAGES[status])
    if status == 503 and code == 'edicion_apagada':
        return AnunciosError(503, 'Anuncios has proposal editing turned off (edicion_apagada). No plan was computed and '
                                  'nothing was written.', refused=True)
    if status == 422:
        return AnunciosError(422, 'Anuncios rejected the settings values (422). Nothing was written.')
    if status == 400 and code == 'invalid_actuante':
        return AnunciosError(400, 'Anuncios could not identify the person behind this call (invalid_actuante). Nothing was written.')
    if status == 400:
        return AnunciosError(400, f'Anuncios rejected the request ({code or "invalid_request"}). Nothing was written.')
    if status == 409:
        return AnunciosError(409, f'Conflict in Anuncios ({code or "conflict"}): the item changed or was already decided '
                                  'differently. Read it again before retrying. Nothing was written.')
    if status == 401:
        return AnunciosError(401, MESSAGES[401])
    return AnunciosError(503 if status >= 500 else 502,
                         f'Anuncios could not confirm this write ({status}): it may not have been applied. '
                         'Read the item again before retrying.')


PLAN_READ_MESSAGES = {
    403: ('Anuncios denied reading this shadow plan (403): this person lacks anuncios · editar on the client, or the '
          'call did not come from the MCP.'),
    404: ('Not found in Anuncios (404): no shadow plan with this id for this client, this person cannot see it, or '
          "Anuncios' MCP write channel is off."),
}


async def send(bridge, method, path, body=None):
    """A write in Anuncios on behalf of the acting person. Anuncios checks their `anuncios · editar` again and records it;
    the connector has already passed its guard (`analysis · write`). Returns the JSON, or {} for a 204.

    `GET` only for what Anuncios serves through this channel because it needs edit permission (a shadow plan by its id)."""
    if method not in ('GET', 'POST', 'PUT', 'DELETE'):
        raise ValueError('Anuncios writes are POST, PUT or DELETE; GET only for what its write channel serves')
    bridge.check('analysis', 'write')
    headers, settings = _headers(path), get_settings()
    try:
        async with httpx.AsyncClient(base_url=settings.anuncios_service_url, transport=transport, timeout=15,
                                     trust_env=False, follow_redirects=False) as http:
            response = await http.request(method, PREFIX + path, json=body, headers=headers)
    except httpx.HTTPError:
        raise AnunciosError(503, 'Anuncios did not answer this write: it may or may not have been applied. '
                                 'Read the item again before retrying.') from None
    if response.status_code == 204:
        return {}
    if method == 'GET' and response.status_code != 200:
        status = response.status_code
        raise AnunciosError(status, PLAN_READ_MESSAGES[status]) if status in PLAN_READ_MESSAGES else _error(response)
    if response.status_code not in (200, 201):
        raise _write_error(response)
    if len(response.content) > MAX_JSON:
        raise AnunciosError(502, 'Anuncios returned a response larger than the MCP accepts.')
    try:
        value = response.json()
    except ValueError:
        value = None
    if not isinstance(value, dict):
        raise AnunciosError(502, 'Anuncios applied the write but returned an unexpected response. Read the item again.')
    return value


def _headers(path):
    """The connector's Bearer and the acting person of this call; the path is always relative to the service."""
    person = actuante.get()
    if person is None or not getattr(person, 'user_id', None):
        raise ToolError('Permission denied')
    if path and (not path.startswith('/') or '..' in path or '//' in path):
        raise ValueError('Anuncios paths are relative to the service prefix')
    if not get_settings().anuncios_service_url:
        raise AnunciosError(503, 'The MCP has no Anuncios service URL configured. No data was returned.')
    return {'Authorization': 'Bearer ' + _token(), 'X-Oiksys-Actuante': person.user_id.lower()}


async def _registry_clients(bridge, values):
    """Resolve current project aliases once against the BFF, without a project-UUID fallback."""
    registry = await bridge.registry_for_listing()
    if registry is None:
        raise ToolError('Client registry is unavailable; no data was returned.')
    resolved = []
    for value in values:
        ref = _client_id(value)
        client = registry.canonical(ref) if ref else None
        if not client or not client.startswith('cl_') or (_uuid(ref) and registry.current.get(client) != ref):
            raise ToolError('Client is unknown or not currently linked; no data was returned.')
        resolved.append(client)
    if len(set(resolved)) != len(resolved):
        raise ToolError('A client was requested more than once; no data was returned.')
    return resolved


async def get(bridge, path, params=None, *, image=False, root=False):
    """A read from Anuncios on behalf of the acting person. The URL is always the service's, never one that comes in the
    data.

    `root`: the path hangs from the service and not from `/clients` (the wall of several clients, `/wall`)."""
    # The same consent, by connection, as the Analysis read.
    bridge.check('analysis', 'read')
    person = actuante.get()
    if person is None or not getattr(person, 'user_id', None):
        raise ToolError('Permission denied')
    if path and (not path.startswith('/') or '..' in path or '//' in path):
        raise ValueError('Anuncios paths are relative to the service prefix')
    settings = get_settings()
    if not settings.anuncios_service_url:
        raise AnunciosError(503, 'The MCP has no Anuncios service URL configured. No data was returned.')
    headers = {'Authorization': 'Bearer ' + _token(), 'X-Oiksys-Actuante': person.user_id.lower()}
    if not root and path:
        client, sep, rest = path[1:].partition('/')
        [client] = await _registry_clients(bridge, [client])
        path = '/' + client + (sep + rest if sep else '')
    elif root and path.startswith('/wall'):
        values = (params or {}).get('client_id')
        if not isinstance(values, list) or not values:
            raise ToolError('Client selection is required; no data was returned.')
        params = {**params, 'client_id': await _registry_clients(bridge, values)}
    try:
        async with httpx.AsyncClient(base_url=settings.anuncios_service_url, transport=transport, timeout=15,
                                     trust_env=False, follow_redirects=False) as http:
            async with http.stream('GET', (ROOT if root else PREFIX) + path, params=params, headers=headers) as stream:
                limit = MAX_IMAGE if image and stream.status_code == 200 else MAX_JSON
                chunks, size = [], 0
                async for chunk in stream.aiter_bytes(65536):
                    size += len(chunk)
                    if size > limit:
                        raise AnunciosError(502, 'Anuncios returned a response larger than the MCP accepts. No data was returned.')
                    chunks.append(chunk)
                response = httpx.Response(stream.status_code, headers={
                    k: v for k, v in stream.headers.items() if k.lower() not in {'content-encoding', 'content-length'}},
                    content=b''.join(chunks))
    except httpx.HTTPError:
        raise AnunciosError(503, UNAVAILABLE.format(status='no response')) from None
    if response.status_code != 200:
        raise _error(response)
    if image:
        mime = response.headers.get('content-type', '').split(';', 1)[0].strip().lower()
        raw = response.content
        valid = ((mime == 'image/png' and raw.startswith(b'\x89PNG\r\n\x1a\n')) or
                 (mime == 'image/jpeg' and raw.startswith(b'\xff\xd8\xff')) or
                 (mime == 'image/webp' and raw.startswith(b'RIFF') and raw[8:12] == b'WEBP'))
        if not valid:
            raise AnunciosError(502, 'Anuncios did not return a supported PNG, JPEG or WebP image.')
        return mime, raw
    try:
        value = response.json()
    except ValueError:
        value = None
    if not isinstance(value, dict):
        raise AnunciosError(502, 'Anuncios returned an unexpected response. No data was returned.')
    return value
