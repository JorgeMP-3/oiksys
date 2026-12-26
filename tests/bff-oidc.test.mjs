// The installation's own login in the BFF: /auth/oidc/* against a synthetic identity provider with a real RS256
// signature. None
// of this touches Plane: the BFF's fetch to Plane's authorization server fails the test if it is used.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import timers from "node:timers";
import timersPromises from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createBffServer } from "../src/server.mjs";
import { OidcClient, challenge } from "../src/auth-oidc/client.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { PlaneLinkError } from "../src/plane-oidc-link.mjs";
import { testDb } from "../test-support/pg.mjs";
import { IDENTITY_MODULES, createIdentitySigner } from "../src/identity/jwt.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { tar } from "../test-support/tar.mjs";
import { available, migrate } from "../src/db.mjs";
import { PermissionsStore, parseServices, tokenHash } from "../src/permissions.mjs";
import { RoleStore } from "../src/roles.mjs";
import { SettingsStore } from "../src/admin-settings.mjs";
import { SessionStore } from "../src/session-store.mjs";

const ISSUER = "https://id.oiksys.test/application/o/oiksys-app/";
const CALLBACK = "https://oiksys.example/auth/oidc/callback";
const SECRET = "synthetic-" + "s".repeat(48);
const SUB = "4c9a6b1e-1d2f-4a3b-9c8d-0e1f2a3b4c5d";
const OWNER = "00000000-0000-4000-8000-000000000001", PLANE = "00000000-0000-4000-8000-000000000002";
const ADMIN = "00000000-0000-4000-8000-0000000000aa";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const enc = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

// How long something that should happen by itself is waited for before it is taken as stuck. It is not a speed that is
// asked for: a busy machine takes seconds for what takes milliseconds.
const STUCK_MS = 30_000;

// From here until what it returns is called, no timer that the code of src/ starts fires: what waits for one waits for
// ever, and that is seen on any machine. Those of Node, of the driver of PostgreSQL and of the test go on.
const SRC = new URL("../src/", import.meta.url).href;
function holdTimers() {
  const undo = [];
  const hold = (object, name, never) => {
    const real = object[name];
    object[name] = function (...args) { return new Error().stack.split("\n")[2]?.includes(SRC) ? never() : real.apply(this, args); };
    undo.push(() => { object[name] = real; });
  };
  const idle = setTimeout(() => {}, 0);
  for (const object of [globalThis, timers]) for (const name of ["setTimeout", "setInterval"]) hold(object, name, () => idle);
  hold(timersPromises, "setTimeout", () => new Promise(() => {}));
  hold(AbortSignal, "timeout", () => new AbortController().signal);
  syncBuiltinESMExports();
  return () => { for (const back of undo) back(); syncBuiltinESMExports(); };
}

async function fixture(t, { oidc = true, entrada = true, identity = false, planeAutolink = false, configExtra = {}, serverOptions = {}, database = testDb } = {}) {
  // To reproduce races: while `hold.gate` exists, cancelFlow (logout) waits before writing. With `hold.failSave`,
  // saving the refreshed tokens always fails (the authorization server has already rotated). `hold.stall(text)`, if it
  // returns a promise, stops that read until it is fulfilled; `hold.txStall()`, the same with the next transaction, and
  // `hold.offset` puts the BFF's clock forward. `hold.connect`: "fails" makes saving the connection of Plane fail
  // (UPDATE sessions SET tokens=$2) and "logout" deletes the session just before, like a sign-out that wins the race
  // (the UPDATE gives 0 rows).
  const hold = { gate: null, reached: null, failSave: false, stall: () => null, txStall: () => null, offset: 0, connect: null };
  const codes = new Map();
  // Extra claims that the identity provider puts in the next ID token (email address and its verification).
  const claims = { amr: ["pwd", "mfa"] };
  const idp = createServer(async (req, res) => {
    const url = new URL(req.url, "http://idp");
    if (url.pathname === "/application/o/oiksys-app/jwks/")
      return res.end(JSON.stringify({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" }] }));
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    const record = codes.get(form.get("code")); codes.delete(form.get("code"));
    if (!record || challenge(form.get("code_verifier")) !== record.challenge) return res.writeHead(400).end('{"error":"invalid_grant"}');
    const now = Math.floor(Date.now() / 1000), input = enc({ alg: "RS256", kid: "k1" }) + "."
      + enc({ iss: ISSUER, aud: "oiksys-app", sub: SUB, iat: now, exp: now + 300, nonce: record.nonce, name: "Persona Sintética", auth_time: record.auth_time, ...claims });
    res.end(JSON.stringify({ token_type: "Bearer", id_token: input + "." + sign("RSA-SHA256", Buffer.from(input), keys.privateKey).toString("base64url") }));
  });
  idp.listen(0, "127.0.0.1"); await once(idp, "listening"); t.after(() => close(idp));
  const client = new OidcClient({ secret: SECRET, issuer: ISSUER, redirectUri: CALLBACK, internalOrigin: `http://127.0.0.1:${idp.address().port}` });
  const temp = await tempDir(t, "nexo-oidc-"), dist = join(temp, "dist");
  await mkdir(join(dist, "next/entrada"), { recursive: true }); await mkdir(join(dist, "next/invitado"));
  await writeFile(join(dist, "next/entrada/index.html"), "entry page"); await writeFile(join(dist, "next/index.html"), "private home template");
  await writeFile(join(dist, "next/invitado/index.html"), "guest page template");
  await mkdir(join(dist, "guias"));
  await writeFile(join(dist, "guias/index.json"), '{"guia":"privado"}'); await writeFile(join(dist, "guias/demo.mp4"), "privado-video");
  const db = await database(t), plane = [];
  // Synthetic authorization server of Plane, off except in the tests of «conectar Plane». expires_in of 1 s: each
  // request refreshes. `down`: "network" (no connection with plane-mcp) or "nexo" (plane-mcp alive and Plane down:
  // /nexo/*
  // gives 503); `expiresIn` of the tokens it gives and `projects`, the projects given by /nexo/me.
  const planeAs = { on: false, meUser: PLANE, role: 15, codes: new Map(), access: new Set(), revoked: 0, down: null, expiresIn: 1, projects: [] };
  const reply = body => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  async function planeFetch(url, options) {
    plane.push(String(url));
    if (!planeAs.on) throw new Error("Plane is not in use");
    if (planeAs.down === "network") throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    const target = new URL(url), form = new URLSearchParams(options.body ?? "");
    const pair = () => { const n = randomBytes(8).toString("hex"); planeAs.access.add("a-" + n);
      return reply({ access_token: "a-" + n, refresh_token: "r-" + n, token_type: "Bearer", scope: "nexo", expires_in: planeAs.expiresIn }); };
    if (target.pathname === "/oauth/revoke") { planeAs.revoked++; return reply({}); }
    if (target.pathname === "/oauth/token" && form.get("grant_type") === "refresh_token") return pair();
    if (target.pathname === "/oauth/token") {
      const challenge = planeAs.codes.get(form.get("code")); planeAs.codes.delete(form.get("code"));
      if (challenge !== createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url")) return new Response('{"error":"invalid_grant"}', { status: 400 });
      return pair();
    }
    if (!planeAs.access.has(options.headers.authorization?.replace(/^Bearer /, ""))) return new Response("{}", { status: 401 });
    if (target.pathname.startsWith("/nexo/") && planeAs.down === "nexo") return new Response('{"error":{"code":"section_unavailable"}}', { status: 503 });
    if (target.pathname === "/nexo/me") return reply({ schema_version: "nexo-me.v1", user: { id: planeAs.meUser, display_name: "De Plane" },
      workspace: { slug: "demo", role: planeAs.role }, projects: planeAs.projects });
    if (target.pathname === "/nexo/plan") return reply({schema_version:"nexo-plan.v1",workspace_slug:"demo",state:"partial",areas:target.searchParams.get("areas").split(","),items:[],sources:{hoy:{state:"available"}},more:false});
    return reply({ schema_version: "synthetic-section" });
  }
  const config = { key: randomBytes(32), secret: "synthetic-" + "p".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo",
    websDir: join(temp, "webs"), dist, planeAutolink, oidc: oidc ? { client, signIn: entrada } : null,
    // identity.v1 for the modules, with its cache of assertions: this test is the proxy and the module.
    identity: identity ? { signer: createIdentitySigner({ privateKey: keys.privateKey, kid: "test-key" }), isInternalRequest: async () => true } : undefined,
    ...configExtra };
  async function instance(overrides = {}, testOptions = {}) {
    const gated = { ...db, tx: async callback => { await hold.txStall(); return db.tx(callback); }, query: async (text, params) => { await hold.stall(text); return db.query(text, params); }, run: async (text, params) => {
      if (hold.gate && text.includes("nexo_cancelled_flows")) { hold.reached?.(); await hold.gate; }
      if (hold.failSave && text.includes("SET tokens=$3")) throw new Error("no database");
      if (hold.connect && text.startsWith("UPDATE sessions SET tokens=$2")) {
        if (hold.connect === "fails") throw new Error("no database");
        await db.run("DELETE FROM sessions WHERE id=$1", [params[0]]);
      }
      return db.run(text, params);
    } };
    const server = createBffServer({ ...config, ...overrides }, { db: gated, fetchImpl: planeFetch, now: () => Date.now() + hold.offset, ...testOptions });
    server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => close(server));
    const origin = `http://127.0.0.1:${server.address().port}`;
    return Object.assign((path, options = {}) => fetch(origin + path, { redirect: "manual", ...options }), { origin });
  }
  const request = await instance({}, serverOptions);
  const map = new IdentityMap({ db });
  // What the identity provider would do after signing in: a code bound to the challenge and the nonce of the request.
  // Its own session has been open for an hour, so it only asks for the password if the address says so. `edited`:
  // whoever is in front of the browser takes that out of the address.
  async function login(query = "", { authorize = true, edited = false } = {}) {
    const start = await request("/auth/oidc/login" + query);
    assert.equal(start.status, 302);
    const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
    const code = "code-" + randomBytes(8).toString("hex"), asked = location.searchParams.get("prompt") === "login" && !edited;
    codes.set(code, { challenge: location.searchParams.get("code_challenge"), nonce: location.searchParams.get("nonce"),
      auth_time: Math.floor(Date.now() / 1000) - (asked ? 0 : 3600) });
    const params = authorize ? new URLSearchParams({ code, state: location.searchParams.get("state"), iss: ISSUER })
      : new URLSearchParams({ error: "access_denied", state: location.searchParams.get("state") });
    return { location, flow, params, callback: (cookie = flow) => request("/auth/oidc/callback?" + params, { headers: { cookie } }) };
  }
  const sessionCookie = response => response.headers.getSetCookie().find(c => c.startsWith("__Host-nexo="))?.split(";")[0];
  const count = async table => (await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;
  // Connect Plane: /auth/plane/connect, Plane's authorization server «authorizes» and back to /auth/callback with both
  // cookies.
  async function connect(cookie) {
    planeAs.on = true;
    const start = await request("/auth/plane/connect?next=/planificador/", { headers: { cookie } });
    if (start.status !== 302) return start;
    const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
    const code = "plane-" + randomBytes(8).toString("hex");
    planeAs.codes.set(code, location.searchParams.get("code_challenge"));
    const params = new URLSearchParams({ code, state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
    return request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } });
  }
  return { request, instance, login, map, db, plane, planeAs, connect, sessionCookie, count, hold, config, claims };
}

test('personal token creation accepts only a fresh explicit OIDC login', async t => {
  const f = await fixture(t, { configExtra: { personalTokens: true, membershipMode: '1', clientsPanel: '1' } });
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1,'Synthetic',false)", [PLANE]);
  await f.db.run("INSERT INTO local_membership(user_id,member_type) VALUES ($1,'team')", [PLANE]);
  async function create(cookie) {
    const session = await (await f.request('/auth/session', { headers: { cookie } })).json();
    return f.request('/api/bff/v1/personal-tokens', { method: 'POST', headers: { cookie, origin: 'https://oiksys.example', 'x-csrf-token': session.csrf_token, 'content-type': 'application/json' }, body: '{}' });
  }
  const normal = f.sessionCookie(await (await f.login()).callback());
  assert.equal((await create(normal)).status, 403);
  const flow = await f.login('?reauth=1&next=%2Fnext%2Fperfil%2F');
  assert.equal(flow.location.searchParams.get('prompt'), 'login');
  const fresh = f.sessionCookie(await flow.callback());
  assert.equal((await create(fresh)).status, 201);
  f.hold.offset += 900001;
  assert.equal((await create(fresh)).status, 403);
  f.hold.offset = 0;
  // Without the password, the person comes in as always and gets no token.
  const edited = f.sessionCookie(await (await f.login('?reauth=1', { edited: true })).callback());
  assert.equal((await f.request('/auth/session', { headers: { cookie: edited } })).status, 200);
  assert.equal((await create(edited)).status, 403);
  f.claims.auth_time = undefined;
  assert.equal((await create(f.sessionCookie(await (await f.login('?reauth=1')).callback()))).status, 403, 'an identity provider that does not say when');
});

test("Plane sections require a link after authentication and permission checks", async t => {
  const f = await fixture(t, { configExtra: { personCacheTtl: 60000 } });
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const paths = ['results?project_id='+PLANE+'&from=2026-01-01&to=2026-01-02&compare_from=2025-01-01&compare_to=2025-01-02','studio','paid','today','inbox','notifications','notices','plan','planner'].map(s => '/api/sections/' + s);
  for (const path of paths) {
    assert.equal((await f.request(path)).status, 401, path);
    for (let i = 0; i < 2; i++) {
      const r = await f.request(path, { headers: { cookie, 'x-forwarded-host': 'evil.test', 'x-forwarded-proto': 'https' } });
      assert.equal(r.status, 409, path);
      assert.deepEqual(await r.json(), { error: { code: 'plane_link_required', connect: '/auth/plane/connect' } }, path);
      assert.equal(r.headers.get('cache-control'), 'private, no-store');
      assert.equal(r.headers.get('set-cookie'), null);
      assert.equal(r.headers.get('location'), null);
      assert.doesNotMatch(r.headers.get('server-timing') ?? '', /cache;desc=hit/);
    }
  }
  assert.equal(f.plane.length, 0);
  assert.equal((await f.request('/auth/session', {headers:{cookie}})).status, 200);
  assert.equal((await f.request('/api/profile', {headers:{cookie}})).status, 200);
  assert.equal((await f.request('/api/sections/today?next=https://evil.test', {headers:{cookie}})).status, 409);
  const hostile = await f.request('/api/sections/today?next=//evil.test', {headers:{cookie, host:'oiksys.example', 'x-forwarded-host':'evil.test', 'x-forwarded-proto':'https'}});
  assert.deepEqual(await hostile.json(), { error:{code:'plane_link_required',connect:'/auth/plane/connect'} });
  const hostileHost = await new Promise((resolve, reject) => {
    const req = httpRequest(new URL('/api/sections/today', f.request.origin), {headers:{cookie,host:'evil.test'}}, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(hostileHost, 404);
  assert.equal((await f.request('/api/sections/today', {method:'HEAD',headers:{cookie}})).status, 404);
  await f.db.run("UPDATE role_assignments SET role='administration' WHERE user_id=$1", [PLANE]);
  await f.db.run("INSERT INTO role_access VALUES ('administration', 'home', 'none', $1, $2)", [OWNER, Date.now()]);
  for (const path of paths) assert.equal((await f.request(path,{headers:{cookie}})).status,403,path);
  await f.db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [PLANE]);
  for (const path of paths) assert.equal((await f.request(path,{headers:{cookie}})).status,403,path);
});

test('A person the map does not link to a Plane user gets the 409 without connect', async t => {
  const f = await fixture(t);
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const linked = await f.request('/api/sections/today', { headers: { cookie } });
  assert.deepEqual(await linked.json(), { error: { code: 'plane_link_required', connect: '/auth/plane/connect' } });
  await f.db.run("UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1", [PLANE]);
  const r = await f.request('/api/sections/today', { headers: { cookie } });
  assert.equal(r.status, 409);
  assert.deepEqual(await r.json(), { error: { code: 'plane_link_required' } });
  assert.equal(r.headers.get('set-cookie'), null);
  const refused = await f.request('/auth/plane/connect', { headers: { cookie } });
  assert.equal(refused.status, 409, 'the route refuses the same person the field is withheld from');
  assert.equal((await (await f.request('/auth/session', { headers: { cookie } })).json()).plane_connectable, false);
  assert.equal(f.plane.length, 0);
});

test('Emergency session omits connect when the OIDC connection is disabled', async t => {
  const f = await fixture(t, { oidc:false });
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const store = new SessionStore({ db:f.db, key:f.config.key });
  const session = await store.create({provider:'emergency',user:{id:PLANE}});
  const r = await f.request('/api/sections/today', { headers:{cookie:'__Host-nexo='+session.cookie} });
  assert.equal(r.status, 409);
  assert.deepEqual(await r.json(), {error:{code:'plane_link_required'}});
  assert.equal(f.plane.length, 0);
});

test('Connected sections retain their responses and a lost link cannot serve cached data', async t => {
  const f = await fixture(t, { configExtra: { personCacheTtl: 60000 } });
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const store = new SessionStore({db:f.db,key:f.config.key});
  const original = await store.get(cookie.split('=')[1]);
  f.planeAs.expiresIn = 3600;
  assert.equal((await f.connect(cookie)).status,303);
  const paths = ['results?project_id='+PLANE+'&from=2026-01-01&to=2026-01-02&compare_from=2025-01-01&compare_to=2025-01-02','studio','paid','today','inbox','notifications','notices','plan','planner'].map(s=>'/api/sections/'+s);
  const snapshot = [];
  for (const path of paths) {
    const r = await f.request(path,{headers:{cookie}});
    assert.equal(r.status,200,path);
    assert.equal(r.headers.get('cache-control'),'private, no-store');
    assert.equal(r.headers.get('set-cookie'),null);
    const body = await r.json();
    snapshot.push({path,status:r.status,headers:[...r.headers].filter(([k])=> !['date','connection','keep-alive','server-timing'].includes(k)),body,timing:r.headers.get('server-timing')?.replace(/dur=[\d.]+/g,'dur=*') ?? null});
    assert.equal(body.schema_version, path.endsWith('/plan') ? 'nexo-plan.v1' : 'synthetic-section',path);
  }
  const plan = snapshot.find(({ path }) => path === '/api/sections/plan');
  assert.deepEqual(plan.body.areas, ['hoy', 'ofertas', 'recepcion']);
  // The snapshot includes every section response and excludes variable durations and transport dates. The CSP in it names the example installation's Vista.
  assert.equal(createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'), '04932624d92f9aac95d67ebe7d2a8a6c5cff9bfab41a53b6b367019e8df3bf9d');
  await store.update(original.id, original.tokens);
  const before = f.plane.length;
  for (const path of paths) {
    const r = await f.request(path,{headers:{cookie}});
    assert.equal(r.status,409,path);
    assert.deepEqual(await r.json(),{error:{code:'plane_link_required',connect:'/auth/plane/connect'}});
  }
  assert.equal(f.plane.length,before);
});

test("off by default: without config.oidc there are no /auth/oidc/* routes", async t => {
  const { request, plane } = await fixture(t, { oidc: false });
  for (const path of ["/auth/oidc/login", "/auth/oidc/callback?code=x&state=y"]) {
    const response = await request(path);
    assert.notEqual(response.status, 200);
    assert.ok(!(response.headers.get("location") ?? "").startsWith("https://id."), path);
  }
  assert.deepEqual(await (await request("/auth/metodos")).json(), { plane: true, propio: false, unico: false }, "the front page does not offer the installation's own login");
  assert.equal(plane.length, 0);
});

test("an OIDC session with no MFA does not administer, not even if it gains the role later", async t => {
  const { request, login, map, db, claims, sessionCookie, connect } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Persona', false)", [PLANE]);
  await db.run("INSERT INTO role_assignments VALUES ($1, 'studio', $2, $3)", [PLANE, OWNER, Date.now()]);
  claims.amr = ["pwd"];
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200);
  await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [PLANE]);
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 403);
  claims.amr = ["pwd", "mfa"];
  const strong = sessionCookie(await (await login()).callback());
  assert.equal((await request("/auth/session", { headers: { cookie: strong } })).status, 200);
  assert.equal((await connect(strong)).status, 303);
  assert.equal((await request("/auth/session", { headers: { cookie: strong } })).status, 200, "connecting Plane keeps the second factor of the session");
});

test("an admin who ends the sign-up with no amr receives the notice and signs in again", async t => {
  const { request, login, map, db, claims, sessionCookie } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Admin', false)", [PLANE]);
  await db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  claims.amr = null;
  const response = await (await login()).callback();
  assert.equal(response.headers.get("location"), "/?aviso=segundo-factor");
  assert.equal(sessionCookie(response), undefined);
  const again = await request("/auth/oidc/login?reauth=1");
  assert.equal(new URL(again.headers.get("location")).searchParams.get("prompt"), "login");
});

test("on: /auth/metodos offers it to the front page, with no session and nobody's data", async t => {
  const { request } = await fixture(t);
  const response = await request("/auth/metodos");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { plane: true, propio: true, unico: false });
  assert.equal(response.headers.getSetCookie().length, 0);
});

test("a single button: `unico` only with the sign-in open and entrada.un_boton; it is switched off without deploying", async t => {
  const { request, db, instance, config } = await fixture(t);
  const methods = async (get = request) => (await get("/auth/metodos")).json();
  assert.equal((await methods()).unico, false, "by default, both buttons");
  await db.run("INSERT INTO settings VALUES ('entrada.un_boton', 'true', $1, $2)", [OWNER, Date.now()]);
  assert.deepEqual(await methods(), { plane: true, propio: true, unico: true });
  const closed = await instance({ oidc: { ...config.oidc, signIn: false } });
  assert.deepEqual(await methods(closed), { plane: true, propio: false, unico: false }, "with the sign-in closed it does not remove «Entrar con Plane»");
  await db.run("UPDATE settings SET value='false' WHERE key='entrada.un_boton'");
  assert.equal((await methods()).unico, false, "switching it off in the panel goes back to both buttons, without deploying");
  assert.equal((await request("/auth/login")).status, 302, "«Entrar con Plane» is still at /auth/login");
});

test("sign-in closed (OIKSYS_OIDC_ENTRADA=0): no button or /auth/oidc/*, but the links are still administered", async t => {
  const { request, login, map, sessionCookie, db, instance, config } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Propietaria', false)", [OWNER]);
  const pending = await login(), cookie = sessionCookie(await (await login()).callback());
  const closed = await instance({ oidc: { ...config.oidc, signIn: false } });
  assert.deepEqual(await (await closed("/auth/metodos")).json(), { plane: true, propio: false, unico: false }, "the front page does not offer the installation's own login");
  for (const path of ["/auth/oidc/login", "/auth/oidc/callback?code=x&state=y"]) {
    const response = await closed(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("location"), null, path);
  }
  const late = await closed("/auth/oidc/callback?" + pending.params, { headers: { cookie: pending.flow } });
  assert.equal(late.status, 404, "a login started before closing does not finish");
  assert.equal(sessionCookie(late), undefined);
  const list = await closed("/api/admin/identities", { headers: { cookie } });
  assert.equal(list.status, 200, "the administration of links goes on");
  assert.ok((await list.json()).identities.some(row => row.subject === SUB && row.id === OWNER));
});

test("with no link there is no session, even if the identity provider says yes", async t => {
  const { login, sessionCookie, count, map } = await fixture(t);
  const { location, callback } = await login();
  assert.equal(location.origin + location.pathname, "https://id.oiksys.test/application/o/authorize/");
  const response = await callback();
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/?aviso=sin-vinculo", "the sign-in explains that the link is missing");
  assert.equal(sessionCookie(response), undefined);
  assert.equal(await count("sessions"), 0);
  assert.equal(await count("oiksys_users"), 0, "coming in creates no people");
  assert.equal(await map.resolve(ISSUER, SUB), null);
});

test("with a link: a session with the Plane UUID, without going through Plane", async t => {
  const { request, login, map, db, plane, sessionCookie } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  // The last thing Plane said of this person (their login today): a member of the team, with their name.
  await db.run("INSERT INTO identities VALUES ($1, $2, false)", [PLANE, "Persona de Plane"]);
  const tray = "/next/bandeja/?ver=todo";
  const { callback } = await login("?" + new URLSearchParams({ next: tray }));
  const response = await callback();
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), tray);
  const cookie = sessionCookie(response);
  assert.ok(cookie);
  const session = await request("/auth/session", { headers: { cookie } });
  assert.equal(session.status, 200);
  const body = await session.json();
  assert.equal(Object.hasOwn(body, "plane_autolink_attempted"), false, "flag off preserves the session response shape");
  assert.equal(body.user.id, PLANE);
  assert.equal(body.user.display_name, "Persona de Plane");
  assert.equal(body.user.is_guest, false);
  assert.equal(body.capabilities.format_approvals, false);
  assert.equal(await (await request("/next/", { headers: { cookie } })).text(), "private home template");
  // What lives in Plane is not available with no connection with Plane; what belongs to the BFF, yes.
  const section = await request("/api/sections/today", { headers: { cookie } });
  assert.equal(section.status, 409);
  assert.deepEqual(await section.json(), { error: { code: "plane_link_required", connect: "/auth/plane/connect" } });
  assert.equal((await request("/api/profile", { headers: { cookie } })).status, 200);
  assert.equal(plane.length, 0, "neither /nexo/me nor sections against Plane's authorization server");
});

