"""First-party portal exchanges and revocation of old credentials only."""
# _extract_detail adapted from makeplane/plane-python-sdk (MIT),
# plane/errors/errors.py at 721061d6f0d0047e431dd5fed66920d31296ba2b.
# Copyright (c) 2025 Plane Software, Inc. See ../THIRD_PARTY_NOTICES.md.
import re
from http.cookies import CookieError, SimpleCookie
from urllib.parse import urlsplit

import httpx
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp.config import get_settings

# Replaced only by the simulated Plane in service tests.
transport = None
ERROR_LIMIT = 500
ERROR_KEYS = {'detail', 'error', 'message', 'errors', 'non_field_errors'}
PRIVATE_KEYS = re.compile(r'password|secret|token|credential|authorization|cookie|header|private|apikey|traceback|stacktrace|sessionid|codeverifier|codechallenge|csrf', re.I)
TOKEN_VALUE = re.compile(r'\bplane_(?:api|at|rt|ac)_[A-Za-z0-9_-]+', re.I)
AUTH_VALUE = re.compile(r'\b(?:bearer|basic|token)\s+(?:"([^"]+)"|\'([^\']+)\'|([^\s;,]+))', re.I)
PRIVATE_PAIR = re.compile(r'\b([A-Za-z_][A-Za-z0-9_.-]{0,79})\s*[:=]\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s;,]+))')
COOKIE_VALUE = re.compile(r'\b(?:set[-_]cookie|cookie)\s*[:=]\s*([^\r\n]+)', re.I)


class PlaneError(ToolError):
    def __init__(self, status_code, message, *, code=None):
        self.status_code = status_code
        self.code = code
        super().__init__(message)


def _extract_detail(payload):
    """Normalise Plane's canonical messages and field-level validation errors."""
    if isinstance(payload, str):
        return payload.strip() or None
    if isinstance(payload, list):
        return '; '.join(detail for value in payload if (detail := _extract_detail(value))) or None
    if isinstance(payload, dict):
        for key in ('detail', 'error', 'message', 'errors'):
            value = payload.get(key)
            if value is not None:
                return _extract_detail(value)
        parts = []
        for field, errors in payload.items():
            if isinstance(errors, list):
                parts.append(f'{field}: ' + ', '.join(str(e) for e in errors))
            elif isinstance(errors, str):
                parts.append(f'{field}: {errors}')
        return '; '.join(parts) or None
    return None


def _private_key(key):
    normal = re.sub(r'[^a-z0-9]', '', key.lower())
    return PRIVATE_KEYS.search(normal) or normal in {'headers', 'request', 'response', 'data', 'results', 'debug'}


def _secret_components(value, header=None):
    """Extract credential values, rather than only their surrounding headers."""
    parts = {next(part for part in match.groups() if part is not None) for match in AUTH_VALUE.finditer(value)}
    for match in PRIVATE_PAIR.finditer(value):
        if _private_key(match[1]):
            parts.add(next(part for part in match.groups()[1:] if part is not None))
    if header == 'authorization':
        scheme = re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*\s+(.+)', value)
        if scheme:
            parts.add(scheme[1].strip('"\''))
    cookies = [value] if header == 'cookie' else []
    cookies.extend(match[1] for match in COOKIE_VALUE.finditer(value))
    for text in cookies:
        parsed = SimpleCookie()
        try:
            parsed.load(text)
        except CookieError:
            return None
        if not parsed and re.search(r'[=\s;,]', text.strip()):
            return None  # malformed compound metadata cannot safely supply a cause
        parts.update(cookie.value for cookie in parsed.values())
    return parts if len(parts) <= 2048 else None


