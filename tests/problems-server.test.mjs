// Directly against the installed portal with its stock roles and no applications.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { tempDir } from "../test-support/tmp.mjs";
import { browsers } from "../test-support/work-browser.mjs";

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
async function world(t, { pages = false } = {}) {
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
  if (pages) {
    await db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [ids.noa, ids.olga]);
    const { build } = await import("../src/build.mjs");
    await build(dist);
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
    rename: async (who, name) => { await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [ids[who], name]); },
    restart: async () => { await close(server); await start(); },
    audit: async () => (await auditLog(db, { limit: 20, before: null })).entries.map(({ action, actor, target }) => ({ action, by: actor?.id, of: target?.id })) };
}

runCases(test, world, { timeout: 120_000 });

const chromium = browsers().find(engine => engine.name === "chromium, computer");
test("on an installation without applications, a teammate sends a screenshot and reads the resolution after a restart",
  { skip: chromium.launch ? false : "Chromium is not installed", timeout: 90_000 }, async t => {
    const portal = await world(t, { pages: true }), browser = await chromium.launch();
    t.after(() => browser.close());
    // Terminate HTTPS in Playwright. The portal supplies the sessions, pages, cookies and CSRF checks.
    async function open(who, width) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, locale: "es-ES", reducedMotion: "reduce" });
      page.setDefaultTimeout(10_000);
      const { cookie } = await portal.signedIn(who);
      await page.context().addCookies([{ name: "__Host-nexo", value: cookie.slice("__Host-nexo=".length), url: PUBLIC_ORIGIN + "/", secure: true, httpOnly: true }]);
      await page.route("**/*", async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== PUBLIC_ORIGIN) return route.abort();
        const headers = await request.allHeaders();
        const upstream = await fetch(portal.address() + url.pathname + url.search, {
          method: request.method(), redirect: "manual", body: request.postDataBuffer() ?? undefined,
          headers: Object.fromEntries(["cookie", "origin", "x-csrf-token", "content-type", "accept"].filter(h => headers[h]).map(h => [h, headers[h]])),
        });
        await route.fulfill({ status: upstream.status, headers: Object.fromEntries(upstream.headers), body: Buffer.from(await upstream.arrayBuffer()) });
      });
      return page;
    }
    // A changed status is already visible while the page is refreshing Inicio.
    // Leave the document and drain its HTTP requests before stopping the portal.
    async function leave(page) {
      await page.goto("about:blank");
      await page.unrouteAll({ behavior: "wait" });
      await page.close();
    }
    const member = await open("noa", 390), owner = await open("olga", 1440);
    const title = "No puedo abrir mi perfil", answer = "Ya se puede entrar.";
    const row = page => page.locator(".ok-row", { hasText: title });
    await member.goto(PUBLIC_ORIGIN + "/next/todo/");
    await member.getByRole("link", { name: "Contar un problema" }).click();
    const form = member.locator("dialog[open]");
    await form.getByLabel("Qué ha pasado").fill(title);
    await form.locator('input[type="file"]').setInputFiles({ name: "capture.png", mimeType: "image/png", buffer: png({ width: 2400, height: 600 }) });
    await form.getByRole("img", { name: "La captura que se enviará" }).waitFor();
    await form.getByRole("button", { name: "Enviar" }).click();
    await member.locator(".ok-done").getByText(title).waitFor();
    const list = await member.evaluate(async path => (await fetch(path)).json(), API);
    assert.equal(list.trial, undefined);
    const problems = PUBLIC_ORIGIN + "/next/guias/?ver=problemas";
    await owner.goto(PUBLIC_ORIGIN + "/next/");
    await row(owner).getByText("Lo cuenta").waitFor();
    await owner.goto(problems + "&abrir=" + list.items[0].id);
    const image = owner.locator(".ok-said-picture img");
    assert.equal(await image.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 1600);
    await owner.getByLabel(/^Contestar a /).fill(answer);
    await owner.getByRole("button", { name: "Está resuelto" }).click();
    await owner.locator(".ok-state-word", { hasText: "Resuelto" }).waitFor();
    await Promise.all([leave(member), leave(owner)]);
    await portal.restart();
    const reader = await open("noa", 390);
    await reader.goto(PUBLIC_ORIGIN + "/next/?ver=llegado");
    await row(reader).getByText("lo da por resuelto").waitFor();
    await reader.goto(problems);
    const seen = reader.waitForResponse("**/seen");
    await row(reader).locator(".ok-row-main").click();
    assert.equal((await seen).status(), 200);
    await reader.locator(".ok-said[data-fresh]").getByText(answer).waitFor();
    await reader.locator(".ok-said-picture img").evaluate(img => img.decode());
    await leave(reader);
    assert.equal(await portal.outside(), 0);
  });
