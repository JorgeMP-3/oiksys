import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { companyWith, installation } from "../test-support/company-with-application.mjs";

const silent = async (req, res) => { res.writeHead(200, { "content-type": "text/html" }).end("<p>Citas"); };
const inFrame = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate" };
const fromPage = { "sec-fetch-dest": "empty", "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", origin: "null" };
await installation(test);
const { DENIED_PAGE, DOWN_PAGE, doorPolicy, placeInside, throughDoor } = await import("../src/applications.mjs"), { SessionStore, safeNext } = await import("../src/session-store.mjs"), { KEPT, PASSED, staysInside } = await import("../test-support/application-door.mjs");

test("a door opens one application for one session, is always the same and says nothing", () => {
  const key = randomBytes(32), store = new SessionStore({ db: null, key }), ids = ["a", "b"].map((digit) => digit.repeat(64));
  const door = store.applicationDoor(ids[0], "cita");
  assert.match(door, /^[A-Za-z0-9_-]{80}$/);
  assert.equal(door, store.applicationDoor(ids[0], "cita"));
  assert.equal(new Set([door, store.applicationDoor(ids[1], "cita"), store.applicationDoor(ids[0], "otra")]).size, 3);
  assert.equal(store.applicationSession(door, "cita"), ids[0]);
  for (const [other, application] of [[door, "otra"], [door.slice(1) + "A", "cita"], ["A".repeat(80), "cita"], [door + "A", "cita"], ["", "cita"], [undefined, "cita"]]) assert.equal(store.applicationSession(other, application), null);
  assert.equal(new SessionStore({ db: null, key: randomBytes(32) }).applicationSession(door, "cita"), null);
  assert.equal(Buffer.from(door, "base64url").toString("hex").includes(ids[0]), false);
  assert.deepEqual(throughDoor(`/_app/${door}/citas/?a=1`), { door, uri: "/citas/?a=1" });
  for (const not of ["/_app/corta/citas/", "/citas/", `/_app/${door}`, `/_APP/${door}/citas/`, `//_app/${door}/citas/`]) assert.equal(throughDoor(not), null);
});

test("signing in on the way to a place inside an application brings back to it, and to nowhere else", () => {
  for (const place of ["/citas/", "/citas/una/ficha", "/citas/?semana=2027-01-04&ver=todo"]) assert.equal(safeNext(place), place);
  for (const place of ["/citas/../next/", "/citas/./a", "/citas/..", "/otra/?a=1", "//citas/", "/citas/?a=<b>", "/citas/\\a", "/citas/%2e%2e/", "/citas/?a=" + "x".repeat(500), "https://citas/", "/citas/#a"]) assert.equal(safeNext(place), null, place);
  assert.equal(placeInside("/next/"), null);
});

