"""Verification primitives for the proposed per-call delegation contract.

This does not authenticate a service or expose a route. The channel must consume
verified IDs in its durable replay store before making any authorization checks.
"""
import base64
import hashlib
import json
import re
import time
from uuid import UUID

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from plane_mcp.delegated_plane import TOOLS

CLAIMS = frozenset({'iss', 'aud', 'sub', 'binding_id', 'binding_version', 'channel',
                    'message_id', 'jti', 'iat', 'exp', 'tool', 'arguments_sha256'})


def _pairs(values):
    result = {}
    for key, value in values:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def _decode(part):
    if not part or not re.fullmatch(r'[A-Za-z0-9_-]+', part):
        raise ValueError('invalid encoding')
    raw = base64.urlsafe_b64decode(part + '=' * (-len(part) % 4))
    if base64.urlsafe_b64encode(raw).rstrip(b'=').decode('ascii') != part:
        raise ValueError('noncanonical encoding')
    return raw


def _object(part):
    value = json.loads(_decode(part).decode('utf-8'), object_pairs_hook=_pairs,
                       parse_constant=lambda _: (_ for _ in ()).throw(ValueError('invalid number')))
    if not isinstance(value, dict):
        raise ValueError('invalid object')
    return value


def _uuid(value, version=None):
    if not isinstance(value, str):
        return False
    try:
        parsed = UUID(value)
        return str(parsed) == value and (version is None or parsed.version == version)
    except ValueError:
        return False


def _arguments(value):
    # The nine tools use ASCII parameter names and no floating-point parameters.
    # Restricting this JCS subset avoids silently canonicalizing an I-JSON number
    # differently from ECMAScript; unsupported values fail closed.
    def validate(item):
        if item is None or type(item) is bool:
            return
        if type(item) is int and abs(item) <= 9007199254740991:
            return
        if isinstance(item, str):
            item.encode('utf-8')
            return
        if isinstance(item, list):
            for child in item:
                validate(child)
            return
        if isinstance(item, dict):
            for key, child in item.items():
                if not isinstance(key, str) or not key.isascii():
                    raise ValueError('unsupported key')
                validate(child)
            return
        raise ValueError('unsupported value')
    if not isinstance(value, dict):
        raise ValueError('arguments required')
    validate(value)
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def verify(assertion, keys, tool, arguments, *, now=None):
    """Validate one assertion; the caller must atomically consume its jti."""
    if not isinstance(assertion, str) or len(assertion) > 8192:
        raise ValueError('invalid assertion')
    try:
        parts = assertion.split('.')
        if len(parts) != 3:
            raise ValueError('invalid assertion')
        header, claims = _object(parts[0]), _object(parts[1])
        if (set(header) != {'alg', 'typ', 'kid'} or header['alg'] != 'EdDSA'
                or header['typ'] != 'oiksys-agent-delegation+jwt'
                or not isinstance(header['kid'], str) or header['kid'] not in keys):
            raise ValueError('invalid header')
        if not isinstance(keys[header['kid']], Ed25519PublicKey):
            raise ValueError('invalid key')
        keys[header['kid']].verify(_decode(parts[2]), (parts[0] + '.' + parts[1]).encode('ascii'))
        now = int(time.time()) if now is None else now
        if (set(claims) != CLAIMS or claims['iss'] != 'oiksys-agent-bridge'
                or claims['aud'] != 'oiksys-mcp-agent-delegation-v1' or claims['channel'] != 'whatsapp'
                or not _uuid(claims['sub']) or not _uuid(claims['binding_id']) or not _uuid(claims['jti'], 4)
                or type(claims['binding_version']) is not int or claims['binding_version'] < 1
                or not isinstance(claims['message_id'], str) or not 1 <= len(claims['message_id'].encode('utf-8')) <= 256
                or type(claims['iat']) is not int or type(claims['exp']) is not int
                or type(now) is not int or claims['iat'] > now + 5 or claims['exp'] <= now
                or not 0 < claims['exp'] - claims['iat'] <= 60 or tool not in TOOLS or claims['tool'] != tool
                or not isinstance(claims['arguments_sha256'], str)
                or not re.fullmatch(r'[0-9a-f]{64}', claims['arguments_sha256'])
                or hashlib.sha256(_arguments(arguments)).hexdigest() != claims['arguments_sha256']):
            raise ValueError('invalid claims')
        return claims
    except (InvalidSignature, UnicodeError, TypeError, KeyError, ValueError, RecursionError):
        raise ValueError('invalid assertion') from None


def consume(session, claims, *, now=None):
    """Atomically consume an already verified ID, including on later denial."""
    from sqlalchemy import delete
    from sqlalchemy.exc import SQLAlchemyError
    from plane_mcp.models import DelegationReplay

    now = int(time.time()) if now is None else now
    if (not isinstance(claims, dict) or claims.get('iss') != 'oiksys-agent-bridge'
            or not _uuid(claims.get('jti'), 4) or type(claims.get('exp')) is not int
            or type(now) is not int or claims['exp'] <= now):
        return False
    try:
        session.exec(delete(DelegationReplay).where(DelegationReplay.expires_at <= now))
        session.add(DelegationReplay(id=claims['iss'] + ':' + claims['jti'], expires_at=claims['exp'] + 5))
        session.commit()
        return True
    except SQLAlchemyError:
        session.rollback()
        return False
