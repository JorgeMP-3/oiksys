import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Invitations } from "../src/invitations.mjs";
import { RoleStore } from "../src/roles.mjs";
import { GatewayError } from "../src/auth-oidc/accounts-gateway.mjs";
import { testDb } from "../test-support/pg.mjs";

const owner = { id: "00000000-0000-4000-8000-000000000001", can_manage_roles: true, is_owner: true };
const issuer = "https://id.oiksys.test/application/o/oiksys-app/";
const subject = "00000000-0000-4000-8000-000000000002";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));

test("disabling while delivery is uncertain cancels by the original invitation and never retries delivery", async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  const calls = [];
  const store = new Invitations({ db, roles, issuer, gateway: { async send(order, data) {
    calls.push([order, data.solicitud]);
    if (order === "invitar") throw new GatewayError(503, "iam_unavailable");
    return { ok: true };
  } } });
  const { id, user_id } = await store.create(owner, { nombre: "Nube", correo: "cloud@example.test", role: "paid" }, async () => true);
  await db.tx(async tx => {
    await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [user_id]);
    await store.suspend(tx, user_id, owner.id);
  });
  await store.drain();
  assert.deepEqual(calls, [["invitar", id], ["anular", id]]);
  assert.equal((await store.list())[0].state, "cancelled");
  await assert.rejects(db.tx(tx => store.beforeActivation(tx, user_id, owner.id)), { code: "invalid_state" });
});

test("a failed suspension replaces a queued resend and survives a restart", async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 0, available = false;
  const calls = [];
  const store = () => new Invitations({ db, roles, issuer, now: () => clock, gateway: { async send(order, data) {
    calls.push([order, data.solicitud]);
    if (order === "invitar") return { subject };
    if (!available) throw new GatewayError(503, "iam_unavailable");
    return { ok: true };
  } } });
  const { id, user_id } = await store().create(owner, { nombre: "Nube", correo: "cloud@example.test", role: "paid" }, async () => true);
  await store().resend(owner, id, async () => true);
  assert.equal((await store().list())[0].state, "resend_pending");
  await db.tx(async tx => {
    await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [user_id]);
    await store().suspend(tx, user_id, owner.id);
  });
  await store().drain();
  available = true;
  clock += 30000;
  await store().drain();
  clock += 30000;
  await store().drain();
  assert.deepEqual(calls.slice(2), [["suspend", id], ["suspend", id]]);
  assert.deepEqual(await db.query("SELECT suspension_pending FROM invitations"), [{ suspension_pending: false }]);
});

test('a failure that lasts stops being retried and asks for attention', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, calls = 0;
  const store = new Invitations({ db, roles, issuer, now: () => clock,
    gateway: { async send() { calls++; throw new GatewayError(503, 'iam_unavailable'); } } });
  await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  for (let hour = 0; hour < 40; hour++) { clock += 3600000; await store.drain(); }
  assert.equal(calls, 5);
  const [row] = await store.list();
  assert.equal(row.state, 'rejected');
  assert.equal(row.reason, 'unavailable');
  assert.equal(row.enrollment_factor_optional_by_role, true);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM invitation_audit WHERE action='enrollment_factor_optional_by_role'"))[0].n, 1);
  await assert.rejects(store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true),
    { status: 409, code: 'email_taken' });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM oiksys_users'))[0].n, 1);
});

test('two overlapping drains make one call and respect the next time limit', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, calls = 0, start, release;
  const started = new Promise(resolve => { start = resolve; });
  const waiting = new Promise(resolve => { release = resolve; });
  const store = new Invitations({ db, roles, issuer, now: () => clock, gateway: { async send() {
    calls++;
    if (calls === 2) { start(); await waiting; }
    throw new GatewayError(503, 'iam_unavailable');
  } } });
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  clock += 30000;
  // Both instances have already read the same row before one updates the time limit.
  const sharedDb = { tx: fn => db.tx(fn), query: async sql => {
    assert.match(sql, /^SELECT id FROM invitations/);
    return [{ id }];
  } };
  store.db = sharedDb;
  const other = new Invitations({ db: sharedDb, roles, issuer, now: () => clock, gateway: store.gateway });
  const first = store.drain();
  await started;
  await store.drain();
  const second = other.drain();
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 2);
  clock += 59999; await store.drain();
  assert.equal(calls, 2);
  clock++; await store.drain();
  assert.equal(calls, 3);
});

