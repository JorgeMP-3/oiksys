// The problems people tell, kept by the portal: the cases of the contract against the real server, its database and its
// sessions, in a company that has just been installed: no Plane, no mail and no application. They are skipped until
// src/problems.mjs exists. What the cases ask of the portal without HTTP (`world`) is proved before that, with the answers of
// the examples in front of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/clinic", import.meta.url));
const { createBffServer } = await import("../src/server.mjs"), { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs"), { INSTALLATION, SERVICES } = await import("../src/installation.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs"), { auditLog } = await import("../src/audit-log.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
const { testDb } = await import("../test-support/pg.mjs"), { tempDir } = await import("../test-support/tmp.mjs"), { CASES, runCases } = await import("../test-support/problems-cases.mjs");
const { problemsRoute } = await import("../deploy/problems-demo.mjs"), { API } = await import("../public/_frame/v1/problems-model.js");

const SERVER = existsSync(new URL("../src/problems.mjs", import.meta.url)), DAY = 86_400_000, issuer = INSTALLATION.loginIssuer;
const NAMES = { olga: "Olga Ejemplo", luis: "Luis Ejemplo", noa: "Noa Ejemplo", nuria: "Nuria Ejemplo", clara: "Clara Ejemplo", bruno: "Bruno Ejemplo" };
const close = (server) => new Promise((done) => { server.close(done); server.closeAllConnections(); });
async function listen(server) { server.listen(0, "127.0.0.1"); await once(server, "listening"); return `http://127.0.0.1:${server.address().port}`; }

/** A company with two who administer (olga, its owner, and luis), two who do not, a guest, and somebody nobody has classified. */
async function world(t, { front = false } = {}) {
  let ahead = 0, asked = 0, server, base, sessions = new Map();
  const now = () => Date.now() + ahead, db = await testDb(t), dist = await tempDir(t, "problems-"), key = randomBytes(32), ids = Object.fromEntries(Object.keys(NAMES).map((who) => [who, randomUUID()]));
  const identities = new IdentityMap({ db });
  await identities.firstOwner(issuer, "olga", ids.olga);
  for (const [who, name] of Object.entries(NAMES)) {
    if (who !== "olga") {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [ids[who]]);
      await identities.bind(db, issuer, who, ids[who], ids.olga);
      if (who !== "bruno") await db.run("INSERT INTO local_membership VALUES ($1,$2)", [ids[who], who === "clara" ? "client" : "team"]);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [ids[who], name]);
  }
  const admin = async (who, is) => { await db.run("DELETE FROM role_assignments WHERE user_id=$1", [ids[who]]); if (is) await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [ids[who], ids.olga]); };
  await admin("luis", true);
  async function start() {
    server = createBffServer({ key, dist, ownerIds: [ids.olga], matrix: MATRIX, membershipMode: "1", clientsPanel: "1", accountsGateway: { send: async () => ({ ok: true }) }, search: true, oidc: { signIn: true, client: { issuer } } },
      { db, now, fetchImpl: async () => { asked++; throw new Error("Nothing goes outside"); } });
    assert.ok(await server.membershipReady);
    base = await listen(server);
  }
  await start();
  t.after(() => close(server));
  let at = () => base;
  if (front) {
    const desk = problemsRoute({ transport: { upstreamCookie: (cookie) => cookie ?? "", failure: () => null }, base, db, now });
    const examples = createServer((req, res) => desk(req, res, new URL(req.url, "http://localhost")).catch((error) => { console.error(error); res.destroy(); })), own = await listen(examples);
    t.after(() => close(examples));
    at = (path) => (path.startsWith(API) ? own : base);
  }
  /** Signs in once, and again after a jump in time or a closed account. The origin is the portal's own. */
  async function signedIn(who) {
    if (who === "nobody") return {};
    if (!sessions.has(who)) sessions.set(who, (async () => {
      const { cookie } = await server.sessionStore.create({ provider: "oidc", issuer, subject: who, user: { id: ids[who] }, name: NAMES[who], mfa: true }, DAY), sent = "__Host-nexo=" + cookie;
      const session = await (await fetch(base + "/auth/session", { headers: { cookie: sent } })).json();
      return { cookie: sent, "x-csrf-token": session.csrf_token ?? "" };
    })());
    return sessions.get(who);
  }
  async function ask(who, method, path, body, headers = {}) {
    const { cookie = "", "x-csrf-token": token = "" } = await signedIn(who), to = at(API + path);
    const answer = await fetch(to + API + path, { method, headers: { cookie, ...(body !== undefined && { origin: to === base ? PUBLIC_ORIGIN : to, "content-type": "application/json", "x-csrf-token": token }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const bytes = Buffer.from(await answer.arrayBuffer());
    return { status: answer.status, headers: answer.headers, bytes, body: /json/.test(answer.headers.get("content-type") ?? "") ? JSON.parse(bytes) : null };
  }
  return { ids, admin, outside: async () => asked,
    as: async (who) => { await signedIn(who); return { get: (path) => ask(who, "GET", path), post: (path, body, headers) => ask(who, "POST", path, body, headers) }; },
    pass: async (ms) => { ahead += ms; sessions = new Map(); },
    account: async (who, open) => { await identities.setStatus(ids[who], open ? "active" : "disabled", ids.olga); if (open) sessions.delete(who); },
    rename: async (who, name) => { await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [ids[who], name]); },
    restart: front ? null : async () => { await close(server); await start(); },
    audit: front ? null : async () => (await auditLog(db, { limit: 20, before: null })).entries.map(({ action, actor, target }) => ({ action, by: actor?.id, of: target?.id })) };
}

test("what the cases ask of the portal can be done: classify, promote, close an account, rename and let time go by", { timeout: 120_000 }, async (t) => {
  assert.deepEqual(SERVICES, { plane: false, correo: false, vault: false });
  for (const name of ["nobody from outside tells, reads or changes one", "whoever starts administering finds what was told before, and who stops keeps only their own", "what somebody told stays when they leave, and nobody waits for them", "each one is called as they are called today, and never by their address", "the picture of a solved one goes after 90 days, and its text stays", "nothing of it leaves the installation"])
    await t.test(name, async (own) => { await CASES.find(([one]) => one === name)[1](await world(own, { front: true })); });
});

runCases(test, world, { skip: SERVER ? false : "src/problems.mjs does not exist yet: the portal does not keep the problems", timeout: 120_000 });
