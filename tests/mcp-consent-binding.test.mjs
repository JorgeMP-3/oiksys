import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { Readable } from 'node:stream';
import { testDb } from '../test-support/pg.mjs';
import { ConsentBindings, createBindingResolver } from '../src/mcp-consent-binding.mjs';
import { parseFlat, verifyConsentReceipt } from '../src/mcp-consent-receipt.mjs';
import { createConsentBindingService } from '../src/mcp-consent-service.mjs';
import { parseServices } from '../src/permissions.mjs';
import { createIdentitySigner } from '../src/identity/jwt.mjs';

const PERSON = '11111111-1111-4111-8111-111111111111';
const PLANE = '22222222-2222-4222-8222-222222222222';
const LINK = '33333333-3333-4333-8333-333333333333';
const GEN = '44444444-4444-4444-8444-444444444444';
const CONN = '55555555-5555-4555-8555-555555555555';
const RECEIPT = '66666666-6666-4666-8666-666666666666';
const COMPLETE = '77777777-7777-4777-8777-777777777777';
const OTHER_CONN = '88888888-8888-4888-8888-888888888888';
const REQUEST = 'a'.repeat(43), NOW = 1_900_000_000_000;
const REVOCATION = '99999999-9999-4999-8999-999999999999';
const ACK_HASH = createHash('sha256').update('{"schema":"oiksys-plane-mcp-credential.v1","status":"revoked"}').digest('hex');
const BINDING = { user_id: PERSON, identity_issuer: 'https://identity.synthetic/', identity_subject: 'synthetic',
  identity_generation: GEN, plane_user_id: PLANE, plane_link_generation: GEN, link_issuer: 'https://plane.synthetic/',
  link_subject: 'synthetic', plane_link_id: LINK, workspace_slug: 'synthetic' };
const accepted = { request: REQUEST, connection_id: CONN, receipt_id: RECEIPT, accepted_at: NOW / 1000,
  consent_version: 'v1', consent_hash: 'a'.repeat(64) };

async function fixture(t) {
  const db = await testDb(t);
  const state = { current: true, now: NOW, unavailable: false };
  const store = new ConsentBindings({ db, now: () => state.now, current: async () => {
    if (state.unavailable) throw new Error('unavailable');
    return state.current;
  } });
  await store.handoff(REQUEST, BINDING, NOW + 900_000);
  return { db, store, state };
}

const code = value => error => error.code === value;

test('repeated handoff keeps its original deadline and rejects a changed binding', async t => {
  const { store } = await fixture(t);
  assert.equal(await store.handoff(REQUEST, BINDING, NOW + 999_000), NOW + 900_000);
  await assert.rejects(store.handoff(REQUEST, { ...BINDING, user_id: CONN }, NOW + 999_000), code('receipt_conflict'));
});

test('acceptance, exact replay, conflict, completion and terminal revoke', async t => {
  const { store, state } = await fixture(t);
  assert.deepEqual(await store.accept(accepted), { status: 'accepted' });
  assert.deepEqual(await store.accept(accepted), { status: 'accepted' });
  await assert.rejects(store.accept({ ...accepted, consent_hash: 'b'.repeat(64) }), code('receipt_conflict'));
  assert.deepEqual(await store.status(REQUEST, CONN, RECEIPT), { status: 'accepted' });
  assert.deepEqual(await store.proof(REQUEST, CONN, () => 'synthetic-proof'), { proof: 'synthetic-proof' });
  const completion = { request: REQUEST, connection_id: CONN, receipt_id: COMPLETE,
    accepted_at: NOW / 1000, completed_at: NOW / 1000 + 1 };
  state.now = NOW + 901_000;
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), code('unavailable'));
  assert.deepEqual(await store.complete(completion), { status: 'completed' });
  assert.deepEqual(await store.complete(completion), { status: 'completed' });
  assert.deepEqual(await store.proof(REQUEST, CONN, () => 'proof'), { proof: 'proof' });
  assert.deepEqual(await store.revoke(REQUEST, CONN), { status: 'terminal' });
  assert.deepEqual(await store.revoke(REQUEST, CONN), { status: 'terminal' });
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), code('unavailable'));
});

test('first acceptance delivered after the deadline is terminal', async t => {
  const { db, store, state } = await fixture(t);
  state.now = NOW + 901_000;
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
  assert.equal((await db.query('SELECT state FROM mcp_consent_bindings'))[0].state, 'terminal');
  state.now = NOW + 1000;
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
});