test("an invitation keeps its role and retries with the same request after a failure", async t => {
  const db = await testDb(t), calls = [];
  let online = false, clock = 1000;
  const door = { async send(order, data) {
    calls.push({ order, data });
    if (!online) throw new GatewayError(503, "iam_unavailable");
    return { subject };
  } };
  const roles = new RoleStore(db, matrix, [owner.id]);
  const store = new Invitations({ db, gateway: door, roles, issuer, now: () => clock });
  const result = await store.create(owner, { nombre: "Ana", correo: "ana@example.test", role: "paid" }, async () => true);
  let [row] = await store.list();
  assert.equal(row.state, "pending");
  assert.equal((await roles.effective({ id: result.user_id })).role, "paid");
  online = true; clock += 30001;
  await store.drain();
  [row] = await store.list();
  assert.equal(row.state, "sent");
  assert.equal(calls[0].data.solicitud, calls[1].data.solicitud);
  assert.equal((await db.query("SELECT user_id FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [issuer, subject]))[0].user_id, result.user_id);
  assert.equal((await db.query("SELECT email FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [issuer, subject]))[0].email, null);
});

test('each resend uses a new key, which it keeps if the answer is lost', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, fail = true;
  const calls = [], door = { async send(order, data) {
    calls.push({ order, data });
    if (order === 'invitar') return { subject };
    if (fail) { fail = false; throw new GatewayError(503, 'iam_unavailable'); }
    return { ok: true };
  } };
  const store = new Invitations({ db, roles, gateway: door, issuer, now: () => clock });
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  await store.resend(owner, id, async () => true);
  await store.resend(owner, id, async () => true);
  assert.equal(calls.length, 2);
  clock += 30000; await store.drain();
  await store.resend(owner, id, async () => true);
  assert.equal(calls[1].data.solicitud, calls[2].data.solicitud);
  assert.notEqual(calls[2].data.solicitud, calls[3].data.solicitud);
});

test("a pending cancellation is retried without sending the invitation again", async t => {
  const db = await testDb(t), calls = [];
  let clock = 1000, online = false;
  const door = { async send(order, data) {
    calls.push({ order, data });
    if (!online) throw new GatewayError(503, "iam_unavailable");
    return { ok: true };
  } };
  const roles = new RoleStore(db, matrix, [owner.id]);
  const store = new Invitations({ db, gateway: door, roles, issuer, now: () => clock });
  const result = await store.create(owner, { nombre: "Paz", correo: "paz@example.test", role: "paid" }, async () => true);
  await store.cancel(owner, result.id, async () => true);
  assert.equal((await store.list())[0].state, "cancel_pending");
  online = true; clock += 60001;
  await store.drain();
  assert.deepEqual(calls.map(c => c.order), ["invitar", "anular", "anular"]);
  assert.equal((await store.list())[0].state, "cancelled");
  assert.equal((await db.query("SELECT status FROM oiksys_users WHERE id=$1", [result.user_id]))[0].status, "disabled");
});

test('the audit of an invitation shows the actor and the person without including the address', async t => {
  const { auditLog, auditQuery } = await import('../src/audit-log.mjs');
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  const store = new Invitations({ db, gateway: { async send() { return { subject }; } }, roles, issuer });
  await db.run("INSERT INTO identities VALUES ($1,'Administradora',false)", [owner.id]);
  const { user_id } = await store.create(owner, { nombre: 'Ana', correo: 'privado@example.test', role: 'paid' }, async () => true);
  const audit = await auditLog(db, auditQuery('?limit=1'));
  assert.ok(audit.next);
  const page2 = await auditLog(db, auditQuery('?limit=10&before=' + encodeURIComponent(audit.next)));
  const entry = [...audit.entries, ...page2.entries].find(e => e.kind === 'invitacion' && e.action === 'created');
  assert.equal(entry.actor.id, owner.id);
  assert.equal(entry.target.id, user_id);
  assert.ok(!JSON.stringify([audit, page2]).includes('privado@example.test'));
});

test('the audit of one person has only what was done to them, page by page, and an id that is not one is refused', async t => {
  const { auditLog, auditQuery } = await import('../src/audit-log.mjs');
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  const store = new Invitations({ db, gateway: { async send() { return { subject }; } }, roles, issuer });
  const ana = (await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true)).user_id;
  const all = await auditLog(db, auditQuery('?limit=200')), about = (id, more = '') => auditLog(db, auditQuery(`?about=${id}${more}`));
  const hers = all.entries.filter(entry => entry.target?.id === ana);
  assert.ok(hers.length > 1);
  assert.deepEqual((await about(ana)).entries, hers);
  assert.deepEqual((await about(ana.toUpperCase())).entries, hers);
  const first = await about(ana, '&limit=1'), rest = await about(ana, '&before=' + encodeURIComponent(first.next));
  assert.deepEqual([...first.entries, ...rest.entries], hers);
  // Whoever did it is not whom it was done to.
  assert.deepEqual((await about(owner.id)).entries, []);
  for (const bad of ['?about=', '?about=ana', `?about=${ana}&about=${ana}`, `?about=${ana}'`]) assert.equal(auditQuery(bad), null, bad);
});

test('the audit of a linked person finds both original targets by either ID, including across pages', async t => {
  const { auditLog, auditQuery } = await import('../src/audit-log.mjs');
  const { IdentityMap } = await import('../src/auth-oidc/identity-map.mjs');
  const db = await testDb(t), account = '00000000-0000-4000-8000-000000000003', plane = '00000000-0000-4000-8000-000000000004';
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [account]);
  await new IdentityMap({ db, now: () => 1 }).linkPlane(account, plane, owner.id);
  await db.run(`INSERT INTO role_audit (actor_id,target_id,new_role,confirmed_at)
    VALUES ($1,$2,'paid',2), ($2,$1,'studio',3)`, [owner.id, plane]);
  for (const id of [account, plane]) {
    const about = (more = '') => auditLog(db, auditQuery(`?about=${id}${more}`));
    const all = await about(), first = await about('&limit=1'), last = await about('&before=' + encodeURIComponent(first.next));
    assert.deepEqual(all.entries.map(entry => [entry.action, entry.target.id]), [['role_confirmed', plane], ['plane_linked', account]]);
    assert.deepEqual([...first.entries, ...last.entries], all.entries);
    assert.equal(last.next, null);
  }
});

test('an answer with no confirmation does not take an account as cancelled', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let answer = { subject };
  const store = new Invitations({ db, gateway: { async send() { return answer; } }, roles, issuer });
  const { id, user_id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  answer = {};
  await store.cancel(owner, id, async () => true);
  assert.equal((await store.list())[0].state, 'cancel_pending');
  assert.equal((await db.query('SELECT attempts FROM invitations WHERE id=$1', [id]))[0].attempts, 1);
  assert.equal((await db.query('SELECT status FROM oiksys_users WHERE id=$1', [user_id]))[0].status, 'active');
});

test('a revoked authorization creates no person, role or audit and does not call the identity service', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let calls = 0;
  const store = new Invitations({ db, gateway: { async send() { calls++; return { subject }; } }, roles, issuer });
  await assert.rejects(() => store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => false),
    { status: 403, code: 'forbidden' });
  for (const table of ['oiksys_users', 'identities', 'role_assignments', 'role_audit', 'invitations', 'invitation_audit'])
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n, 0, table);
  assert.equal(calls, 0);
});

