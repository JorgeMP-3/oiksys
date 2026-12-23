"""Verify the BFF's purpose-bound Plane proof before using it for MCP connect.

The caller provides the server-side request and person from the durable consent
record, never identity from the browser. This module performs no network I/O.
"""
import base64
import json
import time
from pathlib import Path
from uuid import UUID

import jwt

from plane_mcp.config import get_settings
from plane_mcp.installation import PORTAL_ORIGIN


class InvalidProof(Exception):
    """Do not expose the proof, claims or key material in an error."""


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def _canonical_uuid(value):
    if not isinstance(value, str):
        raise ValueError('uuid')
    if str(UUID(value)) != value:
        raise ValueError('uuid')


def verify(value, *, request, connection_id, person_id, workspace, now):
    """Return the verified Plane user ID; reject any ambiguous proof or key."""
    try:
        if not isinstance(value, str) or len(value) > 8192:
            raise ValueError('proof')
        segments = value.split('.')
        if len(segments) != 3:
            raise ValueError('proof')
        raw_header = json.loads(base64.urlsafe_b64decode(segments[0] + '=' * (-len(segments[0]) % 4)), object_pairs_hook=_unique)
        raw_claims = json.loads(base64.urlsafe_b64decode(segments[1] + '=' * (-len(segments[1]) % 4)), object_pairs_hook=_unique)
        if not isinstance(raw_header, dict) or not isinstance(raw_claims, dict):
            raise ValueError('proof')
        header = jwt.get_unverified_header(value)
        if (set(header) != {'alg', 'typ', 'kid'} or header['alg'] != 'RS256'
                or header['typ'] != 'oiksys.plane-mcp-credential.v1+jwt'
                or not isinstance(header['kid'], str)):
            raise ValueError('header')
        keys = json.loads(Path(get_settings().connect_bff_keys_file).read_text(), object_pairs_hook=_unique)
        if not isinstance(keys, dict) or set(keys) != {'keys'} or not isinstance(keys['keys'], list) or not 1 <= len(keys['keys']) <= 2:
            raise ValueError('keys')
        matching = [key for key in keys['keys'] if isinstance(key, dict)
                    and key.get('kid') == header['kid'] and key.get('kty') == 'RSA']
        if len(matching) != 1 or any(part in matching[0] for part in ('d', 'p', 'q', 'dp', 'dq', 'qi', 'oth')):
            raise ValueError('key')
        key = jwt.PyJWK.from_dict(matching[0], algorithm='RS256').key
        if key.key_size < 2048:
            raise ValueError('key')
        required = {'iss', 'aud', 'sub', 'request', 'connection_id', 'workspace_slug', 'link_issuer',
                    'link_subject', 'plane_user_id', 'link_id', 'jti', 'iat', 'nbf', 'exp'}
        # Time is checked explicitly to keep the injectable clock deterministic
        # and reject booleans/strings, future tokens and any expiry leeway.
        claims = jwt.decode(value, key, algorithms=['RS256'], issuer=PORTAL_ORIGIN,
            audience='oiksys-plane-mcp-credential', options={'require': list(required),
                'verify_iat': False, 'verify_nbf': False, 'verify_exp': False})
        if (claims != raw_claims or set(claims) != required or claims['aud'] != 'oiksys-plane-mcp-credential'
                or claims['request'] != request or claims['connection_id'] != connection_id
                or claims['sub'] != person_id or claims['workspace_slug'] != workspace
                or any(type(claims[k]) is not int for k in ('iat', 'nbf', 'exp'))
                or claims['nbf'] != claims['iat'] or not 0 < claims['exp'] - claims['iat'] <= 60
                or not claims['iat'] <= now < claims['exp']
                or not all(isinstance(claims[k], str) and 0 < len(claims[k]) <= 2048
                           for k in ('link_issuer', 'link_subject', 'workspace_slug'))):
            raise ValueError('claims')
        for name in ('sub', 'connection_id', 'plane_user_id', 'link_id', 'jti'):
            _canonical_uuid(claims[name])
        return claims['plane_user_id']
    except (ValueError, TypeError, KeyError, OSError, RecursionError, jwt.PyJWTError):
        raise InvalidProof('Plane proof unavailable') from None


async def acquire(http, *, request, connection_id, person_id, workspace, now=None, clock=None):
    """Obtain and verify the proof at response time, using an injectable clock.

    ``now`` is accepted for older callers but never controls verification: a
    value sampled before network I/O cannot establish freshness afterwards.
    """
    import httpx
    try:
        raw = bytearray()
        async with http.stream('POST', '/internal/mcp-connect/v1/plane-proof',
                json={'request': request, 'connection_id': connection_id},
                follow_redirects=False, timeout=10) as response:
            if response.status_code != 200:
                raise ValueError('service')
            async for chunk in response.aiter_bytes():
                raw.extend(chunk)
                if len(raw) > 9000:
                    raise ValueError('response')
        data = json.loads(raw, object_pairs_hook=_unique)
        if not isinstance(data, dict) or set(data) != {'proof'}:
            raise ValueError('response')
        proof = data['proof']
        plane_user = verify(proof, request=request, connection_id=connection_id,
                            person_id=person_id, workspace=workspace, now=int((clock or time.time)()))
        return proof, plane_user
    except (ValueError, TypeError, UnicodeDecodeError, httpx.HTTPError):
        raise InvalidProof('Plane proof unavailable') from None
