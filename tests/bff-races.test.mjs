// Races of tokens between two instances of the BFF. With OIKSYS_TEST_PG_URL they run against a real Postgres;
// without it, against PGlite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const OWNER = "00000000-0000-4000-8000-000000000001", ORIGIN = "https://oiksys.example";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const BASE = 1793300000000;
const tokens = (r = "r0", exp = BASE - 1) => ({ access_token: "a-" + r, refresh_token: r, scope: "nexo", expires_at: exp, user: { id: OWNER } });
const identity = () => Response.json({ schema_version: "nexo-me.v1", user: { id: OWNER, display_name: "Sintética" }, workspace: { slug: "demo", role: 20 }, projects: [] });

// Synthetic authorization server with a rotating refresh: exchanging r_n invalidates r_n and gives r_{n+1}; revoking
// invalidates.
function issuer(hooks = {}) {
  const state = { live: new Set(["r0"]), sent: [], revoked: [] };
  state.fetch = async (url, options) => {
    const path = new URL(url).pathname, form = new URLSearchParams(options.body);
    if (path === "/oauth/token") {
      const old = form.get("refresh_token"); state.sent.push(old);
      await hooks.token?.(old);
      if (!state.live.delete(old)) return Response.json({ error: "invalid_grant" }, { status: 400 });
      const next = "r" + (Number(old.slice(1)) + 1); state.live.add(next);
      return Response.json({ access_token: "a-" + next, refresh_token: next, scope: "nexo", token_type: "Bearer", expires_in: 3600 });
    }
    if (path === "/oauth/revoke") {
      await hooks.revoke?.(form.get("token"));
      state.revoked.push(form.get("token")); state.live.delete(form.get("token")); return Response.json({});
    }
    return identity();
  };
  return state;
}