test('a terminal handoff without a connection has no imaginary Plane revocation', async t => {
  const { db, store, state } = await fixture(t);
  state.now = NOW + 901_000;
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
  let [row] = await db.query('SELECT state, connection_id, plane_revoke_pending FROM mcp_consent_bindings');
  assert.equal(row.state, 'terminal');
  assert.equal(row.connection_id, null);
  assert.equal(row.plane_revoke_pending, false);
  // A subsequent authenticated cancellation binds the allocated connection and
  // schedules its Plane tombstone; a retry must not duplicate it.
  await store.revoke(REQUEST, CONN);
  await store.revoke(REQUEST, CONN);
  [row] = await db.query('SELECT connection_id, plane_revoke_pending FROM mcp_consent_bindings');
  assert.equal(row.connection_id, CONN);
  assert.equal(row.plane_revoke_pending, true);
});

test('generation invalidation is terminal, service failure is not', async t => {
  const { db, store, state } = await fixture(t);
  await store.accept(accepted);
  state.unavailable = true;
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'));
  assert.equal((await db.query('SELECT state FROM mcp_consent_bindings'))[0].state, 'accepted');
  state.unavailable = false; state.current = false;
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), code('unavailable'));
  assert.equal((await db.query('SELECT state FROM mcp_consent_bindings'))[0].state, 'terminal');
  state.current = true;
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
});

test('cancel before delivery wins, and receipt IDs cannot be reused across events', async t => {
  const { store } = await fixture(t);
  await store.revoke(REQUEST, CONN);
  await assert.rejects(store.accept(accepted), code('receipt_conflict'));
  const other = 'b'.repeat(43);
  await store.handoff(other, BINDING, NOW + 900_000);
  await store.accept({ ...accepted, request: other, connection_id: OTHER_CONN });
  await assert.rejects(store.complete({ request: other, connection_id: OTHER_CONN, receipt_id: RECEIPT,
    accepted_at: NOW / 1000, completed_at: NOW / 1000 + 1 }), code('receipt_conflict'));
});

test('JWT receipt rejects duplicate keys, wrong scope and expiration', () => {
  assert.throws(() => parseFlat('{"request":"a","request":"b"}'));
  assert.throws(() => parseFlat('{"request":{},"x":1}'));
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'synthetic' };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = claims => {
    const data = encode({ alg: 'RS256', typ: 'oiksys.mcp-consent-receipt.v1+jwt', kid: 'synthetic' }) + '.' + encode(claims);
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  };
  const claims = { iss: 'https://mcp.oiksys.example', aud: 'oiksys-bff-mcp-consent', decision: 'accepted',
    ...accepted, iat: NOW / 1000, exp: NOW / 1000 + 60 };
  assert.equal(verifyConsentReceipt(token(claims), [jwk], NOW).receipt_id, RECEIPT);
  for (const invalid of [{ ...claims, aud: 'other' }, { ...claims, exp: claims.iat }, { ...claims, consent_version: 1 }, { ...claims, extra: 'bad' }])
    assert.throws(() => verifyConsentReceipt(token(invalid), [jwk], NOW));
});

test('scope belongs exclusively to MCP and closed routes return 404', async () => {
  const token = 'synthetic-secret-value-32-characters';
  const hash = createHash('sha256').update(token).digest('hex');
  assert.throws(() => parseServices(JSON.stringify({ other: { token_sha256: hash, apps: [], scopes: ['mcp-connect-consent'] } })));
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: hash, apps: [], scopes: ['mcp-connect-consent'] } }));
  const service = createConsentBindingService({ enabled: false, services });
  const req = Readable.from([]); Object.assign(req, { url: '/internal/mcp-connect/v1/revoke', method: 'POST', headers: {} });
  const res = { writeHead(status) { this.status = status; return this; }, end() {} };
  assert.equal(await service(req, res), true); assert.equal(res.status, 404);
});

test('resolver checks the current explicit identity, Plane link and both generations', async t => {
  const db = await testDb(t);
  await db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1,$2,'active',0)", [PERSON, PLANE]);
  await db.run('INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,0)',
    ['https://identity.synthetic/', 'synthetic', PERSON]);
  const plane = { issuer: 'https://plane.synthetic/', workspace: 'synthetic', list: async () =>
    [{ subject: 'synthetic', plane_user_id: PLANE, link_id: LINK, eligible: true }] };
  const resolver = createBindingResolver({ db, oidcIssuer: 'https://identity.synthetic/', workspace: 'synthetic', plane });
  const binding = await resolver.resolve(PERSON);
  assert.equal(binding.plane_link_id, LINK);
  assert.equal(await db.tx(tx => resolver.current(tx, binding)), true);
  await db.run('UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1', [PERSON]);
  await db.run('UPDATE oiksys_users SET plane_user_id=$2 WHERE id=$1', [PERSON, PLANE]);
  assert.equal(await db.tx(tx => resolver.current(tx, binding)), false);
  plane.list = async () => [{ subject: 'synthetic', plane_user_id: PLANE, eligible: true }];
  await assert.rejects(resolver.resolve(PERSON)); // old Plane response is unavailable, not an unlink
});

