import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { testDb } from '../test-support/pg.mjs';
import { ConsentBindings } from '../src/mcp-consent-binding.mjs';

const REQUEST = 'a'.repeat(43), OTHER = 'b'.repeat(43), NOW = 1_900_000_000_000;
const PERSON = '11111111-1111-4111-8111-111111111111';
const PLANE = '22222222-2222-4222-8222-222222222222';
const LINK = '33333333-3333-4333-8333-333333333333';
const GEN = '44444444-4444-4444-8444-444444444444';
const CONN = '55555555-5555-4555-8555-555555555555';
const RECEIPT = '66666666-6666-4666-8666-666666666666';
const hash = request => createHash('sha256').update(request).digest('hex');
const BINDING = { user_id: PERSON, identity_issuer: 'https://identity.synthetic/', identity_subject: 'synthetic',
  identity_generation: GEN, plane_user_id: PLANE, plane_link_generation: GEN, link_issuer: 'https://plane.synthetic/',
  link_subject: 'synthetic', plane_link_id: LINK, workspace_slug: 'synthetic' };
const receipt = { request: REQUEST, connection_id: CONN, receipt_id: RECEIPT, accepted_at: NOW / 1000,
  consent_version: '1', consent_hash: 'a'.repeat(64) };
async function fixture(t) {
  const db = await testDb(t), clock = { now: NOW };
  const store = new ConsentBindings({ db, now: () => clock.now, current: async () => true });
  return { db, store, clock };
}

test('unlinked tombstone gives definitive no_binding without identity and survives old revoke', async t => {
  const { db, store } = await fixture(t);
  await store.unlinkedHandoff(REQUEST);
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'no_binding' });
  await assert.rejects(store.revoke(REQUEST, CONN), { code: 'request_finalized' });
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'no_binding' });
  const [row] = await db.query('SELECT * FROM mcp_consent_bindings');
  assert.equal(row.user_id, null); assert.equal(row.connection_id, null); assert.equal(row.plane_revoke_pending, false);
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), { code: 'unavailable' });
  await assert.rejects(store.handoff(REQUEST, BINDING, NOW + 900_000), { code: 'receipt_conflict' });
});

test('cancel wins before old revoke; classification survives scrub and lost replies', async t => {
  const { db, store, clock } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'revoked' });
  await assert.rejects(store.revoke(REQUEST, CONN), { code: 'request_finalized' });
  clock.now += 31 * 86_400_000;
  await store.scrubTerminals();
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'revoked' });
  const [row] = await db.query('SELECT user_id, connection_id, final_kind, plane_revoke_pending FROM mcp_consent_bindings');
  assert.deepEqual(row, { user_id: null, connection_id: null, final_kind: 'revoked', plane_revoke_pending: false });
  await assert.rejects(store.accept(receipt), { code: 'receipt_conflict' });
});

test('prior disable terminal without connection is revoked; old revoke winning first stays Plane pending', async t => {
  const { db, store } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  await db.query("UPDATE mcp_consent_bindings SET state='terminal', terminal_at=$1 WHERE request_hash=$2", [NOW, hash(REQUEST)]);
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'revoked' });
  await store.handoff(OTHER, BINDING, NOW + 900_000);
  await store.revoke(OTHER, CONN);
  await assert.rejects(store.cancelRequest(OTHER), { code: 'binding_present' });
  const [row] = await db.query('SELECT connection_id, plane_revoke_pending FROM mcp_consent_bindings WHERE request_hash=$1', [hash(OTHER)]);
  assert.equal(row.connection_id, CONN); assert.equal(row.plane_revoke_pending, true);
});

test('accepted or staged receipt cannot take the no-connection shortcut; unknown is unavailable', async t => {
  const { db, store } = await fixture(t);
  await assert.rejects(store.cancelRequest(REQUEST), { code: 'unavailable' });
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  await store.accept(receipt);
  await assert.rejects(store.cancelRequest(REQUEST), { code: 'binding_present' });
  await store.handoff(OTHER, BINDING, NOW + 900_000);
  await db.query("INSERT INTO mcp_consent_receipts (receipt_id, request_hash, kind) VALUES ($1,$2,'accepted')", [LINK, hash(OTHER)]);
  await assert.rejects(store.cancelRequest(OTHER), { code: 'binding_present' });
});

