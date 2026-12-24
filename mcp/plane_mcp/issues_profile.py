"""Pinned Issues identity client. No workspace or MCP authority is issued."""
import base64
import hmac
import json
from urllib.parse import unquote

from plane_mcp import tokens
from plane_mcp.config import get_settings
from plane_mcp.installation import PORTAL_ORIGIN
from plane_mcp.models import OAuthClient
from plane_mcp.nexo_profile import internal

CLIENT_ID = 'nexo-issues'
PURPOSE = 'nexo_issues'
SCOPE = 'nexo.issues.identity'
CALLBACK = PORTAL_ORIGIN + '/issues/auth/callback'
REQUEST_PATH = 'nexo/issues/requests'


def resource_url():
    return tokens.issuer() + '/nexo/issues'


def client():
    if not get_settings().issues_client_secret:
        return None
    return OAuthClient(client_id=CLIENT_ID, kind='first_party', client_name='Nexo Issues',
                       redirect_uris=json.dumps([CALLBACK]))


def authenticated(form, authorization):
    secret = get_settings().issues_client_secret
    if not secret or form.get('client_id', CLIENT_ID) != CLIENT_ID:
        return False
    if not authorization or not authorization.lower().startswith('basic '):
        return False
    try:
        name, presented = base64.b64decode(authorization[6:], validate=True).decode().split(':', 1)
    except (ValueError, UnicodeError):
        return False
    return unquote(name) == CLIENT_ID and hmac.compare_digest(unquote(presented).encode(), secret.encode())


def valid_scope(value):
    scopes = set(value.split())
    return SCOPE in scopes and scopes <= {SCOPE, 'offline_access'}


def token_scope(value):
    return SCOPE


def supported_scopes():
    return [SCOPE]


def native_levels(scope):
    return {}
