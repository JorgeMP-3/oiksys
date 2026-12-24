"""Links with work orders in Anuncios, always with an acting person and a revision."""
import re
from uuid import NAMESPACE_URL, uuid5

import httpx
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import anuncios
from plane_mcp.config import get_settings
from plane_mcp.tools._common import uuid


async def client_id(bridge, project_id):
    project_id = uuid(project_id)
    value = await anuncios.get(bridge, '')
    clients = value.get('clients')
    if not isinstance(clients, list):
        raise ToolError('Anuncios returned an invalid client registry.')
    found = [row.get('oiksys_id') for row in clients if isinstance(row, dict) and row.get('id') == project_id]
    if len(found) != 1 or not isinstance(found[0], str) or not re.fullmatch(r'cl_[0-9a-hjkmnp-tv-z]{26}', found[0]):
        raise ToolError('The project has no unique current client in Anuncios.')
    registry = await bridge.registry_for_listing()
    if (registry is None or registry.canonical(project_id) != found[0]
            or registry.current.get(found[0]) != project_id):
        raise ToolError('The project is not the current client link; no link was read or changed.')
    return found[0]


async def request(bridge, method, cid, ad_id, *, item=None, revision=None, request_id=None, access=None):
    bridge.check('analysis', access or {'GET': 'read', 'PUT': 'write', 'DELETE': 'delete'}[method])
    path = f'/encargos/clients/{cid}/ads/{uuid(ad_id)}'
    headers = anuncios._headers(path)
    if method != 'GET':
        headers['Idempotency-Key'] = uuid(request_id)
    body = {'work_item_id': uuid(item), 'expected_revision': revision} if method != 'GET' else None
    try:
        async with httpx.AsyncClient(base_url=get_settings().anuncios_service_url, transport=anuncios.transport,
                                     timeout=15, trust_env=False, follow_redirects=False) as http:
            response = await http.request(method, anuncios.ROOT + path, headers=headers, json=body)
    except httpx.HTTPError:
        raise anuncios.AnunciosError(503, 'Anuncios did not answer; the operation may have been applied. Read the link before retrying.') from None
    if response.status_code != 200:
        raise anuncios._write_error(response) if method != 'GET' else anuncios._error(response)
    if len(response.content) > anuncios.MAX_JSON:
        raise anuncios.AnunciosError(502, 'Anuncios returned an oversized link response.')
    try:
        value = response.json()
        links = value['work_item_ids']
        rev = value['revision']
        if (value['schema_version'] != 'oiksys-ads.vinculos.v1' or value['client_id'] != cid
                or value['ad_id'] != uuid(ad_id) or not isinstance(links, list) or len(links) > 1
                or any(uuid(item) != item for item in links) or type(rev) is not int or rev < 0):
            raise ValueError()
    except (ValueError, TypeError, KeyError, ToolError):
        raise anuncios.AnunciosError(502, 'Anuncios returned an invalid link response.') from None
    return {'ad_id': value['ad_id'], 'revision': rev, 'current_revision': rev,
            'work_item': {'id': links[0]} if links else None,
            'work_item_unavailable': False, 'creative_confirmation': None}


def confirmation_key(token):
    return str(uuid5(NAMESPACE_URL, 'oiksys-mcp:unlink:' + token))
