"""Server-pinned first-party profile; DCR metadata never grants this trust."""
import base64
import hmac
import json
from urllib.parse import unquote

from plane_mcp import tokens
from plane_mcp.config import get_settings
from plane_mcp.permissions import LEGACY_APPROVAL_FIELD
from plane_mcp.installation import PORTAL_ORIGIN
from plane_mcp.models import OAuthClient

CLIENT_ID = 'nexo'
PURPOSE = 'nexo'
REQUEST_PATH = 'nexo/requests'
SCOPE = 'nexo'
APPROVE_SCOPE = 'nexo.approve'
CALLBACK = PORTAL_ORIGIN + '/auth/callback'
INTERNAL_HOST = 'plane-mcp:8000'


def resource_url():
    return tokens.issuer() + '/nexo'


def client():
    settings = get_settings()
    if not settings.nexo_client_secret:
        return None
    redirects = [CALLBACK]
    if settings.nexo_loopback_redirect_uri:
        redirects.append(settings.nexo_loopback_redirect_uri)
    return OAuthClient(client_id=CLIENT_ID, kind='first_party', client_name='Nexo',
                       redirect_uris=json.dumps(redirects))


def authenticated(form, authorization):
    if not get_settings().nexo_client_secret or form.get('client_id', CLIENT_ID) != CLIENT_ID:
        return False
    if not authorization or not authorization.lower().startswith('basic '):
        return False
    try:
        name, secret = base64.b64decode(authorization[6:], validate=True).decode().split(':', 1)
    except (ValueError, UnicodeError):
        return False
    return (unquote(name) == CLIENT_ID and hmac.compare_digest(
        unquote(secret).encode(), get_settings().nexo_client_secret.encode()))


def valid_scope(value):
    scopes = set(value.split())
    allowed = {SCOPE, 'offline_access'}
    if get_settings().nexo_format_approvals_enabled:
        allowed.add(APPROVE_SCOPE)
    return SCOPE in scopes and scopes <= allowed


def token_scope(value):
    return SCOPE + (' ' + APPROVE_SCOPE if APPROVE_SCOPE in value.split() else '')


def supported_scopes():
    return [SCOPE] + ([APPROVE_SCOPE] if get_settings().nexo_format_approvals_enabled else [])


def native_levels(scope):
    levels = {area: 'read' for area in ('work', 'structure', 'analysis', LEGACY_APPROVAL_FIELD)}
    if APPROVE_SCOPE in scope.split():
        levels[LEGACY_APPROVAL_FIELD] = 'approve'
    return levels


def internal(request):
    # Ignore forwarded host headers. The public proxy must also refuse /nexo/*.
    return request.headers.get('host', '').lower() == INTERNAL_HOST
