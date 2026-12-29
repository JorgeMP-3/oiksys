"""Revoke obsolete credentials during an operator rollback. No issuing or renewal."""
import json
from pathlib import Path
import re
import ssl
from uuid import UUID

import httpx

from plane_mcp.config import get_settings

SCHEMA = 'oiksys-plane-mcp-credential.v1'
MAX_RESPONSE = 8192
SLUG = re.compile(r'^[A-Za-z0-9_-]{1,100}$')
transport = None  # Replaced only by synthetic tests.


class CredentialUnavailable(Exception):
    """Only closed error codes escape; remote text and secrets never do."""

    def __init__(self, message, *, code='unavailable'):
        super().__init__(message)
        self.code = code


def _id(value):
    if not isinstance(value, str):
        raise CredentialUnavailable('Credential request unavailable')
    try:
        if str(UUID(value)) != value:
            raise ValueError()
    except ValueError:
        raise CredentialUnavailable('Credential request unavailable') from None
    return value


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate field')
        result[key] = value
    return result


def _response_json(raw):
    try:
        value = json.loads(raw, object_pairs_hook=_unique)
        if not isinstance(value, dict):
            raise ValueError()
        return value
    except (ValueError, TypeError, UnicodeDecodeError, RecursionError):
        raise CredentialUnavailable('Credential response unavailable') from None


async def _delete(path):
    settings = get_settings()
    if not settings.plane_credential_client_enabled:
        raise CredentialUnavailable('Credential service is disabled')
    try:
        secret = Path(settings.plane_credential_token_file).read_text().strip()
        if not 32 <= len(secret) <= 4096 or '\n' in secret or '\r' in secret:
            raise ValueError()
        if not settings.plane_credential_url.startswith('https://'):
            raise ValueError()
        context = ssl.create_default_context(cafile=settings.plane_credential_ca_file)
        context.minimum_version = ssl.TLSVersion.TLSv1_3
        headers = {'X-Service-Principal': 'oiksys-mcp-credential', 'X-Service-Token': secret}
        async with httpx.AsyncClient(base_url=settings.plane_credential_url, verify=context, transport=transport, trust_env=False,
                                     follow_redirects=False, timeout=10, headers=headers) as client:
            async with client.stream('DELETE', path) as response:
                status = response.status_code
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    raw.extend(chunk)
                    if len(raw) > MAX_RESPONSE:
                        raise ValueError()
        if status not in (200, 201):
            allowed = {400: {'invalid_request'}, 401: {'service_unauthenticated', 'invalid_proof'},
                       403: {'service_unauthorized'}, 409: {'proof_replayed', 'link_changed', 'connection_conflict', 'operation_terminal'},
                       503: {'unavailable'}}
            try:
                error = _response_json(raw)
                code = error.get('error') if set(error) == {'schema', 'error'} and error.get('schema') == SCHEMA else None
                if not isinstance(code, str) or code not in allowed.get(status, set()):
                    code = 'unavailable'
            except CredentialUnavailable:
                code = 'unavailable'
            raise CredentialUnavailable('Credential service unavailable', code=code)
        return status, _response_json(raw)
    except (OSError, ValueError, TypeError, httpx.HTTPError, ssl.SSLError):
        raise CredentialUnavailable('Credential service unavailable') from None


def _workspace(value):
    if not isinstance(value, str) or not SLUG.fullmatch(value):
        raise CredentialUnavailable('Credential request unavailable')
    return value


async def revoke(workspace, *, connection_id=None, token_id=None):
    workspace = _workspace(workspace)
    if (connection_id is None) == (token_id is None):
        raise CredentialUnavailable('Credential request unavailable')
    tail = 'by-connection/' + _id(connection_id) if connection_id is not None else _id(token_id)
    status, value = await _delete(f'/api/v1/workspaces/{workspace}/mcp-credentials/{tail}/')
    if status != 200 or value != {'schema': SCHEMA, 'status': 'revoked'}:
        raise CredentialUnavailable('Credential response unavailable')