test("whoever never came in through Plane counts as a guest", async t => {
  const { request, login, map, sessionCookie } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  const body = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(body.user.is_guest, true);
  assert.equal(body.user.role, "client");
  assert.equal(body.user.display_name, "Persona Sintética");
  assert.equal(await (await request("/next/", { headers: { cookie } })).text(), "guest page template");
});

test("withdrawing the link or deactivating the person closes the session on the next request", async t => {
  const { request, login, map, sessionCookie, count } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  for (const cut of [() => map.unlink(ISSUER, SUB, ADMIN), () => map.setStatus(PLANE, "disabled", ADMIN)]) {
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200);
    await cut();
    const after = await request("/auth/session", { headers: { cookie } });
    assert.equal(after.status, 401);
    assert.match(after.headers.getSetCookie().join(), /__Host-nexo=; /);
    assert.equal(await count("sessions"), 0);
    assert.equal(await count("revocations"), 0, "nothing to revoke in Plane's authorization server");
    await map.setStatus(PLANE, "active", ADMIN);
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  }
});

test("signing out deletes the session without queueing revocations", async t => {
  const { request, login, map, sessionCookie, count } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request("/auth/session", { headers: { cookie } })).json();
  const out = await request("/auth/logout", { method: "POST", headers: { cookie, origin: "https://oiksys.example", "x-csrf-token": csrf_token } });
  assert.equal(out.status, 200);
  assert.equal(await count("sessions"), 0);
  assert.equal(await count("revocations"), 0);
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 401);
});

test("a repeated callback, with no cookie, crossed, cancelled or of a Plane flow: 400 and no session", async t => {
  const { request, login, map, sessionCookie, count } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const first = await login();
  assert.equal((await first.callback()).status, 303);
  assert.equal((await first.callback()).status, 400, "the same flow is not spent twice");
  const other = await login(), third = await login();
  assert.equal((await other.callback(third.flow)).status, 400, "state of another flow");
  assert.equal((await request("/auth/oidc/callback?" + third.params)).status, 400, "without the cookie of the flow");
  const denied = await login("", { authorize: false });
  assert.equal((await denied.callback()).status, 400);
  // A flow of the Plane login does not work in the OIDC callback, nor an OIDC one in that of Plane.
  const planeStart = await request("/auth/login");
  const planeFlow = planeStart.headers.get("set-cookie").split(";")[0];
  const planeState = new URL(planeStart.headers.get("location")).searchParams.get("state");
  assert.equal((await request(`/auth/oidc/callback?code=x&state=${planeState}`, { headers: { cookie: planeFlow } })).status, 400);
  const oidc = await login();
  assert.equal((await request(`/auth/callback?code=x&state=${oidc.location.searchParams.get("state")}&iss=${encodeURIComponent("https://mcp.oiksys.example")}`,
    { headers: { cookie: oidc.flow } })).status, 400);
  assert.equal(await count("sessions"), 1);
  assert.equal(sessionCookie(await (await login()).callback()) !== undefined, true);
});

test("after the deactivation or the switch-off, the first private file already gives 401 (GET, HEAD and Range)", async t => {
  const { request, login, map, sessionCookie, instance, count } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const variants = {
    unlink: { cut: () => map.unlink(ISSUER, SUB, ADMIN), undo: () => map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN) },
    disabled: { cut: () => map.setStatus(PLANE, "disabled", ADMIN), undo: () => map.setStatus(PLANE, "active", ADMIN) },
    "oidc switched off": { off: true }
  };
  for (const [name, { cut, undo, off }] of Object.entries(variants)) {
    const cookie = sessionCookie(await (await login()).callback());
    for (const path of ["/guias/index.json", "/guias/demo.mp4"]) assert.equal((await request(path, { headers: { cookie } })).status, 200, name + " before " + path);
    await cut?.();
    const target = off ? await instance({ oidc: null }) : request;
    const asks = [["/guias/demo.mp4", { headers: { cookie, range: "bytes=0-3" } }], ["/guias/demo.mp4", { method: "HEAD", headers: { cookie } }],
      ["/guias/index.json", { headers: { cookie } }]];
    for (const [path, options] of asks) {
      const response = await target(path, options);
      assert.equal(response.status, 401, `${name}: ${options.method ?? "GET"} ${path}`);
      assert.ok(!(await response.text()).includes("privado"), name);
    }
    assert.equal(await count("sessions"), 0, name);
    assert.equal(await count("revocations"), 0, name);
    await undo?.();
  }
});

test("switching off the own login invalidates the OIDC sessions there were", async t => {
  const { login, map, sessionCookie, instance } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  const off = await instance({ oidc: null });
  assert.equal((await off("/auth/session", { headers: { cookie } })).status, 401);
});

test("connecting Plane: the same session goes on to read Plane, only with the user that the map gives it", async t => {
  const { request, login, map, plane, planeAs, connect, sessionCookie } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  const before = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(before.plane_connected, false); assert.equal(before.plane_connectable, true);
  planeAs.meUser = OWNER;
  const wrong = await connect(cookie);
  assert.equal(wrong.status, 403, "another user of Plane is not connected");
  assert.equal(planeAs.revoked, 0, "their tokens are queued to be revoked");
  const still = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(still.plane_connected, false, "the OIDC session stays the same");
  planeAs.meUser = PLANE;
  const done = await connect(cookie);
  assert.equal(done.status, 303);
  assert.equal(done.headers.get("location"), "/planificador/");
  assert.equal(sessionCookie(done), undefined, "the session cookie does not change");
  const body = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(body.plane_connected, true);
  assert.equal(body.user.id, PLANE);
  assert.equal((await request("/api/sections/today", { headers: { cookie } })).status, 200);
  assert.ok(plane.some(url => url.includes("/nexo/hoy")));
  assert.equal((await connect(cookie)).status, 409, "already connected");
});

test("connected to Plane, the session is still anchored to the map (also after refreshing and in private files)", async t => {
  const { request, login, map, plane, connect, sessionCookie, instance, count, db } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const variants = {
    unlink: { cut: () => map.unlink(ISSUER, SUB, ADMIN), undo: () => map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN) },
    disabled: { cut: () => map.setStatus(PLANE, "disabled", ADMIN), undo: () => map.setStatus(PLANE, "active", ADMIN) },
    "oidc switched off": { off: true }
  };
  for (const [name, { cut, undo, off }] of Object.entries(variants)) {
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303, name);
    // expires_in of 1 s: these two requests refresh the tokens of Plane, and the anchor has to survive.
    for (let i = 0; i < 2; i++) assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200, name);
    await cut?.();
    const target = off ? await instance({ oidc: null }) : request, before = plane.length;
    const file = await target("/guias/demo.mp4", { headers: { cookie, range: "bytes=0-3" } });
    assert.equal(file.status, 401, name + ": private file");
    assert.equal(plane.filter(url => url.includes("/nexo/me")).length, plane.slice(0, before).filter(url => url.includes("/nexo/me")).length,
      name + ": the file does not ask /nexo/me");
    assert.equal(await count("sessions"), 0, name);
    assert.equal(await count("revocations"), 1, name + ": the tokens of Plane, to be revoked");
    await undo?.();
    await db.run("DELETE FROM revocations");
  }
});

test("connecting Plane requires an own OIDC session and a person linked to Plane", async t => {
  const { request, login, map, connect, sessionCookie, planeAs } = await fixture(t);
  planeAs.on = true;
  assert.equal((await request("/auth/plane/connect")).status, 401);
  await map.createUser(ISSUER, SUB, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 409, "a person without a user of Plane");
  assert.equal((await (await request("/auth/session", { headers: { cookie } })).json()).plane_connectable, false, "it is not offered to them");
  // A flow of connecting cannot be exchanged with another session.
  const other = await fixture(t);
  await other.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const a = other.sessionCookie(await (await other.login()).callback());
  const b = other.sessionCookie(await (await other.login()).callback());
  other.planeAs.on = true;
  const start = await other.request("/auth/plane/connect", { headers: { cookie: a } });
  const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
  const code = "plane-x"; other.planeAs.codes.set(code, location.searchParams.get("code_challenge"));
  const params = new URLSearchParams({ code, state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
  assert.equal((await other.request("/auth/callback?" + params, { headers: { cookie: b + "; " + flow } })).status, 401);
  assert.equal((await (await other.request("/auth/session", { headers: { cookie: b } })).json()).plane_connected, false);
});

// forward_auth of the proxy and /me of the module, as in identity.test.mjs.
const verify = (request, cookie, method = "GET", csrf = "") => request("/internal/auth/v1/verify", { headers: { cookie, "x-oiksys-module": "anuncios",
  "x-forwarded-method": method, "x-forwarded-uri": "/api/anuncios/clients", ...(method === "GET" ? {} : { origin: "https://oiksys.example", "x-csrf-token": csrf }) } });
const me = (request, token) => request("/internal/identity/v1/me", { headers: { "x-oiksys-identity": token } });

test("identity.v1: after the deactivation, the cached assertion is not valid in verify or in /me", async t => {
  const { request, login, map, connect, sessionCookie, count, db } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cuts = {
    unlink: [() => map.unlink(ISSUER, SUB, ADMIN), () => map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN)],
    disabled: [() => map.setStatus(PLANE, "disabled", ADMIN), () => map.setStatus(PLANE, "active", ADMIN)],
    "plane unlinked": [() => db.run("UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1", [PLANE]),
      () => db.run("UPDATE oiksys_users SET plane_user_id=$1 WHERE id=$1", [PLANE])]
  };
  for (const [name, [cut, undo]] of Object.entries(cuts)) for (const method of ["GET", "POST", "me"]) {
    const label = name + " " + method, cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303, label);
    const { csrf_token } = await (await request("/auth/session", { headers: { cookie } })).json();
    const first = await verify(request, cookie, method === "POST" ? "POST" : "GET", csrf_token);
    assert.equal(first.status, 204, label);
    const token = first.headers.get("x-oiksys-identity");
    assert.equal((await me(request, token)).status, 200, label);
    await cut();
    if (method === "me") assert.equal((await me(request, token)).status, 401, label + ": /me first");
    else assert.equal((await verify(request, cookie, method, csrf_token)).status, 401, label + ": verify with the cached assertion");
    assert.equal((await me(request, token)).status, 401, label + ": /me");
    assert.equal(await count("sessions"), 0, label);
    assert.equal(await count("revocations"), 1, label + ": the tokens of Plane, to be revoked");
    await db.run("DELETE FROM revocations");
    await undo();
  }
});

test("a person created without Plane and linked later: on connecting it is still that of the map", async t => {
  const { request, login, map, connect, sessionCookie, db } = await fixture(t, { identity: true });
  const { id } = await map.createUser(ISSUER, SUB, ADMIN);
  await map.linkPlane(id, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  const session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.id, id, "the user.id of OikSys, not the UUID of Plane");
  const response = await verify(request, cookie);
  assert.equal(response.status, 204);
  const token = response.headers.get("x-oiksys-identity");
  assert.equal(JSON.parse(Buffer.from(token.split(".")[1], "base64url")).sub, id);
  assert.equal((await (await me(request, token)).json()).user.id, id);
  const { generation, ...linked } = await map.resolve(ISSUER, SUB);
  assert.match(generation, /^[0-9a-f-]{36}$/);
  assert.deepEqual(linked, { id, plane_user_id: PLANE }, "the map does not change");
  assert.deepEqual((await db.query("SELECT user_id FROM identities ORDER BY user_id")).map(row => row.user_id), [id], "roles and name, with the OikSys id");
});

test("race of connecting and signing out: if connecting wins, the Plane tokens are left to revoke", async t => {
  // The 30 s timer of the server never fires here: only the logout itself can drain the queue.
  const { request, login, map, connect, sessionCookie, count, hold, planeAs } = await fixture(t, { serverOptions: { setTimer: () => ({ unref() { return this; } }), clearTimer() {} } });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request("/auth/session", { headers: { cookie } })).json();
  // Any flow in the cookie makes logout go through cancelFlow, where it stops after reading the OIDC session.
  const other = (await request("/auth/login")).headers.get("set-cookie").split(";")[0];
  let release; hold.gate = new Promise(resolve => { release = resolve; });
  const reached = new Promise(resolve => { hold.reached = resolve; });
  const logout = request("/auth/logout", { method: "POST", headers: { cookie: cookie + "; " + other, origin: "https://oiksys.example", "x-csrf-token": csrf_token } });
  await reached;
  hold.gate = null;
  assert.equal((await connect(cookie)).status, 303, "connecting finishes while the logout waits");
  release();
  assert.equal((await logout).status, 200);
  assert.equal(await count("sessions"), 0);
  // Logout drains the queue at once: the new tokens end up revoked in Plane's authorization server (before: deleted
  // without revoking). The drain revokes in the authorization server and then deletes the row: both things are
  // waited for, not only the first.
  const deadline = Date.now() + STUCK_MS;
  while ((planeAs.revoked === 0 || await count("revocations") > 0) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(planeAs.revoked, 1, "the Plane tokens just granted are revoked in the authorization server by the logout");
  assert.equal(await count("revocations"), 0, "the drain deletes the row of revocations, after revoking in the authorization server");
});

