import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { recover } from "../src/auth-oidc/recovery.mjs";
import { SessionStore } from "../src/session-store.mjs";
import { testDb } from "../test-support/pg.mjs";

const issuer = "https://id.workshop.test/", email = "owner@workshop.test";

async function setup(t) {
  const db = await testDb(t), owner = randomUUID(), subject = randomUUID();
  const map = new IdentityMap({ db, owners: new Set([owner]) });
  await map.firstOwner(issuer, subject, owner);
  const other = (await map.createUser(issuer, randomUUID(), owner)).id;
  const calls = [];
  const config = { ownerIds: [owner], oidc: { client: { issuer } }, key: randomBytes(32),
    accountsGateway: { async send(order, data) {
      assert.equal(order, "recover");
      assert.deepEqual([data.subject, data.email], [subject, email]);
      calls.push(data.solicitud);
      return { ok: true };
    } } };
  const sessions = new SessionStore({ db, key: config.key });
  return { db, config, owner, other, subject, sessions, calls, map,
    reset: (address = email) => recover(db, config, email, address) };
}

test("an unreadable session cannot block recovery or survive a return to the old key", async t => {
  const { db, other, reset, sessions } = await setup(t);
  const old = new SessionStore({ db, key: randomBytes(32) });
  const unreadable = await old.create({ provider: "oidc", user: { id: other } });
  const current = await sessions.create({ provider: "oidc", user: { id: other } });
  await db.run("INSERT INTO identity_snapshots VALUES ($1,$2,$3,$4)", [randomUUID(), unreadable.id, unreadable.expires, "{}"]);
  await reset();
  assert.equal(await old.active(unreadable.id), false);
  assert.equal(await sessions.active(current.id), true);
  assert.deepEqual(await db.query("SELECT * FROM identity_snapshots"), []);
  assert.deepEqual(await sessions.pendingRevocations(), []);
});

for (const damage of ["disabled", "unlinked", "both"]) {
  test("host recovery restores the original owner when " + damage, async t => {
    const { db, owner, other, subject, calls, map, reset } = await setup(t);
    if (damage !== "unlinked") await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [owner]);
    if (damage !== "disabled") {
      await db.run("DELETE FROM oiksys_identities WHERE user_id=$1", [owner]);
      await assert.rejects(map.administer("crear", { issuer, subject }, other, async () => true), { code: "forbidden" });
    }
    assert.equal(await map.resolve(issuer, subject), null);
    await assert.rejects(reset("another@workshop.test"), { code: "active_account_not_found" });
    assert.equal(calls.length, 0);
    await reset();
    assert.equal(calls.length, 1);
    assert.equal((await map.resolve(issuer, subject)).id, owner);
    assert.deepEqual(await db.query("SELECT member_type FROM local_membership WHERE user_id=$1", [owner]), [{ member_type: "team" }]);
    assert.deepEqual(await db.query("SELECT * FROM pending_recoveries"), []);
  });
}

test("a missing or conflicting owner record never transfers somebody else's sign-in", async t => {
  const { db, owner, other, subject, reset, calls } = await setup(t);
  await db.run("DELETE FROM oiksys_identities WHERE user_id=$1", [owner]);
  await db.run("UPDATE oiksys_identities SET subject=$1 WHERE user_id=$2", [subject, other]);
  await assert.rejects(reset(), { code: "owner_link_conflict" });
  await db.run("DELETE FROM oiksys_users WHERE id=$1", [owner]);
  await assert.rejects(reset(), { code: "owner_not_found" });
  assert.equal(calls.length, 0);
});

test("a lost recovery response leaves one pending recovery and the retry replaces the old link", async t => {
  const { db, owner, other, config, reset, sessions, calls, map, subject } = await setup(t);
  const signIn = id => sessions.create({ provider: "oidc", user: { id } });
  const first = await signIn(owner), unrelated = await signIn(other);
  await db.run("DELETE FROM oiksys_identities WHERE user_id=$1", [owner]);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [owner]);
  const deliver = config.accountsGateway.send;
  config.accountsGateway.send = async (...args) => {
    await deliver(...args);
    throw new Error("response lost");
  };
  await assert.rejects(reset(), /response lost/);
  assert.equal(await sessions.active(first.id), false);
  assert.equal(await map.resolve(issuer, subject), null);
  assert.equal((await map.list(owner))[0].status, "disabled");
  assert.deepEqual(await db.query("SELECT user_id, request_id FROM pending_recoveries"), [{ user_id: owner, request_id: calls[0] }]);
  const between = await signIn(owner);
  config.accountsGateway.send = deliver;
  await reset();
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0], calls[1]);
  assert.equal(await sessions.active(between.id), false);
  assert.equal(await sessions.active(unrelated.id), true);
  assert.equal((await map.resolve(issuer, subject)).id, owner);
  assert.deepEqual(await db.query("SELECT * FROM pending_recoveries"), []);
  const rows = await db.query("SELECT action FROM oiksys_identity_audit WHERE actor='host' AND action LIKE 'recovery_%' ORDER BY id");
  assert.deepEqual(rows.map(row => row.action), ["recovery_requested", "recovery_sent"]);
});
