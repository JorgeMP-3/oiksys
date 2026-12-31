// Directly against the installed portal with its stock roles and no applications.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { tempDir } from "../test-support/tmp.mjs";

const installation = await tempDir({ after }, "empty-installation-");
for (const name of ["site.json", "news.json"]) await copyFile(new URL(`../deploy/workshop/${name}`, import.meta.url), join(installation, name));
await copyFile(new URL("../deploy/server/roles.json", import.meta.url), join(installation, "roles.json"));
process.env.OIKSYS_INSTALLATION_DIR = installation;
const { createBffServer } = await import("../src/server.mjs"), { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs"), { INSTALLATION, SERVICES } = await import("../src/installation.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs"), { auditLog } = await import("../src/audit-log.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
const { testDb } = await import("../test-support/pg.mjs"), { png, runCases } = await import("../test-support/problems-cases.mjs");
const { API } = await import("../public/_frame/v1/problems-model.js");

const DAY = 86_400_000, issuer = INSTALLATION.loginIssuer;
const NAMES = { olga: "Olga Ejemplo", luis: "Luis Ejemplo", noa: "Noa Ejemplo", nuria: "Nuria Ejemplo", clara: "Clara Ejemplo", bruno: "Bruno Ejemplo" };
const close = server => new Promise(done => server.close(done));
async function listen(server) { server.listen(0, "127.0.0.1"); await once(server, "listening"); return `http://127.0.0.1:${server.address().port}`; }

/** A company with two who administer (olga, its owner, and luis), two who do not, a guest, and somebody nobody has classified. */
async function world(t) {
  assert.deepEqual(SERVICES, { plane: false, correo: false, vault: false });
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
    const { cookie = "", "x-csrf-token": token = "" } = await signedIn(who);
    const answer = await fetch(base + API + path, { method, headers: { cookie, ...(body !== undefined && { origin: PUBLIC_ORIGIN, "content-type": "application/json", "x-csrf-token": token }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const bytes = Buffer.from(await answer.arrayBuffer());
    return { status: answer.status, headers: answer.headers, bytes, body: /json/.test(answer.headers.get("content-type") ?? "") ? JSON.parse(bytes) : null };
  }
  return { ids, admin, signedIn, address: () => base, outside: async () => asked,
    as: async (who) => { await signedIn(who); return { get: (path) => ask(who, "GET", path), post: (path, body, headers) => ask(who, "POST", path, body, headers) }; },
    pass: async (ms) => { ahead += ms; sessions = new Map(); },
    account: async (who, open) => { await identities.setStatus(ids[who], open ? "active" : "disabled", ids.olga); if (open) sessions.delete(who); },
    member: async (who, type) => { await db.run("UPDATE local_membership SET member_type=$2 WHERE user_id=$1", [ids[who], type]); },
    rename: async (who, name) => { await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [ids[who], name]); },
    restart: async () => { await close(server); await start(); },
    audit: async () => (await auditLog(db, { limit: 20, before: null })).entries.map(({ action, actor, target }) => ({ action, by: actor?.id, of: target?.id })) };
}

runCases(test, world, { timeout: 120_000 });

test("whoever loses the permission while their picture is being drawn keeps nothing of it", async (t) => {
  const { problemStore } = await import("../src/problems.mjs"), db = await testDb(t), store = problemStore(db, Date.now), noa = { id: randomUUID(), display_name: "Noa Ejemplo", is_guest: false };
  const send = (answers, picture) => { const asked = []; return store.perform("POST", "", new URLSearchParams(), { request_id: randomUUID(), kind: "problem", title: "No carga", picture }, noa, () => { asked.push(1); return answers[asked.length - 1]; }).then(({ status }) => [status, asked.length]); };
  const yes = { can_manage_roles: false }, picture = { png: png().toString("base64") }, kept = async () => (await db.query("SELECT (SELECT count(*)::int FROM problems) AS problems, (SELECT count(*)::int FROM problem_pictures) AS pictures"))[0];
  assert.deepEqual([await send([yes, null], picture), await kept()], [[403, 2], { problems: 0, pictures: 0 }]);
  assert.deepEqual([await send([yes, yes], picture), await kept()], [[201, 2], { problems: 1, pictures: 1 }]);
  assert.deepEqual(await send([null], picture), [403, 1], "it is not drawn for who may not send it");
  assert.deepEqual(await send([yes], null), [201, 1], "with no picture nothing is looked at twice");
});