def _private_values(payload, *, oauth=False):
    """Collect sensitive subtrees; return None if a bounded scan is incomplete."""
    values = set()
    remaining = 2048
    private_size = 0
    text_size = 0

    def keep(value):
        nonlocal private_size
        if value and value not in values:
            private_size += len(value)
            if private_size > 65536:
                return False
            values.add(value)
        return True

    def visit(value, sensitive=False, depth=0, header=None):
        nonlocal remaining, text_size
        remaining -= 1
        if remaining < 0 or depth > 8:
            return False
        if isinstance(value, dict):
            for key, child in value.items():
                key = str(key)
                if not visit(key, depth=depth + 1):
                    return False
                private = sensitive or _private_key(key) or oauth and key.lower() in {'code', 'state'}
                normal = re.sub(r'[^a-z0-9]', '', key.lower())
                kind = 'cookie' if 'cookie' in normal else 'authorization' if 'authorization' in normal else header
                if not visit(child, private, depth + 1, kind):
                    return False
        elif isinstance(value, list):
            for child in value:
                if not visit(child, sensitive, depth + 1, header):
                    return False
        elif isinstance(value, str):
            text_size += len(value)
            if text_size > 65536 or sensitive and not keep(value):
                return False
            parts = _secret_components(value, header)
            if parts is None or not all(keep(part) for part in parts):
                return False
        elif sensitive and isinstance(value, (int, float)) and not isinstance(value, bool):
            return keep(str(value))
        return True

    return values if visit(payload) else None


def _redact(text, private):
    for value in sorted(filter(None, private), key=len, reverse=True):
        text = text.replace(value, '[redacted]')
    return TOKEN_VALUE.sub('[redacted]', text)


def _safe_error_payload(payload, private, fields=(), depth=0, validation=False):
    if depth > 4:
        return None
    if isinstance(payload, str):
        payload = _redact(payload, private)
        # Header dumps are not validation messages, even inside a canonical key.
        if re.search(r'\b(?:headers?|authorization|bearer|x[-_]api[-_]key|cookie|set[-_]cookie)\b', payload, re.I):
            return None
        return ' '.join(re.sub(r'[\x00-\x1f\x7f-\x9f]', ' ', payload).split()) or None
    if isinstance(payload, list):
        return [safe for item in payload[:20]
                if (safe := _safe_error_payload(item, private, fields, depth + 1, validation)) is not None]
    if isinstance(payload, dict):
        result = {}
        for key, value in list(payload.items())[:20]:
            if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.-]{0,79}', key) or _private_key(key) or _redact(key, private) != key:
                continue
            # Canonical errors, submitted fields and DRF validation lists only;
            # unrelated scalar metadata must not be turned into an error message.
            if depth == 0 and not validation and key not in ERROR_KEYS and key not in fields and not isinstance(value, list):
                continue
            safe = _safe_error_payload(value, private, fields, depth + 1, validation)
            if safe:
                result[key] = safe
        return result or None
    return None


def _error_json(response):
    try:
        return response.json() if len(response.content) <= 65536 else None
    except (ValueError, RecursionError):
        return None


def _response_error(response, message, *, private=(), fields=(), inputs=(), oauth=False):
    detail = None
    code = None
    private = set(private)
    if 400 <= response.status_code < 500 and response.status_code not in (401, 403):
        payload = _error_json(response)
        for source in (*inputs, dict(response.headers), payload):
            values = _private_values(source, oauth=oauth)
            if values is None:
                # An incomplete scan cannot safely expose a reflected value.
                payload = None
                break
            private.update(values)
        if isinstance(payload, dict):
            candidate = payload.get('code')
            if candidate is None and isinstance(payload.get('error'), dict):
                candidate = payload['error'].get('code')
            if isinstance(candidate, str) and re.fullmatch(r'[a-z_]{1,64}', candidate) and _redact(candidate, private) == candidate:
                code = candidate
        detail = _extract_detail(_safe_error_payload(payload, private, fields,
                                  validation=response.status_code in (400, 422)))
    message = message + ': ' + detail if detail else message
    return PlaneError(response.status_code, _redact(message, private)[:ERROR_LIMIT], code=code)


async def service_call(endpoint, payload):
    settings = get_settings()
    async with httpx.AsyncClient(base_url=settings.plane_base_url, transport=transport,
                                timeout=15, trust_env=False, follow_redirects=False) as client:
        response = await client.post('/auth/mcp/' + endpoint + '/', json=payload,
                        headers={'Authorization': 'Bearer ' + settings.service_secret})
    if response.status_code >= 400:
        raise _response_error(response, f'Plane service exchange failed ({response.status_code})',
                              private=[settings.service_secret], inputs=(payload,),
                              # Reader error.code is a closed enum, not an OAuth
                              # authorization code. Credentials remain redacted.
                              oauth=endpoint not in ('nexo/section', 'nexo/check'), fields=payload)
    return response.json()
