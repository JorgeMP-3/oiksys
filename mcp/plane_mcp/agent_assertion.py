"""Per-call assertion of an OikSys agent (oiksys.agents.v2 §5.2).

Same mechanics as delegation v1 (compact JWS, EdDSA, RFC 8785 subset for the
arguments hash, durable single-use ``jti``) with its own ``typ`` and audience,
so a v1 assertion can never pass here and this one never on the v1 path. A
signature names the agent, its generation and run; it never grants anything:
the caller still checks the module's authority and Permisos on every call.
"""
import hashlib
import re
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from plane_mcp.delegation_assertion import _arguments, _decode, _object, _uuid, consume  # noqa: F401 (consume re-exported)

TYP = 'oiksys-agent+jwt'
ISSUER = 'oiksys-agent-bridge'
AUDIENCE = 'oiksys-mcp-agents-v2'
CLAIMS = frozenset({'iss', 'aud', 'agent_id', 'generation_id', 'run_id', 'person',
                    'jti', 'iat', 'exp', 'tool', 'arguments_sha256'})
AGENT_ID = re.compile(r'ag_[a-z2-7]{20}')

# The v2 read-only ceiling (contract §5.3 point 3). Extending it is a contract change.
CEILING = frozenset({
    'get_project_status', 'list_projects', 'get_project', 'list_work_items', 'filter_work_items',
    'search_work_items', 'get_work_item', 'get_work_item_by_identifier', 'list_work_item_steps', 'list_states',
})


def valid_agent_id(value):
    return isinstance(value, str) and AGENT_ID.fullmatch(value) is not None


def verify(assertion, keys, tool, arguments, *, now=None):
    """Validate one agent assertion; the caller must atomically consume its jti."""
    if not isinstance(assertion, str) or len(assertion) > 8192:
        raise ValueError('invalid assertion')
    try:
        parts = assertion.split('.')
        if len(parts) != 3:
            raise ValueError('invalid assertion')
        header, claims = _object(parts[0]), _object(parts[1])
        if (set(header) != {'alg', 'typ', 'kid'} or header['alg'] != 'EdDSA' or header['typ'] != TYP
                or not isinstance(header['kid'], str) or header['kid'] not in keys):
            raise ValueError('invalid header')
        if not isinstance(keys[header['kid']], Ed25519PublicKey):
            raise ValueError('invalid key')
        keys[header['kid']].verify(_decode(parts[2]), (parts[0] + '.' + parts[1]).encode('ascii'))
        now = int(time.time()) if now is None else now
        if (set(claims) != CLAIMS or claims['iss'] != ISSUER or claims['aud'] != AUDIENCE
                or not valid_agent_id(claims['agent_id']) or not _uuid(claims['generation_id'])
                or not _uuid(claims['run_id']) or not _uuid(claims['jti'], 4)
                or not (claims['person'] is None or _uuid(claims['person']))
                or type(claims['iat']) is not int or type(claims['exp']) is not int
                or type(now) is not int or claims['iat'] > now + 5 or claims['exp'] <= now
                or not 0 < claims['exp'] - claims['iat'] <= 60
                or tool not in CEILING or claims['tool'] != tool
                or not isinstance(claims['arguments_sha256'], str)
                or not re.fullmatch(r'[0-9a-f]{64}', claims['arguments_sha256'])
                or hashlib.sha256(_arguments(arguments)).hexdigest() != claims['arguments_sha256']):
            raise ValueError('invalid claims')
        return claims
    except (InvalidSignature, UnicodeError, TypeError, KeyError, ValueError, RecursionError):
        raise ValueError('invalid assertion') from None
