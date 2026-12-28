"""One resumable cut 2 rollback drain pass; emit aggregate counts only."""
import argparse
import asyncio
from contextlib import closing
import logging
import os
from pathlib import Path
import sqlite3
import sys
import time

import httpx
from sqlalchemy import event, func
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError
from sqlmodel import Session, select

# Census must work even when the current switch combination cannot initialize the application.
# In particular, importing db would validate all settings and could create the database directory.
if not (__name__ == '__main__' and '--census' in sys.argv[1:]):
    from plane_mcp import consent_outbox, consent_worker, plane_credentials
    from plane_mcp.config import get_settings
    from plane_mcp.db import _engine
    from plane_mcp.models import ConsentDelivery, ConsentOutbox, PendingAuthorization, PendingConsentCancellation

PENDING_EXIT = 75
HANDOFF_TTL = 900
HANDOFF_SKEW = 30
SCHEMA_EXIT = 2

# Deliberately independent of model imports: --census must not initialize the application.
CENSUS_SCHEMA = {
    'consentdelivery': frozenset(('request_hash', 'request_encrypted', 'user_id', 'connection_id', 'accepted_at',
        'deadline', 'consent_version', 'consent_hash', 'areas', 'state', 'completed_at',
        'oauth_result_encrypted', 'revocations_done_at')),
    'consentoutbox': frozenset(('receipt_id', 'request_hash', 'kind', 'related_id', 'acknowledged',
        'plane_ack_at', 'ack_summary')),
    'pendingauthorization': frozenset(('id', 'request_data', 'expires_at', 'used')),
    'pendingconsentcancellation': frozenset(('request_hash', 'request_encrypted', 'user_id', 'deadline',
        'state', 'final_result')),
    'consentcredential': frozenset(('connection_id', 'expires_at', 'renewal_id', 'expected_token_id', 'base_token_id')),
    'connectconsent': frozenset(('request_id', 'user_id', 'agents_generation', 'csrf_hash', 'expires_at')),
    'agentconnection': frozenset(('id', 'user_id', 'person_id', 'plane_generation', 'client_id', 'client_name',
        'created_at', 'last_used_at', 'revoked_at', 'levels', 'allow_delete', 'elicitation_declared',
        'plane_token_encrypted', 'plane_token_id', 'agents_generation', 'ended_by', 'expires_at', 'verified', 'goes_to')),
}

# Each rule is a fixed SQL expression evaluated at the same instant in the same read snapshot.
CENSUS_RULES = (
    ('pending_authorization', 'pendingauthorization p',
     "p.used = 0 AND (p.expires_at > :now OR EXISTS (SELECT 1 FROM consentdelivery d "
     "WHERE d.request_hash = p.id AND d.state != 'terminal'))"),
    ('connect_consent', 'connectconsent c', 'c.expires_at > :now'),
    ('delivery', 'consentdelivery d',
     "d.state IN ('accepted','completed') OR (d.state = 'terminal' AND d.revocations_done_at IS NULL)"),
    ('outbox', 'consentoutbox o', 'o.acknowledged = 0'),
    ('pending_cancellation', 'pendingconsentcancellation p', "p.state IN ('pending','cancelling')"),
    ('credential', 'consentcredential c LEFT JOIN agentconnection a ON a.id = c.connection_id',
     'a.id IS NULL OR a.revoked_at IS NULL'),
)


class CensusSchemaError(Exception):
    pass