test('an invitation applies the second factor required for the role from the first link on', async t => {
  const { SettingsStore } = await import('../src/admin-settings.mjs');
  const { MfaSync } = await import('../src/mfa-sync.mjs');
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const calls = [], door = { async send(order, body) { calls.push({ order, body }); return { subject }; } };
  const mfa = new MfaSync({ db, roles, gateway: door, issuer }); roles.mfa = settings.mfa = mfa;
  assert.equal((await settings.update(owner, { version: 0, values: { 'mfa.roles': ['paid'] } })).status, 200);
  const store = new Invitations({ db, gateway: door, roles, issuer });
  await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  assert.equal(calls[0].order, 'invitar');
  assert.equal(calls[0].body.admin, true);
  assert.equal(Object.hasOwn((await store.list())[0], 'enrollment_factor_optional_by_role'), false);
});

// «Reintentar» for the invitation that reached the limit of 5, without removing the limit.
test('retrying after the limit invites again with the same key and the counter at zero; the limit stays', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, online = false;
  const calls = [], store = new Invitations({ db, roles, issuer, now: () => clock, gateway: { async send(order, data) {
    calls.push({ order, data });
    if (!online) throw new GatewayError(503, 'iam_unavailable');
    return { subject };
  } } });
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  for (let hour = 0; hour < 10; hour++) { clock += 3600000; await store.drain(); }
  let [row] = await store.list();
  assert.equal(calls.length, 5);
  assert.equal(row.state, 'rejected'); assert.equal(row.retryable, true);
  // With no authorization nothing changes.
  await assert.rejects(store.retry(owner, id, async () => false), { status: 403 });
  assert.equal(calls.length, 5);
  // Retry: a call at once, with the same request; if the identity service is still down, another five and it asks for
  // attention again.
  await store.retry(owner, id, async () => true);
  assert.equal(calls.length, 6);
  assert.equal(calls[5].order, 'invitar'); assert.equal(calls[5].data.solicitud, calls[0].data.solicitud);
  assert.equal((await store.list())[0].state, 'pending');
  for (let hour = 0; hour < 40; hour++) { clock += 3600000; await store.drain(); }
  assert.equal(calls.length, 10);
  [row] = await store.list();
  assert.equal(row.state, 'rejected'); assert.equal(row.retryable, true);
  // With the identity service back, the retry sends it; and it can no longer be retried.
  online = true;
  await store.retry(owner, id, async () => true);
  [row] = await store.list();
  assert.equal(row.state, 'sent'); assert.equal(row.retryable, false);
  await assert.rejects(store.retry(owner, id, async () => true), { status: 409, code: 'invalid_state' });
  const audit = await db.query("SELECT actor, action FROM invitation_audit WHERE invitation_id=$1 AND action='retry_requested'", [id]);
  assert.deepEqual(audit, [{ actor: owner.id, action: 'retry_requested' }, { actor: owner.id, action: 'retry_requested' }]);
});