test('expiry classifies only pending, unassigned handoffs and keeps acceptance closed', async t => {
  const { db, store, clock } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 1000);
  await store.handoff(OTHER, BINDING, NOW + 1000);
  await db.query("INSERT INTO mcp_consent_receipts (receipt_id, request_hash, kind) VALUES ($1,$2,'accepted')", [LINK, hash(OTHER)]);
  clock.now += 1000;
  assert.equal(await store.expireUnassigned(), 1);
  assert.deepEqual(await store.cancelRequest(REQUEST), { status: 'revoked' });
  await assert.rejects(store.revoke(REQUEST, CONN), { code: 'request_finalized' });
  await assert.rejects(store.cancelRequest(OTHER), { code: 'binding_present' });
});

test('cancel versus legacy revoke serializes across PostgreSQL connections', { skip: !process.env.OIKSYS_TEST_PG_URL && 'real PostgreSQL multiconnection required' }, async t => {
  const { db, store } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  const [cancel, revoke] = await Promise.allSettled([store.cancelRequest(REQUEST), store.revoke(REQUEST, CONN)]);
  const [row] = await db.query('SELECT connection_id, plane_revoke_pending, final_kind FROM mcp_consent_bindings');
  if (cancel.status === 'fulfilled') {
    assert.deepEqual(cancel.value, { status: 'revoked' });
    assert.equal(revoke.status, 'rejected'); assert.equal(revoke.reason.code, 'request_finalized');
    assert.equal(row.connection_id, null); assert.equal(row.final_kind, 'revoked');
  } else {
    assert.equal(cancel.reason.code, 'binding_present'); assert.equal(revoke.status, 'fulfilled');
    assert.equal(row.connection_id, CONN); assert.equal(row.plane_revoke_pending, true);
  }
});

test('request cancellation requires the dedicated service and returns exact terminal and conflict envelopes', async t => {
  const { Readable } = await import('node:stream');
  const { createConsentBindingService } = await import('../src/mcp-consent-service.mjs');
  const { parseServices } = await import('../src/permissions.mjs');
  const { store } = await fixture(t);
  const token = 'synthetic-service-only-credential';
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: createHash('sha256').update(token).digest('hex'), apps: [], scopes: ['mcp-connect-consent'] } }));
  const handler = createConsentBindingService({ enabled: true, store, services, isProxy: async () => true,
    receiptKeys: [], signer: () => 'proof', now: () => NOW });
  const invoke = async (name, data, auth = 'Bearer ' + token) => {
    const req = Readable.from([Buffer.from(JSON.stringify(data))]);
    Object.assign(req, { url: '/internal/mcp-connect/v1/' + name, method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' } });
    const res = { writeHead(status) { this.status = status; return this; }, end(body) { this.body = JSON.parse(body); } };
    await handler(req, res); return res;
  };
  assert.equal((await invoke('request-cancel', { request: REQUEST }, 'Bearer incorrect')).status, 401);
  assert.equal((await invoke('request-cancel', { request: REQUEST, extra: true })).status, 400);
  assert.equal((await invoke('request-cancel', { request: REQUEST })).status, 503);
  await store.unlinkedHandoff(REQUEST);
  assert.deepEqual((await invoke('request-cancel', { request: REQUEST })).body, { status: 'no_binding' });
  const old = await invoke('revoke', { request: REQUEST, connection_id: CONN });
  assert.equal(old.status, 409); assert.deepEqual(old.body, { error: 'request_finalized' });
  await store.handoff(OTHER, BINDING, NOW + 900_000);
  await store.revoke(OTHER, CONN);
  const assigned = await invoke('request-cancel', { request: OTHER });
  assert.equal(assigned.status, 409); assert.deepEqual(assigned.body, { error: 'binding_present' });
});

