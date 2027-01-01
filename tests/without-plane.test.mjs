// Load the BFF in the workshop installation. Node's test runner isolates each test file in its own process.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { join } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { tempDir } from "../test-support/tmp.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { build } = await import("../src/build.mjs");
const { loadConfig } = await import("../src/config.mjs");
const { INSTALLATION, SITE, SERVICES, installationAddresses } = await import("../src/installation.mjs");
const { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs");
const { OidcError } = await import("../src/auth-oidc/client.mjs");
const { issueForInstallation } = await import("../src/auth-oidc/emergency.mjs");
const { APPS, APP_ACTIONS, parseServices, tokenHash } = await import("../src/permissions.mjs");
const { ClientRegistry } = await import("../src/clients.mjs");
const { guestView } = await import("../public/_frame/v1/guest-model.js");
const { createBffServer } = await import("../src/server.mjs");
const { testDb } = await import("../test-support/pg.mjs");
const owner = randomUUID(), issuer = INSTALLATION.loginIssuer;
const installed = { plane: false, correo: false, vault: false };

test("the workshop session lasts through the next day", async t => {
  const { checkDemoSession } = await import("../test-support/demo-session.mjs");
  const { startWorkshop } = await import("../deploy/workshop/server.mjs");
  await checkDemoSession(t, startWorkshop);
});

test("a standalone installation keeps its separate per-client directory read permission", () => {
  assert.deepEqual(APPS[0], { id: "clientes", label: "Clientes", por_cliente: true });
  assert.deepEqual(APP_ACTIONS.clientes, ["leer"]);
  assert.equal(APPS.filter(app => app.id === "clientes").length, 1);
});

test("only omission switches off an integration and a configured Plane still needs a workspace", () => {
  assert.deepEqual(SERVICES, installed);
  for (const value of ["", null, "http://insecure.example", "https://bad.example/path"]) {
    for (const key of ["correoUrl", "vaultUrl"]) assert.throws(() => installationAddresses({ ...SITE, [key]: value }));
    assert.throws(() => installationAddresses({ ...SITE, installation: { ...SITE.installation, plane: value } }));
  }
  const installation = { ...SITE.installation, plane: "https://tasks.example", vista: "https://vista.example" };
  const mcpUrl = "https://agents.example/mcp";
  assert.throws(() => installationAddresses({ ...SITE, installation, mcpUrl }), /workspaceSlug/);
  assert.equal(installationAddresses({ ...SITE, installation, mcpUrl, workspaceSlug: "shop" }).plane, installation.plane);
});

test("an accounts service with no page for the second factor: nothing offers one", async () => {
  assert.equal(SITE.installation.secondFactor, false);
  assert.equal(INSTALLATION.secondFactor, null);
  const { profilePage } = await import("../src/render-profile.mjs"), { interfaceGuidePage } = await import("../src/render-frame-guide.mjs");
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  assert.doesNotMatch(profilePage({ site: SITE, lockup: "" }), /data-ok-second-factor|segundo-factor/);
  assert.doesNotMatch(interfaceGuidePage({ site: SITE, lockup: "", matrix }), /segundo factor/i);
  const settings = { ...SITE.installation };
  delete settings.secondFactor;
  assert.match(installationAddresses({ ...SITE, installation: settings }).secondFactor, /^https:/);
  assert.throws(() => installationAddresses({ ...SITE, installation: { ...settings, secondFactor: "no" } }), /secondFactor/);
});

async function configFor(t) {
  const dir = await tempDir(t, "own-login-"), env = { OIKSYS_OIDC_ENTRADA: "1", OIKSYS_DIST_DIR: dir };
  for (const [file, value] of Object.entries({
    OIKSYS_TOKEN_KEY_FILE: randomBytes(32), OIKSYS_OWNER_IDS_FILE: JSON.stringify([owner]),
    OIKSYS_PG_PASSWORD_FILE: randomBytes(32).toString("hex"), OIKSYS_OIDC_CLIENT_SECRET_FILE: randomBytes(32).toString("hex"),
  })) {
    env[file] = join(dir, file);
    await writeFile(env[file], value, { mode: 0o600 });
  }
  await assert.rejects(loadConfig({ ...env, OIKSYS_OIDC_ENTRADA: "0" }), /Enable OIDC/);
  await assert.rejects(loadConfig({ ...env, OIKSYS_BFF_PLANE_AUTOLINK: "1" }), /require installation.plane/);
  const config = await loadConfig(env);
  assert.deepEqual([config.secret, config.workspace, config.membershipMode, config.clientsPanel],
    [undefined, null, "1", "1"]);
  return config;
}

test("own login checks the directory, owner MFA, current classification and per-client permissions on every request", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db });
  await build(join(config.dist, "published"));
  config.dist = join(config.dist, "published");
  await map.firstOwner(issuer, "initial", owner);
  await assert.rejects(map.firstOwner(issuer, "other", randomUUID()), /directory_not_empty/);
  const worker = (await map.createUser(issuer, "joiner", owner)).id;
  // Even an old non-guest row and an existing grant cannot classify someone.
  await db.run("INSERT INTO identities VALUES ($1,'Mateo',false)", [worker]);
  const registry = new ClientRegistry(db);
  const one = await registry.create(owner, { name: "First" }, async () => true);
  const two = await registry.create(owner, { name: "Second" }, async () => true);
  for (const [person, client] of [[owner, one], [worker, two]])
    await db.run("INSERT INTO permisos_persona VALUES ($1,'clientes','leer',$2,$3,0)", [person, JSON.stringify([client.id]), owner]);

  // The fake issuer supplies the claims. Flow state, cookies, callback and permissions use the production BFF.
  let claims;
  config.oidc.client = { issuer, authorizationUrl: ({ state }) => "/callback?" + new URLSearchParams({ state }), exchange: async () => claims };
  config.search = true;
  const credential = randomBytes(32).toString("hex");
  config.identity = { signer: {}, isInternalRequest: async (req, purpose) => purpose === "proxy" };
  config.permissions = { services: parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(credential), apps: ["clientes"] } })) };
  const external = [];
  const server = createBffServer(config, { db, fetchImpl: async url => { external.push(url); throw new Error("external request"); } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const get = (path, cookie = "") => fetch(base + path, { redirect: "manual", headers: { cookie } });
  async function login(subject, mfa = true, refused = "") {
    claims = { issuer, subject, name: "Lucía", mfa };
    const start = await get("/auth/oidc/login");
    assert.equal(start.status, 302);
    const state = new URL(start.headers.get("location"), base).searchParams.get("state");
    const result = await get("/auth/oidc/callback?" + new URLSearchParams({ state, code: "example" }),
      start.headers.get("set-cookie").split(";")[0]);
    if (refused) return assert.equal(result.headers.get("location"), "/?aviso=" + refused);
    const cookie = result.headers.getSetCookie().find(c => c.startsWith("__Host-nexo="));
    assert.ok(cookie);
    return cookie.split(";")[0];
  }
  const session = async cookie => (await get("/auth/session", cookie)).json();
  const clients = async cookie => (await (await get("/api/bff/v1/my-clients", cookie)).json()).clients.map(c => c.id);
  assert.deepEqual(await (await get("/auth/metodos")).json(), { plane: false, propio: true, unico: true });
  await login("stranger", true, "sin-vinculo");
  await login("initial", false, "segundo-factor");
  const admin = await login("initial"), employee = await login("joiner");
  const who = await session(admin);
  assert.deepEqual(who.installed, installed);
  assert.equal((await (await get("/manifest.webmanifest", admin)).json()).start_url, "./next/");
  const adminPage = await get("/equipo/", admin);
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /data-ok-admin/);
  // The foot of the phone stays put when somebody changes their menu, also without Plane.
  const views = (path, method, body) => fetch(base + "/api/views/v1" + path, { method, body: JSON.stringify(body),
    headers: { origin: INSTALLATION.origin, cookie: admin, "content-type": "application/json", "x-csrf-token": who.csrf_token } });
  const menu = async () => Array.from((await (await get("/next/todo/", admin)).text()).split('<nav class="ok-bar"')[1].split("</nav>")[0].matchAll(/href="([^"]+)"/g), link => link[1]);
  assert.deepEqual(await menu(), ["/next/", "/next/clientes/", "/next/todo/"]);
  const saved = await views("", "POST", { name: "Mi menú", description: "", shared: false, menu: ["home"], inicio: [] });
  assert.equal(saved.status, 201);
  assert.equal((await views("/active", "PUT", { view_id: (await saved.json()).view.id })).status, 200);
  assert.deepEqual(await menu(), ["/next/", "/next/clientes/", "/next/todo/"]);
  for (const [path, status] of [["/equipo/", 403], ["/next/unknown/", 404]]) {
    const page = await fetch(base + path, { headers: { cookie: employee, accept: "text/html" } });
    assert.equal(page.status, status);
    assert.equal(page.headers.get("cache-control"), "private, no-store");
    const html = await page.text();
    assert.match(html, status === 403 ? /No tienes permiso para entrar aquí/ : /Esta página no existe/);
    assert.match(html, status === 403 ? /Pídeselo y vuelve a Inicio\./ : /Vuelve a Inicio\./);
    assert.match(html, status === 403 ? /<main class="ok-outside">[\s\S]*<a class="ok-btn is-primary" href="\/">Volver a Inicio<\/a>/ : /<main class="ok-outside">[\s\S]*<a class="ok-btn is-primary" href="\/">Ir a Inicio<\/a>/);
    assert.doesNotMatch(html, /data-ok-menu|data-ok-admin|\bPlane\b/);
  }
  assert.equal((await get("/api/admin/invitations", admin)).status, 404);
  assert.equal(who.capabilities.invitations, false);
  assert.equal(who.user.is_owner, true);
  const guest = await session(employee);
  assert.equal(guest.user.is_guest, true);
  // Somebody not yet of the team gets the one page of a guest, at any address, and it speaks of no Plane.
  for (const path of ["/next/", "/next/clientes/", "/equipo/"]) {
    const page = await get(path, employee), html = await page.text();
    if (path === "/equipo/" && page.status !== 200) { assert.equal(page.status, 403); continue; }
    assert.match(html, /<div class="ok-guest" data-ok-guest data-ok-plane="">/, path);
    assert.doesNotMatch(html, /data-ok-menu|data-ok-admin|Plane/, path);
  }
  assert.equal(guestView(guest).kind, "pending", "nobody has confirmed them yet");
  // A standalone owner has no legacy team flag. The command and the redemption route must agree.
  assert.equal((await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [owner]))[0].is_guest, true);
  const { code } = await issueForInstallation(db, config, owner);
  await assert.rejects(issueForInstallation(db, config, worker), /does not administer/);
  const redeem = () => fetch(base + "/auth/callback", { method: "POST",
    headers: { origin: INSTALLATION.origin, "content-type": "application/json" }, body: JSON.stringify({ emergency: code }) });
  const recovery = await redeem();
  assert.equal(recovery.status, 200);
  const recovered = await session(recovery.headers.get("set-cookie").split(";")[0]);
  assert.equal(recovered.user.can_manage_roles, true);
  assert.equal((await redeem()).status, 400);
  assert.equal((await session(employee)).user.is_guest, true);
  for (const path of ["/auth/login", "/api/webs", "/auth/plane/connect", "/auth/callback", "/api/sections/plan", "/api/bff/v1/my-pieces"])
    assert.equal((await get(path, admin)).status, 404, path);
  assert.equal((await get("/api/bff/v1/my-clients", employee)).status, 403);
  const classify = async (member_type, user_id = worker, cookie = admin) => fetch(base + "/api/admin/membership", { method: "PUT",
    headers: { origin: INSTALLATION.origin, cookie, "content-type": "application/json", "x-csrf-token": (await session(cookie)).csrf_token },
    body: JSON.stringify({ user_id, member_type }) });
  const { people } = await (await get("/api/admin/membership", admin)).json();
  assert.equal(people.find(p => p.user_id === owner).is_owner, true);
  assert.equal(people.find(p => p.user_id === worker).is_owner, false);
  assert.equal((await classify("client", owner)).status, 400);
  assert.equal((await classify("team")).status, 200);
  assert.equal((await session(employee)).user.is_guest, false);
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [worker, owner]);
  assert.equal((await session(employee)).user.can_manage_roles, true);
  assert.equal((await classify("client", owner, employee)).status, 400);
  assert.equal((await session(admin)).user.can_manage_roles, true);
  assert.deepEqual(await db.query("SELECT * FROM local_membership_audit WHERE user_id=$1 AND new_type='client'", [owner]), []);
  await db.run("DELETE FROM role_assignments WHERE user_id=$1", [worker]);
  assert.deepEqual(await clients(admin), [one.id]);
  assert.deepEqual(await clients(employee), [two.id]);
  const permissions = await (await get("/api/bff/v1/my-permissions", employee)).json();
  const directory = permissions.apps.find(app => app.id === "clientes");
  assert.deepEqual(directory.actions.editar, { all: false, clients: [] });
  assert.deepEqual(directory.actions.borrar, { all: false, clients: [] });
  // The search gives up on a source after a second and says so. A busy machine is not what is tested here.
  const search = async text => {
    for (let left = 10; ; left--) {
      const [source] = (await (await get("/api/bff/v1/buscar?fuentes=clientes&q=" + text, employee)).json()).fuentes;
      if (source.estado === "ok") return source;
      assert.ok(left, "the search never answered in time");
    }
  };
  assert.deepEqual((await search("First")).resultados, []);
  assert.equal((await search("Second")).resultados[0].url, "/next/clientes/?cliente=" + two.id);
  const connector = async (person, client) => {
    const params = new URLSearchParams({ persona: person, app: "clientes", accion: "leer", cliente: client });
    const answer = await fetch(base + "/internal/permisos/v1/comprobar?" + params, { headers: { authorization: "Bearer " + credential } });
    assert.equal(answer.status, 200);
    return (await answer.json()).permitido;
  };
  for (const id of [owner, worker]) for (const client of [one, two])
    assert.equal(await connector(id, client.id), (id === owner) === (client === one));
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [worker, owner]);
  assert.equal((await classify("client")).status, 200);
  await assert.rejects(issueForInstallation(db, config, worker), /does not administer/);
  assert.equal((await session(employee)).user.is_guest, true);
  assert.equal(await connector(worker, two.id), false);
  await db.run("UPDATE local_membership_mode SET mode='0' WHERE id=1");
  assert.equal((await get("/auth/session", employee)).status, 503);
  await assert.rejects(issueForInstallation(db, config, owner), /membership_mode_unavailable/);
  await db.run("UPDATE local_membership_mode SET mode='1' WHERE id=1");
  await map.setStatus(worker, "disabled", owner);
  assert.equal((await get("/auth/session", employee)).status, 401);
  assert.deepEqual(external, []);
});

