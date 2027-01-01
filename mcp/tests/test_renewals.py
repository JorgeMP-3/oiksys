"""Lost and late answers to the local programs, against the connector and an invented portal."""
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlmodel import Session, create_engine, select

from plane_mcp import migrations, oauth, oauth_storage, renewals, tokens
from plane_mcp.db import _engine
from plane_mcp.models import OAuthClient, OAuthToken, RenewalAudit, RenewalWindow, User
from test_agent_connections import LUIS, MARTA, SECOND, ask, connected, portal, renew, row, whoami  # noqa: F401

pytestmark = pytest.mark.oiksys_guard


@pytest.fixture(autouse=True)
def source(monkeypatch):
    # The in-process HTTP client normally presents the literal string "testclient".
    monkeypatch.setattr(oauth, '_client_ip', lambda req: '192.0.2.1')


@pytest.mark.parametrize('address,peer', [
    ('https://school.music.ts.net:8473', '172.18.0.1'),
    ('https://door.example', 'unknown'),
])
def test_no_recovery_with_a_missing_or_shared_source(client, portal, monkeypatch, address, peer):
    monkeypatch.setattr(oauth.get_settings(), 'public_base_url', address)
    monkeypatch.setattr(oauth, '_client_ip', lambda req: peer)
    connection, original = connected(verified=False)
    first = pair(renew(client, original))
    assert renew(client, original).status_code == 400
    assert whoami(client, first).status_code == 401
    assert row(connection).ended_by == 'program'


@pytest.mark.parametrize('device', ['100.64.0.1', 'fd7a:115c:a1e0::3'])
def test_serve_device_recovers_its_own_answer_only(client, portal, monkeypatch, device):
    monkeypatch.setattr(oauth.get_settings(), 'public_base_url', 'https://school.music.ts.net:8473')
    monkeypatch.setattr(oauth, '_client_ip', lambda req: '172.18.0.1')
    connection, original = connected(verified=False)

    def forwarded(address):
        return client.post('/oauth/token', headers={'X-Oiksys-Device': address}, data={
            'grant_type': 'refresh_token', 'client_id': 'agent',
            'refresh_token': original.refresh_token, 'resource': tokens.resource_url()})

    first = pair(forwarded(device))
    assert pair(forwarded(device)).refresh_token == first.refresh_token
    with Session(_engine) as db:
        assert tokens.verify_access(db, first.access_token) is not None
    assert forwarded('100.64.0.2').status_code == 400
    with Session(_engine) as db:
        assert tokens.verify_access(db, first.access_token) is None
    assert row(connection).ended_by == 'program'


@pytest.mark.parametrize('device', ['unknown', '100.64.0.1, 100.64.0.2', '100.64.999.1', '192.0.2.1', 'fd7a:115c:a1e0::1%5'])
def test_no_private_renewal_fallback_for_invalid_addresses(monkeypatch, device):
    from starlette.datastructures import Headers
    monkeypatch.setattr(oauth.get_settings(), 'public_base_url', 'https://school.music.ts.net:8473')
    request = SimpleNamespace(headers=Headers({'x-oiksys-device': device}))
    assert oauth._renewal_peer(request) == 'unknown'


def pair(response):
    assert response.status_code == 200
    assert response.headers['cache-control'] == 'no-store'
    body = response.json()
    return tokens.TokenPair(body['access_token'], body['refresh_token'], body['expires_in'], body['scope'])


def audit(connection):
    with Session(_engine) as db:
        return db.exec(select(RenewalAudit).where(RenewalAudit.connection_id == UUID(connection).hex)).all()


def test_two_processes_one_pair_in_either_order_until_one_renews(client, portal):
    connection, original = connected(verified=False)
    before = row(connection).expires_at
    ready = Barrier(2)

    def start(_):
        ready.wait(timeout=10)
        return pair(renew(client, original))

    with ThreadPoolExecutor(max_workers=2) as workers:
        first, late = workers.map(start, range(2))
    assert (first.access_token == late.access_token and first.refresh_token == late.refresh_token)
    assert first.refresh_token != original.refresh_token
    assert whoami(client, late).status_code == whoami(client, first).status_code == 200
    assert row(connection).expires_at >= before
    assert len(ask(client, 'all').json()['connections']) == 1
    with Session(_engine) as db:
        assert len(db.exec(select(OAuthToken).where(OAuthToken.kind == 'refresh', OAuthToken.revoked.is_(False))).all()) == 1
        assert len(db.exec(select(OAuthToken)).all()) == 4
    next_pair = pair(renew(client, late))
    assert whoami(client, first).status_code == 401
    assert whoami(client, next_pair).status_code == 200
    assert renew(client, original).status_code == 400  # never cross two rotations
    assert whoami(client, next_pair).status_code == 401
    assert row(connection).ended_by == 'program'
    assert sorted(event.result for event in audit(connection)) == ['ended', 'repeated']