test('internal service authenticates dedicated scope and validates signed receipt', async t => {
  const { store } = await fixture(t);
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = { ...publicKey.export({ format: 'jwk' }), kid: 'synthetic' };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { iss: 'https://mcp.oiksys.example', aud: 'oiksys-bff-mcp-consent', decision: 'accepted',
    ...accepted, iat: NOW / 1000, exp: NOW / 1000 + 60 };
  const signed = value => {
    const unsigned = encode({ alg: 'RS256', typ: 'oiksys.mcp-consent-receipt.v1+jwt', kid: 'synthetic' }) + '.' + encode(value);
    return unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url');
  };
  const receipt = signed(claims);
  let clock = NOW;
  const token = 'synthetic-secret-value-32-characters';
  const hash = createHash('sha256').update(token).digest('hex');
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: hash, apps: [], scopes: ['mcp-connect-consent'] } }));
  const service = createConsentBindingService({ enabled: true, store, services, isProxy: async () => true,
    receiptKeys: [key], signer: () => 'synthetic-proof', now: () => clock });
  const invoke = async (raw, auth = 'Bearer ' + token, handler = service, path = 'consent-receipts') => {
    const req = Readable.from([Buffer.from(raw)]);
    Object.assign(req, { url: '/internal/mcp-connect/v1/' + path, method: 'POST',
      headers: { authorization: auth, 'content-type': 'application/json' } });
    const res = { writeHead(status, headers) { this.status = status; this.headers = headers; return this; },
      end(body) { this.body = JSON.parse(body); } };
    await handler(req, res); return res;
  };
  const first = await invoke(JSON.stringify({ receipt }));
  assert.equal(first.status, 200); assert.deepEqual(first.body, { status: 'accepted' });
  assert.equal(first.headers['cache-control'], 'no-store');
  assert.equal((await invoke(JSON.stringify({ receipt }))).status, 200);
  clock += 1000;
  const refreshed = signed({ ...claims, iat: claims.iat + 1, exp: claims.exp + 1 });
  assert.equal((await invoke(JSON.stringify({ receipt: refreshed }))).status, 200);
  assert.equal((await invoke('{"receipt":"one","receipt":"two"}')).status, 400);
  assert.equal((await invoke(JSON.stringify({ receipt }), 'Bearer wrong')).status, 401);
  const unscoped = parseServices(JSON.stringify({ mcp: { token_sha256: hash, apps: ['plane'] } }));
  const withoutScope = createConsentBindingService({ enabled: true, store, services: unscoped, isProxy: async () => true,
    receiptKeys: [key], signer: () => 'proof', now: () => NOW });
  assert.equal((await invoke(JSON.stringify({ receipt }), 'Bearer ' + token, withoutScope)).status, 403);
  const publicPeer = createConsentBindingService({ enabled: true, store, services, isProxy: async () => false,
    receiptKeys: [key], signer: () => 'proof', now: () => NOW });
  assert.equal((await invoke(JSON.stringify({ receipt }), 'Bearer ' + token, publicPeer)).status, 404);
  const ack = { connection_id: CONN, revocation_id: REVOCATION, plane_ack_at: NOW / 1000, ack_summary: ACK_HASH };
  assert.equal((await invoke(JSON.stringify(ack), 'Bearer ' + token, withoutScope, 'revocation-ack')).status, 403);
  assert.equal((await invoke(JSON.stringify(ack), 'Bearer ' + token, service, 'revocation-ack')).status, 409);
  assert.equal((await invoke(JSON.stringify({ request: REQUEST, connection_id: CONN }), 'Bearer ' + token, service, 'revoke')).status, 200);
  const ackResult = await invoke(JSON.stringify(ack), 'Bearer ' + token, service, 'revocation-ack');
  assert.equal(ackResult.status, 200); assert.deepEqual(ackResult.body, { status: 'acknowledged' });
  assert.equal((await invoke(JSON.stringify(ack), 'Bearer ' + token, service, 'revocation-ack')).status, 200);
  assert.equal((await invoke(JSON.stringify({ ...ack, plane_ack_at: ack.plane_ack_at - 1 }), 'Bearer ' + token, service, 'revocation-ack')).status, 409);
});

test('concurrent receipt and revocation finish terminal, never with a usable proof', async t => {
  const { db, store } = await fixture(t);
  await Promise.allSettled([store.accept(accepted), store.revoke(REQUEST, CONN)]);
  assert.equal((await db.query('SELECT state FROM mcp_consent_bindings'))[0].state, 'terminal');
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), code('unavailable'));
});