test("going on with an invitation closes the portal of whoever was here, and only the accounts service can ask for it", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db });
  await map.firstOwner(issuer, "initial", owner);
  const secret = await readFile(join(config.dist, "OIKSYS_OIDC_CLIENT_SECRET_FILE"), "utf8");
  const server = createBffServer(config, { db, fetchImpl: async () => { throw new Error("external request"); } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const get = (path, cookie = "") => fetch("http://127.0.0.1:" + server.address().port + path, { redirect: "manual", headers: { cookie } });
  const open = async provider => "__Host-nexo=" + (await server.sessionStore.create({ provider, issuer, subject: "initial",
    user: { id: owner }, name: "Olga", mfa: true })).cookie;
  const sign = (state, key = secret) => createHmac("sha256", key).update("leave:" + state).digest("hex");
  const leave = (state, proof) => "/auth/oidc/leave?" + new URLSearchParams({ state, proof });
  const until = seconds => Math.floor(Date.now() / 1000) + seconds + "." + randomBytes(32).toString("base64url");
  const here = await open("oidc"), elsewhere = await open("oidc"), state = until(300);

  // Nobody else signs a person out with a link, and an old or altered one does nothing either.
  const old = until(-1), other = until(300);
  for (const path of ["/auth/oidc/leave", leave(state, ""), leave(state, sign(state, "x".repeat(32))), leave(other, sign(state)),
    leave(old, sign(old)), leave("https://elsewhere.example/", sign("https://elsewhere.example/"))]) {
    const refused = await get(path, here);
    assert.deepEqual([refused.status, refused.headers.get("location"), refused.headers.getSetCookie()], [400, null, []]);
  }
  assert.equal((await get("/auth/session", here)).status, 200);

  // A sign-in that the person before left halfway in another tab ends too.
  const started = await get("/auth/oidc/login", here), flow = started.headers.get("set-cookie").split(";")[0];
  const pending = new URL(started.headers.get("location")).searchParams.get("state");
  const left = await get(leave(state, sign(state)), here + "; " + flow);
  assert.equal(left.status, 303);
  assert.equal(left.headers.get("location"), INSTALLATION.login + "/if/flow/company-activate/?" + new URLSearchParams({ state }));
  assert.deepEqual(left.headers.getSetCookie().map(value => value.split(";")[0]), ["__Host-nexo=", "__Host-nexo-flow="]);
  assert.equal((await get("/auth/session", here)).status, 401);
  const back = "/auth/oidc/callback?" + new URLSearchParams({ state: pending, code: "example" });
  assert.equal((await get("/auth/session", elsewhere)).status, 200, "their other devices stay as they were");

  // Whoever comes back with it, or with one that a second tab replaced, reads what to do. Over somebody's open session
  // they do not: that page would be the home of the other person.
  const second = (await get("/auth/oidc/login")).headers.get("set-cookie").split(";")[0];
  for (const cookie of [flow, second, ""]) {
    const unfinished = await get(back, cookie);
    assert.deepEqual([unfinished.status, unfinished.headers.get("location")], [303, "/?aviso=entrada-sin-acabar"]);
    assert.deepEqual(unfinished.headers.getSetCookie().map(value => value.split(";")[0]), ["__Host-nexo-flow="]);
  }
  const over = await get(back, elsewhere + "; " + second);
  assert.deepEqual([over.status, over.headers.get("location")], [400, null]);
  assert.equal((await get("/auth/session", elsewhere)).status, 200);

  // With no session, or with an emergency one that the accounts service never knew of, it ends the same way.
  const emergency = await open("emergency");
  for (const cookie of ["", emergency]) assert.equal((await get(leave(state, sign(state)), cookie)).status, 303);
  assert.equal(await server.sessionStore.get(emergency.split("=")[1]), null);
});

