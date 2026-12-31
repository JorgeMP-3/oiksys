"""Recover a lost response to a local program without opening a second line of renewals.

The caller holds the SQLite writer lock from before looking at the token through commit.
Only a fresh check with the portal can reach here for a person's live connection.
"""
import base64
import hmac
import json
import time
from time import monotonic
from uuid import uuid4

from plane_mcp import tokens
from plane_mcp.config import get_settings
from plane_mcp.models import AgentConnection, OAuthClient, OAuthToken, RenewalAudit, RenewalWindow

SECONDS = 60
MAX_REPEATS = 2


def local(session, token, connection):
    if (get_settings().principal_mode != 'person' or token.resource != tokens.resource_url()
            or token.scope != tokens.SCOPE or not token.person_id
            or not connection or not connection.agents_generation or connection.verified is not False
            or connection.goes_to is not None or connection.client_id != token.client_id
            or connection.person_id != token.person_id or connection.user_id != token.user_id):
        return False
    client = session.get(OAuthClient, token.client_id)
    return client is not None and client.kind == 'dcr'


def values(previous, connection_id, peer, rotation_id):
    # Both the server secret and the original high-entropy input (never its stored hash)
    # are needed to reproduce this one pair. A different source cannot collect a lost reply.
    def value(prefix):
        message = json.dumps(['oiksys.renewal.v1', prefix, rotation_id, connection_id, peer, previous], separators=(',', ':'))
        mac = hmac.digest(get_settings().jwt_secret.encode(), message.encode(), 'sha256')
        return prefix + base64.urlsafe_b64encode(mac).rstrip(b'=').decode()
    return value(tokens.ACCESS_PREFIX), value(tokens.REFRESH_PREFIX)


def rotate(session, token, previous, peer):
    """Ordinary clients keep the strict, random rotation. A device remembers just the last change."""
    connection = session.get(AgentConnection, token.connection_id)
    if not local(session, token, connection):
        return None
    window = session.get(RenewalWindow, connection.id)
    shared = window is not None and window.repeats > 0
    if shared:
        # The two holders of the same reply shared this access until one renewed it.
        old = session.get(OAuthToken, window.access_hash)
        if old and old.kind == 'access' and old.connection_id == connection.id:
            old.revoked = True
    if not peer or peer == 'unknown':
        if window:
            session.delete(window)
        return None
    # This public nonce is replaced at each rotation. Restoring a pre-rotation
    # backup and issuing again must not recreate a previously retired pair.
    rotation_id = uuid4().hex
    access, refresh = values(previous, connection.id, peer, rotation_id)
    # Two holders must never both follow successive rotations. A recovered pair
    # has exactly one use, even months later or after the audit was swept.
    session.merge(RenewalWindow(connection_id=connection.id, rotation_id=rotation_id, previous_hash=token.token_hash,
                                access_hash=tokens.digest(access), rotated_at=int(time.time()), started=monotonic(),
                                recoverable=not shared, repeats=0))
    return access, refresh


def repeat(session, token, previous, peer):
    """Return the same pair only while its renewal is live. A failed check means the usual reuse response."""
    connection = session.get(AgentConnection, token.connection_id)
    if not local(session, token, connection) or connection.revoked_at is not None:
        return None
    now = int(time.time())
    window = session.get(RenewalWindow, connection.id)
    latest = window is not None and window.previous_hash == token.token_hash
    age = now - window.rotated_at if latest else None
    attempt = window.repeats + 1 if latest else None
    pair = None
    if (latest and window.recoverable and window.rotation_id and 0 <= age < SECONDS
            and 0 <= monotonic() - window.started < SECONDS and 1 <= attempt <= MAX_REPEATS and token.expires_at > now
            and connection.expires_at and connection.expires_at > now and peer and peer != 'unknown'):
        access, refresh = values(previous, connection.id, peer, window.rotation_id)
        # A short-lived access can already have expired. Return zero time left and
        # leave it expired. The client can still use the corresponding live renewal.
        bearer = session.get(OAuthToken, tokens.digest(access))
        renewal = tokens.live_token(session, refresh, 'refresh')
        if (bearer and renewal and bearer.kind == 'access' and not bearer.revoked and bearer.token_hash == window.access_hash
                and all(row.connection_id == connection.id and row.client_id == token.client_id
                        and row.user_id == token.user_id and row.person_id == token.person_id and row.auth_version == token.auth_version
                        and row.resource == token.resource and row.scope == token.scope for row in (bearer, renewal))):
            window.repeats = attempt
            pair = tokens.TokenPair(access, refresh, max(0, bearer.expires_at - now), bearer.scope)
    session.add(RenewalAudit(connection_id=connection.id, at=now, seconds_after=age, attempt=attempt,
                             result='repeated' if pair else 'ended'))
    return pair