def census(deadline):
    """Count all durable consent records in one read-only SQLite snapshot."""
    url = make_url(os.environ.get('PLANE_MCP_DATABASE_URL', 'sqlite:////state/mcp.sqlite3'))
    if url.get_backend_name() != 'sqlite' or not url.database or url.query:
        raise ValueError('SQLite database required')
    path = Path(url.database)
    if not path.is_absolute() or path.is_symlink() or not path.is_file():
        raise ValueError('existing regular database required')
    uri = path.resolve(strict=True).as_uri() + '?mode=ro'
    def remaining():
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError
        return left

    with closing(sqlite3.connect(uri, uri=True, timeout=remaining())) as db:
        db.set_progress_handler(lambda: int(time.monotonic() >= deadline), 100)
        # Even on SQLite versions with different read-only WAL behavior, never permit a checkpoint.
        db.set_authorizer(lambda action, arg1, _arg2, _database, _trigger:
                          sqlite3.SQLITE_DENY if action == sqlite3.SQLITE_PRAGMA and
                          (arg1 or '').lower() == 'wal_checkpoint' else sqlite3.SQLITE_OK)
        def execute(sql, parameters=()):
            milliseconds = int(remaining() * 1000)
            if milliseconds < 1:
                raise TimeoutError
            db.execute(f'PRAGMA busy_timeout={milliseconds}')
            result = db.execute(sql, parameters)
            remaining()
            return result
        execute('BEGIN')
        execute('SELECT name FROM sqlite_master LIMIT 1').fetchone()  # Establish the read snapshot first.
        now = int(time.time())
        for table, columns in CENSUS_SCHEMA.items():
            kind = execute('SELECT type FROM sqlite_master WHERE name = ?', (table,)).fetchone()
            if kind != ('table',):
                raise CensusSchemaError
            actual = frozenset(row[1] for row in execute(f'PRAGMA table_info("{table}")').fetchall())
            if actual != columns:
                raise CensusSchemaError
        result = {}
        for label, source, predicate in CENSUS_RULES:
            statement = f'SELECT count(*), coalesce(sum(CASE WHEN {predicate} THEN 1 ELSE 0 END), 0) FROM {source}'
            total, live = execute(statement, {'now': now}).fetchone()
            result[label] = (live, total - live)
        remaining()
        return result


def terminate_deliveries():
    """Use the same transaction and product termination path as a normal disconnect."""
    with Session(_engine) as db:
        requests = db.exec(select(ConsentDelivery.request_hash).where(
            ConsentDelivery.state.in_(('accepted', 'completed')))).all()
        for request_hash in requests:
            consent_outbox.terminate(db, request_hash)
        db.commit()
    return len(requests)


async def retry(settings):
    async def revoke(connection_id):
        try:
            await plane_credentials.revoke(settings.connect_workspace, connection_id=connection_id)
            return True  # The client validates Plane's exact response.
        except plane_credentials.CredentialUnavailable:
            return False
    try:
        key = consent_worker._signing_key(settings.connect_receipt_signing_key_file)
    except (OSError, ValueError, TypeError):
        key = None  # Missing keys do not prevent terminal revocation attempts.
    headers = {'Authorization': 'Bearer ' + settings.oiksys_bff_token}
    async with httpx.AsyncClient(base_url=settings.oiksys_bff_url, headers=headers,
                                 trust_env=False, follow_redirects=False, timeout=10) as http:
        await consent_outbox.retry_pending(lambda: Session(_engine), http, key,
            settings.connect_receipt_kid, int(time.time()), revoke)


def counts(now):
    """One read transaction gives the unregister gate and handoff counts."""
    with Session(_engine) as db:
        db.connection().exec_driver_sql('BEGIN')
        def count(model, *conditions):
            return db.exec(select(func.count()).select_from(model).where(*conditions)).one()
        return {
            'handoffs': count(PendingAuthorization, PendingAuthorization.used.is_(False), PendingAuthorization.expires_at > now),
            'request_cancel': count(PendingConsentCancellation, PendingConsentCancellation.state.in_(('pending', 'cancelling'))),
            'accepted': count(ConsentDelivery, ConsentDelivery.state == 'accepted'),
            'completed': count(ConsentDelivery, ConsentDelivery.state == 'completed'),
            **{kind: count(ConsentOutbox, ConsentOutbox.kind == kind, ConsentOutbox.acknowledged.is_(False))
               for kind in ('revoke_bff', 'revoke_plane', 'plane_ack_bff')},
        }


