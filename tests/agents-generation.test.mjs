// What ends the access of a person changes the generation of their agents in the same transaction, and nothing gives the
// old one back (oiksys.agent-connections.v1).
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { endAllAgents } from "../src/agents-generation.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { recover } from "../src/auth-oidc/recovery.mjs";
import { testDb } from "../test-support/pg.mjs";

const issuer = "https://id.workshop.test/", email = "owner@workshop.test";

async function company(t) {
  const db = await testDb(t), owner = randomUUID(), subject = randomUUID(), subjects = {};
  const map = new IdentityMap({ db, owners: new Set([owner]) });
  await map.firstOwner(issuer, subject, owner);
  const person = async () => {
    const own = randomUUID(), { id } = await map.createUser(issuer, own, owner);
    subjects[id] = own;
    return id;
  };
  const generation = async id => (await db.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [id]))[0].agents_generation;
  return { db, map, owner, subject, subjects, person, generation };
}

test("each person starts with a generation of their own, and signing in or changing nothing keeps it", async t => {
  const { map, owner, person, subjects, generation } = await company(t);
  const worker = await person(), first = await generation(worker);
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(first, await generation(owner));
  await map.resolve(issuer, subjects[worker]);
  await map.setStatus(worker, "active", owner);
  assert.equal(await generation(worker), first);
});

test("«Dar de baja» ends the agents of that person only, and activating them again brings none back", async t => {
  const { map, owner, person, generation } = await company(t);
  const worker = await person(), luis = await person(), [before, other] = [await generation(worker), await generation(luis)];
  await map.administer("desactivar", { user_id: worker }, owner, async () => true);
  const removed = await generation(worker);
  assert.notEqual(removed, before);
  // Twice in a row, because of a lost answer, is still one removal.
  await map.administer("desactivar", { user_id: worker }, owner, async () => true);
  assert.equal(await generation(worker), removed);
  await map.administer("activar", { user_id: worker }, owner, async () => true);
  assert.equal(await generation(worker), removed);
  assert.equal(await generation(luis), other);
});

test("a removal that is not saved ends nothing", async t => {
  const { map, owner, person, generation } = await company(t);
  const worker = await person(), before = await generation(worker);
  await assert.rejects(map.administer("desactivar", { user_id: worker }, owner, async () => true,
    { after: async () => { throw new Error("cut half way"); } }), /cut half way/);
  assert.equal(await generation(worker), before);
});

test("withdrawing the sign-in ends the agents, and linking it again brings none back", async t => {
  const { db, map, owner, person, subjects, generation } = await company(t);
  const worker = await person(), before = await generation(worker);
  await map.administer("retirar", { issuer, subject: subjects[worker] }, owner, async () => true);
  const after = await generation(worker);
  assert.notEqual(after, before);
  await map.tx(tx => map.bind(tx, issuer, subjects[worker], worker, owner));
  assert.equal(await generation(worker), after);
  assert.equal((await db.query("SELECT status FROM oiksys_users WHERE id=$1", [worker]))[0].status, "active");
});

test("recovering an account ends its agents when it is asked for and again when it is done, also with the answer lost", async t => {
  const { db, owner, person, generation } = await company(t);
  const worker = await person(), other = await generation(worker), seen = [await generation(owner)];
  let lost = true;
  const config = { ownerIds: [owner], oidc: { client: { issuer } }, key: randomBytes(32), accountsGateway: { async send() {
    seen.push(await generation(owner));
    if (lost) throw new Error("answer lost");
    return { ok: true };
  } } };
  if (!process.env.OIKSYS_TEST_PG_URL) {
    // The one connection of PGlite is inside the transaction that calls the gateway: nothing can be read meanwhile.
    config.accountsGateway.send = async () => { if (lost) throw new Error("answer lost"); return { ok: true }; };
  }
  await assert.rejects(recover(db, config, email, email), /answer lost/);
  seen.push(await generation(owner));
  assert.notEqual(seen.at(-1), seen[0], "ended although the account was not recovered yet");
  lost = false;
  await recover(db, config, email, email);
  assert.notEqual(await generation(owner), seen.at(-1));
  assert.equal(await generation(worker), other);
});

test("after a restore nobody keeps theirs, and repeating it is harmless", async t => {
  const { db, owner, person, generation } = await company(t);
  const people = [owner, await person(), await person()], all = () => Promise.all(people.map(generation));
  const before = await all();
  assert.equal(await endAllAgents(db), 3);
  const after = await all();
  assert.equal(new Set([...before, ...after]).size, 6);
  await endAllAgents(db);
  assert.equal(new Set([...after, ...await all()]).size, 6);
});