test("the proxy writes the same policy and the same pages as the portal, and it has no address but its door", async () => {
  const caddy = await readFile("deploy/server/Caddyfile", "utf8"), [, written] = /Content-Security-Policy "(default-src 'none'; script-src https:[^"]*)"/.exec(caddy);
  assert.equal(written.replaceAll("{$PORTAL}", "portal.example").replaceAll("{args[0]}", "/_app/x"), doorPolicy("https://portal.example/_app/x/"));
  for (const page of [DOWN_PAGE, DENIED_PAGE]) assert.ok(caddy.includes("`" + page + "`"), page);
  // Where an application may send its page.
  const [, own, never] = /vars_regexp \{rp\.header\.Location\} (\^\S+)\n\s+not vars_regexp \{rp\.header\.Location\} \(\?i\)(\S+)\n/.exec(caddy), asWritten = (to) => new RegExp(own.replace("{args[1]}", "citas")).test(to) && !new RegExp(never, "i").test(to);
  for (const to of ["/citas", "/citas/", "/citas/nueva?dia=1#hoy", "/citas?a=1", "/citas#a", "/api/citas/v1/lista", "/citas/a%20b"]) assert.deepEqual([staysInside("citas", to), asWritten(to)], [true, true], to);
  for (const to of ["", "/", "/citasa/", "/next/", "//citas/", "https://citas/", "/citas/../next/", "/citas/%2E%2e/", "/citas/.\t./", "/citas/.\t%2e/", "/citas\\a", "/citas/\\a", "/citas/a b", "/citas/ñ", "/citas/a\n", " /citas/"]) assert.deepEqual([staysInside("citas", to), asWritten(to)], [false, false], JSON.stringify(to));
  // What a request keeps on its way to the application, and what its answer keeps on the way back: in the proxy of the tests, the same.
  const gateway = await readFile("deploy/server/Gatewayfile", "utf8"), front = gateway.slice(gateway.indexOf("\n:8080 {"), gateway.indexOf("\n:8081 {"));
  assert.match(gateway, /\(upstream\) \{\s+header_up -\*\n/);
  // The health check, the page of the key, which is of OikSys, and the application.
  const ways = front.split("reverse_proxy ").slice(1);
  assert.deepEqual(ways.map((way) => /^@\w+/.exec(way)[0]), ["@health", "@key", "@verified"]);
  for (const [i, way] of ways.entries()) {
    assert.match(way, /import upstream\n|header_up -\*\n/);
    assert.deepEqual([...way.matchAll(/header_up (\S+) \{http\.request\.header\.(\S+)\}/g)].map(([, to, from]) => [to.toLowerCase(), from.toLowerCase()]), i ? ["x-oiksys-identity", ...PASSED].map((name) => [name, name]) : []);
  }
  assert.deepEqual(/include (Accept-Ranges .*)/.exec(caddy)[1].toLowerCase().split(" ").sort(), [...KEPT].sort());
});

