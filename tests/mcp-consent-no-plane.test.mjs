import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { testDb } from '../test-support/pg.mjs';
import { SessionStore } from '../src/session-store.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { ConsentBindings, createBindingResolver } from '../src/mcp-consent-binding.mjs';
import { consentHandoffAssertion } from '../src/mcp-consent-handoff.mjs';

const ISSUER = 'https://identity.synthetic/', SUBJECT = 'synthetic', NOW = 1_900_000_000_000;
const LINK = '33333333-3333-4333-8333-333333333333';
const REQUEST = 'a'.repeat(43), actor = '11111111-1111-4111-8111-111111111111';

async function fixture(t) {
  const db = await testDb(t), map = new IdentityMap({ db, now: () => NOW });
  const { id } = await map.createUser(ISSUER, SUBJECT, actor);
  const sessions = new SessionStore({ db, key: randomBytes(32), now: () => NOW });
  const session = await sessions.create({ synthetic: true });
  const planeUser = randomUUID();
  const plane = { issuer: 'https://plane.synthetic/', workspace: 'synthetic',
    list: async () => [{ subject: SUBJECT, plane_user_id: planeUser, link_id: LINK, eligible: true }] };
  const resolver = createBindingResolver({ db, oidcIssuer: ISSUER, workspace: 'synthetic', plane });
  const args = { db, personId: id, sessionId: session.id, pending: { request: REQUEST, expires: NOW + 900_000 },
    resolver, now: () => NOW, signer: ({ userId, agentsGeneration }) => ['signed-for', userId, agentsGeneration].join(' '), anchor: async () => true };
  const [{ agents_generation }] = await db.query('SELECT agents_generation FROM oiksys_users WHERE id=$1', [id]);
  return { db, map, id, planeUser, resolver, args, expected: ['signed-for', id, agents_generation].join(' ') };
}

test('unlinked person receives an assertion but cannot obtain a Plane proof', async t => {
  const { db, resolver, args, expected } = await fixture(t);
  assert.equal(await consentHandoffAssertion(args), expected);
  const [tombstone] = await db.query('SELECT state, final_kind, user_id FROM mcp_consent_bindings');
  assert.equal(tombstone.state, 'terminal');
  assert.equal(tombstone.final_kind, 'no_binding');
  assert.equal(tombstone.user_id, null);
  const store = new ConsentBindings({ db, current: resolver.current, now: () => NOW });
  await assert.rejects(store.proof(REQUEST, randomUUID(), () => 'synthetic-proof'), { code: 'unavailable' });
});

test('linked person requires a durable binding before the assertion', async t => {
  const { db, map, id, planeUser, args, expected } = await fixture(t);
  await map.linkPlane(id, planeUser, actor);
  assert.equal(await consentHandoffAssertion(args), expected);
  const [binding] = await db.query('SELECT state, plane_user_id FROM mcp_consent_bindings');
  assert.equal(binding.state, 'pending');
  assert.equal(binding.plane_user_id, planeUser);
});

test('resolver failure, unknown or inactive person and stale session never count as unlinked', async t => {
  const { db, map, id, planeUser, args } = await fixture(t);
  await assert.rejects(consentHandoffAssertion({ ...args, personId: randomUUID() }), { code: 'consent_binding_unavailable' });
  await assert.rejects(consentHandoffAssertion({ ...args, sessionId: 'missing' }), { code: 'consent_binding_unavailable' });
  await assert.rejects(consentHandoffAssertion({ ...args, pending: { ...args.pending, expires: NOW } }), { code: 'consent_binding_unavailable' });
  await assert.rejects(consentHandoffAssertion({ ...args, anchor: async () => false }), { code: 'consent_binding_unavailable' });
  await map.linkPlane(id, planeUser, actor);
  await assert.rejects(consentHandoffAssertion({ ...args, resolver: { ...args.resolver, resolveInTransaction: async () => null } }), { code: 'consent_binding_unavailable' });
  assert.equal((await db.query('SELECT 1 FROM mcp_consent_bindings')).length, 0);
  await map.setStatus(id, 'disabled', actor);
  await assert.rejects(consentHandoffAssertion(args), { code: 'consent_binding_unavailable' });
});

test('link and assertion serialize in both orders', { skip: !process.env.OIKSYS_TEST_PG_URL && 'real PostgreSQL multiconnection required' }, async t => {
  const { db, map, id, planeUser, args, expected } = await fixture(t);
  let release, locked;
  const blocked = new Promise(r => { release = r; });
  const acquired = new Promise(r => { locked = r; });
  const linking = db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
    await tx.run('UPDATE oiksys_users SET plane_user_id=$1 WHERE id=$2', [planeUser, id]);
    locked(); await blocked;
  });
  await acquired;
  let finished = false;
  const handoff = consentHandoffAssertion(args).then(v => { finished = true; return v; });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(finished, false);
  release(); await linking;
  assert.equal(await handoff, expected);
  assert.equal((await db.query('SELECT state FROM mcp_consent_bindings'))[0].state, 'pending');

  const second = await map.createUser(ISSUER, 'second-synthetic', actor);
  const sessionStore = new SessionStore({ db, key: randomBytes(32), now: () => NOW });
  const secondSession = await sessionStore.create({ synthetic: true });
  let signed, releaseSign;
  const signing = new Promise(r => { signed = r; });
  const wait = new Promise(r => { releaseSign = r; });
  const first = consentHandoffAssertion({ ...args, personId: second.id, sessionId: secondSession.id,
    pending: { request: 'b'.repeat(43), expires: NOW + 900_000 }, signer: async () => { signed(); await wait; return 'signed'; } });
  await signing;
  let linked = false;
  const later = map.linkPlane(second.id, randomUUID(), actor).then(() => { linked = true; });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(linked, false);
  releaseSign(); assert.equal(await first, 'signed'); await later;
  assert.equal((await db.query('SELECT 1 FROM mcp_consent_bindings WHERE user_id=$1', [second.id])).length, 0);
});