test('closed configuration does not load key files or service dependencies', async () => {
  const { loadMcpConsentBindingConfig } = await import('../src/config.mjs');
  assert.equal(await loadMcpConsentBindingConfig({ OIKSYS_MCP_CONSENT_BINDING: '0',
    OIKSYS_MCP_CONSENT_JWKS_FILE: '/synthetic/absent' }), null);
  await assert.rejects(loadMcpConsentBindingConfig({ OIKSYS_MCP_CONSENT_BINDING: '1' }));
});

test('terminal tombstones retain IDs but scrub personal binding only after acknowledged revocation', async t => {
  const { db, store, state } = await fixture(t);
  await store.accept(accepted);
  await store.revoke(REQUEST, CONN);
  state.now += 31 * 86_400_000;
  await store.scrubTerminals();
  assert.equal((await db.query('SELECT user_id FROM mcp_consent_bindings'))[0].user_id, PERSON);
  const ack = { connection_id: CONN, revocation_id: REVOCATION, plane_ack_at: Math.floor(state.now / 1000), ack_summary: ACK_HASH };
  assert.deepEqual(await store.acknowledgePlaneRevocation(ack), { status: 'acknowledged' });
  await store.scrubTerminals();
  assert.equal((await db.query('SELECT user_id FROM mcp_consent_bindings'))[0].user_id, PERSON);
  state.now += 30 * 86_400_000;
  await store.scrubTerminals();
  const [row] = await db.query('SELECT user_id, identity_subject, connection_id, receipt_id FROM mcp_consent_bindings');
  assert.equal(row.user_id, null); assert.equal(row.identity_subject, null);
  assert.equal(row.connection_id, CONN); assert.equal(row.receipt_id, RECEIPT);
  await assert.rejects(store.handoff(REQUEST, BINDING, state.now + 900_000), code('receipt_conflict'));
});


test('Plane acknowledgement requires pending revocation and deduplicates immutable fields', async t => {
  const { db, store, state } = await fixture(t);
  const ack = { connection_id: CONN, revocation_id: REVOCATION, plane_ack_at: NOW / 1000, ack_summary: ACK_HASH };
  await assert.rejects(store.acknowledgePlaneRevocation(ack), code('receipt_conflict'));
  assert.equal((await db.query('SELECT revocation_id FROM mcp_consent_bindings'))[0].revocation_id, null);
  await store.accept(accepted);
  await assert.rejects(store.acknowledgePlaneRevocation(ack), code('receipt_conflict'));
  await store.revoke(REQUEST, CONN);
  assert.deepEqual(await store.acknowledgePlaneRevocation(ack), { status: 'acknowledged' });
  state.now += 1000;
  assert.deepEqual(await store.acknowledgePlaneRevocation(ack), { status: 'acknowledged' });
  await assert.rejects(store.acknowledgePlaneRevocation({ ...ack, plane_ack_at: ack.plane_ack_at - 1 }), code('receipt_conflict'));
  await assert.rejects(store.acknowledgePlaneRevocation({ ...ack, revocation_id: OTHER_CONN }), code('receipt_conflict'));
  await assert.rejects(store.acknowledgePlaneRevocation({ ...ack, ack_summary: '0'.repeat(64) }), code('receipt_conflict'));
  const [row] = await db.query('SELECT state, plane_revoke_pending, plane_ack_received_at FROM mcp_consent_bindings');
  assert.equal(row.state, 'terminal'); assert.equal(row.plane_revoke_pending, false);
  assert.equal(Number(row.plane_ack_received_at), NOW);
  await assert.rejects(store.proof(REQUEST, CONN, () => 'proof'), code('unavailable'));
  const second = 'b'.repeat(43);
  await store.handoff(second, BINDING, state.now + 900_000);
  await store.revoke(second, OTHER_CONN);
  await assert.rejects(store.acknowledgePlaneRevocation({ ...ack, connection_id: OTHER_CONN }), code('receipt_conflict'));
  const [other] = await db.query('SELECT plane_revoke_pending, revocation_id FROM mcp_consent_bindings WHERE connection_id=$1', [OTHER_CONN]);
  assert.equal(other.plane_revoke_pending, true); assert.equal(other.revocation_id, null);
});

test('Plane proof is separately scoped, short lived and server-bound', async t => {
  const { store } = await fixture(t);
  await store.accept(accepted);
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const signer = createIdentitySigner({ privateKey, kid: 'synthetic' });
  const { proof } = await store.proof(REQUEST, CONN, signer.planeCredential);
  const [header, payload, signature] = proof.split('.');
  assert.equal(verify('RSA-SHA256', Buffer.from(header + '.' + payload), publicKey, Buffer.from(signature, 'base64url')), true);
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(claims.aud, 'oiksys-plane-mcp-credential');
  assert.equal(claims.sub, PERSON); assert.equal(claims.connection_id, CONN);
  assert.equal(claims.workspace_slug, 'synthetic'); assert.equal(claims.link_id, LINK);
  assert.equal(claims.exp - claims.iat, 60);
});