async function fixture(t, fetchA, fetchB = fetchA) {
  const db = await testDb(t), dir = await tempDir(t, "bff-carreras-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), "portada");
  let clock = BASE;
  const config = { key: randomBytes(32), secret: "synthetic-" + "s".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo", dist: dir, websDir: join(dir, "webs") };
  const servers = [];
  for (const fetchImpl of [fetchA, fetchB]) {
    const server = createBffServer(config, { db, now: () => clock, fetchImpl });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    servers.push(server);
  }
  const request = (server, cookie, path = "/auth/session", options = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`,
    { redirect: "manual", ...options, headers: { cookie: "__Host-nexo=" + cookie, ...options.headers } });
  const queued = async () => (await servers[0].sessionStore.pendingRevocations()).map(row => row.tokens.refresh_token).sort();
  return { db, a: servers[0], b: servers[1], request, queued, advance: ms => { clock += ms; } };
}

test("logout with an old copy: it queues the refresh in force in the database, not its own", async t => {
  const f = await fixture(t, identity), original = await f.a.sessionStore.create(tokens());
  const stale = await f.b.sessionStore.get(original.cookie);
  assert.equal(await f.a.sessionStore.claimRefresh(original.id, 0, "owner-a", 30_000), true);
  assert.equal(await f.a.sessionStore.finishRefresh(original.id, "owner-a", tokens("r1", BASE + 3_600_000)), true);
  await f.b.sessionStore.queueRevoke(stale);
  assert.equal(await f.a.sessionStore.byId(original.id), null);
  assert.deepEqual(await f.queued(), ["r1"], "what was in the database is revoked");
  // A second old copy (another late logout) does not overwrite the revocation already queued.
  await f.b.sessionStore.queueRevoke(stale);
  assert.deepEqual(await f.queued(), ["r1"]);
});

test("logout over HTTP: held in B, with the refresh in A confirmed; the authorization server ends with no live refresh", async t => {
  const as = issuer(), f = await fixture(t, as.fetch), original = await f.a.sessionStore.create(tokens());
  const reached = Promise.withResolvers(), resume = Promise.withResolvers(), queue = f.b.sessionStore.queueRevoke.bind(f.b.sessionStore);
  f.b.sessionStore.queueRevoke = async session => { reached.resolve(); await resume.promise; return queue(session); };
  const loggingOut = f.request(f.b, original.cookie, "/auth/logout", { method: "POST", headers: { origin: ORIGIN, "x-csrf-token": original.csrf } });
  await reached.promise;
  assert.equal((await f.request(f.a, original.cookie)).status, 200);
  assert.equal((await f.a.sessionStore.byId(original.id)).tokens.refresh_token, "r1");
  resume.resolve(); assert.equal((await loggingOut).status, 200);
  await f.b.flushRevocations();
  assert.equal(await f.a.sessionStore.byId(original.id), null);
  assert.deepEqual(as.revoked, ["r1"]); assert.equal(as.live.size, 0, "r1 revoked: nothing is left alive");
});

test("if the rotated refresh cannot be saved, the old one is not repeated and the new one is revoked", async t => {
  const as = issuer(), f = await fixture(t, as.fetch), original = await f.a.sessionStore.create(tokens());
  const run = f.db.run;
  f.db.run = async (sql, params) => {
    if (sql.startsWith("UPDATE sessions SET tokens=$3")) throw new Error("synthetic database write outage after AS rotation");
    return run(sql, params);
  };
  const first = await f.request(f.a, original.cookie);
  assert.equal(first.status, 503); assert.equal(first.headers.get("set-cookie"), null, "a passing failure does not delete the cookie");
  f.db.run = run;
  // Without waiting for the lease: whoever could not save left it expired, and the other instance sees it as uncertain.
  const second = await f.request(f.b, original.cookie);
  assert.equal(second.status, 401);
  assert.deepEqual(as.sent, ["r0"], "the refresh already used is not sent again");
  assert.ok(as.revoked.includes("r1"), "the refresh that was not saved is revoked in the authorization server");
  await f.b.flushRevocations();
  assert.equal(as.live.size, 0); assert.equal(await f.a.sessionStore.byId(original.id), null);
});

test("saving held beyond the lease: the other instance closes without repeating and the late result is revoked", async t => {
  const as = issuer(), f = await fixture(t, as.fetch), original = await f.a.sessionStore.create(tokens());
  const reached = Promise.withResolvers(), resume = Promise.withResolvers(), run = f.db.run;
  f.db.run = async (sql, params) => {
    if (sql.startsWith("UPDATE sessions SET tokens=$3")) { reached.resolve(); await resume.promise; }
    return run(sql, params);
  };
  const first = f.request(f.a, original.cookie);
  await reached.promise;
  f.advance(31_000);
  const second = await f.request(f.b, original.cookie);
  assert.equal(second.status, 401, "lease expired with an owner: uncertain result");
  assert.deepEqual(as.sent, ["r0"]);
  resume.resolve(); f.db.run = run;
  assert.equal((await first).status, 401, "the session no longer exists: the late result does not bring it back");
  await f.a.flushRevocations(); await f.b.flushRevocations();
  assert.deepEqual(as.revoked.sort(), ["r0", "r1"]); assert.equal(as.live.size, 0);
  assert.equal(await f.a.sessionStore.byId(original.id), null);
});

test("ten revocations with slow sendings and two instances: each token is sent once", async t => {
  const calls = [], reached = Promise.withResolvers(), resume = Promise.withResolvers();
  let countA = 0, f;
  const token = options => new URLSearchParams(options.body).get("token");
  const fetchA = async (url, options) => {
    calls.push(["A", token(options)]); f.advance(19_000); countA++;
    if (countA === 4) { reached.resolve(); await resume.promise; }
    return Response.json({});
  };
  const fetchB = async (url, options) => { calls.push(["B", token(options)]); return Response.json({}); };
  f = await fixture(t, fetchA, fetchB);
  for (let n = 0; n < 10; n++) await f.a.sessionStore.queueRevoke({ id: "sintetica-" + n, tokens: tokens("r" + n) });
  const draining = f.a.flushRevocations(); await reached.promise;
  await f.b.flushRevocations(); resume.resolve(); await draining;
  await f.a.flushRevocations();
  const counts = new Map(); for (const [, value] of calls) counts.set(value, (counts.get(value) ?? 0) + 1);
  assert.equal(counts.size, 10); assert.deepEqual([...new Set(counts.values())], [1], JSON.stringify(calls));
  assert.equal((await f.a.sessionStore.pendingRevocations()).length, 0);
});

test("only the owner in force confirms or gives back a revocation", async t => {
  const f = await fixture(t, identity);
  await f.a.sessionStore.queueRevoke({ id: "sintetica", tokens: tokens("r9") });
  const row = await f.a.sessionStore.claimRevocation("dueño-a");
  f.advance(61_000);
  assert.ok(await f.b.sessionStore.claimRevocation("dueño-b"), "with the lease expired, another instance claims it");
  await f.a.sessionStore.revoked(row.id, "dueño-a"); await f.a.sessionStore.retryRevocation(row.id, "dueño-a");
  assert.equal((await f.db.query("SELECT lease_owner FROM revocations"))[0].lease_owner, "dueño-b", "the old owner does not touch it");
  await f.b.sessionStore.revoked(row.id, "dueño-b");
  assert.equal((await f.a.sessionStore.pendingRevocations()).length, 0);
});

test("answer lost after consuming r0: the lease is not released and the other instance does not repeat the refresh while it closes", async t => {
  const sent = [], live = new Set(["r0"]), reached = Promise.withResolvers(), resume = Promise.withResolvers();
  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname, form = new URLSearchParams(options.body);
    if (path === "/oauth/token") {
      const old = form.get("refresh_token"); sent.push(old);
      // The authorization server rotates and the answer is lost on the way: an uncertain result.
      if (live.delete(old)) { live.add("r1"); throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }); }
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    if (path === "/oauth/revoke") { live.delete(form.get("token")); return Response.json({}); }
    return identity();
  };
  const f = await fixture(t, fetchImpl), original = await f.a.sessionStore.create(tokens());
  const queue = f.a.sessionStore.queueRevoke.bind(f.a.sessionStore);
  f.a.sessionStore.queueRevoke = async session => { reached.resolve(); await resume.promise; return queue(session); };
  const first = f.request(f.a, original.cookie);
  await reached.promise; // A already knows it is uncertain and is withdrawing the session, stopped here.
  const second = await f.request(f.b, original.cookie);
  resume.resolve();
  assert.equal((await first).status, 401); assert.equal(second.status, 401);
  assert.deepEqual(sent, ["r0"], "the refresh already used is not sent again");
  assert.equal(await f.a.sessionStore.byId(original.id), null);
});

test("if the request never left, the lease is released and the next attempt refreshes", async t => {
  let down = true; const sent = [];
  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname;
    if (path === "/oauth/token") {
      if (down) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
      sent.push(new URLSearchParams(options.body).get("refresh_token"));
      return Response.json({ access_token: "a-r1", refresh_token: "r1", scope: "nexo", token_type: "Bearer", expires_in: 3600 });
    }
    return identity();
  };
  const f = await fixture(t, fetchImpl), original = await f.a.sessionStore.create(tokens());
  const first = await f.request(f.a, original.cookie);
  assert.equal(first.status, 503); assert.equal(first.headers.get("set-cookie"), null);
  down = false;
  assert.equal((await f.request(f.b, original.cookie)).status, 200);
  assert.deepEqual(sent, ["r0"]);
});
