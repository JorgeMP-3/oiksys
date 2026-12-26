import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { testDb } from "../test-support/pg.mjs";
import { RoleStore } from "../src/roles.mjs";
import { SettingsStore } from "../src/admin-settings.mjs";
import { MfaSync } from "../src/mfa-sync.mjs";
import { GatewayError } from "../src/auth-oidc/accounts-gateway.mjs";

test('the drains of the second factor do not overlap', async () => {
  let calls = 0, release, start;
  const started = new Promise(resolve => { start = resolve; });
  const waiting = new Promise(resolve => { release = resolve; });
  const mfa = new MfaSync({ db: { async query() { calls++; start(); await waiting; return []; } } });
  const first = mfa.drain();
  await started;
  await mfa.drain();
  release();
  await first;
  assert.equal(calls, 1);
});

const owner = { id: "00000000-0000-4000-8000-000000000001", can_manage_roles: true, is_owner: true };
const person = "00000000-0000-4000-8000-000000000002", subject = "00000000-0000-4000-8000-000000000003";
const issuer = "https://id.oiksys.test/application/o/oiksys-app/";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));

test("a promotion first removes the exemption and a demotion retries it afterwards", async t => {
  const db = await testDb(t), calls = [];
  let available = false, time = 1000;
  const door = { async send(order, data) { calls.push({ order, ...data }); if (!available) throw new GatewayError(503, "iam_unavailable"); return { ok: true }; } };
  const settings = new SettingsStore(db, matrix, () => time), roles = new RoleStore(db, matrix, [owner.id], () => time, settings);
  const mfa = new MfaSync({ db, roles, gateway: door, issuer, now: () => time }); roles.mfa = settings.mfa = mfa;
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [person]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, subject, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  assert.equal((await roles.confirm(owner, person, "admin")).status, 503);
  assert.equal((await roles.effective({ id: person })).role, "paid");
  available = true;
  assert.equal((await roles.confirm(owner, person, "admin")).status, 200);
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: false });
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: false });
  available = false;
  assert.equal((await roles.confirm(owner, person, "paid")).status, 200);
  await mfa.drain();
  assert.equal((await roles.effective({ id: person })).role, "paid");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM mfa_sync_queue"))[0].n, 1);
  available = true; time += 30001;
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: true });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM mfa_sync_queue"))[0].n, 0);
});

test("settings and exceptions of a person require the second factor before saving", async t => {
  const db = await testDb(t), calls = [];
  let available = false;
  const door = { async send(order, data) { calls.push({ order, ...data }); if (!available) throw new GatewayError(503, "iam_unavailable"); return { ok: true }; } };
  const settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const mfa = new MfaSync({ db, roles, gateway: door, issuer }); roles.mfa = settings.mfa = mfa;
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [person]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, subject, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  assert.equal((await settings.update(owner, { version: 0, values: { 'mfa.roles': ['paid'] } })).status, 503);
  assert.deepEqual((await settings.values())['mfa.roles'], []);
  assert.equal((await mfa.setPerson(owner, person, true, async () => true)).status, 503);
  assert.deepEqual(await mfa.people(), []);
  available = true;
  assert.equal((await settings.update(owner, { version: 0, values: { 'mfa.roles': ['paid'] } })).status, 200);
  assert.deepEqual(calls.at(-1), { order: 'grupo-mfa', subject, opcional: false });
  assert.equal((await mfa.setPerson(owner, person, true, async () => true)).status, 200);
  assert.deepEqual(await mfa.people(), [person]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mfa_people_audit'))[0].n, 1);
  assert.equal((await mfa.setPerson(owner, person, false, async () => true)).status, 200);
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: 'grupo-mfa', subject, opcional: false });
});

test("a person only of Plane can change role without an identity being invented in the identity service", async t => {
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const mfa = new MfaSync({ db, roles, gateway: null, issuer }); roles.mfa = settings.mfa = mfa;
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  assert.equal((await roles.confirm(owner, person, 'admin')).status, 200);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mfa_sync_queue'))[0].n, 0);
});

test('an answer of the identity service with no confirmation does not allow a promotion', async t => {
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const mfa = new MfaSync({ db, roles, gateway: { async send() { return {}; } }, issuer }); roles.mfa = settings.mfa = mfa;
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [person]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, subject, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  assert.equal((await roles.confirm(owner, person, 'admin')).status, 503);
  assert.equal((await roles.effective({ id: person })).role, 'paid');
});

test('if the identity service fails halfway through a setting, the change is neither saved nor queued', async t => {
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  let calls = 0;
  const door = { async send() { if (++calls === 2) throw new GatewayError(503, 'iam_unavailable'); return { ok: true }; } };
  const mfa = new MfaSync({ db, roles, gateway: door, issuer }); roles.mfa = settings.mfa = mfa;
  const other = '00000000-0000-4000-8000-000000000004', otherSubject = '00000000-0000-4000-8000-000000000005';
  for (const [id, sub] of [[person, subject], [other, otherSubject]]) {
    await db.run("INSERT INTO identities VALUES ($1,'Persona',false)", [id]);
    await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [id]);
    await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, sub, id]);
    await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [id, owner.id]);
  }
  assert.equal((await settings.update(owner, { version: 0, values: { 'mfa.roles': ['paid'] } })).status, 503);
  assert.deepEqual((await settings.values())['mfa.roles'], []);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mfa_sync_queue'))[0].n, 0);
});