@pytest.mark.parametrize('interval,holders,late_first', [
    (3600, 2, False), (3600, 2, True), (3600, 3, False), (31 * 86400, 2, True),
])
def test_a_recovered_pair_is_strictly_single_use_in_either_order(client, portal, monkeypatch, interval, holders, late_first):
    connection, original = connected(verified=False)
    now = int(time.time())
    for module in (renewals, tokens, oauth_storage):
        monkeypatch.setattr(module, 'time', SimpleNamespace(time=lambda: now))
    first = pair(renew(client, original))
    now += 5
    for _ in range(holders - 1):
        late = pair(renew(client, original))
        assert late.refresh_token == first.refresh_token
    now += interval
    oauth_storage.sweep()  # the rule survives the 30-day audit retention period
    winner, other = (late, first) if late_first else (first, late)
    current = pair(renew(client, winner))
    assert whoami(client, current).status_code == 200
    assert whoami(client, other).status_code == 401
    now += 5
    assert renew(client, other).status_code == 400
    assert whoami(client, current).status_code == 401
    assert row(connection).ended_by == 'program'
    assert [(e.seconds_after, e.attempt) for e in audit(connection) if e.result == 'ended'] == [(5, 1)]


def test_isolated_lost_answers_still_recover_after_a_clean_rotation(client, portal):
    connection, original = connected(verified=False)
    for _ in range(3):
        first = pair(renew(client, original))
        recovered = pair(renew(client, original))
        assert first.refresh_token == recovered.refresh_token
        original = pair(renew(client, recovered))
    assert whoami(client, original).status_code == 200
    assert [event.result for event in audit(connection)] == ['repeated'] * 3
    assert row(connection).revoked_at is None


def test_issuing_again_after_rollback_gives_a_fresh_pair(client, portal):
    connection, original = connected(verified=False)
    with Session(_engine) as db:
        token = db.get(OAuthToken, tokens.digest(original.refresh_token))
        before = renewals.rotate(db, token, original.refresh_token, '192.0.2.1')
        db.flush()
        db.rollback()
    after = pair(renew(client, original))
    assert before[0] != after.access_token and before[1] != after.refresh_token
    assert pair(renew(client, original)).refresh_token == after.refresh_token
    assert row(connection).revoked_at is None


@pytest.mark.parametrize('wall,elapsed', [(40, 70), (0, 3600), (-2, 1), (10, -1)])
def test_clock_changes_do_not_reopen_the_minute(client, portal, monkeypatch, wall, elapsed):
    connection, original = connected(verified=False)
    new = pair(renew(client, original))
    with Session(_engine) as db:
        window = db.get(RenewalWindow, UUID(connection).hex)
    monkeypatch.setattr(renewals, 'time', SimpleNamespace(time=lambda: window.rotated_at + wall))
    monkeypatch.setattr(renewals, 'monotonic', lambda: window.started + elapsed)
    assert renew(client, original).status_code == 400
    assert whoami(client, new).status_code == 401
    assert row(connection).ended_by == 'program'


def test_a_window_from_a_previous_test_build_cannot_recover():
    engine = create_engine('sqlite://')
    with engine.begin() as db:
        db.exec_driver_sql('CREATE TABLE renewalwindow(connection_id TEXT PRIMARY KEY, repeats INTEGER)')
        db.exec_driver_sql("INSERT INTO renewalwindow VALUES ('sample', 0)")
    for _ in range(2):
        migrations.connection_door_columns(engine)
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT recoverable, rotation_id, started FROM renewalwindow").one() == (0, '', 0)
    engine.dispose()


