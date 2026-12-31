"""Bound the state a visitor can leave before anyone has signed in.

Only registration and the start of authorization need space here. Decisions, code
exchange, token renewal and connected agents never compete for these places.
"""
import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, text
from sqlmodel import Session, select
from starlette.concurrency import run_in_threadpool

from plane_mcp.db import _engine, take_limit
from plane_mcp.models import AgentConnection, ConnectAssertion, ConnectConsent, OAuthClient, PendingAuthorization
from plane_mcp.models import RenewalAudit

MAX_CLIENTS = 512
MAX_REQUESTS = 1024
MAX_ADDRESSES = 2048  # per public endpoint, including the previous hour until its counters expire
CLIENT_BYTES = 24 * 1024 - 128  # leave room for timestamps and kind
REQUEST_BYTES = 16 * 1024 - 128  # digest, expiry and used flag
UNUSED_CLIENT_TTL = timedelta(days=30)
MIN_CLIENT_AGE = timedelta(hours=1)
BATCH = 128
logger = logging.getLogger(__name__)


class Full(Exception):
    """Refuse a new start without disturbing anything in progress."""


def visitor(session, endpoint, address, hourly):
    # A proxy normally gives a literal IP. Never use an arbitrary string as a database key.
    if len(address.encode()) > 64:
        address = 'unknown'
    allowed = take_limit(session, endpoint, address, hourly, max_keys=MAX_ADDRESSES)
    if allowed is None:
        raise Full
    return allowed


def discard_expired(session, now):
    # Keep transactions short even on a database upgraded with many abandoned requests.
    expired = select(PendingAuthorization.id).where(PendingAuthorization.expires_at <= now).limit(BATCH)
    return session.exec(delete(PendingAuthorization).where(PendingAuthorization.id.in_(expired))
                        .execution_options(synchronize_session=False)).rowcount


def discard_unused(session, *, age=UNUSED_CLIENT_TTL, limit=BATCH):
    # The first DELETE takes SQLite's writer lock even if it matches nothing. The count,
    # any replacement and the insert below must share it, including across workers.
    cutoff = datetime.now(timezone.utc) - age
    # A person may have started just before the registration aged out. Keep it through
    # their entire consent window, then a connection protects it indefinitely.
    pending = select(func.coalesce(func.json_extract(PendingAuthorization.request_data, '$.client_id'), '')).where(
        PendingAuthorization.expires_at > int(time.time()), PendingAuthorization.used.is_(False),
        func.json_valid(PendingAuthorization.request_data))
    expired = select(OAuthClient.client_id).where(
        OAuthClient.created_at < cutoff, OAuthClient.client_id.not_in(select(AgentConnection.client_id)),
        OAuthClient.client_id.not_in(pending)
    ).order_by(OAuthClient.created_at, OAuthClient.client_id).limit(limit)
    return session.exec(delete(OAuthClient).where(OAuthClient.client_id.in_(expired))
                        .execution_options(synchronize_session=False)).rowcount


def make_room(session, *, incoming=0, budget=BATCH):
    # An upgrade can start over capacity. The sweeper drains only the excess.
    count = session.exec(select(func.count()).select_from(OAuthClient).where(
        OAuthClient.client_id.not_in(select(AgentConnection.client_id)))).one()
    needed = count + incoming - MAX_CLIENTS
    if needed <= 0:
        return 0
    removed = discard_unused(session, age=MIN_CLIENT_AGE, limit=min(needed, budget))
    if incoming and removed < needed:
        raise Full
    return removed


def admit_client(session, client_id):
    discard_unused(session)
    current = session.get(OAuthClient, client_id)
    if current is None:
        make_room(session, incoming=1)
    return current


def admit_request(session, request):
    discard_expired(session, int(time.time()))
    if session.exec(select(func.count()).select_from(PendingAuthorization)).one() >= MAX_REQUESTS:
        raise Full
    session.add(request)


def sweep():
    with Session(_engine) as session:
        now = int(time.time())
        pending = discard_expired(session, now)
        clients = discard_unused(session, limit=BATCH)
        if clients < BATCH:
            clients += make_room(session, budget=BATCH - clients)
        session.exec(delete(ConnectConsent).where(ConnectConsent.expires_at <= now))
        session.exec(delete(ConnectAssertion).where(ConnectAssertion.expires_at <= now))
        session.exec(delete(RenewalAudit).where(RenewalAudit.at < now - 30 * 86400))
        session.exec(text("DELETE FROM ratebucket WHERE expires_at <= :now").bindparams(now=now))
        session.commit()
        return max(pending, clients) >= BATCH


async def run(stop):
    while not stop.is_set():
        try:
            more = await run_in_threadpool(sweep)
        except Exception as exc:
            logger.warning("OAuth cleanup will retry (%s)", type(exc).__name__)
            more = False
        try:
            await asyncio.wait_for(stop.wait(), 1 if more else 60)
        except TimeoutError:
            pass