test("only a successful sign-in remembers the device choice and a password clears it", async t => {
  const db = await testDb(t), config = await configFor(t);
  await new IdentityMap({ db }).firstOwner(issuer, "initial", owner);
  let claims;
  config.oidc.client = { issuer, authorizationUrl: ({ state, preferFace }) => "/callback?" + new URLSearchParams({ state, preferFace }),
    exchange: async () => claims };
  config.accountsGateway = { send: async () => ({ ok: true }) };
  const server = createBffServer(config, { db });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const get = (path, cookie) => fetch(base + path, { redirect: "manual", headers: { cookie } });
  const note = "__Host-nexo-face=1";
  async function begin(cookie, preferred) {
    const start = await get("/auth/oidc/login?oiksys_face=1", cookie);
    const params = new URL(start.headers.get("location"), base).searchParams;
    assert.equal(params.get("preferFace"), String(preferred));
    const flow = start.headers.get("set-cookie").split(";")[0];
    return () => get("/auth/oidc/callback?" + new URLSearchParams({ state: params.get("state"), code: "example" }),
      [cookie, flow].filter(Boolean).join("; "));
  }
  const preference = response => response.headers.getSetCookie().find(c => c.startsWith("__Host-nexo-face="));
  assert.equal((await get("/auth/session", note)).status, 401);
  await begin(note + "; " + note, false);
  await begin("__Host-nexo-face=other", false);
  claims = { issuer, subject: "unknown", usedPasskey: true, mfa: true };
  const refused = await begin("", false);
  const response = await refused();
  assert.equal(response.headers.get("location"), "/?aviso=sin-vinculo");
  assert.equal(preference(response), undefined);
  claims = { ...claims, subject: "initial" };
  const face = await begin("", false);
  assert.equal(preference(await face()), note + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000");
  claims.usedPasskey = false;
  const password = await begin(note, true);
  assert.equal(preference(await password()), "__Host-nexo-face=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
  // Another tab could have set the preference while this sign-in was in flight.
  const firstPassword = await begin("", false);
  assert.equal(preference(await firstPassword()), "__Host-nexo-face=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
});

test("an account that lost its access does not keep the browser for itself", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db }), sid = "a".repeat(64), orders = [];
  await map.firstOwner(issuer, "initial", owner);
  let claims, answer = async () => ({ ok: true });
  config.oidc.client = { issuer, authorizationUrl: ({ state }) => "/callback?" + new URLSearchParams({ state }), exchange: async () => claims };
  config.accountsGateway = { send: (...order) => { orders.push(order); return answer(); } };
  const server = createBffServer(config, { db, fetchImpl: async () => { throw new Error("external request"); } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const get = (path, cookie = "") => fetch("http://127.0.0.1:" + server.address().port + path, { redirect: "manual", headers: { cookie } });
  async function login(subject) {
    claims = { issuer, subject, name: "Lucía", mfa: true, sid };
    const start = await get("/auth/oidc/login");
    const state = new URL(start.headers.get("location"), "http://example.test").searchParams.get("state");
    return get("/auth/oidc/callback?" + new URLSearchParams({ state, code: "example" }), start.headers.get("set-cookie").split(";")[0]);
  }
  assert.equal((await login("initial")).headers.get("location"), "/");
  assert.deepEqual(orders, []);
  for (const reply of [answer, async () => { throw new Error("iam_unavailable"); }]) {
    answer = reply;
    const refused = await login("stranger");
    assert.deepEqual([refused.status, refused.headers.get("location")], [303, "/?aviso=sin-vinculo"]);
    assert.ok(!refused.headers.getSetCookie().some(value => value.startsWith("__Host-nexo=")));
    assert.deepEqual(orders.splice(0), [["logout", { subject: "stranger", sid }]]);
  }

  // When the accounts service does not answer the last request of a sign-in, the person can press «Entrar» again.
  config.oidc.client.exchange = async () => { throw new OidcError(503); };
  const unanswered = await login("initial");
  assert.deepEqual([unanswered.status, unanswered.headers.get("location")], [303, "/?aviso=entrada-sin-acabar"]);
  assert.ok(!unanswered.headers.getSetCookie().some(value => value.startsWith("__Host-nexo=")));
});

test("a guest invitation is never a team account, even before delivery or after a first sign-in", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db });
  await map.firstOwner(issuer, "initial", owner);
  const subject = randomUUID();
  let invitation;
  config.oidc.client = { issuer, authorizationUrl: ({ state }) => "/callback?" + new URLSearchParams({ state }),
    exchange: async () => ({ issuer, subject, name: "Inés Oliva", mfa: false }) };
  config.accountsGateway = { send: async (operation, body) => {
    assert.equal(operation, "invitar");
    invitation = body.solicitud;
    assert.equal(body.admin, false);
    return { subject };
  } };
  const server = createBffServer(config, { db });
  assert.equal(await server.membershipReady, true);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const login = await server.sessionStore.create({ provider: "oidc", issuer, subject: "initial", user: { id: owner }, mfa: true });
  const cookie = "__Host-nexo=" + login.cookie;
  const { csrf_token } = await (await fetch(base + "/auth/session", { headers: { cookie } })).json();
  // Without the second factor the invitation is refused, and the answer says that it is for that.
  const plain = await server.sessionStore.create({ provider: "oidc", issuer, subject: "initial", user: { id: owner }, mfa: false });
  const refused = await fetch(base + "/api/admin/invitations", { method: "POST",
    headers: { cookie: "__Host-nexo=" + plain.cookie, origin: INSTALLATION.origin, "content-type": "application/json", "x-csrf-token": plain.csrf },
    body: JSON.stringify({ nombre: "Inés Oliva", correo: "ines@veta.example", role: "client" }) });
  assert.deepEqual([refused.status, await refused.json()], [403, { error: { code: "mfa_required" } }]);
  const response = await fetch(base + "/api/admin/invitations", { method: "POST",
    headers: { cookie, origin: INSTALLATION.origin, "content-type": "application/json", "x-csrf-token": csrf_token },
    body: JSON.stringify({ nombre: "Inés Oliva", correo: "ines@veta.example", role: "client" }) });
  assert.equal(response.status, 202);
  const { id, user_id: created } = await response.json();
  assert.equal(id, invitation);
  assert.deepEqual(await db.query("SELECT new_type FROM local_membership_audit WHERE user_id=$1", [created]), [{ new_type: "client" }]);
  assert.equal((await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [created]))[0].is_guest, true);
  assert.deepEqual(await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [created]), []);
  const start = await fetch(base + "/auth/oidc/login", { redirect: "manual" });
  const state = new URL(start.headers.get("location"), base).searchParams.get("state");
  const callback = await fetch(base + "/auth/oidc/callback?" + new URLSearchParams({ state, code: "example" }),
    { redirect: "manual", headers: { cookie: start.headers.get("set-cookie").split(";")[0] } });
  const sessionCookie = callback.headers.getSetCookie().find(c => c.startsWith("__Host-nexo="));
  assert.ok(sessionCookie);
  const guest = path => fetch(base + path, { headers: { cookie: sessionCookie.split(";")[0] } });
  const { user } = await (await guest("/auth/session")).json();
  assert.deepEqual([user.id, user.is_guest, user.role], [created, true, "client"]);
  for (const path of ["/api/bff/v1/my-clients", "/api/admin/membership"])
    assert.equal((await guest(path)).status, 403);
});