test('retrying a resend that reached the limit repeats the resend with its key, not the invitation', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, online = true;
  const calls = [], store = new Invitations({ db, roles, issuer, now: () => clock, gateway: { async send(order, data) {
    calls.push({ order, data });
    if (order === 'invitar') return { subject };
    if (!online) throw new GatewayError(503, 'iam_unavailable');
    return { ok: true };
  } } });
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  online = false;
  await store.resend(owner, id, async () => true);
  for (let hour = 0; hour < 10; hour++) { clock += 3600000; await store.drain(); }
  assert.equal((await store.list())[0].state, 'rejected');
  online = true;
  await store.retry(owner, id, async () => true);
  assert.deepEqual(calls.map(c => c.order), ['invitar', 'reenviar', 'reenviar', 'reenviar', 'reenviar', 'reenviar', 'reenviar']);
  assert.equal(new Set(calls.slice(1).map(c => c.data.solicitud)).size, 1);
  assert.equal((await store.list())[0].state, 'sent');
});

test('a refusal of the identity service (address taken) cannot be retried', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let calls = 0;
  const store = new Invitations({ db, roles, issuer, gateway: { async send() { calls++; throw new GatewayError(409, 'iam_rejected'); } } });
  const { id, user_id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  const [row] = await store.list();
  assert.equal(row.state, 'rejected'); assert.equal(row.retryable, false);
  await assert.rejects(store.retry(owner, id, async () => true), { status: 409, code: 'invalid_state' });
  assert.equal(calls, 1);
  // Even if it reaches the limit on the fifth attempt, the person was deactivated: no either.
  await db.run("UPDATE invitations SET attempts=5 WHERE id=$1", [id]);
  assert.equal((await store.list())[0].retryable, false);
  await assert.rejects(store.retry(owner, id, async () => true), { status: 409 });
  assert.equal((await db.query("SELECT status FROM oiksys_users WHERE id=$1", [user_id]))[0].status, 'disabled');
  await assert.rejects(store.retry(owner, 'no-es-un-uuid', async () => true), { status: 400 });
});

