"""Plan → diff → confirm, for the structural changes of an agent.

A structural tool called without ``confirm_token`` changes nothing: it returns a preview and a token. The agent shows it
to the person and, if they approve, calls again with the same data and the token. The token:

- is only valid for that connection, that tool and that data;
- expires after ten minutes;
- carries a fingerprint of the state that was going to change: if anything changed between the preview and the
  confirmation, it is not valid and another preview is needed;
- is used only once (``consume``). Without that, a client retrying after a timeout applied the change twice, and an edit
  token was valid again as soon as the person undid the change in the application. It carries a nonce so that two equal
  previews do not give the same token.

It does not prove that the person has seen it (that is up to the client, which shows every call); it does guarantee that
what is applied is what was previewed.
"""

import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from plane_mcp.config import get_settings
from plane_mcp.models import UsedConfirmToken

TTL_SECONDS = 600


def _key() -> bytes:
    return hmac.new(get_settings().jwt_secret.encode(), b"agent-confirm", hashlib.sha256).digest()


def _canonical(*parts: Any) -> bytes:
    return json.dumps(parts, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str).encode()


def state_of(value: Any) -> str:
    """Fingerprint of what is going to change, as it is now."""
    return hashlib.sha256(_canonical(value)).hexdigest()[:24]


def _sign(connection_id: str, tool: str, args: dict, state: str, expires: int, nonce: str) -> str:
    return hmac.new(_key(), _canonical(connection_id, tool, args, state, expires, nonce),
                    hashlib.sha256).hexdigest()[:32]


def make(connection_id: str, tool: str, args: dict, state: str = "", *, now: float | None = None) -> str:
    expires = int((now or time.time()) + TTL_SECONDS)
    nonce = secrets.token_hex(8)
    return f"{expires}.{nonce}.{_sign(connection_id, tool, args, state, expires, nonce)}"


def valid(token: str, connection_id: str, tool: str, args: dict, state: str = "", *, now: float | None = None) -> bool:
    try:
        expires_text, nonce, signature = token.split(".")
        expires = int(expires_text)
    except (AttributeError, ValueError):
        return False
    if expires < (now or time.time()):
        return False
    return hmac.compare_digest(signature, _sign(connection_id, tool, args, state, expires, nonce))


def consume(session: Session, token: str, *, now: float | None = None) -> bool:
    """Spend the token: ``False`` if it was already used. It is called before applying the change, so of two
    confirmations at the same time only one goes through (unique key)."""
    moment = int(now or time.time())
    session.exec(delete(UsedConfirmToken).where(UsedConfirmToken.expires < moment))
    session.add(UsedConfirmToken(id=hashlib.sha256(token.encode()).hexdigest(), expires=int(token.split(".")[0])))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        return False
    return True