test("a disabled invitee configured as a second owner can be reactivated after gateway confirmation", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db });
  const primary = randomUUID(), subject = randomUUID(), invitation = randomUUID();
  await map.firstOwner(issuer, primary, owner);
  const { id } = await map.createUser(issuer, subject, owner);
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
  await db.run(`INSERT INTO invitations (id,user_id,name,email,role,actor,subject,operation_id,state,next_attempt,created,updated)
    VALUES ($1,$2,'Second','second@veta.example','admin',$3,$4,$1,'sent',0,0,0)`, [invitation, id, owner, subject]);
  await map.setStatus(id, "disabled", owner);
  config.ownerIds.push(id);
  let available = false;
  const suspensions = [];
  config.accountsGateway = { async send(order, data) {
    if (order === "grupo-mfa") return { ok: true };
    assert.equal(order, "suspend");
    suspensions.push(data.solicitud);
    return { ok: available };
  } };
  const server = createBffServer(config, { db });
  await server.membershipReady;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const session = await server.sessionStore.create({ provider: "oidc", issuer, subject: primary, user: { id: owner }, mfa: true });
  const post = order => fetch("http://127.0.0.1:" + server.address().port + "/api/admin/identities", { method: "POST",
    headers: { cookie: "__Host-nexo=" + session.cookie, origin: INSTALLATION.origin,
      "content-type": "application/json", "x-csrf-token": session.csrf }, body: JSON.stringify({ orden: order, user_id: id }) });
  // An old invitation must never suspend an account that is no longer linked to this owner.
  await db.run("UPDATE oiksys_identities SET subject=$1 WHERE user_id=$2", [randomUUID(), id]);
  assert.equal((await post("activar")).status, 403);
  await db.run("UPDATE oiksys_identities SET subject=$1 WHERE user_id=$2", [subject, id]);
  assert.equal((await post("activar")).status, 503);
  assert.equal(await map.resolve(issuer, subject), null);
  available = true;
  assert.equal((await post("activar")).status, 200);
  assert.equal((await post("desactivar")).status, 403);
  assert.equal((await map.resolve(issuer, subject)).id, id);
  assert.deepEqual(suspensions, [invitation, invitation]);
});

