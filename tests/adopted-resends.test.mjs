import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDb } from '../test-support/pg.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { AdoptedResends } from '../src/adopted-resends.mjs';
import { GatewayError } from '../src/auth-oidc/accounts-gateway.mjs';
import { auditLog } from '../src/audit-log.mjs';

const issuer = 'https://id.oiksys.test/application/o/oiksys-app/';
const actor = { id: '00000000-0000-4000-8000-000000000001', can_manage_roles: true };

async function fixture(t, handler) {
  const db = await testDb(t), person = randomUUID(), subject = randomUUID();
  const map = new IdentityMap({ db });
  await map.adopt(issuer, subject, person, 'run-915', actor.id);
  const calls = [], door = { async send(order, payload) { calls.push({ order, payload }); return handler?.(order, payload) ?? { ok: true }; } };
  return { db, person, subject, calls, store: new AdoptedResends({ db, gateway: door, issuer }) };
}

test('an adopted account is resent once for the same durable request UUID', async t => {
  const { db, person, subject, calls, store } = await fixture(t);
  const request = randomUUID();
  await store.resend(actor, person, request, async () => true);
  assert.deepEqual(calls, [], 'the request only enqueues; the worker sends');
  assert.equal((await store.list())[0].state, 'pending');
  await store.resend(actor, person, request, async () => true);
  await store.drain(); await store.drain();
  assert.deepEqual(calls, [{ order: 'reenviar', payload: { subject, solicitud: request } }]);
  const [row] = await store.list();
  assert.equal(row.user_id, person);
  assert.equal(row.state, 'sent');
  assert.equal(row.request_id, request);
  const audits = await db.query('SELECT actor, user_id, request_id, action FROM adopted_resend_audit ORDER BY id');
  assert.ok(audits.length >= 1);
  assert.ok(!JSON.stringify(audits).includes('@'));
  const log = await auditLog(db, { limit: 200, before: null });
  const records = log.entries.filter(entry => entry.kind === 'adopted_resend');
  assert.deepEqual(records.map(entry => entry.action).sort(), ['adopted_resend_requested', 'adopted_resent']);
  assert.ok(records.every(entry => entry.actor.id === actor.id && entry.target.id === person));
  assert.ok(!JSON.stringify(records).includes('@'));
});

test('an answer that also says when the link expires is a sent mail, and one without ok is not', async t => {
  for (const [answer, state, sent] of [[{ ok: true, expires_at: 1766700000000 }, 'sent', 1], [{ expires_at: 1766700000000 }, 'rejected', 5]]) {
    const { person, calls, store } = await fixture(t, () => answer);
    let clock = 1000; store.now = () => clock;
    await store.resend(actor, person, randomUUID(), async () => true);
    for (let turn = 0; turn < 8; turn++) { clock += 3600000; await store.drain(); }
    assert.deepEqual([(await store.list())[0].state, calls.length], [state, sent], JSON.stringify(answer));
  }
});

test('ambiguous failure is retried with the same UUID and a later explicit resend gets a new one', async t => {
  let failed = false;
  const { person, subject, calls, store } = await fixture(t, () => {
    if (!failed) { failed = true; throw new GatewayError(503, 'iam_unavailable'); }
    return { ok: true };
  });
  let clock = 1000; store.now = () => clock;
  const first = randomUUID(), second = randomUUID();
  await store.resend(actor, person, first, async () => true);
  await store.drain();
  assert.equal((await store.list())[0].state, 'pending');
  await store.resend(actor, person, first, async () => true);
  await assert.rejects(store.resend(actor, person, second, async () => true), error => error.code === 'resend_in_progress');
  await store.drain();
  assert.equal(calls.length, 1, 'the retry waits for its backoff');
  clock += 30000; await store.drain();
  await store.resend(actor, person, second, async () => true);
  await store.drain();
  await store.resend(actor, person.toUpperCase(), first.toUpperCase(), async () => true);
  await store.drain();
  assert.equal((await store.list())[0].request_id, second);
  assert.deepEqual(calls.map(call => call.payload), [
    { subject, solicitud: first }, { subject, solicitud: first }, { subject, solicitud: second },
  ]);
});