test("two people and two clients: each door is of its person, and the application is told only what it needs", { timeout: 120_000 }, async (t) => {
  const company = await companyWith(t, silent), { request, server, ANA, BEA, OWNER, GUEST } = company, db = server.db;
  const clients = ["cl_00000000000000000000000000", "cl_00000000000000000000000001"];
  for (const [i, id] of clients.entries()) await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,1,1)", [id, "Cliente " + i]);
  await company.grant(ANA, "leer", clients, [clients[0]]);
  await company.grant(BEA, "leer", [clients[1]]);
  const [ana, bea, owner, guest] = await Promise.all([ANA, BEA, OWNER, GUEST].map((id) => company.signIn(id)));
  const page = async (cookie, path = "/citas/", headers = {}) => request(path, cookie, { headers });
  const doorOf = async (cookie) => { const answer = await page(cookie); assert.equal(answer.status, 200); const html = await answer.text(), door = /data-ok-door="(\/_app\/[^"]+)"/.exec(html)[1]; assert.ok(answer.headers.get("content-security-policy").includes(`frame-src https://portal.example${door}/;`) || answer.headers.get("content-security-policy").includes(`${door}/;`)); return door; };
  const verify = (uri, { method = "GET", cookie, ...headers } = {}) => request("/internal/auth/v1/verify", cookie, { headers: { "x-oiksys-module": "cita", "x-forwarded-method": method, "x-forwarded-uri": uri, ...headers } });

  // The page is the portal's, with its menu, wherever inside the application it is.
  assert.equal((await page(ana, "/citas")).headers.get("location"), "/citas/");
  assert.match(await (await page(ana, "/citas/una/ficha?a=1")).text(), /aria-current="page"[^>]*>.*Citas/s);
  assert.equal((await page(null, "/citas/?semana=2")).headers.get("location"), "/?next=%2Fcitas%2F%3Fsemana%3D2");
  for (const [who, headers, status, location] of [[guest, {}, 302, "/_shell/sin-acceso/cita/"], [guest, { "sec-fetch-dest": "empty" }, 403, null]]) {
    const answer = await page(who, "/citas/", headers);
    assert.deepEqual([answer.status, answer.headers.get("location")], [status, location]);
  }
  for (const path of ["/citas/..%2fnext/", "/citas//a", "/citas/%41", "/_frame/v1/application.html"]) assert.equal((await page(ana, path)).status, 404, path);

  const [his, hers] = [await doorOf(ana), await doorOf(bea)];
  assert.notEqual(his, hers);
  const pass = async (door) => { const answer = await verify(door + "/citas/", inFrame); assert.equal(answer.status, 204); assert.equal(answer.headers.get("set-cookie"), null); return answer.headers.get("x-oiksys-identity"); };
  const anaMe = await company.me(await pass(his)), beaMe = await company.me(await pass(hers));
  assert.deepEqual(anaMe.clientes, [{ id: clients[0], nivel: "read", nombre: "Cliente 0" }], "nothing of a client that this person does not see in Clientes");
  assert.deepEqual(beaMe.clientes, [{ id: clients[1], nivel: "read", nombre: "Cliente 1" }]);
  await company.grant(OWNER, "leer", "*");
  const ownerPass = await pass(await doorOf(owner)), ownerMe = await company.me(ownerPass);
  assert.deepEqual([ownerMe.capabilities, ownerMe.clients, ownerMe.user.email], [{ manage_people: false, see_clients: false }, [], null], "it is not told who administers");
  // A client registered after the pass was made is there at once, and one that is not in the company any more is not.
  const third = "cl_00000000000000000000000002", ownerSees = async () => (await company.me(ownerPass)).clientes.map(({ id }) => id);
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Cliente 2','active',1,1,1)", [third]);
  assert.deepEqual(await ownerSees(), [...clients, third]);
  await db.run("DELETE FROM oiksys_clients WHERE id=$1", [third]);
  assert.deepEqual(await ownerSees(), clients);

  // What does not come from its own frame, or with a cookie in place of a door, gets nothing.
  assert.equal((await verify(his + "/api/citas/v1/lista", fromPage)).status, 204);
  assert.equal((await verify(his + "/api/citas/v1/lista", { ...fromPage, method: "POST" })).status, 204);
  for (const [uri, headers, status] of [
    [his + "/api/citas/v1/lista", { ...fromPage, method: "POST", origin: "https://portal.example" }, 403],
    [his + "/api/citas/v1/lista", { ...fromPage, method: "POST", origin: undefined }, 403],
    [his + "/api/citas/v1/lista", { ...fromPage, origin: "https://other.example" }, 403],
    [his + "/citas/a.js", { "sec-fetch-dest": "script", "sec-fetch-site": "same-origin" }, 403],
    [his + "/citas/a.js", { "sec-fetch-dest": "serviceworker", "sec-fetch-site": "same-origin" }, 403],
    [his + "/citas/", { "sec-fetch-dest": "object" }, 403], [his + "/citas/", {}, 403],
    [his + "/api/otra/v1/lista", fromPage, 403], [his + "/next/", inFrame, 403], [his + "/citas/../next/", inFrame, 403], [his + "/citas/%2e%2e/", inFrame, 403],
    [his.slice(0, -1) + (his.endsWith("A") ? "Q" : "A") + "/citas/", inFrame, 401],
    ["/citas/", { cookie: ana, ...inFrame }, 404], ["/api/citas/v1/lista", { cookie: ana, ...fromPage, origin: undefined }, 404],
    ["/api/citas/v1/inicio", { cookie: ana }, 204], ["/api/citas/v1/inicio", { cookie: ana, method: "POST" }, 404], ["/api/citas/v1/inicio", {}, 401],
  ]) assert.equal((await verify(uri, Object.fromEntries(Object.entries(headers).filter(([, value]) => value !== undefined)))).status, status, uri + JSON.stringify(headers));
  const shared = await verify(his + "/citas/una?a=1", { "sec-fetch-dest": "document", "sec-fetch-site": "none", cookie: bea });
  assert.deepEqual([shared.status, shared.headers.get("location")], [302, "/citas/una?a=1"], "a link that somebody passes on opens the page of whoever opens it");

  // It ends with the permission and with the session, on the next request.
  await db.run("DELETE FROM permisos_persona WHERE user_id=$1 AND app='cita'", [BEA]);
  const refused = await verify(hers + "/citas/", inFrame);
  assert.deepEqual([refused.status, refused.headers.get("content-type")], [403, "text/html; charset=utf-8"]);
  assert.match(await refused.text(), /oiksys: "look"/);
  assert.equal((await verify(hers + "/api/citas/v1/lista", fromPage)).status, 403);
  const { csrf_token } = await (await request("/auth/session", ana)).json(), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  assert.equal((await request("/auth/logout", ana, { method: "POST", headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": csrf_token, "content-type": "application/json" } })).status < 400, true);
  const after = await verify(his + "/api/citas/v1/lista", fromPage);
  assert.deepEqual([after.status, after.headers.get("set-cookie")], [401, null], "and the session this browser may have now is left alone");
});

test("an application that asks without end is stopped, and only it", { timeout: 120_000 }, async (t) => {
  let time = Date.now();
  const company = await companyWith(t, silent, { now: () => time }), { request, ANA, BEA } = company;
  for (const id of [ANA, BEA]) await company.grant(id, "leer", "*");
  const [ana, bea] = await Promise.all([ANA, BEA].map((id) => company.signIn(id)));
  const doorOf = async (cookie) => /data-ok-door="([^"]+)"/.exec(await (await request("/citas/", cookie)).text())[1];
  const [his, hers] = [await doorOf(ana), await doorOf(bea)], verify = (door) => request("/internal/auth/v1/verify", null, { headers: { "x-oiksys-module": "cita", "x-forwarded-method": "GET", "x-forwarded-uri": door + "/api/citas/v1/lista", ...fromPage } });
  const answers = [];
  for (let i = 0; i < 310; i++) answers.push((await verify(his)).status);
  assert.deepEqual([answers.slice(0, 300).every((status) => status === 204), answers.at(-1)], [true, 429]);
  assert.equal((await verify(hers)).status, 204);
  assert.equal((await request("/auth/session", ana)).status, 200);
  time += 1000;
  assert.equal((await verify(his)).status, 204);
});