test("links through /api/admin/identities: only admin, the actor is the session and the body does not change it", async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  const OTHER_SUB = "otra-persona", TARGET = "00000000-0000-4000-8000-000000000003";
  const post = (cookie, csrf, body, headers = {}) => request("/api/admin/identities", { method: "POST",
    headers: { cookie, origin: "https://oiksys.example", "x-csrf-token": csrf, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const enter = async () => { const cookie = sessionCookie(await (await login()).callback());
    return { cookie, csrf: (await (await request("/auth/session", { headers: { cookie } })).json()).csrf_token }; };

  // A person of the team with no administration role: neither reads nor writes.
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Miembro', false)", [PLANE]);
  const member = await enter();
  assert.equal((await request("/api/admin/identities", { headers: { cookie: member.cookie } })).status, 403);
  assert.equal((await post(member.cookie, member.csrf, { orden: "enlazar", issuer: ISSUER, subject: OTHER_SUB, plane_user_id: TARGET })).status, 403);
  assert.equal(await map.resolve(ISSUER, OTHER_SUB), null);

  // The owner (admin) comes in through OIDC and links another person.
  await map.unlink(ISSUER, SUB, ADMIN);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Propietaria', false)", [OWNER]);
  const admin = await enter();
  assert.equal((await post(admin.cookie, "csrf-falso", { orden: "crear", issuer: ISSUER, subject: OTHER_SUB })).status, 403, "without CSRF, no");
  const done = await post(admin.cookie, admin.csrf, { orden: "enlazar", issuer: ISSUER, subject: OTHER_SUB, plane_user_id: TARGET, actor: ADMIN });
  assert.equal(done.status, 200);
  assert.deepEqual(await done.json(), { orden: "enlazar", resultado: { id: TARGET, created: true } });
  assert.deepEqual((await db.query("SELECT name,is_guest FROM identities WHERE user_id=$1", [TARGET]))[0], { name: "", is_guest: false });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM role_assignments WHERE user_id=$1", [TARGET]))[0].n, 0);
  const audit = await db.query("SELECT DISTINCT actor FROM oiksys_identity_audit WHERE user_id=$1", [TARGET]);
  assert.deepEqual(audit, [{ actor: OWNER }], "the actor is the session, not the «actor» of the body");
  for (const body of [{ orden: "constructor" }, { orden: "borrar" }, ["enlazar"], { orden: "enlazar", issuer: ISSUER, subject: OTHER_SUB, plane_user_id: "no-uuid" }]) {
    const response = await post(admin.cookie, admin.csrf, body);
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  const list = await (await request("/api/admin/identities", { headers: { cookie: admin.cookie } })).json();
  assert.equal(list.schema_version, "oiksys.identidades.v1");
  const mfa = await (await request("/api/admin/mfa", { headers: { cookie: admin.cookie } })).json();
  assert.equal(mfa.schema_version, "oiksys.mfa.v1");
  assert.ok(Array.isArray(mfa.required_people));
  assert.ok(list.identities.some(row => row.subject === OTHER_SUB && row.id === TARGET));
  // Without the installation's own login configured, the admin's OIDC session is no longer valid.
  assert.equal((await (await instance({ oidc: null }))("/api/admin/identities", { headers: { cookie: admin.cookie } })).status, 401);
});

test("a key of Webs from before the update waits for whoever made it to connect Plane, and says so", async t => {
  const PROJECT = "00000000-0000-4000-8000-0000000000aa", keys = Object.fromEntries(["workspace", "project", "owner"].map(slug => [slug, randomBytes(32).toString("base64url")]));
  // The database of the previous version, with three keys: of whoever administers in Plane, of the same person for a web
  // of a project that somebody else created, and of an owner. Then the update.
  const f = await fixture(t, { database: async t => {
    const db = await testDb(t, { empty: true }), dir = pathToFileURL(await tempDir(t, "previous-") + "/"), at = new Date().toISOString();
    for (const { name } of (await available()).filter(m => m.version < 36)) await copyFile(new URL("../src/migrations/" + name, import.meta.url), new URL(name, dir));
    await migrate(db, dir);
    await db.run("INSERT INTO identities VALUES ($1,'Publica',false), ($2,'Propietaria',false)", [PLANE, OWNER]);
    for (const [slug, project, author] of [["workspace", null, PLANE], ["project", PROJECT, OWNER], ["owner", null, OWNER]])
      await db.run("INSERT INTO webs VALUES ($1,$1,'Web',$2,'{\"type\":\"upload\"}',$3,$4,$4,$5)", [slug, project, author, at, tokenHash(keys[slug])]);
    await db.run("INSERT INTO webs_admin_audit(actor_id,created_at,action,web_id,comment) VALUES ($1,$2,'publish_token_rotated','project','')", [PLANE, at]);
    // What docs/install.md gives to whoever updates, to know whom to tell.
    const [, query] = /```sql\n([\s\S]*?)```/.exec(await readFile(new URL("../docs/install.md", import.meta.url), "utf8"));
    assert.deepEqual(await db.query(query), [{ web: "owner", made_by: "Propietaria", in_a_project: false },
      { web: "project", made_by: "Publica", in_a_project: true }, { web: "workspace", made_by: "Publica", in_a_project: false }]);
    assert.deepEqual(await migrate(db), [36, 37, 38, 39, 40]);
    return db;
  } });
  let n = 0;
  const upload = async (slug, key = keys[slug]) => {
    const response = await f.request(`/api/webs/${slug}/ingest?label=v${++n}&source_type=upload`, { method: "POST", body: gzipSync(tar([{ name: "index.html", data: "<h1>Web</h1>" }])),
      headers: { authorization: "Bearer " + key, "content-type": "application/gzip" } }), { error } = await response.json();
    return error ? [response.status, error.code, /Conectar con Plane|generar otra/.exec(error.message)?.[0]] : response.status;
  };
  const visit = async cookie => (await (await f.request("/auth/session", { headers: { cookie } })).json());
  const waits = [401, "token_waits_for_plane", "Conectar con Plane"];
  assert.deepEqual([await upload("workspace"), await upload("project"), await upload("owner")], [waits, waits, 201]);
  assert.deepEqual(await upload("workspace", keys.project), [401, "authentication_required", undefined], "whoever does not have the key learns nothing");

  // They sign in to OikSys, without Plane, and again: nobody has asked Plane yet.
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  for (let i = 0; i < 2; i++) {
    const { user, plane_connected } = await visit(f.sessionCookie(await (await f.login()).callback()));
    assert.deepEqual([user.id, plane_connected], [PLANE, false]);
  }
  assert.deepEqual([await upload("workspace"), await upload("project")], [waits, waits]);

  // Now they connect it, and the same keys publish again. If one day Plane says no, it is no, and connecting is not what is missing.
  const cookie = f.sessionCookie(await (await f.login()).callback());
  Object.assign(f.planeAs, { role: 20, projects: [{ id: PROJECT }] });
  assert.equal((await f.connect(cookie)).status, 303);
  assert.deepEqual([await upload("workspace"), await upload("project")], [201, 201]);
  Object.assign(f.planeAs, { role: 15, projects: [] });
  assert.equal((await visit(cookie)).plane_connected, true);
  assert.deepEqual(await upload("workspace"), [401, "token_without_permission", "generar otra"]);

  // If that person cannot, an owner makes another key without connecting anything.
  await f.map.linkPlaneUser(ISSUER, "propietaria", OWNER, ADMIN); f.claims.sub = "propietaria";
  const owner = f.sessionCookie(await (await f.login()).callback()), { csrf_token } = await visit(owner);
  const made = await f.request("/api/webs/project/publish-token", { method: "POST", headers: { cookie: owner, origin: "https://oiksys.example", "x-csrf-token": csrf_token, "content-type": "application/json" }, body: "{}" });
  assert.equal(await upload("project", (await made.json()).publish_token), 201);
});

test("with Plane, only an owner decides which account is an owner's", async t => {
  const SECOND = "00000000-0000-4000-8000-000000000003", OTHER = "00000000-0000-4000-8000-000000000004", FREE = "00000000-0000-4000-8000-000000000005";
  const { request, login, map, sessionCookie, db, claims, count } = await fixture(t, { configExtra: { ownerIds: [OWNER, SECOND],
    accountsGateway: { async send() { return { ok: true }; } } } });
  const enter = async sub => { claims.sub = sub; const cookie = sessionCookie(await (await login()).callback());
    const { csrf_token, user } = await (await request("/auth/session", { headers: { cookie } })).json();
    return { user, post: body => request("/api/admin/identities", { method: "POST", headers: { cookie, origin: "https://oiksys.example",
      "x-csrf-token": csrf_token, "content-type": "application/json" }, body: JSON.stringify(body) }) }; };
  // Two owners, one of them with no sign-in yet, and an administrator who is not an owner.
  await map.linkPlaneUser(ISSUER, "propietaria", OWNER, ADMIN);
  await map.linkPlaneUser(ISSUER, "administradora", PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Propietaria',false), ($2,'Segunda propietaria',false), ($3,'Administradora',false)", [OWNER, SECOND, PLANE]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,$3)", [PLANE, OWNER, Date.now()]);
  const admin = await enter("administradora");
  assert.deepEqual([admin.user.can_manage_roles, admin.user.is_owner], [true, false]);

  const mine = { issuer: ISSUER, subject: "segunda-cuenta" }, tables = ["oiksys_users", "oiksys_identities", "oiksys_identity_audit", "oiksys_adoptions"];
  const written = () => Promise.all(tables.map(count)), before = await written();
  for (const body of [{ orden: "enlazar", ...mine, plane_user_id: SECOND }, { orden: "enlazar", ...mine, plane_user_id: SECOND, role: "admin" },
    { orden: "adoptar", ...mine, plane_user_id: SECOND, ejecucion: "prueba" }, { orden: "enlazar-plane", user_id: PLANE, plane_user_id: SECOND }]) {
    const response = await admin.post(body);
    assert.deepEqual([response.status, await response.json()], [403, { error: { code: "forbidden" } }], JSON.stringify(body));
  }
  assert.deepEqual(await written(), before);
  claims.sub = mine.subject;
  assert.equal(sessionCookie(await (await login()).callback()), undefined, "that account signs in as nobody");

  // An owner whose account does not say which user of Plane they are: another administrator does not say it either.
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',$2)", [SECOND, Date.now()]);
  assert.equal((await admin.post({ orden: "enlazar-plane", user_id: SECOND, plane_user_id: FREE })).status, 403);
  assert.equal((await db.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [SECOND]))[0].plane_user_id, null);
  await db.run("DELETE FROM oiksys_users WHERE id=$1", [SECOND]);

  // Everybody else, as before; and an owner decides about an owner.
  assert.equal((await admin.post({ orden: "enlazar", issuer: ISSUER, subject: "otra-persona", plane_user_id: OTHER })).status, 200);
  const owner = await enter("propietaria");
  assert.equal((await owner.post({ orden: "enlazar", issuer: ISSUER, subject: "segunda-propietaria", plane_user_id: SECOND })).status, 200);
  assert.equal((await enter("segunda-propietaria")).user.is_owner, true);
});

test("link with Plane: linking and reactivating create it, deactivating and withdrawing remove it; if Plane fails, the order goes on", async t => {
  const { login, map, sessionCookie, db, request: first, instance } = await fixture(t);
  const calls = [], plane = { failing: false };
  const client = {
    create: async link => { calls.push(["create", link]); if (plane.failing) throw new PlaneLinkError("unreachable"); return "created"; },
    remove: async link => { calls.push(["remove", link]); if (plane.failing) throw new PlaneLinkError("unreachable"); return "deleted"; }
  };
  const request = await instance({ planeLink: { client, appIssuer: ISSUER } });
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Propietaria', false)", [OWNER]);
  const cookie = sessionCookie(await (await login()).callback());
  const csrf = (await (await first("/auth/session", { headers: { cookie } })).json()).csrf_token;
  const order = async body => {
    calls.length = 0;
    const response = await request("/api/admin/identities", { method: "POST", body: JSON.stringify(body),
      headers: { cookie, origin: "https://oiksys.example", "x-csrf-token": csrf, "content-type": "application/json" } });
    assert.equal(response.status, 200, JSON.stringify(body));
    return { ...(await response.json()), calls: [...calls] };
  };
  const TARGET = "00000000-0000-4000-8000-000000000003", OTHER = "otra-persona", link = { subject: OTHER, plane_user_id: TARGET };

  let r = await order({ orden: "enlazar", issuer: ISSUER, subject: OTHER, plane_user_id: TARGET });
  assert.deepEqual(r.calls, [["create", link]], "linking creates the link in Plane, with the sub of the OikSys login");
  assert.deepEqual(r.plane, [{ op: "create", user_id: TARGET, ok: true, result: "created" }]);
  r = await order({ orden: "desactivar", user_id: TARGET });
  assert.deepEqual(r.calls, [["remove", link]], "the deactivation withdraws it");
  r = await order({ orden: "desactivar", user_id: TARGET });
  assert.deepEqual(r.calls, [], "repeating the deactivation does not touch Plane");
  r = await order({ orden: "activar", user_id: TARGET });
  assert.deepEqual(r.calls, [["create", link]], "reactivating creates it again");
  r = await order({ orden: "retirar", issuer: ISSUER, subject: OTHER });
  assert.deepEqual(r.calls, [["remove", link]], "withdrawing the login withdraws it");

  // A person created without Plane: nothing in Plane until their Plane is linked.
  r = await order({ orden: "crear", issuer: ISSUER, subject: "sin-plane" });
  assert.deepEqual(r.calls, []);
  const created = r.resultado.id, P2 = "00000000-0000-4000-8000-000000000004";
  r = await order({ orden: "enlazar-plane", user_id: created, plane_user_id: P2 });
  assert.deepEqual(r.calls, [["create", { subject: "sin-plane", plane_user_id: P2 }]]);

  // A login of another issuer (not that of OikSys) does not go to Plane.
  r = await order({ orden: "enlazar", issuer: "https://otro.test/", subject: "x", plane_user_id: "00000000-0000-4000-8000-000000000005" });
  assert.deepEqual(r.calls, []);

  // Plane down: the order is done in OikSys and the answer says what could not be done; the kit fills it in later.
  plane.failing = true;
  r = await order({ orden: "desactivar", user_id: created });
  assert.deepEqual(r.plane, [{ op: "remove", user_id: created, ok: false, error: "unreachable" }]);
  assert.equal((await db.query("SELECT status FROM oiksys_users WHERE id=$1", [created]))[0].status, "disabled");
  // With the Plane link not configured, the answer is the usual one.
  plane.failing = false;
  const plain = await (await first("/api/admin/identities", { method: "POST", body: JSON.stringify({ orden: "activar", user_id: created }),
    headers: { cookie, origin: "https://oiksys.example", "x-csrf-token": csrf, "content-type": "application/json" } })).json();
  assert.deepEqual(plain, { orden: "activar", resultado: true });
});

test('linking with a role coordinates MFA, audited role and Plane link', async t => {
  const { login, map, sessionCookie, db, request: first, instance } = await fixture(t);
  const subject = '00000000-0000-4000-8000-000000000009', target = '00000000-0000-4000-8000-000000000003';
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Propietaria', false)", [OWNER]);
  const cookie = sessionCookie(await (await login()).callback());
  const csrf = (await (await first('/auth/session', { headers: { cookie } })).json()).csrf_token;
  const calls = [];
  const request = await instance({
    accountsGateway: { async send(order, body) { calls.push([order, body]); return { ok: true }; } },
    planeLink: { appIssuer: ISSUER, client: { async create(link) {
      assert.equal((await db.query('SELECT role FROM role_assignments WHERE user_id=$1', [target]))[0].role, 'admin');
      assert.equal((await db.query('SELECT count(*)::int AS n FROM role_audit WHERE target_id=$1', [target]))[0].n, 1);
      calls.push(['plane', link]); return 'created';
    } } }
  });
  const response = await request('/api/admin/identities', { method: 'POST', headers: { cookie, origin: 'https://oiksys.example',
    'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ orden: 'enlazar', issuer: ISSUER,
      subject, plane_user_id: target, nombre: 'Ana', role: 'admin' }) });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [['grupo-mfa', { subject, opcional: false }], ['plane', { subject, plane_user_id: target }]]);
  assert.deepEqual((await response.json()).plane, [{ op: 'create', user_id: target, ok: true, result: 'created' }]);
});

// The same race in all its forms: the actor is no longer valid while their POST arrives in parts.
const ACTOR_CUTS = {
  "their role is taken away": f => f.db.run("UPDATE role_assignments SET role='studio' WHERE user_id=$1", [PLANE]),
  "the person is deactivated": f => f.map.setStatus(PLANE, "disabled", ADMIN),
  "their link is withdrawn": f => f.map.unlink(ISSUER, SUB, ADMIN),
  "the session is closed": f => f.db.run("DELETE FROM sessions"),
  "with Plane connected, their Plane is unlinked": f => f.db.run("UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1", [PLANE])
};
// The same for each write with authority of the panel: the links and the register of clients.
const WRITES = {
  "links": { path: "/api/admin/identities", body: { orden: "crear", issuer: ISSUER, subject: "persona-nueva" },
    nothing: async f => assert.equal(await f.map.resolve(ISSUER, "persona-nueva"), null) },
  "clients": { path: "/api/admin/client-registry", body: { name: "Cliente nuevo", plane_project_id: "11111111-1111-4111-8111-111111111111" },
    nothing: async f => assert.equal((await f.db.query("SELECT count(*)::int AS n FROM oiksys_clients"))[0].n, 0) },
};
for (const [target, write] of Object.entries(WRITES))
for (const [name, cut] of Object.entries(ACTOR_CUTS)) test(`halfway through a POST of ${target}, ${name}: 403, without writing or auditing`, async t => {
  const f = await fixture(t), { request, login, map, sessionCookie, db, connect } = f;
  // An admin who is not an owner: their authority comes from role_assignments and from their OIDC anchor.
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Admin', false)", [PLANE]);
  await db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const cookie = sessionCookie(await (await login()).callback());
  if (name.startsWith("with Plane")) assert.equal((await connect(cookie)).status, 303);
  const { csrf_token, user } = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(user.can_manage_roles, true);
  const auditBefore = (await db.query("SELECT count(*)::int AS n FROM oiksys_identity_audit"))[0].n;
  const [{ last_seen: seenBefore }] = await db.query("SELECT last_seen FROM oiksys_identities WHERE subject=$1", [SUB]);
  const body = JSON.stringify(write.body);
  const pending = httpRequest(new URL(write.path, request.origin), { method: "POST", headers: { cookie, origin: "https://oiksys.example",
    "x-csrf-token": csrf_token, "content-type": "application/json", "content-length": Buffer.byteLength(body) } });
  const answer = new Promise((resolve, reject) => pending.on("response", resolve).on("error", reject));
  pending.write(body.slice(0, 10));
  // The BFF has already checked the session (resolve updates last_seen) and waits for the rest of the body.
  for (let i = 0; i < 100; i++) {
    const [{ last_seen }] = await db.query("SELECT last_seen FROM oiksys_identities WHERE subject=$1", [SUB]);
    if (last_seen !== seenBefore) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  await new Promise(resolve => setTimeout(resolve, 150));
  await cut(f);
  pending.end(body.slice(10));
  const response = await answer;
  response.resume();
  assert.equal(response.statusCode, 403, "the actor is checked again on writing");
  await write.nothing(f);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_client_audit"))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_identity_audit"))[0].n, auditBefore + (name.startsWith("the person is deactivated") || name.startsWith("their link is withdrawn") ? 1 : 0),
    "only the audit of the cut itself");
});

for (const down of ["network", "nexo"]) test("the first document keeps the connected sources during an outage: " + down, async t => {
  const f = await fixture(t, { identity: true, configExtra: { clientsPanel: "1" } });
  await writeFile(join(f.config.dist, "next/index.html"), "<!--ok:menu--><!--ok:data-->");
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Persona', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [PLANE, OWNER]);
  if (down === "nexo") f.planeAs.expiresIn = 3600;
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const get = path => f.request(path, { headers: { cookie } });
  async function page() {
    const response = await get("/next/");
    assert.equal(response.status, 200);
    return JSON.parse(/id="ok-data">([^<]+)</.exec(await response.text())[1]);
  }
  assert.ok((await page()).notes.includes("connect_plane"));
  assert.equal((await f.connect(cookie)).status, 303);
  const up = await page();
  assert.deepEqual(up.sources, ["tasks", "pieces", "reception", "signals", "notifications", "agents", "problems"]);
  f.planeAs.down = down;
  const unavailable = await page();
  assert.equal((await (await get("/auth/session")).json()).plane_connected, true);
  assert.equal(unavailable.person.id, PLANE);
  assert.ok(!unavailable.notes.includes("connect_plane"));
  assert.deepEqual(unavailable.sources, up.sources);
  assert.equal((await get("/api/sections/plan")).status, 503);
  assert.equal((await (await get("/api/bff/v1/my-clients")).json()).plane_membership_known, false);
  f.planeAs.down = null;
  assert.equal((await get("/api/sections/plan")).status, 200);
  assert.deepEqual((await page()).sources, up.sources);
});

