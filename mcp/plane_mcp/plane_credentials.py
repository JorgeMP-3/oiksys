"""Disabled transport for the proposed MCP-to-Plane credential service.

This does not obtain BFF proof or connect OAuth. Those need the agreed consent contract.
The caller must supply a server-obtained proof and persist retry/renewal state separately.
"""
from dataclasses import dataclass, field
from datetime import datetime, timezone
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
JWT = re.compile(r'^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
transport = None  # Replaced only by synthetic tests.


class CredentialUnavailable(Exception):
    """Only closed error codes escape; remote text and secrets never do."""

    def __init__(self, message, *, code='unavailable'):
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Credential:
    connection_id: str
    token_id: str
    plane_user_id: str
    expired_at: datetime
    token: str = field(repr=False)
    status: str = ''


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


async def _request(method, path, body=None):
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
            async with client.stream(method, path, json=body) as response:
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


async def issue(workspace, connection_id, expected_user, proof, *, renewal_id=None, expected_token_id=None):
    """Issue or reuse; renewal IDs must already be durably recorded by the caller."""
    workspace, connection_id, expected_user = _workspace(workspace), _id(connection_id), _id(expected_user)
    if not isinstance(proof, str) or len(proof) > 4096 or not JWT.fullmatch(proof):
        raise CredentialUnavailable('Credential request unavailable')
    if (renewal_id is None) != (expected_token_id is None):
        raise CredentialUnavailable('Credential request unavailable')
    body = {'proof': proof}
    if renewal_id is not None:
        body.update(renewal_id=_id(renewal_id), expected_token_id=_id(expected_token_id))
    if len(json.dumps(body, separators=(',', ':')).encode()) > 4096:
        raise CredentialUnavailable('Credential request unavailable')
    status, value = await _request('POST', f'/api/v1/workspaces/{workspace}/mcp-credentials/', body)
    try:
        expected = {'schema', 'status', 'connection_id', 'token_id', 'plane_user_id', 'token', 'expired_at'}
        if (set(value) != expected or value['schema'] != SCHEMA or value['status'] not in ('created', 'reused', 'renewed')
                or (status == 201) != (value['status'] == 'created') or value['connection_id'] != connection_id
                or value['plane_user_id'] != expected_user or _id(value['token_id']) != value['token_id']
                or not isinstance(value['token'], str) or not 1 <= len(value['token']) <= 4096
                or not isinstance(value['expired_at'], str)):
            raise ValueError()
        expires = datetime.fromisoformat(value['expired_at'].replace('Z', '+00:00'))
        if expires.tzinfo is None or expires.utcoffset().total_seconds() != 0 or expires <= datetime.now(timezone.utc):
            raise ValueError()
    except (KeyError, TypeError, ValueError, OverflowError, AttributeError, CredentialUnavailable):
        raise CredentialUnavailable('Credential response unavailable') from None
    return Credential(connection_id, value['token_id'], expected_user, expires, value['token'], value['status'])


async def status(workspace, connection_id, proof, *, renewal_id=None):
    """Observe a connection or renewal; unknown is never evidence of absence."""
    workspace, connection_id = _workspace(workspace), _id(connection_id)
    if not isinstance(proof, str) or len(proof) > 4096 or not JWT.fullmatch(proof):
        raise CredentialUnavailable('Credential request unavailable')
    body = {'proof': proof}
    if renewal_id is not None:
        body['renewal_id'] = _id(renewal_id)
    if len(json.dumps(body, separators=(',', ':')).encode()) > 4096:
        raise CredentialUnavailable('Credential request unavailable')
    http_status, value = await _request('POST', f'/api/v1/workspaces/{workspace}/mcp-credentials/status/', body)
    allowed = ('active', 'expired') if renewal_id is None else ('current', 'expired', 'superseded', 'unknown')
    expected = {'schema', 'status', 'connection_id'} | ({'renewal_id'} if renewal_id else set())
    if value.get('status') != 'unknown':
        expected.add('token_id')
    try:
        if (http_status != 200 or set(value) != expected or value['schema'] != SCHEMA
                or value['status'] not in allowed or value['connection_id'] != connection_id
                or (renewal_id is not None and value['renewal_id'] != renewal_id)):
            raise ValueError()
        if 'token_id' in value:
            _id(value['token_id'])
    except (KeyError, TypeError, ValueError, CredentialUnavailable):
        raise CredentialUnavailable('Credential response unavailable') from None
    return value


async def revoke(workspace, *, connection_id=None, token_id=None):
    workspace = _workspace(workspace)
    if (connection_id is None) == (token_id is None):
        raise CredentialUnavailable('Credential request unavailable')
    tail = 'by-connection/' + _id(connection_id) if connection_id is not None else _id(token_id)
    status, value = await _request('DELETE', f'/api/v1/workspaces/{workspace}/mcp-credentials/{tail}/')
    if status != 200 or value != {'schema': SCHEMA, 'status': 'revoked'}:
        raise CredentialUnavailable('Credential response unavailable')