// agente · administrar (the panel of the agents, their keys and their terminal) needs the second factor like an
// administrator.
test("granting or removing agente · administrar synchronizes the second factor, by exception or by template", async t => {
  const { PermissionsStore } = await import("../src/permissions.mjs");
  const db = await testDb(t), calls = [];
  let available = false, time = 1000;
  const door = { async send(order, data) { calls.push({ order, ...data }); if (!available) throw new GatewayError(503, "iam_unavailable"); return { ok: true }; } };
  const settings = new SettingsStore(db, matrix, () => time), roles = new RoleStore(db, matrix, [owner.id], () => time, settings);
  const mfa = new MfaSync({ db, roles, gateway: door, issuer, now: () => time }); roles.mfa = settings.mfa = mfa;
  const permissions = new PermissionsStore(db, matrix, roles, () => time);
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [person]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, subject, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  const me = async () => ({ ...owner, role: null });
  const put = async change => permissions.update(owner, { version: await permissions.version(), changes: [change] }, me);
  const own = clients => ({ kind: "persona", user_id: person, app: "agente", action: "administrar", clients });
  const template = clients => ({ kind: "rol", role: "paid", app: "agente", action: "administrar", clients });
  const queued = async () => (await db.query("SELECT count(*)::int AS n FROM mfa_sync_queue"))[0].n;
  const required = async () => mfa.required(db, person, "paid", await settings.values());

  assert.equal(await required(), false);
  // The write never calls IAM: it saves and queues under the one lock; the drain tells IAM, retrying while it is down.
  assert.equal((await put(own("*"))).status, 200);
  assert.deepEqual(calls, []);
  assert.equal((await permissions.check(person, "agente", "administrar")).permitido, true);
  assert.equal(await required(), true);
  assert.equal(await queued(), 1);
  await mfa.drain();
  assert.equal(await queued(), 1, "IAM down: the entry stays for a retry");
  available = true; time += 30001;
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: false });
  assert.equal(await queued(), 0);

  // Other agente actions do not need it, nor touch the queue.
  assert.equal((await put({ kind: "persona", user_id: person, app: "agente", action: "usar", clients: "*" })).status, 200);
  assert.equal(await queued(), 0);

  // Removing the exception queues the person, and the drain makes the factor optional again.
  assert.equal((await put(own(null))).status, 200);
  assert.equal(await required(), false);
  assert.equal(await queued(), 1);
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: true });

  // The role template: everyone with that role; an exception [] removes it for that person.
  assert.equal((await put(template("*"))).status, 200);
  assert.equal(await required(), true);
  assert.equal(await queued(), 1);
  await mfa.drain();
  assert.equal((await put(own([]))).status, 200);
  assert.equal(await required(), false);
  assert.equal(await queued(), 1);
  await mfa.drain();
  assert.deepEqual(calls.at(-1), { order: "grupo-mfa", subject, opcional: true });
  // A role change into a role whose template grants it counts as a promotion too.
  assert.equal((await put(own(null))).status, 200);
  await mfa.drain();
  assert.equal((await put(template(null))).status, 200);
  await mfa.drain();
  assert.equal((await roles.confirm(owner, person, "studio")).status, 200);
  assert.equal(await queued(), 0);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','agente','administrar','\"*\"',$1,1)", [owner.id]);
  calls.length = 0;
  assert.equal((await roles.confirm(owner, person, "paid")).status, 200);
  assert.deepEqual(calls, [{ order: "grupo-mfa", subject, opcional: false }]);
  assert.equal(await queued(), 1);
});

test("a refused write of permissions queues nothing", async t => {
  const { PermissionsStore } = await import("../src/permissions.mjs");
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const mfa = new MfaSync({ db, roles, gateway: { async send() { throw new Error("IAM must not be called"); } }, issuer }); roles.mfa = settings.mfa = mfa;
  const permissions = new PermissionsStore(db, matrix, roles);
  await db.run("INSERT INTO identities VALUES ($1,'Admin',false),($2,'Persona',false)", [owner.id, person]);
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',1)", [person]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,1)", [issuer, subject, person]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,1)", [person, owner.id]);
  const change = [{ kind: "persona", user_id: person, app: "agente", action: "administrar", clients: "*" }];
  const queued = async () => (await db.query("SELECT count(*)::int AS n FROM mfa_sync_queue"))[0].n;
  assert.equal((await permissions.update(owner, { version: 0, changes: change }, async () => null)).status, 403, "refused by the live authorization");
  assert.equal(await queued(), 0);
  assert.equal((await permissions.update(owner, { version: 7, changes: change }, async () => ({ ...owner, role: null }))).status, 409);
  assert.equal(await queued(), 0);
  assert.equal((await permissions.update(owner, { version: 0, changes: change }, async () => ({ ...owner, role: null }))).status, 200);
  assert.equal(await queued(), 1);
});