test('only authorized actors and unchanged unentered adoptions can be requested', async t => {
  const { db, person, subject, calls, store } = await fixture(t);
  await assert.rejects(store.resend({ ...actor, can_manage_roles: false }, person, randomUUID(), async () => true), error => error.status === 403);
  await assert.rejects(store.resend(actor, person, randomUUID(), async () => false), error => error.status === 403);
  await assert.rejects(store.resend(actor, randomUUID(), randomUUID(), async () => true), error => error.code === 'not_eligible');
  await db.run('UPDATE oiksys_identities SET last_seen=1 WHERE issuer=$1 AND subject=$2', [issuer, subject]);
  assert.deepEqual(await store.list(), []);
  await assert.rejects(store.resend(actor, person, randomUUID(), async () => true), error => error.code === 'not_eligible');
  assert.deepEqual(calls, []);
});

test('a queued request is rejected if the adopted identity changes before its retry', async t => {
  const { db, person, calls, store } = await fixture(t, () => { throw new GatewayError(503, 'iam_unavailable'); });
  let clock = 1000; store.now = () => clock;
  const request = randomUUID();
  await store.resend(actor, person, request, async () => true);
  await store.drain();
  await db.run('UPDATE oiksys_adoptions SET undone_at=1 WHERE user_id=$1', [person]);
  clock += 30000; await store.drain();
  assert.equal(calls.length, 1);
  assert.equal((await db.query('SELECT state FROM adopted_resend_requests WHERE id=$1', [request]))[0].state, 'rejected');
  const audit = await db.query('SELECT action FROM adopted_resend_audit WHERE request_id=$1 ORDER BY id', [request]);
  assert.deepEqual(audit.map(row => row.action), ['adopted_resend_requested', 'adopted_resend_retry_scheduled', 'adopted_resend_rejected']);
});

// The call to the identity service runs outside any transaction, so a claim must survive a failure before its result is
// recorded.
test('an unexpected failure after the claim is recovered by the lease with the same UUID', async t => {
  let crashed = false;
  const { db, person, subject, calls, store } = await fixture(t, () => {
    if (!crashed) { crashed = true; throw new Error('worker died mid-call'); }
    return { ok: true };
  });
  let clock = 1000; store.now = () => clock;
  const request = randomUUID();
  await store.resend(actor, person, request, async () => true);
  await assert.rejects(store.drain(), /worker died/);
  assert.equal((await store.list())[0].state, 'pending', 'the claimed row still reads as pending');
  clock += 30000; await store.drain();
  assert.equal(calls.length, 1, 'a live lease is not taken again');
  clock += 30000; await store.drain();
  assert.deepEqual(calls.map(call => call.payload), [{ subject, solicitud: request }, { subject, solicitud: request }]);
  assert.equal((await store.list())[0].state, 'sent');
  const audit = await db.query('SELECT action FROM adopted_resend_audit WHERE request_id=$1 ORDER BY id', [request]);
  assert.deepEqual(audit.map(row => row.action), ['adopted_resend_requested', 'adopted_resent']);
});

test('a worker that loses its lease mid-call does not record a second result', async t => {
  let release;
  const { db, person, calls, store } = await fixture(t, () => calls.length === 1
    ? new Promise(resolve => { release = resolve; }) : { ok: true });
  let clock = 1000; store.now = () => clock;
  const request = randomUUID();
  await store.resend(actor, person, request, async () => true);
  const stale = store.process(request, { due: true });
  while (!release) await new Promise(resolve => setImmediate(resolve));
  // Another worker (a restarted BFF) takes the expired lease and finishes first.
  const other = new AdoptedResends({ db, gateway: store.gateway, issuer, now: () => clock });
  clock += 60000; await other.drain();
  assert.equal((await store.list())[0].state, 'sent');
  release({ ok: true }); await stale;
  assert.equal(calls.length, 2);
  const audit = await db.query('SELECT action FROM adopted_resend_audit WHERE request_id=$1 ORDER BY id', [request]);
  assert.deepEqual(audit.map(row => row.action), ['adopted_resend_requested', 'adopted_resent'], 'exactly one sent entry');
});
