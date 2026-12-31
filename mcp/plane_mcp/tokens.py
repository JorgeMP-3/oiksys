"""Issuing and verifying OAuth codes and tokens.

The values are opaque and random; codes and tokens are looked up by their SHA-256. The new flow keeps the OAuth result
encrypted for a while, to recover a lost answer while the request is still valid. A token is valid while it has not
expired or been revoked, its connection is active and the account has not recovered its password since it was issued
(``auth_version``).
"""

import hashlib
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, update
from sqlmodel import Session, select

from plane_mcp.config import get_settings
from plane_mcp.models import AgentConnection, OAuthCode, OAuthToken
from plane_mcp.models import User

ACCESS_PREFIX = "plane_at_"
REFRESH_PREFIX = "plane_rt_"
CODE_PREFIX = "plane_ac_"
CODE_TTL_SECONDS = 300
SCOPE = "plane"
# `last_used_at` is updated at most every five minutes: a write in SQLite for each call of an agent is not needed.
LAST_USED_GRANULARITY = timedelta(minutes=5)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def new_secret(prefix: str) -> str:
    return prefix + secrets.token_urlsafe(32)


def issuer() -> str:
    return get_settings().public_base_url.rstrip("/")


def resource_url() -> str:
    return issuer() + "/mcp"


@dataclass(frozen=True)
class TokenPair:
    access_token: str
    refresh_token: str
    expires_in: int
    scope: str


@dataclass(frozen=True)
class VerifiedAccess:
    user_id: str
    connection_id: str
    client_id: str
    resource: str
    scope: str
    auth_version: int
    expires_at: int
    person_id: str | None = None


def issue_code(session: Session, *, user: User, connection: AgentConnection, redirect_uri: str,
               code_challenge: str, resource: str, scope: str) -> str:
    code = new_secret(CODE_PREFIX)
    session.add(OAuthCode(
        code_hash=digest(code), user_id=user.id, connection_id=connection.id,
        client_id=connection.client_id, redirect_uri=redirect_uri, code_challenge=code_challenge,
        resource=resource, scope=scope, auth_version=user.auth_version,
        expires_at=int(time.time()) + CODE_TTL_SECONDS,
    ))
    return code


def issue_tokens(session: Session, *, user_id: str, connection_id: str, client_id: str,
                 resource: str, scope: str, auth_version: int, rotation: tuple[str, str] | None = None) -> TokenPair:
    settings = get_settings()
    connection = session.get(AgentConnection, connection_id)
    if connection is None or connection.user_id != user_id:
        raise ValueError('Invalid connection')
    now = int(time.time())
    # Cleaning in passing: what expired more than a day ago is no longer useful, not even for auditing.
    session.exec(delete(OAuthToken).where(OAuthToken.expires_at < now - 86400))
    session.exec(delete(OAuthCode).where(OAuthCode.expires_at < now - 86400))
    access, refresh = rotation or (new_secret(ACCESS_PREFIX), new_secret(REFRESH_PREFIX))
    common = dict(user_id=user_id, person_id=connection.person_id, connection_id=connection_id, client_id=client_id,
                  resource=resource, scope=scope, auth_version=auth_version)
    session.add(OAuthToken(token_hash=digest(access), kind="access",
                           expires_at=now + settings.oauth_access_token_ttl_seconds, **common))
    renewable_until = now + settings.oauth_refresh_token_ttl_days * 86400
    session.add(OAuthToken(token_hash=digest(refresh), kind="refresh", expires_at=renewable_until, **common))
    # Without another renewal the connection ends then, also after its tokens have been cleaned.
    connection.expires_at = renewable_until
    session.add(connection)
    return TokenPair(access, refresh, settings.oauth_access_token_ttl_seconds, scope)


def live_token(session: Session, value: str, kind: str) -> OAuthToken | None:
    """The token if it is still valid: not expired or revoked, with its connection active and issued for the current
    version of the account."""
    token = session.get(OAuthToken, digest(value))
    if token is None or token.kind != kind or token.revoked or token.expires_at <= int(time.time()):
        return None
    connection = session.get(AgentConnection, token.connection_id)
    if connection is None or connection.revoked_at is not None:
        return None
    if token.user_id != connection.user_id or (token.person_id is not None and token.person_id != connection.person_id):
        return None
    user = session.get(User, token.user_id)
    if user is None or user.auth_version != token.auth_version:
        return None
    return token


def verify_access(session: Session, value: str) -> VerifiedAccess | None:
    if not value.startswith(ACCESS_PREFIX):
        return None
    token = live_token(session, value, "access")
    if token is None:
        return None
    connection = session.get(AgentConnection, token.connection_id)
    now = datetime.now(timezone.utc)
    last = connection.last_used_at
    if last is not None and last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)
    if last is None or now - last >= LAST_USED_GRANULARITY:
        connection.last_used_at = now
        session.add(connection)
        session.commit()
    return VerifiedAccess(token.user_id, token.connection_id, token.client_id, token.resource,
                          token.scope, token.auth_version, token.expires_at, token.person_id)


def revoke_connection_tokens(session: Session, connection_id: str, by: str = 'access') -> None:
    """End a connection for good. ``by``: who did it, for the portal (oiksys.agent-connections.v1); the first one
    stays."""
    session.exec(update(OAuthToken).where(OAuthToken.connection_id == connection_id)
                 .values(revoked=True))
    # A code not exchanged yet dies too: with the connection over, its exchange is refused.
    session.exec(update(AgentConnection).where(AgentConnection.id == connection_id, AgentConnection.revoked_at.is_(None))
                 .values(revoked_at=datetime.now(timezone.utc), ended_by=by))
    # New consent connections require durable BFF and Plane revocation events.
    # The table has no rows for the historical provider, preserving its path.
    from plane_mcp.models import ConsentDelivery
    from plane_mcp.consent_outbox import terminate
    record = session.exec(select(ConsentDelivery).where(ConsentDelivery.connection_id == connection_id)).first()
    if record is not None:
        terminate(session, record.request_hash)


def disconnect_all_agents(session: Session, user_id: str) -> None:
    """Cut off all the user's agents: when they change or recover the password, which is exactly what people do when
    they suspect an access. They will have to authorize again. It does not commit: it goes in the same transaction as
    the change."""
    from plane_mcp.models import ConsentDelivery
    from plane_mcp.consent_outbox import terminate
    pending = session.exec(select(ConsentDelivery).join(AgentConnection,
        ConsentDelivery.connection_id == AgentConnection.id).where(AgentConnection.user_id == user_id)).all()
    for record in pending:
        terminate(session, record.request_hash)
    session.exec(update(OAuthToken).where(OAuthToken.user_id == user_id).values(revoked=True))
    session.exec(update(AgentConnection)
                 .where(AgentConnection.user_id == user_id, AgentConnection.revoked_at.is_(None))
                 .values(revoked_at=datetime.now(timezone.utc), ended_by='access'))


def find_or_create_connection(session: Session, user: User, client_id: str,
                              client_name: str) -> AgentConnection:
    """Authorizing the same client again reuses its connection (CIMD has a stable client_id); a revoked connection is
    not revived: another one is created."""
    connection = session.exec(
        select(AgentConnection).where(AgentConnection.user_id == user.id,
                                      AgentConnection.client_id == client_id,
                                      AgentConnection.revoked_at.is_(None))
    ).first()
    if connection is None:
        connection = AgentConnection(user_id=user.id, client_id=client_id, client_name=client_name)
    else:
        connection.client_name = client_name
    session.add(connection)
    session.flush()
    return connection