def quiesce_handoffs():
    """Wait for the latest live handoff, then re-read; emit counts, never deadlines or IDs."""
    def snapshot():
        now = time.time()
        with Session(_engine) as db:
            count, latest = db.exec(select(func.count(), func.max(PendingAuthorization.expires_at)).where(
                PendingAuthorization.used.is_(False), PendingAuthorization.expires_at > now)).one()
        return now, count, latest

    now, count, latest = snapshot()
    if count:
        wait = latest - now + HANDOFF_SKEW
        if wait > HANDOFF_TTL + HANDOFF_SKEW:
            return count, 1
        time.sleep(max(0, wait))
    _, count, _ = snapshot()  # Reconcile again after the expiry/skew interval.
    return count, 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=(
        'Terminate accepted and completed consent connections and retry the durable outbox once. '
        'Exit 0 authorizes unregistering only after BFF connects are off and the order has completed '
        'its handoff wait and reconciliation before this command runs.'), epilog=(
        'Census reports live and historical delivery, outbox, credential, pending authorization/cancellation '
        'and connect consent records; only live counts block. A pending authorization is live if unused and '
        'either unexpired or linked to a nonterminal delivery; terminal deliveries remain live until revocations finish. '
        'A credential is live while its connection is not revoked, regardless of expiry or renewal state; '
        'a missing connection is always live. Agent connections, OAuth clients/codes/tokens and user/policy records are shared with '
        'the legacy flow and need not be empty; cut 2 issuance records its delivery and credential atomically. '
        'Connect assertions are replay guards, not obligations. WhatsApp bindings and delegation replay are '
        'separate flows. '
        'Census uses read-only SQLite without immutable mode or checkpointing; run it as the MCP app UID. '
        'SQLite may create its normal WAL/SHM sidecars, while the main database bytes remain unchanged.'))
    parser.add_argument('--timeout', type=int, default=300, help='whole-command time budget in seconds (1–300)')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--quiesce', action='store_true', help='wait for live handoffs and recheck, without mutation (maximum 930 seconds)')
    mode.add_argument('--census', action='store_true', help='count all consent records in read-only SQLite; works with switches off')
    args = parser.parse_args(argv)
    if not 1 <= args.timeout <= 300:
        parser.error('timeout must be 1–300 seconds')
    if args.census:
        try:
            deadline = time.monotonic() + args.timeout
            result = census(deadline)
            if time.monotonic() >= deadline:
                raise TimeoutError
            for label, (live, historical) in result.items():
                print(f'{label} live={live}')
                print(f'{label} historical={historical}')
            return PENDING_EXIT if any(live for live, _ in result.values()) else 0
        except CensusSchemaError:
            print('schema_error=1')
            return SCHEMA_EXIT
        except Exception:
            print('census_error=1')
            return 1
    deadline = time.monotonic() + (HANDOFF_TTL + HANDOFF_SKEW if args.quiesce else args.timeout)

    def remaining():
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError
        return left

    def bound_sqlite(_conn, cursor, _statement, _parameters, _context, _executemany):
        # SQLite can block in synchronous code; bound every lock acquisition by the remaining budget.
        milliseconds = int(remaining() * 1000)
        if milliseconds < 1:
            raise TimeoutError
        cursor.execute(f'PRAGMA busy_timeout={milliseconds}')

    # Dependency loggers may include request details; this command prints only counts.
    previous_logging = logging.root.manager.disable
    logging.disable(logging.CRITICAL)
    event.listen(_engine, 'before_cursor_execute', bound_sqlite)
    try:
        remaining()
        settings = get_settings()
        if (settings.principal_mode != 'person' or not settings.connect_enabled or not settings.connect_outbox_enabled
                or not settings.consent_areas_v2_enabled or not settings.plane_credential_client_enabled):
            raise ValueError('rollback prerequisites unavailable')
        remaining()
        if args.quiesce:
            count, timed_out = quiesce_handoffs()
            remaining()
            print(f'handoffs={count} timed_out={timed_out}')
            return PENDING_EXIT if count or timed_out else 0
        terminated = terminate_deliveries()
        # Plane revocation can enqueue its BFF acknowledgement during the first pass.
        # A second pass can acknowledge that new event without waiting for the next invocation.
        for _ in range(2):
            asyncio.run(asyncio.wait_for(retry(settings), timeout=remaining()))
        remaining()
        result = counts(int(time.time()))
        remaining()  # A synchronous call or the final assessment can consume the budget.
        print(' '.join(f'{key}={value}' for key, value in result.items())
              + f' terminated={terminated} timed_out=0')
        holding = ('accepted', 'completed', 'revoke_bff', 'revoke_plane', 'plane_ack_bff')
        return PENDING_EXIT if any(result[key] for key in holding) else 0
    except TimeoutError:
        print('timed_out=1')
        return PENDING_EXIT
    except OperationalError as exc:
        if time.monotonic() >= deadline or 'locked' in str(exc.orig).lower() or 'busy' in str(exc.orig).lower():
            print('timed_out=1')
            return PENDING_EXIT
        print('drain_error=1')
        return 1
    except Exception:
        print('drain_error=1')
        return 1
    finally:
        event.remove(_engine, 'before_cursor_execute', bound_sqlite)
        logging.disable(previous_logging)


if __name__ == '__main__':
    raise SystemExit(main())