// Cancelling and inviting the same address again. In the BFF, the cancelled one releases the address and the new one
// carries another request.
test('cancelling and inviting the same address again: another request and another person', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  const calls = [], store = new Invitations({ db, roles, issuer, gateway: { async send(order, data) {
    calls.push({ order, data });
    return order === 'invitar' ? { subject: calls.length === 1 ? subject : '00000000-0000-4000-8000-000000000003' } : { ok: true };
  } } });
  const earlier = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  await assert.rejects(store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true), { status: 409, code: 'email_taken' });
  await store.cancel(owner, earlier.id, async () => true);
  const later = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  assert.notEqual(later.id, earlier.id); assert.notEqual(later.user_id, earlier.user_id);
  assert.deepEqual(calls.map(c => c.order), ['invitar', 'anular', 'invitar']);
  assert.notEqual(calls[2].data.solicitud, calls[0].data.solicitud);
  const states = Object.fromEntries((await store.list()).map(r => [r.id, r.state]));
  assert.deepEqual(states, { [earlier.id]: 'cancelled', [later.id]: 'sent' });
});

test('delivery uses confirmed audit and IAM expiry without adding fields to unknown historic outcomes', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  let clock = 1000, expires_at = 99000;
  const store = new Invitations({ db, roles, issuer, now: () => clock, gateway: { async send(order) {
    return order === 'invitar' ? { subject, expires_at } : { ok: true, expires_at };
  } } });
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, async () => true);
  let [row] = await store.list();
  assert.equal(row.sent_at, 1000);
  assert.equal(row.expires_at, 99000);
  assert.equal(Object.hasOwn(row, 'plane'), false);
  expires_at = undefined;
  clock = 2000;
  await store.resend(owner, id, async () => true);
  [row] = await store.list();
  assert.equal(row.sent_at, 2000);
  assert.equal(Object.hasOwn(row, 'expires_at'), false);
  assert.equal(Object.hasOwn(row, 'reason'), false);
});

test('overlapping resends of the same observed operation send once', async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [owner.id]);
  const calls = [];
  const store = new Invitations({ db, roles, issuer, gateway: { async send(order, data) {
    calls.push(data.solicitud);
    return order === 'invitar' ? { subject } : { ok: true };
  } } });
  const auth = async () => true;
  const { id } = await store.create(owner, { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }, auth);
  // Both requests start from the same operation, even if the first finishes before the second gets the lock.
  const [observed] = await db.query('SELECT operation_id, state FROM invitations WHERE id=$1', [id]);
  const second = new Invitations({ db: { tx: db.tx, query: async () => [observed] }, roles, issuer, gateway: store.gateway });
  await store.resend(owner, id, auth);
  await second.resend(owner, id, auth);
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0], calls[1]);
  observed.operation_id = calls[1];
  observed.state = 'resend_pending';
  await second.resend(owner, id, auth);
  assert.equal(calls.length, 2);
});

test("the mail can say who sent it, and a gateway that does not take the name never sees it", async t => {
  const db = await testDb(t), calls = [];
  const other = { ...owner, id: "00000000-0000-4000-8000-000000000009" };
  await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,false),($3,$4,false)",
    [owner.id, "  Amparo\n Vidal ", other.id, "\u{1F600}".repeat(200)]);
  await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1,'active',0),($2,'active',0)", [owner.id, other.id]);
  const roles = new RoleStore(db, matrix, [owner.id, other.id]);
  const gateway = { async send(order, data) { calls.push(data); return order === "invitar" ? { subject } : { ok: true }; } };
  const store = new Invitations({ db, roles, issuer, gateway });
  const { id } = await store.create(owner, { nombre: "Ana", correo: "ana@example.test", role: "paid" }, async () => true);
  assert.deepEqual(Object.keys(calls[0]).sort(), ["admin", "correo", "nombre", "solicitud"]);
  await store.resend(owner, id, async () => true);
  assert.deepEqual(Object.keys(calls[1]).sort(), ["solicitud", "subject"]);
  gateway.namesInviter = true;
  await store.resend(owner, id, async () => true);
  assert.equal(calls[2].invita, "Amparo Vidal");
  // Whoever sends it again is who invites. A long name is cut between two characters, never inside one.
  await store.resend(other, id, async () => true);
  assert.equal(calls[3].invita, "\u{1F600}".repeat(150));
  await db.run("DELETE FROM identities WHERE user_id=$1", [owner.id]);
  await store.resend(owner, id, async () => true);
  assert.equal("invita" in calls[4], false);
});