// With Plane completely down, OikSys goes on with its own identity.
for (const [down, label] of [["network", "no network to plane-mcp (the refresh does not go out)"], ["nexo", "plane-mcp alive and /nexo/* 503 with the token in force"]])
  test(`Plane down, ${label}: the connected session goes on with its OikSys person and only what belongs to Plane fails`, async t => {
    const { request, login, map, connect, sessionCookie, planeAs, count } = await fixture(t, { identity: true });
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    if (down === "nexo") planeAs.expiresIn = 3600;
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303);
    assert.equal((await request("/api/sections/today", { headers: { cookie } })).status, 200, "with Plane up, its sections");
    planeAs.down = down;
    const session = await request("/auth/session", { headers: { cookie } });
    assert.equal(session.status, 200);
    const body = await session.json();
    assert.equal(body.user.id, PLANE); assert.equal(body.user.display_name, "De Plane", "the last thing Plane said");
    assert.equal(body.plane_connected, true);
    assert.equal(body.plane_connectable, false, "already connected: the endpoint would refuse it, also with Plane down");
    assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 409);
    const asserted = await verify(request, cookie);
    assert.equal(asserted.status, 204, "the modules receive an identity");
    const value = await (await me(request, asserted.headers.get("x-oiksys-identity"))).json();
    assert.deepEqual([value.user.id, value.user.member_type, value.clients], [PLANE, "team", []], "without Plane, no clients");
    assert.equal((await request("/api/sections/today", { headers: { cookie } })).status, 503, "what belongs to Plane, 503 by section");
    assert.equal((await request("/next/", { headers: { cookie } })).status, 200);
    assert.equal(await count("sessions"), 1, "the session is not closed");
    assert.equal(await count("revocations"), 0);
    // Plane returns: everything as before, in the same session.
    planeAs.down = null;
    assert.equal((await request("/api/sections/today", { headers: { cookie } })).status, 200);
    // With Plane down, being deactivated in the map still closes the session.
    planeAs.down = down;
    await map.setStatus(PLANE, "disabled", ADMIN);
    assert.equal((await request("/auth/session", { headers: { cookie } })).status, 401);
  });

test("own login without Plane: the modules receive the OikSys identity, with no clients", async t => {
  const { request, login, map, sessionCookie, db, plane } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Persona', false)", [PLANE]);
  const cookie = sessionCookie(await (await login()).callback());
  const asserted = await verify(request, cookie);
  assert.equal(asserted.status, 204);
  const value = await (await me(request, asserted.headers.get("x-oiksys-identity"))).json();
  assert.equal(value.schema_version, "oiksys.identity.v1");
  assert.deepEqual([value.user.id, value.user.member_type, value.clients], [PLANE, "team", []]);
  assert.equal(plane.length, 0, "without touching Plane");
  // Whoever never came in through Plane counts as a client: the team module gives them no identity.
  await db.run("DELETE FROM identities WHERE user_id=$1", [PLANE]);
  const fresh = sessionCookie(await (await login()).callback());
  assert.equal((await verify(request, fresh)).status, 403);
});

test("a rotated refresh that could not be saved: it is not Plane down, the connected session is closed", async t => {
  const { request, login, map, connect, sessionCookie, count, hold } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  for (const cached of [false, true]) {
    const name = cached ? "with an earlier assertion" : "without an earlier assertion";
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303, name);
    const before = cached ? (await verify(request, cookie)).headers.get("x-oiksys-identity") : null;
    if (cached) assert.ok(before, name);
    // expires_in of 1 s: the next request refreshes, Plane rotates and saving fails all three times.
    hold.failSave = true;
    const first = cached ? await request("/auth/session", { headers: { cookie } }) : await verify(request, cookie);
    hold.failSave = false;
    assert.equal(first.status, 503, name + ": nothing is granted with the uncertain refresh");
    assert.equal(first.headers.get("x-oiksys-identity"), null, name);
    if (cached) {
      assert.equal((await verify(request, cookie)).status, 401, name + ": verify does not use the assertion again");
      assert.equal((await me(request, before)).status, 401, name + ": nor does /me");
    } else assert.equal((await verify(request, cookie)).status, 401, name + ": the next request closes it");
    assert.equal((await request("/auth/session", { headers: { cookie } })).status, 401, name);
    assert.equal(await count("sessions"), 0, name);
  }
});

for (const down of ["network", "nexo"])
  test(`Plane down (${down}): an earlier assertion with clients is no longer valid in verify or in /me, in both instances`, async t => {
    const { request, instance, login, map, connect, sessionCookie, planeAs } = await fixture(t, { identity: true });
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    if (down === "nexo") planeAs.expiresIn = 3600;
    planeAs.projects = [{ id: "00000000-0000-4000-8000-0000000000c1", name: "Cliente", identifier: "CLI", role: 15 }];
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303);
    const other = await instance();
    const tokens = [];
    for (const target of [request, other]) {
      const token = (await verify(target, cookie)).headers.get("x-oiksys-identity");
      assert.equal((await (await me(target, token)).json()).clients.length, 1, "with Plane up, their client");
      tokens.push(token);
    }
    planeAs.down = down;
    assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200, "degraded mode");
    for (const [i, target] of [request, other].entries()) {
      assert.equal((await me(target, tokens[i])).status, 401, "the assertion with clients is no longer valid in /me");
      const asserted = await verify(target, cookie);
      assert.equal(asserted.status, 204);
      assert.notEqual(asserted.headers.get("x-oiksys-identity"), tokens[i], "verify issues another");
      assert.deepEqual((await (await me(target, asserted.headers.get("x-oiksys-identity"))).json()).clients, [], "without Plane, no clients");
    }
  });

test("Plane goes down while an assertion with clients is issued: that snapshot is not saved", async t => {
  const { request, login, map, connect, sessionCookie, planeAs, hold } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  planeAs.expiresIn = 3600;
  planeAs.projects = [{ id: "00000000-0000-4000-8000-0000000000c1", name: "Cliente", identifier: "CLI", role: 15 }];
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  // verify has already read /nexo/me with the project and stops just before saving its snapshot.
  let reached, release;
  const stopped = new Promise(resolve => { reached = resolve; }), gate = new Promise(resolve => { release = resolve; });
  hold.stall = text => text.startsWith("SELECT 1 FROM sessions WHERE id=") ? (hold.stall = () => null, reached(), gate) : null;
  const pending = verify(request, cookie);
  await stopped;
  planeAs.down = "nexo";
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200, "another request sees the outage and degrades");
  release();
  const late = await pending;
  if (late.status === 204) {
    const value = await me(request, late.headers.get("x-oiksys-identity"));
    assert.notEqual(value.status, 200, "the assertion issued with Plane up gives no clients after the outage");
  } else assert.equal(late.status, 503);
  const asserted = await verify(request, cookie);
  assert.equal(asserted.status, 204);
  assert.deepEqual((await (await me(request, asserted.headers.get("x-oiksys-identity"))).json()).clients, []);
});

test("two degradations in reverse order: the mark of the most recent outage is not overwritten", async t => {
  const { request, instance, login, map, connect, sessionCookie, planeAs, hold, db } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  planeAs.expiresIn = 3600;
  planeAs.projects = [{ id: "00000000-0000-4000-8000-0000000000c1", name: "Cliente", identifier: "CLI", role: 15 }];
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  const other = await instance();
  let firstReached, firstRelease;
  const firstStopped = new Promise(resolve => { firstReached = resolve; });
  const firstGate = new Promise(resolve => { firstRelease = resolve; });
  hold.txStall = () => (hold.txStall = () => null, firstReached(), firstGate);
  planeAs.down = "nexo";
  const first = request("/auth/session", { headers: { cookie } });
  await firstStopped;
  hold.offset = 1000;
  planeAs.down = null;
  let verifyReached, verifyRelease;
  const verifyStopped = new Promise(resolve => { verifyReached = resolve; });
  const verifyGate = new Promise(resolve => { verifyRelease = resolve; });
  hold.stall = text => text.startsWith("SELECT 1 FROM sessions WHERE id=") ? (hold.stall = () => null, verifyReached(), verifyGate) : null;
  const pending = verify(other, cookie);
  await verifyStopped;
  hold.offset = 2000;
  planeAs.down = "nexo";
  assert.equal((await other("/auth/session", { headers: { cookie } })).status, 200);
  const newest = await db.query("SELECT body FROM identity_snapshots WHERE jti LIKE 'degraded:%'");
  firstRelease();
  assert.equal((await first).status, 200);
  const overwritten = await db.query("SELECT body FROM identity_snapshots WHERE jti LIKE 'degraded:%'");
  verifyRelease();
  const late = await pending;
  const value = late.status === 204 ? await me(other, late.headers.get("x-oiksys-identity")) : null;
  const body = value && value.status === 200 ? await value.json() : null;
  assert.deepEqual(JSON.parse(overwritten[0].body), JSON.parse(newest[0].body), "the late degradation does not overwrite the mark");
  assert.ok(late.status !== 204 || value.status !== 200 || body.clients.length === 0, "it must not give clients after detecting the outage");
});

test("clients switched off: an OIDC guest neither reads private files nor connects Plane; switched on, both", async t => {
  const { request, login, map, sessionCookie, db } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  // Plane said last that this person is a guest: a known client (who has never entered is another case, below).
  await db.run("INSERT INTO identities VALUES ($1, 'Cliente', true)", [PLANE]);
  const cookie = sessionCookie(await (await login()).callback());
  const asks = [["/guias/demo.mp4", { headers: { cookie, range: "bytes=0-3" } }], ["/guias/demo.mp4", { method: "HEAD", headers: { cookie } }],
    ["/guias/index.json", { headers: { cookie } }]];
  for (const [path, options] of asks) assert.equal((await request(path, options)).status, options.headers.range ? 206 : 200, "switched on: " + path);
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  for (const [path, options] of asks) {
    const response = await request(path, options);
    assert.equal(response.status, 403, `switched off: ${options.method ?? "GET"} ${path}`);
    assert.ok(!(await response.text()).includes("privado"));
  }
  assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 403, "nor connect Plane");
  const session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.client_access, false);
  assert.equal(session.plane_connectable, false, "the page offers no connection it would refuse");
  assert.equal((await request("/next/", { headers: { cookie } })).status, 200, "the page of the notice stays");
});

for (const mode of ["0", "sombra"]) test(`never entered Plane (${mode}): who has never entered Plane is not a known client: with autolink off and clients off, Conectar works and Plane says team`, async t => {
  const { request, login, map, sessionCookie, db, connect } = await fixture(t);
  await db.run("UPDATE local_membership_mode SET mode=$1 WHERE id=1", [mode]);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  const signedIn = await (await login()).callback();
  assert.equal(signedIn.headers.get("location"), "/", "no hop through Plane with the flag off");
  const cookie = sessionCookie(signedIn);
  let session = await (await request("/auth/session", { headers: { cookie } })).json();
  // Still fails closed for data until someone says what this person is…
  assert.equal(session.user.is_guest, true);
  assert.equal(session.client_access, false);
  assert.equal((await request("/guias/index.json", { headers: { cookie } })).status, 403);
  // …but the connection is offered and accepted.
  assert.equal(session.plane_connected, false);
  assert.equal(session.plane_connectable, true);
  const done = await connect(cookie);
  assert.equal(done.status, 303);
  assert.equal(done.headers.get("location"), "/planificador/");
  session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.plane_connected, true);
  assert.equal(session.user.is_guest, false, "Plane says team: not a guest");
  assert.equal(session.client_access, true);
  assert.equal(await (await request("/next/", { headers: { cookie } })).text(), "private home template", "Inicio, not the guest page");
  assert.deepEqual(await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [PLANE]), [{ is_guest: false }]);
});

test("a Plane guest who had never entered connects and is then gated as a client", async t => {
  const { request, login, map, sessionCookie, db, connect, planeAs } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  const cookie = sessionCookie(await (await login()).callback());
  planeAs.role = 5;
  assert.equal((await connect(cookie)).status, 303);
  const session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, true);
  assert.equal(session.client_access, false);
  assert.equal((await request("/api/profile", { headers: { cookie } })).status, 403);
  assert.deepEqual(await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [PLANE]), [{ is_guest: true }]);
});

for (const mode of ["0", "sombra"]) test(`never entered Plane (${mode}): with no Plane entry, Administración only denies the connection; team data stays closed until Plane says`, async t => {
  const { request, login, map, sessionCookie, db, connect } = await fixture(t);
  await db.run("UPDATE local_membership_mode SET mode=$1 WHERE id=1", [mode]);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  // Team in Administración is not authority before mode 1 (oiksys.identity.v1): still a guest for data…
  await db.run("INSERT INTO local_membership VALUES ($1, 'team')", [PLANE]);
  let cookie = sessionCookie(await (await login()).callback());
  let session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, true, "team in Administración alone does not open team access");
  assert.equal(session.client_access, false);
  assert.equal((await request("/guias/index.json", { headers: { cookie } })).status, 403);
  assert.equal((await request("/api/profile", { headers: { cookie } })).status, 403);
  assert.notEqual(await (await request("/next/", { headers: { cookie } })).text(), "private home template", "the guest page, not Inicio");
  // …and is not a known client, so it reaches Plane, which says team.
  assert.equal(session.plane_connectable, true);
  assert.equal((await connect(cookie)).status, 303);
  session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, false, "Plane says team");
  assert.equal(await (await request("/next/", { headers: { cookie } })).text(), "private home template");
  // A client in Administración is denied the connection, before Plane has said anything.
  await db.run("DELETE FROM identities WHERE user_id=$1", [PLANE]);
  await db.run("UPDATE local_membership SET member_type='client' WHERE user_id=$1", [PLANE]);
  cookie = sessionCookie(await (await login()).callback());
  session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, true, "client in Administración");
  assert.equal(session.plane_connectable, false);
  assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 403);
  // Sources disagree: what Plane said last serves, and the connection decision follows the served session.
  await db.run("INSERT INTO identities VALUES ($1, 'Equipo', false)", [PLANE]);
  session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, false, "Plane team, Administración client: Plane serves");
  assert.equal(session.plane_connectable, true);
  assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 302, "the endpoint agrees");
  await db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [PLANE]);
  await db.run("UPDATE local_membership SET member_type='team' WHERE user_id=$1", [PLANE]);
  session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.is_guest, true, "Plane guest, Administración team: Plane serves");
  assert.equal(session.plane_connectable, false);
  assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 403, "the endpoint agrees");
});

for (const [label, known] of [["Plane said guest", "identities"], ["Administración says client", "local"]])
  test(`a known client (${label}) with autolink on and clients off gets no hop, no connection and no flag`, async t => {
    const { request, login, map, sessionCookie, db } = await fixture(t, { planeAutolink: true });
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
    if (known === "identities") await db.run("INSERT INTO identities VALUES ($1, 'Cliente', true)", [PLANE]);
    else await db.run("INSERT INTO local_membership VALUES ($1, 'client')", [PLANE]);
    const signedIn = await (await login()).callback();
    assert.equal(signedIn.headers.get("location"), "/", "no hop through Plane");
    const cookie = sessionCookie(signedIn);
    const session = await (await request("/auth/session", { headers: { cookie } })).json();
    assert.equal(session.user.is_guest, true);
    assert.equal(session.plane_connectable, false);
    assert.equal((await request("/auth/plane/connect", { headers: { cookie } })).status, 403);
  });

test("clients switched off: connected to Plane and just turned into a guest, not even the first file", async t => {
  const { request, login, map, sessionCookie, db, connect, planeAs } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  // Team in Plane: with the clients switched off they read their files all the same.
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  const asks = [["/guias/demo.mp4", { headers: { cookie, range: "bytes=0-3" } }], ["/guias/demo.mp4", { method: "HEAD", headers: { cookie } }],
    ["/guias/index.json", { headers: { cookie } }]];
  for (const [path, options] of asks) assert.equal((await request(path, options)).status, options.headers.range ? 206 : 200, "team: " + path);
  planeAs.role = 5;
  for (const [path, options] of asks) {
    const response = await request(path, options);
    assert.equal(response.status, 403, `a guest since now: ${options.method ?? "GET"} ${path}`);
    assert.ok(!(await response.text()).includes("privado"));
  }
});

test("clients switched off with Plane down: the last classification holds; when Plane returns the new one applies, and «Dar de baja» cuts at once", async t => {
  const { request, login, map, sessionCookie, db, connect, planeAs } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  await db.run("INSERT INTO settings VALUES ($1, $2, $3, $4)", ["clientes.pueden_entrar", "false", OWNER, Date.now()]);
  const file = () => request("/guias/index.json", { headers: { cookie } });
  assert.equal((await file()).status, 200, "team, verified");

  // They become a guest in Plane, but Plane goes down: OikSys goes on with the last classification (team). It is the
  // accepted window.
  planeAs.role = 5;
  planeAs.down = "nexo";
  assert.equal((await file()).status, 200, "during the outage: the last known classification");
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200);

  // Plane returns: the first request verifies again and the new classification wins.
  planeAs.down = null;
  assert.equal((await file()).status, 403, "Plane is back: already a guest");
  const session = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(session.client_access, false);
  assert.equal((await request("/api/profile", { headers: { cookie } })).status, 403);

  // «Dar de baja» (order `desactivar` → setStatus) does not depend on Plane: with Plane down it cuts on the next
  // request.
  planeAs.role = 15;
  assert.equal((await file()).status, 200, "team again");
  planeAs.down = "nexo";
  assert.equal((await file()).status, 200);
  await map.setStatus(PLANE, "disabled", ADMIN);
  const cut = await request("/auth/session", { headers: { cookie } });
  assert.equal(cut.status, 401, "deactivated with Plane down: session closed");
  assert.match(cut.headers.getSetCookie().join(), /__Host-nexo=; /);
  assert.notEqual((await file()).status, 200, "not one more file");
});

for (const [name, cut] of Object.entries(ACTOR_CUTS)) test(`halfway through a PUT of access, ${name}: 403, with no change or audit`, async t => {
  const f = await fixture(t), { request, login, map, sessionCookie, db, connect } = f;
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Admin', false)", [PLANE]);
  await db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, $3)", [PLANE, OWNER, Date.now()]);
  const cookie = sessionCookie(await (await login()).callback());
  if (name.startsWith("with Plane")) assert.equal((await connect(cookie)).status, 303);
  const { csrf_token, user } = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(user.can_manage_roles, true);
  const [{ last_seen: seenBefore }] = await db.query("SELECT last_seen FROM oiksys_identities WHERE subject=$1", [SUB]);
  const body = JSON.stringify({ version: 0, changes: [{ role: "agile", section: "studio", level: "full" }] });
  const pending = httpRequest(new URL("/api/admin/access", request.origin), { method: "PUT", headers: { cookie, origin: "https://oiksys.example",
    "x-csrf-token": csrf_token, "content-type": "application/json", "content-length": Buffer.byteLength(body) } });
  const answer = new Promise((resolve, reject) => pending.on("response", resolve).on("error", reject));
  pending.write(body.slice(0, 10));
  for (let i = 0; i < 100; i++) {
    const [{ last_seen }] = await db.query("SELECT last_seen FROM oiksys_identities WHERE subject=$1", [SUB]);
    if (last_seen !== seenBefore) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  await new Promise(resolve => setTimeout(resolve, 150));
  await cut(f);
  pending.end(body.slice(10));
  const response = await answer;
  response.resume();
  assert.equal(response.statusCode, 403, "the actor is checked again on writing");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM role_access"))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM role_access_audit"))[0].n, 0);
});