def test_only_two_repeats_and_the_first_expiry_never_moves(client, portal):
    connection, original = connected(verified=False)
    first = pair(renew(client, original))
    until = row(connection).expires_at
    for _ in range(2):
        recovered = pair(renew(client, original))
        assert recovered.refresh_token == first.refresh_token and recovered.access_token == first.access_token
        assert row(connection).expires_at == until
    assert renew(client, original).status_code == 400
    assert whoami(client, first).status_code == 401
    events = audit(connection)
    assert sorted((e.attempt, e.result) for e in events) == [(1, 'repeated'), (2, 'repeated'), (3, 'ended')]
    assert all(set(e.model_dump()) == {'id', 'connection_id', 'at', 'result', 'attempt', 'seconds_after'} for e in events)
    with Session(_engine) as db:
        db.exec(select(RenewalAudit)).first().at -= 31 * 86400
        db.commit()
    oauth_storage.sweep()
    assert len(audit(connection)) == 2


def test_a_short_access_may_expire_before_a_lost_answer_is_requested_again(client, portal):
    connection, original = connected(verified=False)
    first = pair(renew(client, original))
    with Session(_engine) as db:
        db.get(OAuthToken, tokens.digest(first.access_token)).expires_at = int(time.time()) - 1
        db.commit()
    recovered = pair(renew(client, original))
    assert recovered.expires_in == 0 and recovered.refresh_token == first.refresh_token
    assert whoami(client, recovered).status_code == 401
    assert whoami(client, pair(renew(client, recovered))).status_code == 200
    assert row(connection).revoked_at is None


def test_exact_minute_no_sliding_renewal_and_no_extra_access_time(client, portal, monkeypatch):
    connection, original = connected(verified=False)
    first = pair(renew(client, original))
    with Session(_engine) as db:
        at = db.get(RenewalWindow, UUID(connection).hex).rotated_at
        expires = db.get(OAuthToken, tokens.digest(first.access_token)).expires_at
    monkeypatch.setattr(renewals, 'time', SimpleNamespace(time=lambda: at + 59))
    recovered = pair(renew(client, original))
    assert recovered.expires_in == expires - at - 59
    monkeypatch.setattr(renewals, 'time', SimpleNamespace(time=lambda: at + 60))
    assert renew(client, original).status_code == 400
    assert whoami(client, recovered).status_code == 401
    assert sorted(event.seconds_after for event in audit(connection)) == [59, 60]


@pytest.mark.parametrize('cut', ['person', 'administrator', 'generation', 'version', 'expired', 'other address'])
def test_nothing_reopens_after_a_cut_even_in_the_minute(client, portal, cut, monkeypatch):
    connection, original = connected(verified=False)
    first = pair(renew(client, original))
    if cut in ('person', 'administrator'):
        assert ask(client, connection + '/end', body={'person_id': MARTA, 'by': cut}).status_code == 200
    elif cut == 'generation':
        portal.people[MARTA] = SECOND
    elif cut == 'other address':
        monkeypatch.setattr(oauth, '_client_ip', lambda req: '192.0.2.10')
    else:
        with Session(_engine) as db:
            if cut == 'version':
                db.get(User, 'person:' + MARTA).auth_version += 1
            else:
                db.get(OAuthToken, tokens.digest(original.refresh_token)).expires_at = 0
            db.commit()
    assert renew(client, original).status_code == 400
    assert whoami(client, first).status_code == 401
    assert renew(client, first).status_code == 400
    assert row(connection).ended_by == {'generation': 'access', 'administrator': 'administrator', 'person': 'person'}.get(cut, 'program')


def test_only_the_original_program_connection_and_person_and_only_with_the_portal(client, portal):
    connection, original = connected(verified=False)
    other, second = connected(LUIS, verified=False)
    first = pair(renew(client, original))
    with Session(_engine) as db:
        db.add(OAuthClient(client_id='another', kind='dcr', client_name='Claude Code', redirect_uris='[]'))
        db.commit()
    assert client.post('/oauth/token', data={'grant_type': 'refresh_token', 'client_id': 'another',
        'refresh_token': original.refresh_token}).status_code == 400
    portal.down = True
    assert renew(client, original).status_code == 503
    portal.down = False
    assert audit(connection) == []
    assert pair(renew(client, original)).refresh_token == first.refresh_token
    assert pair(renew(client, second)).refresh_token != first.refresh_token
    assert row(other).revoked_at is None and audit(other) == []


@pytest.mark.parametrize('options', [{}, {'goes_to': 'program.example', 'verified': False}])
def test_other_programs_still_reject_all_reuse(client, portal, options):
    connection, original = connected(**options)
    first = pair(renew(client, original))
    assert renew(client, original).status_code == 400
    assert whoami(client, first).status_code == 401
    assert row(connection).ended_by == 'program'