test('receipt versus request cancellation serializes across PostgreSQL connections', { skip: !process.env.OIKSYS_TEST_PG_URL && 'real PostgreSQL multiconnection required' }, async t => {
  const { db, store } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  const [cancel, acceptance] = await Promise.allSettled([store.cancelRequest(REQUEST), store.accept(receipt)]);
  const [row] = await db.query('SELECT state, connection_id, final_kind FROM mcp_consent_bindings');
  if (cancel.status === 'fulfilled') {
    assert.deepEqual(cancel.value, { status: 'revoked' });
    assert.equal(acceptance.status, 'rejected'); assert.equal(acceptance.reason.code, 'receipt_conflict');
    assert.equal(row.state, 'terminal'); assert.equal(row.connection_id, null);
  } else {
    assert.equal(cancel.reason.code, 'binding_present'); assert.equal(acceptance.status, 'fulfilled');
    assert.equal(row.state, 'accepted'); assert.equal(row.connection_id, CONN); assert.equal(row.final_kind, null);
  }
});

test('a corrupt no-binding marker never produces a definitive result or a new assertion', async t => {
  const { db, store } = await fixture(t);
  await store.unlinkedHandoff(REQUEST);
  await db.query('UPDATE mcp_consent_bindings SET identity_subject=$1 WHERE request_hash=$2', ['unexpected', hash(REQUEST)]);
  await assert.rejects(store.cancelRequest(REQUEST), { code: 'unavailable' });
  await assert.rejects(store.unlinkedHandoff(REQUEST), { code: 'unavailable' });
  await assert.rejects(store.revoke(REQUEST, CONN), { code: 'unavailable' });
});

test('expiry does not rewrite a corrupt pending final classification', async t => {
  const { db, store, clock } = await fixture(t);
  await store.handoff(REQUEST, BINDING, NOW + 1000);
  await db.query("UPDATE mcp_consent_bindings SET final_kind='no_binding' WHERE request_hash=$1", [hash(REQUEST)]);
  clock.now += 1000;
  assert.equal(await store.expireUnassigned(), 0);
  await assert.rejects(store.cancelRequest(REQUEST), { code: 'unavailable' });
});


test('staged receipts cannot starve an eligible handoff beyond the batch limit', async t => {
  const { db, store, clock } = await fixture(t);
  const requests = Array.from({ length: 101 }, (_, i) => createHash('sha256').update('synthetic-request-' + i).digest('base64url'))
    .sort((a, b) => hash(a).localeCompare(hash(b)));
  for (const request of requests) await store.handoff(request, BINDING, NOW + 1000);
  for (const request of requests.slice(0, 100)) {
    const conn = randomUUID(), receiptId = randomUUID();
    await db.tx(async tx => {
      await tx.run("UPDATE mcp_consent_bindings SET connection_id=$2,receipt_id=$3,accepted_at=$4,consent_version='1',consent_hash=$5 WHERE request_hash=$1",
        [hash(request), conn, receiptId, NOW / 1000, 'a'.repeat(64)]);
      await tx.run("INSERT INTO mcp_consent_receipts (receipt_id,request_hash,kind) VALUES ($1,$2,'accepted')", [receiptId, hash(request)]);
    });
  }
  clock.now = NOW + 1000;
  assert.equal(await store.expireUnassigned(), 1);
  assert.equal(await store.expireUnassigned(), 0);
  const [target] = await db.query('SELECT state, connection_id, final_kind FROM mcp_consent_bindings WHERE request_hash=$1', [hash(requests.at(-1))]);
  assert.deepEqual(target, { state: 'terminal', connection_id: null, final_kind: 'revoked' });
  const [{ count }] = await db.query("SELECT count(*)::int AS count FROM mcp_consent_bindings WHERE state='pending' AND connection_id IS NOT NULL");
  assert.equal(count, 100);
});
