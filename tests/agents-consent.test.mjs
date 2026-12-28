// What the portal signs when somebody connects an agent carries the generation of that person (oiksys.mcp-connect.v1).
// Each act that ends an access leaves what was signed before with one that is not theirs any more, which the connector
// refuses (mcp/tests/test_stale_consent.py), and signs nothing for the session of before.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { endAllAgents } from "../src/agents-generation.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { recover } from "../src/auth-oidc/recovery.mjs";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const ISSUER = "https://id.workshop.test/", EMAIL = "owner@workshop.test";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));

async function company(t) {
  const db = await testDb(t), owner = randomUUID(), worker = randomUUID(), hold = { before: null };
  const map = new IdentityMap({ db, owners: new Set([owner]) });
  await map.firstOwner(ISSUER, owner, owner);
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [worker]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$2,0)", [ISSUER, worker]);
  for (const id of [owner, worker]) {
    await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Synthetic',false) ON CONFLICT DO NOTHING", [id]);
    await db.run("INSERT INTO local_membership (user_id,member_type) VALUES ($1,'team') ON CONFLICT DO NOTHING", [id]);
  }
  const config = { key: randomBytes(32), secret: "s".repeat(40), ownerIds: [owner], matrix, workspace: "demo", dist: await tempDir(t, "agents-consent-"),
    membershipMode: "1", clientsPanel: "1", oidc: { signIn: false, client: { issuer: ISSUER } }, mcpConnect: true,
    identity: { signer: createIdentitySigner({ privateKey, kid: "synthetic" }), isInternalRequest: async () => false } };
  // `hold.before`: what happens just before the portal reads whose agent it is, with the session already recognised.
  const gated = { ...db, tx: work => db.tx(work), run: (...query) => db.run(...query), query: async (text, params) => {
    const act = text.startsWith("SELECT id, agents_generation FROM oiksys_users") && hold.before;
    if (act) { hold.before = null; await act(); }
    return db.query(text, params);
  } };
  const server = createBffServer(config, { db: gated, fetchImpl: async () => { throw new Error("nothing is asked outside"); } });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(done => server.close(done)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const enter = id => server.sessionStore.create({ provider: "oidc", issuer: ISSUER, subject: id, user: { id }, name: "Synthetic", mfa: true });
  /** The claims the portal signs for whoever has this session, or null if it signs nothing. */
  const connect = async session => {
    const answer = await fetch(base + "/auth/mcp/connect?request=" + randomBytes(32).toString("base64url"),
      { redirect: "manual", headers: { cookie: `__Host-nexo=${session.cookie}` } });
    const assertion = answer.headers.get("location")?.split("#assertion=")[1];
    return assertion ? JSON.parse(Buffer.from(assertion.split(".")[1], "base64url")) : null;
  };
  const administers = await enter(owner);
  const order = async body => {
    const answer = await fetch(base + "/api/admin/identities", { method: "POST", body: JSON.stringify(body), headers: { cookie: `__Host-nexo=${administers.cookie}`,
      origin: "https://oiksys.example", "x-csrf-token": administers.csrf, "content-type": "application/json" } });
    assert.equal(answer.status, 200, await answer.text());
  };
  const generation = async id => (await db.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [id]))[0].agents_generation;
  return { db, map, config, owner, worker, hold, enter, connect, order, generation };
}

const ENDS = {
  "«Dar de baja» and active again": async ({ order, worker }) => {
    await order({ orden: "desactivar", user_id: worker });
    await order({ orden: "activar", user_id: worker });
  },
  "a withdrawn sign-in": ({ order, worker }) => order({ orden: "retirar", issuer: ISSUER, subject: worker }),
};

for (const [name, end] of Object.entries(ENDS)) {
  test(`${name}: what was signed before is not theirs any more, and nothing is signed for the session of before`, async t => {
    const f = await company(t), session = await f.enter(f.worker), before = await f.connect(session);
    assert.deepEqual([before.sub, before.agents_generation], [f.worker, await f.generation(f.worker)]);
    await end(f);
    assert.notEqual(before.agents_generation, await f.generation(f.worker));
    assert.equal(await f.connect(session), null);
    // Coming in again, with a sign-in if it was withdrawn, they connect as anybody.
    if (name.startsWith("a withdrawn")) await f.map.tx(tx => f.map.bind(tx, ISSUER, f.worker, f.worker, f.owner));
    assert.equal((await f.connect(await f.enter(f.worker))).agents_generation, await f.generation(f.worker));
  });

  test(`${name}, just after the session was recognised: nothing is signed with the generation that comes next`, async t => {
    const f = await company(t), session = await f.enter(f.worker);
    f.hold.before = () => end(f);
    assert.equal(await f.connect(session), null);
    assert.equal(f.hold.before, null, "it ended where it was meant to");
  });
}

test("recovering an account: what was signed before is not theirs any more, and its session is closed", async t => {
  const f = await company(t), session = await f.enter(f.owner), before = await f.connect(session);
  await recover(f.db, { ...f.config, accountsGateway: { send: async () => ({ ok: true }) } }, EMAIL, EMAIL);
  assert.notEqual(before.agents_generation, await f.generation(f.owner));
  assert.equal(await f.connect(session), null);
  assert.equal((await f.connect(await f.enter(f.owner))).agents_generation, await f.generation(f.owner));
});

test("after a restore, what was signed before it is nobody's", async t => {
  const f = await company(t), signed = [await f.connect(await f.enter(f.owner)), await f.connect(await f.enter(f.worker))];
  await endAllAgents(f.db);  // what `node bootstrap.mjs restored` does
  for (const { sub, agents_generation } of signed) assert.notEqual(agents_generation, await f.generation(sub));
  assert.equal((await f.connect(await f.enter(f.worker))).agents_generation, await f.generation(f.worker));
});