test("the address of the directory: a login with a verified email sets it and one without deletes it, without the address in the audit", async t => {
  const { login, map, db, sessionCookie, claims } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const email = async () => (await db.query("SELECT email, email_verified_at FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [ISSUER, SUB]))[0];
  const audit = async () => (await db.query("SELECT action FROM oiksys_identity_audit WHERE action LIKE 'email%' ORDER BY id")).map(r => r.action);
  const enter = async () => sessionCookie(await (await login()).callback());

  assert.ok(await enter(), "one comes in without an address too");
  assert.deepEqual(await email(), { email: null, email_verified_at: null });
  Object.assign(claims, { email: "Persona@Ejemplo.Test", email_verified: true });
  assert.ok(await enter());
  const set = await email();
  assert.equal(set.email, "persona@ejemplo.test", "in lower case");
  assert.ok(set.email_verified_at > 0);
  assert.ok(await enter(), "the same address again changes nothing");
  Object.assign(claims, { email_verified: "true" });
  assert.ok(await enter(), "only true counts as verified");
  assert.deepEqual(await email(), { email: null, email_verified_at: null }, "the earlier one is not kept");
  Object.assign(claims, { email_verified: true });
  await enter();
  delete claims.email;
  await enter();
  assert.deepEqual(await audit(), ["email_set", "email_cleared_unverified", "email_set", "email_cleared_missing"]);
  const rows = JSON.stringify(await db.query("SELECT * FROM oiksys_identity_audit"));
  assert.ok(!rows.includes("ejemplo.test"), "the audit does not keep the address");
  const [row] = await db.query("SELECT actor, user_id FROM oiksys_identity_audit WHERE action='email_set' LIMIT 1");
  assert.deepEqual(row, { actor: PLANE, user_id: PLANE }, "the actor is the person themselves");

  // Withdrawing the link deletes the address with it; the new link does not have it until its next verified login.
  Object.assign(claims, { email: "persona@ejemplo.test", email_verified: true });
  await enter();
  await map.unlink(ISSUER, SUB, ADMIN);
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  assert.deepEqual(await email(), { email: null, email_verified_at: null });

  // If the address cannot be saved, nobody comes in: 503, with no session and without the address (which goes in the
  // database error).
  await db.run(`CREATE FUNCTION email_fails() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'no database %', NEW.email; END $$ LANGUAGE plpgsql`);
  await db.run("CREATE TRIGGER email_fails BEFORE UPDATE OF email ON oiksys_identities FOR EACH ROW EXECUTE FUNCTION email_fails()");
  const failed = await (await login()).callback();
  assert.equal(failed.status, 503);
  assert.equal(sessionCookie(failed), undefined);
  assert.ok(!(await failed.text()).includes("ejemplo.test"));
});

test("the address of the directory: if the link changes between resolving and saving, neither address nor session", async t => {
  const { login, map, db, sessionCookie, claims, hold, count } = await fixture(t);
  const OTHER = "00000000-0000-4000-8000-000000000003";
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  Object.assign(claims, { email: "anterior@ejemplo.test", email_verified: true });
  // Just after the callback resolves the link, the same (issuer, sub) is given to another person.
  let resolved = false, raced = false;
  hold.stall = text => { if (text.includes("SET last_seen")) resolved = true; return null; };
  hold.txStall = async () => {
    if (!resolved || raced) return;
    raced = true;
    await map.unlink(ISSUER, SUB, ADMIN);
    await map.linkPlaneUser(ISSUER, SUB, OTHER, ADMIN);
  };
  const response = await (await login()).callback();
  assert.ok(raced, "the race has happened");
  assert.equal(response.status, 401);
  assert.equal(sessionCookie(response), undefined);
  assert.equal(await count("sessions"), 0);
  const [row] = await db.query("SELECT user_id, email FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [ISSUER, SUB]);
  assert.deepEqual(row, { user_id: OTHER, email: null }, "the other person does not inherit the address of the earlier login");
  // The next login, already of the other person, does save theirs.
  hold.stall = () => null; hold.txStall = () => null;
  Object.assign(claims, { email: "otra@ejemplo.test" });
  assert.ok(sessionCookie(await (await login()).callback()));
  assert.equal((await db.query("SELECT email FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [ISSUER, SUB]))[0].email, "otra@ejemplo.test");
});

test("invitations through the BFF: role and link for MCP before answering, with actor and CSRF of the session", async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Propietaria',false)", [OWNER]);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  const subject = '00000000-0000-4000-8000-000000000009', calls = [];
  const second = await instance({ accountsGateway: { async send(order, body) { calls.push({ order, body }); return { subject }; } } });
  const headers = { cookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token, 'content-type': 'application/json' };
  assert.equal((await second('/api/admin/invitations')).status, 401);
  assert.equal((await second('/api/admin/invitations', { method: 'POST', headers: { ...headers, 'x-csrf-token': 'incorrecto' },
    body: JSON.stringify({ nombre: 'Ana', correo: 'ana@example.test', role: 'paid' }) })).status, 403);
  const input = { nombre: 'Ana', correo: 'ana@example.test', role: 'paid', actor: ADMIN };
  const create = body => second('/api/admin/invitations', { method: 'POST', headers, body: JSON.stringify(body) });
  const invalid = await create({ ...input, correo: 'invalid' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: { code: 'invalid_invitation', field: 'correo' } });
  const guessed = await create({ ...input, plane: { plane_user_id: OWNER } });
  assert.equal(guessed.status, 409);
  assert.deepEqual(await guessed.json(), { error: { code: 'plane_unavailable' } });
  assert.equal(calls.length, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM invitations'))[0].n, 0);
  const response = await create({ ...input, plane: {} });
  assert.equal(response.status, 202);
  const { user_id } = await response.json();
  assert.equal(calls[0].order, 'invitar');
  assert.equal((await map.resolve(ISSUER, subject)).id, user_id);
  assert.deepEqual((await db.query('SELECT role,confirmed_by FROM role_assignments WHERE user_id=$1', [user_id]))[0], { role: 'paid', confirmed_by: OWNER });
  assert.deepEqual((await db.query('SELECT name,is_guest FROM identities WHERE user_id=$1', [user_id]))[0], { name: 'Ana', is_guest: false });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM role_audit WHERE actor_id=$1 AND target_id=$2', [OWNER, user_id]))[0].n, 1);
  assert.equal((await db.query('SELECT actor FROM invitation_audit WHERE action=$1', ['created']))[0].actor, OWNER);
  assert.equal((await db.query('SELECT email FROM oiksys_identities WHERE subject=$1', [subject]))[0].email, null);
  // «Reintentar» goes through the same route, with CSRF; on a sent one there is nothing to retry.
  const [{ id }] = await db.query('SELECT id FROM invitations WHERE user_id=$1', [user_id]);
  assert.equal((await second(`/api/admin/invitations/${id}/plane`, { method: 'POST', headers,
    body: JSON.stringify({ plane_user_id: OWNER }) })).status, 404);
  assert.equal((await db.query('SELECT plane_user_id FROM oiksys_users WHERE id=$1', [user_id]))[0].plane_user_id, null);
  const retry = extra => second(`/api/admin/invitations/${id}/retry`, { method: 'POST', headers: { ...headers, ...extra }, body: '{}' });
  assert.equal((await retry({ 'x-csrf-token': 'incorrecto' })).status, 403);
  const denied = await retry({});
  assert.equal(denied.status, 409);
  assert.equal((await denied.json()).error.code, 'invalid_state');
  const listing = await (await second('/api/admin/invitations', { headers })).json();
  assert.equal(listing.schema_version, 'oiksys.invitaciones.v1');
  assert.ok(listing.invitations.every(r => r.retryable === false));
  assert.deepEqual(listing.invitations[0].plane, { state: 'pending' });
  assert.equal(typeof listing.invitations[0].sent_at, 'number');
  assert.equal(Object.hasOwn(listing.invitations[0], 'expires_at'), false);
  assert.equal(calls.length, 1);
});

test('previous BFF suspends invitation writes and delivery retries while preserving IAM login and roles', {
  skip: !process.env.OIKSYS_PREVIOUS_INVITATION_BFF && 'previous BFF source fixture required'
}, async t => {
  const { Invitations } = await import('../src/invitations.mjs');
  const { GatewayError } = await import('../src/auth-oidc/accounts-gateway.mjs');
  const previous = file => import(pathToFileURL(join(process.env.OIKSYS_PREVIOUS_INVITATION_BFF, 'src', file)));
  const { createBffServer: previousServer } = await previous('server.mjs');
  const { loadConfig: previousConfig } = await previous('config.mjs');
  const { ready: previousReady } = await previous('db.mjs');
  const f = await fixture(t);
  await f.map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1,'Owner',false)", [OWNER]);
  const adminCookie = f.sessionCookie(await (await f.login()).callback());
  const { csrf_token } = await (await f.request('/auth/session', { headers: { cookie: adminCookie } })).json();
  const headers = { cookie: adminCookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token, 'content-type': 'application/json' };
  const invitations = '/api/admin/invitations';
  let clock = Date.now() - 10 * 3600_000;
  const subject = '00000000-0000-4000-8000-000000000009';
  const confirmed = { nombre: 'Confirmed', correo: 'confirmed@example.test', role: 'paid' };
  const uncertain = { nombre: 'Uncertain', correo: 'uncertain@example.test', role: 'studio' };
  const queue = { nombre: 'Still queued', correo: 'queued@example.test', role: 'accounts' };
  const delivered = new Set(), attempts = [];
  const door = { async send(order, data) {
    assert.equal(order, 'invitar');
    attempts.push(data.solicitud);
    delivered.add(data.solicitud);
    if (data.correo === confirmed.correo) return { subject };
    throw new GatewayError(503, 'iam_unavailable');
  } };
  const service = new Invitations({ db: f.db, gateway: door, roles: new RoleStore(f.db, matrix, [OWNER]),
    issuer: ISSUER, now: () => clock });
  const actor = { id: OWNER }, authorized = async () => true;
  const admitted = await service.create(actor, confirmed, authorized);
  const ambiguous = await service.create(actor, uncertain, authorized);
  for (let i = 0; i < 4; i++) { clock += 3600_000; await service.drain(); }
  const queued = await service.create(actor, queue, authorized);
  assert.equal(attempts.filter(id => id === ambiguous.id).length, 5);
  assert.equal(delivered.size, 3);
  const snapshot = () => f.db.query(`SELECT v.id,v.user_id,v.state,v.operation_id,v.attempts,v.next_attempt,r.role,u.status
    FROM invitations v JOIN role_assignments r ON r.user_id=v.user_id JOIN oiksys_users u ON u.id=v.user_id ORDER BY v.id`);
  const before = await snapshot(), audit = await f.count('invitation_audit'), people = await f.count('oiksys_users');
  assert.equal(before.find(row => row.id === ambiguous.id).state, 'rejected');
  assert.equal(before.find(row => row.id === queued.id).state, 'pending');
  const current = await f.instance({ accountsGateway: door });
  const duplicate = { method: 'POST', headers, body: JSON.stringify(uncertain) };
  assert.equal((await current(invitations, duplicate)).status, 409);
  f.claims.sub = subject;
  const inviteeCookie = f.sessionCookie(await (await f.login()).callback());
  assert.ok(inviteeCookie);

  const state = await tempDir(t, 'previous-invitation-bff-');
  const env = { OIKSYS_BFF_IAM_TOKEN_FILE: '', OIKSYS_BFF_ALTAS_RESEND: '0',
    OIKSYS_OIDC_ISSUER: ISSUER, OIKSYS_OIDC_INTERNAL_ORIGIN: f.config.oidc.client.internalOrigin, OIKSYS_OIDC_ENTRADA: '1',
    OIKSYS_DIST_DIR: f.config.dist };
  for (const [name, value] of Object.entries({
    OIKSYS_TOKEN_KEY_FILE: f.config.key, OIKSYS_OAUTH_CLIENT_SECRET_FILE: f.config.secret,
    OIKSYS_OWNER_IDS_FILE: JSON.stringify([OWNER]), OIKSYS_PG_PASSWORD_FILE: 'synthetic-db', OIKSYS_OIDC_CLIENT_SECRET_FILE: SECRET
  })) {
    env[name] = join(state, name);
    await writeFile(env[name], value, { mode: 0o600 });
  }
  const config = await previousConfig(env);
  // This configuration belongs to the older server supplied by the fixture.
  assert.equal(config.accountsGateway, null);
  assert.equal(await previousReady(f.db), true);
  let worker;
  const old = previousServer(config, { db: f.db, fetchImpl: () => assert.fail('unexpected upstream'),
    setTimer: callback => { worker = callback; return { unref() {} }; }, clearTimer: () => {} });
  old.listen(0, '127.0.0.1'); await once(old, 'listening'); t.after(() => close(old));
  const request = (path, options) => fetch(`http://127.0.0.1:${old.address().port}${path}`, options);
  assert.equal((await request(invitations, { headers })).status, 404);
  assert.equal((await request(invitations, duplicate)).status, 404);
  for (const action of ['resend', 'cancel', 'retry'])
    assert.equal((await request(`${invitations}/${ambiguous.id}/${action}`, { method: 'POST', headers, body: '{}' })).status, 404);
  assert.equal((await request('/api/admin/adopted-enrollments', { headers })).status, 404);
  worker();
  const flow = await f.login();
  const callback = await request('/auth/oidc/callback?' + flow.params, { headers: { cookie: flow.flow }, redirect: 'manual' });
  const newCookie = f.sessionCookie(callback);
  assert.equal(callback.status, 303);
  assert.ok(newCookie);
  for (const cookie of [inviteeCookie, newCookie]) {
    const session = await (await request('/auth/session', { headers: { cookie } })).json();
    assert.equal(session.user.id, admitted.user_id);
    assert.equal(session.user.role, 'paid');
  }
  assert.deepEqual(await snapshot(), before);
  assert.equal(await f.count('invitation_audit'), audit);
  assert.equal(await f.count('oiksys_users'), people);
});

test('linking a login creates identity and role before coming in; Plane corrects it if they are a guest', async t => {
  const { request, login, map, sessionCookie, db, claims, connect, planeAs } = await fixture(t);
  const { RoleStore } = await import('../src/roles.mjs');
  const { SettingsStore } = await import('../src/admin-settings.mjs');
  const { PermissionsStore } = await import('../src/permissions.mjs');
  const subject = '00000000-0000-4000-8000-000000000009';
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Administradora',false)", [OWNER]);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','mcp','leer',$1,$2,$3)", [JSON.stringify('*'), OWNER, Date.now()]);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  const post = body => request('/api/admin/identities', { method: 'POST', headers: { cookie, origin: 'https://oiksys.example',
    'x-csrf-token': csrf_token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = { orden: 'enlazar', issuer: ISSUER, subject, plane_user_id: PLANE, nombre: 'Ana', role: 'paid' };
  assert.equal((await post({ ...data, role: 'client' })).status, 400);
  assert.equal(await map.resolve(ISSUER, subject), null);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM identities WHERE user_id=$1', [PLANE]))[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM role_audit WHERE target_id=$1', [PLANE]))[0].n, 0);
  assert.equal((await post(data)).status, 200);
  assert.deepEqual((await db.query('SELECT name,is_guest FROM identities WHERE user_id=$1', [PLANE]))[0], { name: 'Ana', is_guest: false });
  assert.deepEqual((await db.query('SELECT role,confirmed_by FROM role_assignments WHERE user_id=$1', [PLANE]))[0], { role: 'paid', confirmed_by: OWNER });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM role_audit WHERE actor_id=$1 AND target_id=$2', [OWNER, PLANE]))[0].n, 1);
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  assert.equal((await permissions.person(PLANE)).permisos.mcp.leer, '*', 'the template counts before coming in');
  claims.sub = subject;
  const personCookie = sessionCookie(await (await login()).callback());
  const first = await (await request('/auth/session', { headers: { cookie: personCookie } })).json();
  assert.equal(first.user.is_guest, false);
  assert.equal(first.user.role, 'paid');
  planeAs.role = 5;
  assert.equal((await connect(personCookie)).status, 303);
  const linked = await (await request('/auth/session', { headers: { cookie: personCookie } })).json();
  assert.equal(linked.user.is_guest, true);
  assert.equal((await permissions.person(PLANE)).member_type, 'client');
  assert.deepEqual((await permissions.person(PLANE)).permisos, {});
});

test('linking with an administrator role fails closed if the identity service does not remove its MFA exception', async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  const subject = '00000000-0000-4000-8000-000000000009';
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Administradora',false)", [OWNER]);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  const calls = [];
  const second = await instance({ accountsGateway: { async send(order, body) { calls.push({ order, body }); throw new Error('no IAM'); } } });
  const response = await second('/api/admin/identities', { method: 'POST', headers: { cookie, origin: 'https://oiksys.example',
    'x-csrf-token': csrf_token, 'content-type': 'application/json' }, body: JSON.stringify({ orden: 'enlazar', issuer: ISSUER,
      subject, plane_user_id: PLANE, nombre: 'Ana', role: 'admin' }) });
  assert.equal(response.status, 503);
  assert.deepEqual(calls, [{ order: 'grupo-mfa', body: { subject, opcional: false } }]);
  assert.equal(await map.resolve(ISSUER, subject), null);
  for (const table of ['identities', 'role_assignments', 'role_audit']) {
    const column = table === 'role_audit' ? 'target_id' : 'user_id';
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`, [PLANE]))[0].n, 0);
  }
});

// With the permissions given in advance: the person linked in Plane by the adoption who never came in receives
// their exceptions before coming in; they come in, connect Plane and the MCP authorizes them without anybody doing
// anything else, and with no role.
test("given in advance: before coming in; on coming in and connecting Plane the MCP authorizes them by itself", async t => {
  const { login, map, connect, sessionCookie, instance, db, planeAs } = await fixture(t, { identity: true });
  const TOKEN = "mcp-" + "m".repeat(40);
  const internal = await instance({ permissions: { services: parseServices(JSON.stringify({
    mcp: { token_sha256: tokenHash(TOKEN), apps: ["*"], scopes: ["identidad:resolve"] } })) } });
  const asMcp = path => internal(path, { headers: { authorization: "Bearer " + TOKEN } });
  const mcp = async (action = "leer") => (await asMcp(`/internal/permisos/v1/comprobar?persona=${PLANE}&app=mcp&accion=${action}`)).json();
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  const owner = { id: OWNER, is_owner: true, can_manage_roles: true };
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const before = await (await asMcp("/internal/identity/v1/plane/" + PLANE)).json();
  // Given in advance: their exceptions (mcp read and edit, without delete).
  assert.equal((await permissions.update(owner, { version: await permissions.version(), changes: [
    { kind: "persona", user_id: PLANE, app: "mcp", action: "leer", clients: "*" },
    { kind: "persona", user_id: PLANE, app: "mcp", action: "editar", clients: "*" }] },
    async () => ({ is_owner: true, role: "admin" }))).status, 200);
  const denied = { schema_version: "oiksys.permisos.v1", permitido: false, fuente: "ninguna" };
  assert.deepEqual(await mcp(), denied, "before coming in it does not count for them");
  const cookie = sessionCookie(await (await login()).callback());
  assert.deepEqual(await mcp(), denied, "with the OIDC session alone, not yet");
  planeAs.role = 15;
  assert.equal((await connect(cookie)).status, 303);
  const allowed = { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "persona" };
  assert.deepEqual(await mcp(), allowed, "on connecting Plane, with no role and nobody else");
  assert.deepEqual(await mcp("editar"), allowed);
  assert.deepEqual(await mcp("borrar"), denied);
  assert.equal((await roles.list(owner)).find(u => u.id === PLANE).role, null);
  assert.deepEqual(await (await asMcp("/internal/identity/v1/plane/" + PLANE)).json(), before, "same link and generation");
});

// A person whose OikSys id differs from their Plane UUID (create + link) and who comes in with «Entrar con Plane» stays
// in identities with the Plane UUID, and the MCP asks by the OikSys id: what was given in advance would never reach
// them. So it is limited to whoever has both equal: for this person, 400 and nothing saved, so that nothing is
// promised that does not happen.
test("given in advance: with an OikSys id that differs from the Plane UUID it is not given in advance (400)", async t => {
  const { request, map, db, planeAs } = await fixture(t, { identity: true });
  const { id } = await map.createUser(ISSUER, SUB, ADMIN);
  await map.linkPlane(id, PLANE, ADMIN);
  assert.notEqual(id, PLANE);
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  const owner = { id: OWNER, is_owner: true, can_manage_roles: true };
  const version = await permissions.version();
  const seed = await permissions.update(owner, { version, changes: [
    { kind: "persona", user_id: id, app: "mcp", action: "leer", clients: "*" }] }, async () => ({ is_owner: true, role: "admin" }));
  assert.equal(seed.status, 400);
  assert.deepEqual(seed.body, { error: "invalid_permissions" });
  assert.equal(await permissions.version(), version, "nothing saved or audited");
  // They come in with Plane: the login works (303), and with no promise there is nothing to become active.
  planeAs.on = true;
  const start = await request("/auth/login");
  const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
  planeAs.codes.set("plane-cx4", location.searchParams.get("code_challenge"));
  const params = new URLSearchParams({ code: "plane-cx4", state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
  assert.equal((await request("/auth/callback?" + params, { headers: { cookie: flow } })).status, 303);
  assert.deepEqual(await permissions.check(id, "mcp", "leer"), { permitido: false, fuente: "ninguna" });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_persona WHERE user_id=$1", [id]))[0].n, 0);
});

// Somebody with permissions given in advance who comes in with Plane as a guest. What was given is deleted on
// that first sign-in (with audit), does not come back if Plane makes them a member later, and withdrawing it through
// the API is valid (undoing the advance uses that PUT): 200, not 400.
test("given in advance: whoever comes in as a guest loses it, it does not come back on joining the team and undoing works", async t => {
  const { request, map, db, planeAs } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  const owner = { id: OWNER, is_owner: true, can_manage_roles: true }, admin = async () => ({ is_owner: true, role: "admin" });
  const seed = { kind: "persona", user_id: PLANE, app: "mcp", action: "leer", clients: "*" };
  assert.equal((await permissions.update(owner, { version: await permissions.version(), changes: [seed] }, admin)).status, 200);
  const enterWithPlane = async code => {
    const start = await request("/auth/login");
    const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
    planeAs.codes.set(code, location.searchParams.get("code_challenge"));
    const params = new URLSearchParams({ code, state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
    return (await request("/auth/callback?" + params, { headers: { cookie: flow } })).status;
  };
  planeAs.on = true; planeAs.role = 5;
  assert.equal(await enterWithPlane("plane-invitada"), 303);
  assert.deepEqual((await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [PLANE]))[0], { is_guest: true });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_persona WHERE user_id=$1", [PLANE]))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_audit WHERE actor_id='bff:alta-invitada' AND target_id=$1", [PLANE]))[0].n, 1);
  // Undoing the advance withdraws what it gave: it is valid even for a guest (there was nothing left: no change).
  const version = await permissions.version();
  assert.deepEqual(await permissions.update(owner, { version, changes: [{ ...seed, clients: null }] }, admin), { status: 200, body: { version } });
  // Plane makes them a member and they come in again: team, and with no MCP until somebody gives it to them.
  planeAs.role = 15;
  assert.equal(await enterWithPlane("plane-miembro"), 303);
  assert.deepEqual((await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [PLANE]))[0], { is_guest: false });
  assert.deepEqual(await permissions.check(PLANE, "mcp", "leer"), { permitido: false, fuente: "ninguna" });
});

// If saving the connection of Plane fails, or a logout takes the session first, roles.seen cannot have registered the
// person, because that would activate what was given in advance.
for (const how of ["fails", "logout"]) test(`given in advance: if the Plane connection is not saved (${how}), what was given does not become active`, async t => {
  const { login, map, connect, sessionCookie, db, hold, planeAs, request } = await fixture(t, { identity: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  const owner = { id: OWNER, is_owner: true, can_manage_roles: true };
  assert.equal((await permissions.update(owner, { version: await permissions.version(), changes: [
    { kind: "persona", user_id: PLANE, app: "mcp", action: "leer", clients: "*" }] },
    async () => ({ is_owner: true, role: "admin" }))).status, 200);
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await permissions.check(PLANE, "mcp", "leer")).permitido, false);
  planeAs.role = 15;
  hold.connect = how;
  const result = await connect(cookie);
  hold.connect = null;
  assert.notEqual(result.status, 303);
  assert.equal((await db.query("SELECT 1 FROM identities WHERE user_id=$1", [PLANE])).length, 0, "not registered in identities");
  assert.equal((await permissions.check(PLANE, "mcp", "leer")).permitido, false, "what was given in advance still does not count");
  if (how === "fails") {
    // The same OIDC session tries again and now it is saved: then yes, and only then.
    assert.equal((await connect(cookie)).status, 303);
    assert.equal((await permissions.check(PLANE, "mcp", "leer")).permitido, true);
  } else assert.equal((await request("/auth/session", { headers: { cookie } })).status, 401, "the session no longer exists");
});

// A person linked in Plane (adoption) and with no row in `identities` because they never came into the portal.
// The MCP asks the BFF the same as in a real installation: identidad:resolve and comprobar mcp·leer. With no earlier
// exceptions, coming in gives them no role: the MCP arrives when the panel assigns them a template.
test("nothing given in advance: they come in and connect Plane, and get the MCP on receiving a role with MCP", async t => {
  const { request, login, map, connect, sessionCookie, instance, db, planeAs } = await fixture(t, { identity: true });
  const TOKEN = "mcp-" + "m".repeat(40);
  const internal = await instance({ permissions: { services: parseServices(JSON.stringify({
    mcp: { token_sha256: tokenHash(TOKEN), apps: ["*"], scopes: ["identidad:resolve"] } })) } });
  const asMcp = path => internal(path, { headers: { authorization: "Bearer " + TOKEN } });
  const resolve = async () => { const r = await asMcp("/internal/identity/v1/plane/" + PLANE); return { status: r.status, body: await r.json() }; };
  const mcp = async (action = "leer") => (await asMcp(`/internal/permisos/v1/comprobar?persona=${PLANE}&app=mcp&accion=${action}`)).json();
  const denied = { schema_version: "oiksys.permisos.v1", permitido: false, fuente: "ninguna" };
  const roles = new RoleStore(db, matrix, [OWNER], Date.now, new SettingsStore(db, matrix));
  const permissions = new PermissionsStore(db, matrix, roles);
  const owner = { id: OWNER, is_owner: true, can_manage_roles: true }, asOwner = async () => ({ is_owner: true, role: "admin" });
  const seen = async () => (await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [PLANE]))[0] ?? null;

  // 0. Before coming in: the link resolves (the MCP recognizes them) but there is no person of the team, so nothing.
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const before = await resolve();
  assert.equal(before.status, 200);
  assert.equal(before.body.user_id, PLANE);
  assert.deepEqual(await mcp(), denied);
  // The role needs them to have come in; the exceptions of an adopted person can be given in advance.
  assert.equal((await roles.confirm(owner, PLANE, "studio")).status, 400, "a role before coming in: invalid_role_assignment");
  const early = await permissions.update(owner, { version: await permissions.version(), changes: [
    { kind: "persona", user_id: PLANE, app: "mcp", action: "leer", clients: "*" }] }, asOwner);
  assert.equal(early.status, 200, "the exception is accepted before coming in for an adopted person");
  // This case checks the chain with nothing given in advance; the cases «given in advance» cover its activation on
  // coming in.
  assert.equal((await permissions.update(owner, { version: await permissions.version(), changes: [
    { kind: "persona", user_id: PLANE, app: "mcp", action: "leer", clients: null }] }, asOwner)).status, 200);

  // 1. They come in with the new login. The OIDC session alone does not register them in `identities`: still no MCP.
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await (await request("/auth/session", { headers: { cookie } })).json()).plane_connectable, true);
  assert.equal(await seen(), null);
  assert.deepEqual(await mcp(), denied);

  // 2. «Conectar Plane» (one click of theirs; member, role 15): they go to `identities` as team, but with no role.
  planeAs.role = 15;
  assert.equal((await connect(cookie)).status, 303);
  assert.deepEqual(await seen(), { is_guest: false });
  const listed = (await roles.list(owner)).find(u => u.id === PLANE);
  assert.equal(listed.role, null, "there is no default role");
  assert.deepEqual(await mcp(), denied, "GAP: without a role there is no template and the MCP is denied");

  // 3. A template with MCP does not reach them while they do not have that role.
  assert.equal((await permissions.update(owner, { version: await permissions.version(), changes: [
    { kind: "rol", role: "studio", app: "mcp", action: "leer", clients: "*" },
    { kind: "rol", role: "studio", app: "mcp", action: "editar", clients: "*" }] }, asOwner)).status, 200);
  assert.deepEqual(await mcp(), denied);

  // 4. An admin gives them the role in the panel: the MCP authorizes them on the next question, without connecting
  // again. The link and its generation do not change, so the Person that the MCP has cached is still valid.
  assert.equal((await roles.confirm(owner, PLANE, "studio")).status, 200);
  assert.deepEqual(await mcp(), { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "rol" });
  assert.deepEqual(await mcp("editar"), { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "rol" });
  assert.deepEqual(await mcp("borrar"), denied);
  assert.deepEqual(await resolve(), before, "same user_id and same generation");
});

// A guest of Plane (role 5) never returns to the MCP by coming in: the BFF treats them as a client and the MCP only
// accepts the team.
test("nothing given in advance: a Plane guest who comes in stays a client and without MCP", async t => {
  const { login, map, connect, sessionCookie, instance, planeAs } = await fixture(t, { identity: true });
  const TOKEN = "mcp-" + "m".repeat(40);
  const internal = await instance({ permissions: { services: parseServices(JSON.stringify({
    mcp: { token_sha256: tokenHash(TOKEN), apps: ["*"], scopes: ["identidad:resolve"] } })) } });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  planeAs.role = 5;
  assert.equal((await connect(sessionCookie(await (await login()).callback()))).status, 303);
  const photo = await (await internal("/internal/permisos/v1/personas/" + PLANE, { headers: { authorization: "Bearer " + TOKEN } })).json();
  assert.equal(photo.member_type, "client");
  assert.deepEqual(photo.permisos, {});
});


test("automatic Plane connection preserves the OIDC session and links once", async t => {
  const { request, login, map, db, planeAs, sessionCookie } = await fixture(t, { planeAutolink: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  const response = await (await login("?next=/planificador/")).callback();
  const cookie = sessionCookie(response), location = new URL(response.headers.get("location"));
  assert.equal(location.origin, "https://mcp.oiksys.example");
  const flow = response.headers.getSetCookie().find(c => c.startsWith("__Host-nexo-flow="))?.split(";")[0];
  assert.ok(flow); assert.ok(cookie);
  let state = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(state.plane_autolink_attempted, true);
  assert.equal(state.plane_connected, false);
  planeAs.on = true;
  planeAs.codes.set("auto-code", location.searchParams.get("code_challenge"));
  const params = new URLSearchParams({ code: "auto-code", state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
  const done = await request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } });
  assert.equal(done.status, 303); assert.equal(done.headers.get("location"), "/planificador/");
  state = await (await request("/auth/session", { headers: { cookie } })).json();
  assert.equal(state.plane_connected, true);
  assert.equal((await request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } })).status, 400);
});

test("automatic failure and mismatch keep the OIDC session without retrying", async t => {
  const { request, login, map, db, planeAs, sessionCookie } = await fixture(t, { planeAutolink: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  for (const failure of ["cancel", "mismatch", "unavailable"]) {
    const response = await (await login("?next=/planificador/")).callback();
    const cookie = sessionCookie(response), location = new URL(response.headers.get("location"));
    const flow = response.headers.getSetCookie().find(c => c.startsWith("__Host-nexo-flow="))?.split(";")[0];
    planeAs.on = true; planeAs.meUser = failure === "mismatch" ? OWNER : PLANE;
    planeAs.down = failure === "unavailable" ? "network" : null;
    planeAs.codes.set("failure-code", location.searchParams.get("code_challenge"));
    const params = new URLSearchParams({ state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example", ...(failure === "cancel" ? { error: "access_denied" } : { code: "failure-code" }) });
    const done = await request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } });
    assert.equal(done.status, 303, failure); assert.equal(done.headers.get("location"), "/planificador/");
    const state = await (await request("/auth/session", { headers: { cookie } })).json();
    assert.equal(state.plane_connected, false); assert.equal(state.plane_autolink_attempted, true);
    assert.equal((await request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } })).status, 400);
  }
});

test("automatic connection is skipped without a Plane link and cannot revive a logout", async t => {
  const { request, login, map, db, planeAs, sessionCookie } = await fixture(t, { planeAutolink: true });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1, 'Person', false)", [PLANE]);
  const first = await (await login()).callback();
  const cookie = sessionCookie(first), location = new URL(first.headers.get("location"));
  const flow = first.headers.getSetCookie().find(c => c.startsWith("__Host-nexo-flow="))?.split(";")[0];
  const session = await (await request("/auth/session", { headers: { cookie } })).json();
  const logout = await request("/auth/logout", { method: "POST", headers: { cookie: cookie + "; " + flow, origin: "https://oiksys.example", "x-csrf-token": session.csrf_token } });
  assert.equal(logout.status, 200);
  planeAs.on = true; planeAs.codes.set("late-code", location.searchParams.get("code_challenge"));
  const params = new URLSearchParams({ code: "late-code", state: location.searchParams.get("state"), iss: "https://mcp.oiksys.example" });
  assert.notEqual((await request("/auth/callback?" + params, { headers: { cookie: cookie + "; " + flow } })).status, 303);
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 401);
  await map.unlink(ISSUER, SUB, ADMIN);
  await map.createUser(ISSUER, SUB, ADMIN);
  const noPlane = await (await login("?next=/planificador/")).callback();
  assert.equal(noPlane.headers.get("location"), "/planificador/");
  assert.equal((await (await request("/auth/session", { headers: { cookie: sessionCookie(noPlane) } })).json()).plane_autolink_attempted, false);
});

test('catalogue BFF reads accept an OIDC-only team person and panel cl_ scope', async t => {
  const toolsDir = await tempDir(t, 'catalogue-tools-');
  const f = await fixture(t, { identity: true, configExtra: { membershipMode: '1', clientsPanel: '1', tools: { dir: toolsDir } } });
  const { id } = await f.map.createUser(ISSUER, SUB, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Synthetic', false)", [id]);
  await f.db.run("INSERT INTO local_membership VALUES ($1, 'team')", [id]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const a = 'cl_00000000000000000000000001', b = 'cl_00000000000000000000000002';
  const project = '11111111-1111-4111-8111-111111111111';
  for (const [client, name] of [[a, 'A'], [b, 'B']])
    await f.db.run("INSERT INTO oiksys_clients VALUES ($1, $2, 'active', 1, 0, 0)", [client, name]);
  await f.db.run('INSERT INTO oiksys_plane_owners VALUES ($1, $2, 0)', [project, a]);
  await f.db.run('INSERT INTO oiksys_client_plane_links (client_id, link_version, project_id, valid_from, actor) VALUES ($1, 1, $2, 0, $3)', [a, project, OWNER]);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', $2, $3, 0)", [id, JSON.stringify([project]), OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const call = path => f.request(path, { headers: { cookie } });
  const session = await call('/auth/session');
  assert.equal(session.status, 200, await session.text());
  const clients = await call('/api/bff/v1/clientes');
  const clientsBody = await clients.json();
  assert.equal(clients.status, 200, JSON.stringify(clientsBody));
  assert.deepEqual(clientsBody.clients, [{ id: a, name: 'A' }]);
  assert.equal((await call('/api/bff/v1/my-permissions')).status, 200);
  assert.equal((await call('/api/bff/v1/my-tools')).status, 200);
  const asserted = await verify(f.request, cookie);
  assert.equal(asserted.status, 204);
  const value = await (await me(f.request, asserted.headers.get('x-oiksys-identity'))).json();
  assert.deepEqual([value.user.id, value.user.member_type, value.clientes.map(c => c.id)], [id, 'team', [a]]);
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='anuncios' AND action='leer'", [JSON.stringify('*'), id]);
  assert.deepEqual((await (await call('/api/bff/v1/clientes')).json()).clients, [{ id: a, name: 'A' }, { id: b, name: 'B' }]);
  const unknown = 'cl_00000000000000000000000003';
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='anuncios' AND action='leer'", [JSON.stringify([b, unknown]), id]);
  const unlinked = await call('/api/bff/v1/clientes');
  assert.equal(unlinked.status, 200);
  assert.deepEqual((await unlinked.json()).clients, [{ id: b, name: 'B' }]);
  await f.db.run("DELETE FROM permisos_persona WHERE user_id=$1 AND app='anuncios' AND action='leer'", [id]);
  assert.deepEqual((await (await call('/api/bff/v1/clientes')).json()).clients, []);
  const own = await call('/api/bff/v1/my-permissions');
  assert.equal(own.status, 200);
  assert.deepEqual((await own.json()).apps.find(app => app.id === 'anuncios').actions.leer, { all: false, clients: [] });
  assert.equal(f.plane.length, 0);
});

test('my clients answers an OIDC-only session by the panel alone, with no Plane request and no 409', async t => {
  const f = await fixture(t, { identity: true, configExtra: { membershipMode: '1', clientsPanel: '1' } });
  const { id } = await f.map.createUser(ISSUER, SUB, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Synthetic', false)", [id]);
  await f.db.run("INSERT INTO local_membership VALUES ($1, 'team')", [id]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const a = 'cl_00000000000000000000000001', b = 'cl_00000000000000000000000002', c = 'cl_00000000000000000000000003';
  const project = '11111111-1111-4111-8111-111111111111';
  for (const [client, name] of [[a, 'A'], [b, 'B'], [c, 'C']])
    await f.db.run("INSERT INTO oiksys_clients VALUES ($1, $2, 'active', 1, 0, 0)", [client, name]);
  await f.db.run('INSERT INTO oiksys_plane_owners VALUES ($1, $2, 0)', [project, a]);
  await f.db.run('INSERT INTO oiksys_client_plane_links (client_id, link_version, project_id, valid_from, actor) VALUES ($1, 1, $2, 0, $3)', [a, project, OWNER]);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', $2, $3, 0)", [id, JSON.stringify([a]), OWNER]);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1, 'crm', 'leer', $2, $3, 0)", [id, JSON.stringify([b]), OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const session = await (await f.request('/auth/session', { headers: { cookie } })).json();
  assert.equal(session.plane_connected, false);
  const before = f.plane.length;
  const response = await f.request('/api/bff/v1/my-clients', { headers: { cookie } });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(body, { schema_version: 'oiksys.bff-my-clients.v1', plane_membership_known: false, clients: [
    { id: a, name: 'A', plane_project_id: null }, { id: b, name: 'B', plane_project_id: null }] }, 'rules 1 and 2; no project without Plane');
  assert.equal(f.plane.length, before, 'this read makes no Plane request');
  assert.equal(f.plane.length, 0);
});

// Plane down: the connected session is served with the OikSys identity and no projects, so the list says it
// could not apply membership instead of shrinking silently.
for (const down of ['network', 'nexo'])
  test(`my clients with Plane down (${down}): 200 without the Plane-only client and plane_membership_known false`, async t => {
    const { request, login, map, connect, sessionCookie, planeAs, db } = await fixture(t, { identity: true });
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    if (down === 'nexo') planeAs.expiresIn = 3600;
    const a = 'cl_00000000000000000000000001', b = 'cl_00000000000000000000000002';
    const project = '11111111-1111-4111-8111-111111111111';
    for (const [client, name] of [[a, 'A'], [b, 'B']])
      await db.run("INSERT INTO oiksys_clients VALUES ($1, $2, 'active', 1, 0, 0)", [client, name]);
    await db.run('INSERT INTO oiksys_plane_owners VALUES ($1, $2, 0)', [project, a]);
    await db.run('INSERT INTO oiksys_client_plane_links (client_id, link_version, project_id, valid_from, actor) VALUES ($1, 1, $2, 0, $3)', [a, project, OWNER]);
    await db.run("INSERT INTO permisos_persona VALUES ($1, 'crm', 'leer', $2, $3, 0)", [PLANE, JSON.stringify([b]), OWNER]);
    planeAs.projects = [{ id: project, name: 'A', identifier: 'A', role: 15 }];
    const cookie = sessionCookie(await (await login()).callback());
    assert.equal((await connect(cookie)).status, 303);
    const read = async () => { const r = await request('/api/bff/v1/my-clients', { headers: { cookie } }); const body = await r.json(); assert.equal(r.status, 200, JSON.stringify(body)); return body; };
    assert.deepEqual(await read(), { schema_version: 'oiksys.bff-my-clients.v1', plane_membership_known: true, clients: [
      { id: a, name: 'A', plane_project_id: project }, { id: b, name: 'B', plane_project_id: null }] }, 'Plane up: its projects are the real ones');
    planeAs.down = down;
    assert.deepEqual(await read(), { schema_version: 'oiksys.bff-my-clients.v1', plane_membership_known: false, clients: [
      { id: b, name: 'B', plane_project_id: null }] }, 'Plane down: rules 1 and 2 only, and the answer says so');
    planeAs.down = null;
    assert.equal((await read()).plane_membership_known, true, 'Plane back');
  });

test('adopted enrolment resend uses the invitations guard, durable UUID and actor without exposing the link', async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Owner',false)", [OWNER]);
  const person = '00000000-0000-4000-8000-0000000000b1', subject = '00000000-0000-4000-8000-0000000000b2';
  await map.adopt(ISSUER, subject, person, 'synthetic-915', OWNER);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  const calls = [], second = await instance({ adoptedResend: true, accountsGateway: { async send(order, body) { calls.push({ order, body }); return { ok: true }; } } });
  const headers = { cookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token, 'content-type': 'application/json' };
  const path = `/api/admin/adopted-enrollments/${person}/resend`, requestId = '00000000-0000-4000-8000-0000000000b3';
  const post = h => second(path, { method: 'POST', headers: h, body: JSON.stringify({ request_id: requestId }) });
  assert.equal((await second('/api/admin/adopted-enrollments')).status, 401);
  assert.equal((await post({ ...headers, 'x-csrf-token': 'wrong' })).status, 403);
  const listing = await (await second('/api/admin/adopted-enrollments', { headers })).json();
  assert.deepEqual(listing.people, [{ user_id: person, state: 'ready', request_id: null }]);
  const result = await post(headers);
  assert.equal(result.status, 202); assert.deepEqual(await result.json(), { ok: true });
  assert.equal((await post(headers)).status, 202);
  assert.deepEqual(calls, [], 'the route only enqueues; the 30 s worker sends');
  const audit = await db.query('SELECT actor,user_id,request_id,action FROM adopted_resend_audit ORDER BY id');
  assert.ok(audit.every(entry => entry.actor === OWNER && entry.user_id === person && entry.request_id === requestId));
  assert.ok(!JSON.stringify(audit).includes('@'));
});

test('invitations and adopted resends refuse an administrator whose session proves no second factor', async t => {
  const { map, db, config, planeAs, instance } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Owner',false)", [OWNER]);
  const person = '00000000-0000-4000-8000-0000000000d1';
  await map.adopt(ISSUER, '00000000-0000-4000-8000-0000000000d2', person, 'synthetic', OWNER);
  // A session that only comes from Plane: it administers, and nothing in it says there was a second factor.
  Object.assign(planeAs, { on: true, meUser: OWNER, role: 20 }); planeAs.access.add('plane-only');
  const session = await new SessionStore({ db, key: config.key }).create({ access_token: 'plane-only', refresh_token: 'r',
    expires_at: Date.now() + 3600000, scope: 'nexo', user: { id: OWNER } });
  const send = await instance({ adoptedResend: true, accountsGateway: { async send() { throw new Error('must not be asked'); } } });
  const cookie = '__Host-nexo=' + session.cookie, me = await (await send('/auth/session', { headers: { cookie } })).json();
  assert.equal(me.user.can_manage_roles, true);
  const headers = { cookie, origin: 'https://oiksys.example', 'x-csrf-token': me.csrf_token, 'content-type': 'application/json' };
  const post = (path, body) => send(path, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal((await send('/api/admin/invitations', { headers })).status, 403);
  assert.equal((await post('/api/admin/invitations', { nombre: 'Ana', correo: 'ana@example.test', role: 'paid' })).status, 403);
  assert.equal((await send('/api/admin/adopted-enrollments', { headers })).status, 403);
  assert.equal((await post(`/api/admin/adopted-enrollments/${person}/resend`, { request_id: '00000000-0000-4000-8000-0000000000d3' })).status, 403);
  for (const table of ['invitations', 'adopted_resend_requests', 'adopted_resend_audit'])
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n, 0, table);
});

// The proxy stops waiting for BFF response headers after 5 s and the IAM gate takes ~7 s, so the
// route answers once the request is durable, the worker's IAM call blocks no other write, and it sends exactly once.
test('adopted resend answers 202 before IAM answers, does not block during a send, and sends once', { timeout: 4 * STUCK_MS }, async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Owner',false)", [OWNER]);
  const person = '00000000-0000-4000-8000-0000000000c1', subject = '00000000-0000-4000-8000-0000000000c2';
  const other = '00000000-0000-4000-8000-0000000000c4', otherSubject = '00000000-0000-4000-8000-0000000000c5';
  await map.adopt(ISSUER, subject, person, 'synthetic-1433', OWNER);
  await map.adopt(ISSUER, otherSubject, other, 'synthetic-1433', OWNER);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  // A held IAM stub: each call waits until the test releases it.
  const calls = [];
  let entered, release;
  const door = { send(order, body) {
    calls.push({ order, body }); entered?.();
    return new Promise(resolve => { release = () => resolve({ ok: true }); });
  } };
  let tick;
  const server = await instance({ adoptedResend: true, accountsGateway: door },
    { setTimer(fn) { tick = fn; return { unref() { return this; } }; }, clearTimer() {} });
  const headers = { cookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token, 'content-type': 'application/json' };
  const requestId = '00000000-0000-4000-8000-0000000000c3', otherRequest = '00000000-0000-4000-8000-0000000000c6';
  // IAM never answers until the test releases it, so a route that waited for it would not answer at all: the limit only
  // ends that wait.
  const post = (who, id) => server(`/api/admin/adopted-enrollments/${who}/resend`, { method: 'POST', headers, body: JSON.stringify({ request_id: id }),
    signal: AbortSignal.timeout(STUCK_MS) });
  const rows = () => db.query('SELECT id, user_id, state, attempts FROM adopted_resend_requests ORDER BY created, id');
  const actions = id => db.query('SELECT action FROM adopted_resend_audit WHERE request_id=$1 ORDER BY id', [id]).then(r => r.map(x => x.action));

  const first = await post(person, requestId);
  assert.equal(first.status, 202); assert.deepEqual(await first.json(), { ok: true });
  assert.deepEqual(calls, [], 'IAM has not been called when the route answers');
  assert.deepEqual(await rows(), [{ id: requestId, user_id: person, state: 'pending', attempts: 0 }], 'the pending row is durable');
  assert.deepEqual(await actions(requestId), ['adopted_resend_requested']);

  assert.equal((await post(person, requestId)).status, 202, 'the same UUID is accepted again');
  assert.equal((await rows()).length, 1, 'a repeated UUID adds no work');
  assert.deepEqual(await actions(requestId), ['adopted_resend_requested']);

  // The worker tick takes the request and IAM holds it.
  const started = new Promise(resolve => { entered = resolve; });
  tick(); await started;
  assert.deepEqual(calls, [{ order: 'reenviar', body: { subject, solicitud: requestId } }]);

  // Submissions during the held send: an ambiguous browser retry (same UUID) and another person. The IAM call holds
  // no lock, so both answer while it is held and neither causes a second IAM call. Meanwhile the timers of the portal do
  // not fire, so a route that waited for IAM only for a while would not answer either.
  const goOn = holdTimers();
  try {
    assert.equal((await post(person, requestId)).status, 202);
    assert.equal((await post(other, otherRequest)).status, 202);
    const listing0 = await (await server('/api/admin/adopted-enrollments', { headers })).json();
    assert.deepEqual(listing0.people.find(row => row.user_id === person), { user_id: person, state: 'pending', request_id: requestId },
      'a claimed request still reads as pending');
  } finally { goOn(); }
  release();
  const deadline = Date.now() + STUCK_MS;
  while ((await rows()).find(row => row.id === requestId)?.state !== 'sent' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await rows(), [
    { id: requestId, user_id: person, state: 'sent', attempts: 1 },
    { id: otherRequest, user_id: other, state: 'pending', attempts: 0 }]);
  assert.deepEqual(await actions(requestId), ['adopted_resend_requested', 'adopted_resent'], 'exactly one sent audit entry');
  assert.deepEqual(await actions(otherRequest), ['adopted_resend_requested']);
  assert.equal(calls.length, 1, 'exactly one send; the other person waits for the next tick');
  const listing = await (await server('/api/admin/adopted-enrollments', { headers })).json();
  assert.deepEqual(listing.people.find(row => row.user_id === person), { user_id: person, state: 'sent', request_id: requestId });
});

test('adopted resend flag defaults off: routes return 404 and the worker is not called', async t => {
  const { request, login, map, sessionCookie, db, instance } = await fixture(t);
  const { AdoptedResends } = await import('../src/adopted-resends.mjs');
  await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await db.run("INSERT INTO identities VALUES ($1,'Owner',false)", [OWNER]);
  const cookie = sessionCookie(await (await login()).callback());
  const { csrf_token } = await (await request('/auth/session', { headers: { cookie } })).json();
  const headers = { cookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token, 'content-type': 'application/json' };
  const door = { async send() { return { ok: true }; } };
  let tick, calls = 0;
  const prior = AdoptedResends.prototype.drain;
  AdoptedResends.prototype.drain = async function() { calls++; };
  t.after(() => { AdoptedResends.prototype.drain = prior; });
  const timerOptions = { setTimer(fn) { tick=fn; return { unref() { return this; } }; }, clearTimer() {} };
  const disabled = await instance({ accountsGateway: door }, timerOptions);
  assert.equal((await disabled('/api/admin/adopted-enrollments', { headers })).status, 404);
  assert.equal((await disabled('/api/admin/adopted-enrollments/00000000-0000-4000-8000-000000000002/resend',
    { method:'POST', headers, body:JSON.stringify({request_id:'00000000-0000-4000-8000-000000000003'}) })).status, 404);
  tick(); assert.equal(calls, 0, 'the disabled worker is never called');
  const enabled = await instance({ accountsGateway: door, adoptedResend: true }, timerOptions);
  assert.equal((await enabled('/api/admin/adopted-enrollments', { headers })).status, 200);
  tick(); assert.equal(calls, 1, 'the enabled worker runs');
});

test('WhatsApp binding requires admin enrollment and the person own opt-in', async t => {
  const f = await fixture(t, { configExtra: { whatsappBinding: { key: Buffer.alloc(32, 19) } } });
  await f.map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Synthetic', false)", [OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const session = await (await f.request('/auth/session', { headers: { cookie } })).json();
  const person = session.user.id, csrf = session.csrf_token, sender = '+' + '3'.repeat(10);
  const options = body => ({ method: 'POST', headers: { cookie, origin: 'https://oiksys.example', 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) });
  const adminUrl = '/api/admin/whatsapp-binding', ownUrl = '/api/whatsapp-binding';
  assert.equal((await f.request(adminUrl, options({ action: 'enroll', person_id: person, sender }))).status, 200);
  const listing = await (await f.request(adminUrl, { headers: { cookie } })).text();
  assert.equal(listing.includes(sender), false);
  const binding = await (await f.request(ownUrl, { headers: { cookie } })).json();
  assert.equal(binding.state, 'unverified');
  assert.equal((await f.request(adminUrl, options({ action: 'confirm', person_id: person, binding_id: binding.binding_id, version: binding.version }))).status, 200);
  const confirmed = await (await f.request(ownUrl, { headers: { cookie } })).json();
  assert.equal(confirmed.state, 'verified');
  assert.equal((await f.request(ownUrl, options({ action: 'opt_in', binding_id: confirmed.binding_id, version: confirmed.version }))).status, 200);
  assert.equal((await (await f.request(ownUrl, { headers: { cookie } })).json()).state, 'opted_in');
  assert.equal((await f.request(ownUrl, options({ action: 'revoke' }))).status, 200);
  assert.equal((await (await f.request(ownUrl, { headers: { cookie } })).json()).state, 'none');
});

test('WhatsApp binding is closed by default and its service routes stay closed pending TLS', async t => {
  const proxyKey = 'synthetic-proxy-key-' + 's'.repeat(32);
  const f = await fixture(t, { configExtra: { delegationProxyKey: async () => proxyKey } });
  await f.map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Synthetic', false)", [OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  assert.equal((await f.request('/api/whatsapp-binding', { headers: { cookie } })).status, 404);
  assert.equal((await f.request('/api/admin/whatsapp-binding', { headers: { cookie } })).status, 404);
  assert.equal((await f.request('/internal/agent-delegation/v1/resolve', { method: 'POST', headers: { 'x-oiksys-service-client': 'bridge' } })).status, 403);
  assert.equal((await f.request('/internal/agent-delegation/v1/resolve', { method: 'POST', headers: { 'x-oiksys-service-client': 'bridge', 'x-oiksys-delegation-proxy-key': 'wrong' } })).status, 403);
  assert.equal((await f.request('/internal/agent-delegation/v1/resolve', { method: 'POST', headers: { 'x-oiksys-delegation-proxy-key': proxyKey } })).status, 404);
  const enabled = await f.instance({ whatsappBinding: { key: Buffer.alloc(32, 31) }, identity: { isInternalRequest: async () => true } });
  assert.equal((await enabled('/internal/agent-delegation/v1/resolve', { method: 'POST', headers: { 'x-oiksys-service-client': 'bridge' } })).status, 403);
  assert.equal((await enabled('/internal/agent-delegation/v1/resolve', { method: 'POST', headers: { 'x-oiksys-service-client': 'bridge', 'x-oiksys-delegation-proxy-key': 'wrong' } })).status, 403);
});

test('a non-admin cannot enroll or recover another WhatsApp binding', async t => {
  const f = await fixture(t, { configExtra: { whatsappBinding: { key: Buffer.alloc(32, 20) } } });
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Synthetic', false)", [PLANE]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const session = await (await f.request('/auth/session', { headers: { cookie } })).json();
  const options = body => ({ method: 'POST', headers: { cookie, origin: 'https://oiksys.example', 'content-type': 'application/json', 'x-csrf-token': session.csrf_token }, body: JSON.stringify(body) });
  assert.equal((await f.request('/api/admin/whatsapp-binding', { headers: { cookie } })).status, 403);
  assert.equal((await f.request('/api/admin/whatsapp-binding', options({ action: 'enroll', person_id: PLANE, sender: '+' + '4'.repeat(10) }))).status, 403);
  assert.equal((await f.request('/api/admin/whatsapp-binding', options({ action: 'revoke', person_id: PLANE }))).status, 403);
});

for (const replacement of [false, true]) test(`MCP handoff rejects an OIDC anchor ${replacement ? 'reassigned' : 'removed'} before the identity lock`, async t => {
  const f = await fixture(t, { identity: true, configExtra: { mcpConnect: true, mcpConsentBinding: { receiptKeys: [] },
    planeLink: { appIssuer: ISSUER, client: { workspace: 'demo', issuer: 'https://plane.synthetic/', list: async () => [] } } } });
  const { id } = await f.map.createUser(ISSUER, SUB, ADMIN);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  assert.ok(cookie);
  const path = () => '/auth/mcp/connect?request=' + randomBytes(32).toString('base64url');
  assert.equal((await f.request(path(), { headers: { cookie } })).status, 302);
  let between = false, unlinked = false;
  f.hold.stall = text => { if (text === "SELECT id FROM oiksys_users WHERE id=$1 AND status='active'") between = true; return null; };
  f.hold.txStall = async () => {
    if (between) {
      between = false;
      await f.map.unlink(ISSUER, SUB, ADMIN);
      if (replacement) await f.map.createUser(ISSUER, SUB, ADMIN);
      unlinked = true;
    }
  };
  const response = await f.request(path(), { headers: { cookie } });
  assert.equal(unlinked, true);
  assert.equal((await f.db.query('SELECT 1 FROM oiksys_identities WHERE user_id=$1', [id])).length, 0);
  assert.notEqual(response.status, 302, 'no assertion may be signed for the old anchor');
});

// Agentes (/agentes/, Hermes's panel, /api/agentes) asks holders of agente · administrar for the second factor.
const withAgents = () => ({ configExtra: { identity: { isInternalRequest: async () => true,
  signer: createIdentitySigner({ privateKey: keys.privateKey, kid: "test-key", modules: { ...IDENTITY_MODULES, agente: ["team"] } }) } } });
const agentsGate = (request, cookie, uri = "/api/agentes/v2/agents") => request("/internal/auth/v1/verify", { headers: { cookie,
  "x-oiksys-module": "agente", "x-forwarded-method": "GET", "x-forwarded-uri": uri } });
const hermes = (request, cookie) => agentsGate(request, cookie, "/agentes/hermes/equipo/");
async function planeOnly(f) {
  f.planeAs.on = true;
  const start = await f.request("/auth/login");
  const location = new URL(start.headers.get("location")), flow = start.headers.get("set-cookie").split(";")[0];
  const code = "plane-" + randomBytes(8).toString("hex");
  f.planeAs.codes.set(code, location.searchParams.get("code_challenge"));
  return f.sessionCookie(await f.request("/auth/callback?" + new URLSearchParams({ code, state: location.searchParams.get("state"),
    iss: "https://mcp.oiksys.example" }), { headers: { cookie: flow } }));
}
async function agentsPerson(f) {
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Persona', false)", [PLANE]);
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'studio', $2, $3)", [PLANE, OWNER, Date.now()]);
  return {
    own: clients => clients === null ? f.db.run("DELETE FROM permisos_persona WHERE user_id=$1 AND app='agente' AND action='administrar'", [PLANE])
      : f.db.run(`INSERT INTO permisos_persona VALUES ($1,'agente','administrar',$2,$3,1) ON CONFLICT (user_id, app, action)
        DO UPDATE SET clients=excluded.clients`, [PLANE, JSON.stringify(clients), OWNER]),
    template: (role, clients) => f.db.run(`INSERT INTO permisos_rol VALUES ($1,'agente','administrar',$2,$3,1) ON CONFLICT (role, app, action)
      DO UPDATE SET clients=excluded.clients`, [role, JSON.stringify(clients), OWNER]),
  };
}

test("`agente` · `administrar`: Agentes asks for the second factor whatever the session is; the rest is still open", async t => {
  const f = await fixture(t, withAgents()), { request, login, claims, sessionCookie, connect } = f;
  const { own, template } = await agentsPerson(f);
  claims.amr = ["pwd"];
  const weak = sessionCookie(await (await login()).callback());
  const status = async (check, cookie) => (await check(request, cookie)).status;
  const session = async cookie => (await request("/auth/session", { headers: { cookie } })).status;
  assert.equal(await status(agentsGate, weak), 204, "without the permission, Agentes opens");
  // Hermes's panel asks for the factor whatever the grant says right now: no race with its own permission gate.
  assert.equal(await status(hermes, weak), 403);
  // Only the canonical form of an Agentes path is accepted: the proxy would route these to Hermes too.
  for (const uri of ["/agentes/HERMES/equipo/", "/agentes/%68ermes/equipo/", "/agentes//hermes/equipo/", "/agentes/Hermes", "/api/agentes/%76%32/agents",
    "/agentes/x//../hermes/equipo/", "/agentes/x/../hermes/equipo/", "/agentes/./hermes/"])
    assert.equal((await agentsGate(request, weak, uri)).status, 400, uri);
  // Person exception only: Agentes closes, the session and the other modules stay open.
  await own("*");
  assert.equal(await status(agentsGate, weak), 403);
  assert.equal(await session(weak), 200);
  assert.equal(await status(verify, weak), 204);
  // Signing in without the factor gets the notice, as for an administrator.
  assert.equal((await (await login()).callback()).headers.get("location"), "/?aviso=segundo-factor");
  // An exception [] over a granting role template removes it; the template alone grants it.
  await template("studio", "*"); await own([]);
  assert.equal(await status(agentsGate, weak), 204);
  await own(null);
  assert.equal(await status(agentsGate, weak), 403);
  // With the factor it passes, also once Plane is connected.
  claims.amr = ["pwd", "mfa"];
  const strong = sessionCookie(await (await login()).callback());
  assert.equal(await status(agentsGate, strong), 204);
  assert.equal(await status(hermes, strong), 204);
  assert.equal((await connect(strong)).status, 303);
  assert.equal(await status(agentsGate, strong), 204);
  assert.equal(await status(hermes, strong), 204);
  // A Plane-only session carries no proof of the factor.
  const plane = await planeOnly(f);
  assert.equal(await session(plane), 200);
  assert.equal(await status(verify, plane), 204);
  assert.equal(await status(agentsGate, plane), 403);
  assert.equal(await status(hermes, plane), 403);
  // A guest holds nothing, whatever is left in the tables.
  await f.db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [PLANE]);
  await own("*");
  claims.amr = ["pwd"];
  const guest = sessionCookie(await (await login()).callback());
  assert.equal(await session(guest), 200);
});

test("agente · administrar: a cached assertion of Agentes does not survive the grant, with Plane connected", async t => {
  const f = await fixture(t, withAgents()), { request, login, claims, sessionCookie, connect, db } = f;
  const { own, template } = await agentsPerson(f);
  claims.amr = ["pwd"];
  const cookie = sessionCookie(await (await login()).callback());
  assert.equal((await connect(cookie)).status, 303);
  const cached = async () => { const response = await agentsGate(request, cookie); return [response.status, response.headers.get("x-oiksys-identity")]; };
  const [first, token] = await cached();
  assert.equal(first, 204);
  assert.deepEqual(await cached(), [204, token], "the second verify is a cache hit");
  // Person exception granted while the assertion is cached.
  await own("*");
  assert.equal((await cached())[0], 403);
  // /me with the cached assertion is closed too.
  assert.equal((await request("/internal/identity/v1/me", { headers: { "x-oiksys-identity": token } })).status, 403);
  await own(null);
  const [again, second] = await cached();
  assert.equal(again, 204);
  assert.deepEqual(await cached(), [204, second]);
  // Role change into a role whose template grants it, while cached.
  await template("paid", "*");
  await db.run("UPDATE role_assignments SET role='paid' WHERE user_id=$1", [PLANE]);
  assert.equal((await cached())[0], 403);
});

test("agente · administrar: if asking for the permissions fails, only Agentes closes", async t => {
  const f = await fixture(t, withAgents()), { request, login, claims, sessionCookie, hold } = f;
  await agentsPerson(f);
  claims.amr = ["pwd"];
  const cookie = sessionCookie(await (await login()).callback());
  // The permissions lookup runs in its own snapshot transaction: every transaction fails from here on.
  hold.txStall = () => Promise.reject(new Error("permissions down"));
  assert.equal((await request("/auth/session", { headers: { cookie } })).status, 200);
  assert.equal((await verify(request, cookie)).status, 204, "other modules stay open");
  assert.equal((await agentsGate(request, cookie)).status, 503, "Agentes stays closed");
  // On Hermes the factor is missing anyway; without a readable grant the refusal stays generic.
  assert.deepEqual(await refusal(await hermes(request, cookie)), [403, "forbidden", "private, no-store"]);
  hold.txStall = () => null;
  assert.equal((await agentsGate(request, cookie)).status, 204);
});

// Only for Hermes: the holder learns that their own factor is what is missing,
// only on Hermes's panel, only from the MFA branch. A page navigation gets the Spanish page; any other request the
// code.
const refusal = async response => [response.status, response.status === 204 ? null : (await response.json()).error.code,
  response.headers.get("cache-control")];
const navigate = (request, cookie, uri, method = "GET") => request("/internal/auth/v1/verify", { headers: { cookie, "x-oiksys-module": "agente",
  "x-forwarded-method": method, "x-forwarded-uri": uri, "sec-fetch-mode": "navigate", accept: "text/html" } });
async function factorPage(response) {
  assert.equal(response.status, 403);
  assert.match(response.headers.get("content-type"), /^text\/html; charset=utf-8$/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(response.headers.get("content-security-policy"), /default-src 'none'/);
  assert.equal(response.headers.get("x-oiksys-identity"), null);
  const html = await response.text();
  assert.match(html, /<h1>Completa el segundo factor para entrar<\/h1>/);
  assert.match(html, /href="https:\/\/[^"]+\/if\/flow\/oiksys-segundo-factor\/"/);
  assert.doesNotMatch(html, /<script/i);
  return html;
}
test("agente · administrar: without the factor, the holder sees the reason only in Hermes; everywhere else the refusal is the generic one", async t => {
  const f = await fixture(t, withAgents()), { request, login, claims, sessionCookie, db } = f;
  const { own } = await agentsPerson(f);
  claims.amr = ["pwd"];
  const weak = sessionCookie(await (await login()).callback());
  const missing = [403, "second_factor_required", "private, no-store"], generic = [403, "forbidden", "private, no-store"];
  // Without the grant: ordinary Agentes opens, Hermes keeps its generic refusal, also on a page.
  assert.deepEqual(await refusal(await agentsGate(request, weak)), [204, null, "private, no-store"]);
  assert.deepEqual(await refusal(await hermes(request, weak)), generic);
  assert.deepEqual(await refusal(await navigate(request, weak, "/agentes/hermes/equipo/")), generic);
  // A path refused before the gate stays 400.
  assert.deepEqual(await refusal(await agentsGate(request, weak, "/agentes//hermes/equipo/")), [400, "invalid_request", "private, no-store"]);
  await own("*");
  // The holder on ordinary Agentes: the generic refusal, on the API and on a page (the reason is shown on Hermes only).
  for (const response of [await agentsGate(request, weak), await navigate(request, weak, "/agentes/"), await navigate(request, weak, "/agentes/x")])
    assert.deepEqual(await refusal(response), generic);
  // On Hermes: the code for a request that is not a navigation, the page for a navigation.
  assert.deepEqual(await refusal(await hermes(request, weak)), missing);
  for (const uri of ["/agentes/hermes/equipo/", "/agentes/hermes/tareas/", "/agentes/hermes"]) await factorPage(await navigate(request, weak, uri));
  // HEAD carries the same status and headers, with no body, and the identity header never leaks.
  const head = await navigate(request, weak, "/agentes/hermes/equipo/", "HEAD");
  assert.equal(head.status, 403); assert.equal(head.headers.get("x-oiksys-identity"), null); assert.equal(await head.text(), "");
  // The same holder with the factor passes everywhere; the reason belongs to the weak session only.
  claims.amr = ["pwd", "mfa"];
  const strong = sessionCookie(await (await login()).callback());
  assert.deepEqual(await refusal(await agentsGate(request, strong)), [204, null, "private, no-store"]);
  assert.deepEqual(await refusal(await hermes(request, strong)), [204, null, "private, no-store"]);
  assert.equal((await navigate(request, strong, "/agentes/hermes/equipo/")).status, 204);
  assert.deepEqual(await refusal(await hermes(request, weak)), missing);
  // Another module is not concerned.
  assert.equal((await verify(request, weak)).status, 204);
  // /me with an assertion issued before the grant: still the generic refusal (the module reads it, not the browser).
  await own(null);
  const token = (await agentsGate(request, weak)).headers.get("x-oiksys-identity");
  await own("*");
  const me = await request("/internal/identity/v1/me", { headers: { "x-oiksys-identity": token } });
  assert.deepEqual(await refusal(me), generic);
  // A guest is refused before the gate.
  await db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [PLANE]);
  claims.amr = ["pwd"];
  const guest = sessionCookie(await (await login()).callback());
  assert.deepEqual(await refusal(await agentsGate(request, guest)), generic);
  assert.deepEqual(await refusal(await hermes(request, guest)), generic);
  assert.deepEqual(await refusal(await navigate(request, guest, "/agentes/hermes/equipo/")), generic);
});

test("agente · administrar: a session only of Plane of the holder sees the reason in Hermes", async t => {
  const f = await fixture(t, withAgents()), { request } = f;
  const { own } = await agentsPerson(f);
  await own("*");
  const plane = await planeOnly(f);
  assert.deepEqual(await refusal(await agentsGate(request, plane)), [403, "forbidden", "private, no-store"]);
  assert.deepEqual(await refusal(await hermes(request, plane)), [403, "second_factor_required", "private, no-store"]);
  await factorPage(await navigate(request, plane, "/agentes/hermes/equipo/"));
});

test("without agente · administrar, the session and the connection with Plane go on, with and without MFA", async t => {
  for (const amr of [["pwd"], ["pwd", "mfa"]]) {
    const label = amr.join("+");
    const { request, login, map, db, claims, sessionCookie, connect } = await fixture(t, withAgents());
    await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    await db.run("INSERT INTO identities VALUES ($1, 'Persona', false)", [PLANE]);
    await db.run("INSERT INTO role_assignments VALUES ($1, 'studio', $2, $3)", [PLANE, OWNER, Date.now()]);
    // Other agente actions, and administrar taken away by an exception over a template that grants it.
    for (const action of ["usar", "contexto", "crear"]) await db.run("INSERT INTO permisos_persona VALUES ($1,'agente',$2,'\"*\"',$3,1)", [PLANE, action, OWNER]);
    await db.run("INSERT INTO permisos_rol VALUES ('studio','agente','administrar','\"*\"',$1,1)", [OWNER]);
    await db.run("INSERT INTO permisos_persona VALUES ($1,'agente','administrar','[]',$2,1)", [PLANE, OWNER]);
    const link = async () => (await db.query("SELECT id, plane_user_id, status FROM oiksys_users ORDER BY id"));
    const linked = await link();
    claims.amr = amr;
    const callback = await (await login()).callback();
    assert.equal(callback.headers.get("location"), "/", label + ": no notice");
    const cookie = sessionCookie(callback);
    const before = await request("/auth/session", { headers: { cookie } });
    assert.equal(before.status, 200, label);
    const body = await before.json();
    assert.equal(body.plane_connected, false, label);
    assert.equal(body.plane_connectable, true, label + ": «Conectar Plane» is offered");
    assert.equal((await verify(request, cookie)).status, 204, label);
    assert.equal((await agentsGate(request, cookie)).status, 204, label + ": «Agentes», without «administrar»");
    assert.equal((await connect(cookie)).status, 303, label + ": connecting Plane");
    const after = await request("/auth/session", { headers: { cookie } });
    assert.equal(after.status, 200, label);
    assert.equal((await after.json()).plane_connected, true, label);
    assert.equal((await verify(request, cookie)).status, 204, label + ": verify after connecting");
    assert.deepEqual(await link(), linked, label + ": the Plane link is untouched");
  }
});

test("company changes require an administrator session, origin and CSRF, and survive another server", async t => {
  const f = await fixture(t, { configExtra: { matrix: { ...matrix, clientIcon: "paw" } } });
  const api = "/api/company/v1";
  assert.equal((await f.request(api)).status, 401);
  await f.map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1,'Example',false)", [OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const session = await (await f.request("/auth/session", { headers: { cookie } })).json();
  const headers = { cookie, "content-type": "application/json", origin: "https://oiksys.example", "x-csrf-token": session.csrf_token };
  const initial = await f.request(api, { headers });
  assert.equal(initial.status, 200);
  assert.match(initial.headers.get("cache-control"), /no-store/);
  const { company, revision, people, entries } = await initial.json();
  assert.equal(entries.find(entry => entry.id === "clients").icon, "paw");
  assert.equal(people.some(p => p.role === "client"), false);
  const body = JSON.stringify({ company: { ...company, name: "Example Studio" }, revision, request_id: "save" });
  const put = extra => f.request(api, { headers: { ...headers, ...extra }, method: "PUT", body });
  assert.equal((await put({ origin: "https://other.example" })).status, 403);
  assert.equal((await put({ "x-csrf-token": "" })).status, 403);
  const large = await f.request(api, { method: "PUT", headers, body: " ".repeat(600_001) });
  assert.equal(large.status, 413);
  assert.deepEqual(await large.json(), { error: { code: "too_large" } });
  const invalid = await f.request(api, { method: "PUT", headers,
    body: JSON.stringify({ company: { ...company, colour: "#eeeeee" }, revision, request_id: "invalid" }) });
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), { error: { code: "company_invalid", part: "colour", problem: "faint" } });
  const preview = await f.request(api + "/preview", { method: "POST", headers, body });
  assert.equal(preview.status, 200);
  assert.ok((await preview.json()).id);
  assert.equal((await put()).status, 200);
  const second = await f.instance();
  const saved = await (await second(api, { headers })).json();
  assert.equal(saved.company.name, "Example Studio");
  assert.equal(saved.revision, 2);
  const conflict = await second(api, { method: "PUT", headers, body: body.replace('"save"', '"other"') });
  assert.equal(conflict.status, 409);
  assert.deepEqual(await conflict.json(), { error: { code: "version_conflict", by: session.user.display_name } });
  assert.equal((await put()).status, 200);
  assert.equal((await second(api + "/back", { method: "POST", headers,
    body: JSON.stringify({ revision: 2, request_id: "restore", version: 1 }) })).status, 200);
  assert.deepEqual((await (await f.request(api, { headers })).json()).company, company);
});

for (const guest of [true, false]) test(`company settings are private from a ${guest ? "guest" : "team member"}`, async t => {
  const f = await fixture(t);
  await f.map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1,'Example',$2)", [PLANE, guest]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const session = await (await f.request("/auth/session", { headers: { cookie } })).json();
  const headers = { cookie, "content-type": "application/json", origin: "https://oiksys.example", "x-csrf-token": session.csrf_token };
  for (const [method, suffix] of [["GET", ""], ["PUT", ""], ["POST", "/preview"], ["POST", "/back"]])
    assert.equal((await f.request("/api/company/v1" + suffix, { method, headers })).status, 403);
});

test("live company pages use a complete saved version across assets, preview and personal frames", async t => {
  const { build } = await import("../src/build.mjs"), { PNG } = await import("pngjs");
  const dist = join(await tempDir(t, "company-"), "portal");
  await build(dist);
  const f = await fixture(t, { configExtra: { dist, views: true } });
  await f.map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  await f.db.run("INSERT INTO identities VALUES ($1,'Example',false)", [OWNER]);
  const cookie = f.sessionCookie(await (await f.login()).callback());
  const get = path => f.request(path, { headers: { cookie } });
  const session = await (await get("/auth/session")).json(), api = "/api/company/v1";
  const send = (method, path, body) => f.request(path, { method, headers: { cookie, origin: "https://oiksys.example",
    "content-type": "application/json", "x-csrf-token": session.csrf_token }, body: JSON.stringify(body) });
  const before = await (await get("/next/")).text();
  const first = await (await get(api)).json();
  const png = PNG.sync.write({ data: Buffer.from([155, 30, 200, 255]), width: 1, height: 1 }).toString("base64");
  const company = { ...first.company, colour: "#124357", name: "Example & Co", logo: { png, on: "dark" },
    roles: { ...first.company.roles, admin: { label: "Example role", menu: ["home", "clients"] } },
    noun: { singular: "obra", plural: "obras", gender: "f" }, off: ["studio"] };
  const draft = await (await send("POST", api + "/preview", { company })).json();
  const path = "/next/?vista=" + draft.id + ".admin";
  const preview = await get(path);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("set-cookie"), null);
  const sample = await preview.text();
  assert.match(sample, /Example &amp; Co/);
  assert.match(sample, /Example role/);
  assert.match(sample, /href="\/brand\/company\/colours.css\?c=124357"/);
  assert.doesNotMatch(sample, /<a\b[^>]*\shref=/);
  assert.equal(sample.match(/<a\b[^>]* aria-current=/g).length, 3);
  assert.match(sample, /<a class="ok-skip ok-btn[^"]*"/);
  assert.match(sample, /<a class="ok-band-back"[^>]* hidden>/);
  assert.match(sample, /<nav class="ok-menu is-foot"[^>]*>.*Menú completo.*Ayuda/);
  assert.match(sample, /<nav class="ok-bar"[^>]*>.*<span>Menú<\/span>/);
  assert.match(sample, /<ul class="ok-rows"><li class="ok-row">/);
  assert.match(sample, /Obras/);
  assert.match(sample, /data-ok-theme="oiksys" data-ok-mode="light"/);
  assert.match(await (await get(path + "&modo=dark")).text(), /data-ok-mode="dark"/);
  assert.doesNotMatch(sample, /<script|__Host|href="\/auth|Persona Sintética|data:image/);
  const draftImage = "/brand/company/preview.png?vista=" + draft.id;
  assert.doesNotMatch(sample, /ok-company-logo|preview\.png/, "the team does not see the logo in Inicio");
  const door = await get("/next/?vista=" + draft.id + "&modo=dark"), shown = await door.text();
  assert.equal(door.headers.get("set-cookie"), null);
  assert.match(door.headers.get("content-security-policy"), /sandbox/);
  assert.ok(shown.includes('<img class="ok-company-logo" data-on="dark" src="' + draftImage + '"'));
  assert.match(shown, /ok-entry-door/);
  assert.match(shown, /data-ok-theme="oiksys" data-ok-mode="dark"/);
  assert.match(shown, /Example &amp; Co/);
  assert.doesNotMatch(shown, /<script|<a\b[^>]*\shref=|modulepreload/);
  assert.equal((await f.request("/next/?vista=" + draft.id)).status, 403);
  assert.equal((await get("/next/?vista=" + draft.id + ".nobody")).status, 403);
  const picture = await get(draftImage);
  assert.equal(picture.status, 200);
  assert.equal(picture.headers.get("set-cookie"), null);
  assert.equal(picture.headers.get("content-type"), "image/png");
  assert.equal(picture.headers.get("x-content-type-options"), "nosniff");
  assert.match(picture.headers.get("content-security-policy"), /sandbox/);
  assert.equal(picture.headers.get("cache-control"), "private, no-store");
  assert.deepEqual([...PNG.sync.read(Buffer.from(await picture.arrayBuffer())).data], [155, 30, 200, 255]);
  assert.equal((await f.request(draftImage)).status, 403);
  const other = f.sessionCookie(await (await f.login()).callback());
  assert.equal((await f.request(draftImage, { headers: { cookie: other } })).status, 403);
  assert.equal((await f.request(draft.company.logo.src)).status, 404);
  assert.equal((await f.request(path)).status, 403);
  assert.equal((await send("POST", path, {})).status, 503);
  assert.equal((await get("/next/empresa/")).headers.get("content-security-policy").includes("frame-src 'self'"), true);
  assert.equal(await (await get("/next/")).text(), before);
  const saved = await send("PUT", api, { revision: 1, request_id: "one", company });
  assert.equal(saved.status, 200);
  const logo = (await saved.json()).company.logo;
  const entry = await (await f.request("/next/")).text();
  assert.ok(entry.includes(logo.src));
  const file = await f.request(logo.src);
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  assert.match(file.headers.get("content-security-policy"), /sandbox/);
  assert.equal(PNG.sync.read(Buffer.from(await file.arrayBuffer())).width, 1);
  const home = await (await get("/next/")).text();
  assert.match(home, /Example &amp; Co/);
  assert.match(home, /Example role/);
  assert.match(home, /Obras/);
  assert.doesNotMatch(home, /href="\/next\/estudio\//);
  assert.equal((await get("/next/estudio/")).headers.get("location"), "/next/todo/");
  const missing = await f.request("/no-such-page/", { headers: { cookie, accept: "text/html" } });
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Example &amp; Co/);
  for (const page of ["access", "permisos"]) {
    const { roles } = await (await get("/api/admin/" + page)).json();
    assert.equal(roles.find(r => r.id === "admin").label, "Example role");
  }
  const { settings } = await (await get("/api/admin/config")).json();
  assert.equal(settings.find(s => s.key === "administran.roles").options.find(r => r.value === "admin").label, "Example role");
  const roleFrame = await (await get("/_frame/v1/frame.json")).json();
  assert.doesNotMatch(roleFrame.rail, /href="\/next\/resultados\/"/);
  const own = await send("POST", "/api/views/v1", { name: "Mine", menu: ["home", "results", "clients"] });
  assert.equal(own.status, 201);
  const { view } = await own.json();
  assert.equal((await send("PUT", "/api/views/v1/active", { view_id: view.id })).status, 200);
  const frame = await (await get("/_frame/v1/frame.json")).json();
  assert.match(frame.rail, /href="\/next\/resultados\/"[\s\S]*href="\/next\/clientes\/"/);
  assert.match(await (await get("/next/")).text(), /href="\/next\/resultados\/"[\s\S]*href="\/next\/clientes\/"/);
  const order = frame.catalogue.flatMap(group => group.items.map(item => item.id));
  assert.ok(order.indexOf("results") < order.indexOf("clients"));
  assert.match(frame.rail, /Example &amp; Co/);
  assert.match(frame.rail, /Example role/);
  const profile = await (await get("/next/perfil/")).text();
  assert.match(profile, /Example role/);
  const directory = await (await get("/roles.json")).json();
  assert.equal(directory.roles.find(r => r.id === "admin").label, "Example role");
  const choices = profile.match(/href="(\/profile-model\.js\?v=\w+&c=\w+)"/)[1];
  assert.match(await (await get(choices)).text(), /"admin":"Example role"/);
  assert.doesNotMatch(await (await f.request(choices)).text(), /Example role/);
  assert.match(await (await get("/brand/company/colours.css?c=124357")).text(), /--ok-accent: #124357/);
  const main = home.match(/src="([^"]*home\.js\?v=\w+&c=\w+)"/)[1];
  assert.ok(!before.includes(main));
  const script = await get(main);
  assert.match(script.headers.get("cache-control"), /no-store/);
  assert.match(await script.text(), /\.js\?v=\w+&c=\w+/);
  const words = home.match(/href="([^"]*client-words\.js\?v=\w+&c=\w+)"/)[1];
  assert.match(await (await get(words)).text(), /"plural":"obras"/);
  assert.equal((await send("POST", api + "/back", { revision: 2, request_id: "two", version: 1 })).status, 200);
  assert.doesNotMatch(await (await get("/next/")).text(), /Example role/);
  assert.match(await (await get(words)).text(), /"plural":"obras"/);
});