test("what its server asks of the portal says nothing of the company, nor of what this person has outside it", async (t) => {
  const { createPermissionsService, parseServices, tokenHash } = await import("../src/permissions.mjs"), { createServer } = await import("node:http"), { once } = await import("node:events");
  const token = "t".repeat(40), person = "00000000-0000-4000-8000-000000000001", nothing = { query: async () => [] }, time = Date.now();
  const store = { db: nothing, snapshot: (read) => read(nothing), person: async () => ({ member_type: "team", role: "admin", permisos: { cita: { leer: "*" }, clientes: { leer: "*" } } }), clients: async () => ({ clientes: [] }) };
  const answers = createPermissionsService({ store, services: parseServices(JSON.stringify({ cita: { token_sha256: tokenHash(token), apps: ["cita"] } })), isProxy: async () => true, now: () => time });
  const server = createServer(answers).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const ask = async (path) => { const answer = await fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/${path}`, { headers: { authorization: "Bearer " + token } }); return [answer.status, await answer.json()]; };
  const clients = (more) => ask("clientes?" + new URLSearchParams({ persona: person, app: "cita", accion: "leer", ...more }));
  assert.deepEqual(await ask("personas/" + person), [200, { schema_version: "oiksys.permisos.v1", user_id: person, member_type: "team", permisos: { cita: { leer: "*" } } }]);
  assert.equal((await clients())[0], 200);
  // The projects of the clients in Plane are only for one that goes out.
  assert.deepEqual([await clients({ con: "proyectos" }), await clients({ app: "clientes" })], [[403, { error: { code: "forbidden" } }], [403, { error: { code: "app_forbidden" } }]]);
  let said = 0;
  for (let i = 0; i < 310 && said !== 429; i++) [said] = await clients();
  assert.equal(said, 429, "and it does not hold up the others");
});