test("an administrator cannot remove an owner or themselves, and reactivation cannot restore prior access", async t => {
  const db = await testDb(t), config = await configFor(t), map = new IdentityMap({ db });
  const primary = randomUUID(), secondary = randomUUID(), subject = randomUUID();
  await map.firstOwner(issuer, primary, owner);
  const admin = (await map.createUser(issuer, secondary, owner)).id;
  await db.run("INSERT INTO identities VALUES ($1,'First',true),($2,'Second',true)", [owner, admin]);
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [admin]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [admin, owner]);
  const suspensions = [];
  let available = false;
  config.oidc.client = { issuer, authorizationUrl: ({ state }) => "/callback?" + new URLSearchParams({ state }),
    exchange: async () => ({ issuer, subject, name: "Third", mfa: true }) };
  config.accountsGateway = { async send(order, data) {
    if (order === "invitar") return { subject };
    if (order === "grupo-mfa") return { ok: true };
    assert.equal(order, "suspend");
    suspensions.push(data.solicitud);
    return { ok: available };
  } };
  const server = createBffServer(config, { db });
  assert.equal(await server.membershipReady, true);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const login = (id, subject) => server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id }, mfa: true });
  const original = await login(owner, primary), actor = await login(admin, secondary);
  const inspect = session => fetch(base + "/auth/session", { headers: { cookie: "__Host-nexo=" + session.cookie } });
  const post = (body, path = "identities", session = original) => fetch(base + "/api/admin/" + path, { method: "POST",
    headers: { cookie: "__Host-nexo=" + session.cookie, origin: INSTALLATION.origin,
      "content-type": "application/json", "x-csrf-token": session.csrf }, body: JSON.stringify(body) });
  for (const [id, sub] of [[owner, primary], [admin, secondary]]) {
    for (const order of [{ orden: "desactivar", user_id: id }, { orden: "retirar", issuer, subject: sub },
      { orden: "retirar", issuer, subject: sub, user_id: randomUUID() }]) {
      const result = await post(order, "identities", actor);
      assert.equal(result.status, 403);
      assert.deepEqual(await result.json(), { error: { code: "forbidden" } });
    }
  }
  assert.equal((await post({ orden: "desactivar", user_id: owner }, "identities", original)).status, 403);
  assert.equal((await inspect(original)).status, 200);
  assert.equal((await map.resolve(issuer, primary)).id, owner);
  const invited = await post({ nombre: "Third", correo: "third@veta.example", role: "admin" }, "invitations");
  assert.equal(invited.status, 202);
  const { id, user_id } = await invited.json();
  const first = await login(user_id, subject), second = await login(user_id, subject);
  const unused = await issueForInstallation(db, config, user_id);
  const started = await fetch(base + "/auth/oidc/login", { redirect: "manual" });
  const state = new URL(started.headers.get("location"), base).searchParams.get("state");
  await db.run("INSERT INTO pending_recoveries VALUES ($1,$2,$3,$4,$5)", [user_id, issuer, subject, randomUUID(), Date.now()]);
  const off = () => post({ orden: "desactivar", user_id }), on = () => post({ orden: "activar", user_id });
  assert.equal((await post({ orden: "desactivar", user_id }, "identities", actor)).status, 403);
  assert.equal((await off()).status, 200);
  assert.deepEqual(await db.query("SELECT * FROM pending_recoveries"), []);
  assert.equal((await post({}, "invitations/" + id + "/resend")).status, 409);
  assert.equal((await on()).status, 503);
  assert.equal((await map.list(user_id))[0].status, "disabled");
  available = true;
  assert.equal((await on()).status, 200);
  assert.deepEqual(suspensions, [id, id, id]);
  const late = await fetch(base + "/auth/oidc/callback?" + new URLSearchParams({ state, code: "example" }),
    { redirect: "manual", headers: { cookie: started.headers.get("set-cookie").split(";")[0] } });
  assert.deepEqual([late.status, late.headers.get("location")], [303, "/?aviso=entrada-sin-acabar"],
    "a sign-in started before the disable cannot finish after reactivation");
  assert.ok(!late.headers.getSetCookie().some(value => value.startsWith("__Host-nexo=")));
  for (const previous of [first, second]) {
    assert.equal(await server.sessionStore.active(previous.id), false);
    assert.equal((await inspect(previous)).status, 401);
  }
  assert.equal((await fetch(base + "/auth/callback", { method: "POST",
    headers: { origin: INSTALLATION.origin, "content-type": "application/json" },
    body: JSON.stringify({ emergency: unused.code }) })).status, 400);
  const fresh = await login(user_id, subject);
  assert.equal((await inspect(fresh)).status, 200);
  // An older installation can have a disabled account with sessions and no queued suspension.
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [user_id]);
  assert.equal((await on()).status, 200);
  assert.deepEqual(suspensions, [id, id, id, id]);
  assert.equal((await inspect(fresh)).status, 401);
  assert.equal((await inspect(original)).status, 200);
  assert.equal((await post({ orden: "retirar", issuer, subject })).status, 200);
  const relinked = (await (await post({ orden: "crear", issuer, subject })).json()).resultado.id;
  assert.notEqual(relinked, user_id);
  available = false;
  assert.equal((await post({ orden: "desactivar", user_id: relinked })).status, 200);
  assert.equal((await post({ orden: "activar", user_id: relinked })).status, 503);
  available = true;
  assert.equal((await post({ orden: "activar", user_id: relinked })).status, 200);
  assert.deepEqual(suspensions.slice(4), [id, id, id]);
});
