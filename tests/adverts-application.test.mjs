// The real portal would stop an invalid pass before it reached the application. Also check the application on its own.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { adverts } from "../deploy/adverts/server/application.mjs";
import { source } from "../deploy/adverts/server/source.mjs";
import { createIdentitySigner, IDENTITY_ISSUER } from "../src/identity/jwt.mjs";

const PAGE = "/panel-de-anuncios/", API = "/api" + PAGE + "v1/";
const person = randomUUID(), version = "a".repeat(64), app = "adverts";
const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey,
  kid: "test-key", modules: { adverts: ["team", "client"], another: ["team"] } });
const pass = (options = {}, member_type = "team", now = Date.now()) => signer.issue({ user: { id: person, member_type, email: null,
  email_verified: false, language: "es" }, authorization_version: version, audience: app, now, startedAt: now, ...options }).token;

async function listen(t, handle) {
  const server = createServer(handle);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  return "http://127.0.0.1:" + server.address().port;
}

async function start(t, { figures = source(() => "2026-12-29", { sampleAgency: true }), timeout } = {}) {
  const authorization = "Bearer " + randomBytes(32).toString("base64url");
  const permissions = { schema_version: "oiksys.permisos.v1", user_id: person };
  const portal = {
    me: { schema_version: "oiksys.identity.v1", user: { id: person, member_type: "team" }, authorization_version: version },
    list: { ...permissions, app, accion: "leer", clientes: ["cl_a", "cl_b"] },
    scope: { ...permissions, permisos: {} }, calls: [],
  };
  const address = await listen(t, (req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://portal");
    const what = pathname === "/identity/v1/me" && req.headers["x-oiksys-identity"] ? "me"
      : req.headers.authorization !== authorization ? null
      : pathname === "/permisos/v1/clientes" && searchParams.get("persona") === person && searchParams.get("app") === app && searchParams.get("accion") === "leer" ? "list"
      : pathname === "/permisos/v1/personas/" + person ? "scope" : null;
    portal.calls.push(what);
    if (!what) return res.writeHead(403).end();
    const reply = portal[what];
    if (reply === "silent") return;
    if (typeof reply === "number") return res.writeHead(reply).end();
    res.end(typeof reply === "string" ? reply : JSON.stringify(reply));
  });
  const own = await listen(t, adverts({ app, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization, base: address + "/", figures, timeout }));
  async function ask(path, token = pass(), method = "GET") {
    const response = await fetch(own + (path.startsWith("/") ? "" : API) + path, { method, redirect: "manual",
      headers: token ? { "x-oiksys-identity": token } : {} });
    const text = await response.text(), type = response.headers.get("content-type");
    return { status: response.status, type, location: response.headers.get("location"), body: type?.includes("json") ? JSON.parse(text) : text };
  }
  return { portal, ask };
}

function refused(response, status, code) {
  assert.deepEqual([response.status, response.body], [status, { error: { code } }]);
}

test("whoever opens the page or a picture with a pass that ran out on its way goes for another, and never reads a code", async t => {
  const { ask, portal } = await start(t), late = pass({}, "team", Date.now() - 16_000), good = pass(), page = PAGE + "?client=cl_a&advert=one";
  assert.equal((await ask(page, good)).status, 200);
  const opened = [page, PAGE + "page.js", API + "picture?id=one"], goes = async token => { for (const path of opened) assert.deepEqual(await ask(path, token).then(({ status, location }) => [status, location]), [302, path]); };
  portal.calls.length = 0;
  await goes(late);
  // What a script asks for, it asks again by itself. Nothing was asked of the portal with it.
  for (const path of ["adverts", "campaigns", "pictures?ids=one"]) refused(await ask(path, late), 401, "expired");
  refused(await ask(PAGE, late, "POST"), 401, "expired");
  assert.deepEqual(portal.calls, []);
  // It ran out between this application and the portal.
  const me = portal.me;
  portal.me = 401;
  await goes(good);
  refused(await ask("adverts", good), 401, "expired");
  // The credential of the application is no reason to ask again.
  Object.assign(portal, { me, list: 401 });
  for (const path of opened) refused(await ask(path, good), 401, "authentication_required");
});

test("only a current pass for a team member in this application, never a tool or a personal key", async t => {
  const { ask, portal } = await start(t);
  const health = "/api/panel-de-anuncios/salud";
  assert.deepEqual((await ask(health, null)).body, { ok: true });
  for (const token of [null, "wrong", "a.b.c", pass() + "!", pass({ audience: "another" }), pass({ audience: "another" }, "team", Date.now() - 60_000),
    pass({}, "team", Date.now() - 60_000).slice(0, -4), pass({}, "team", Date.now() + 60_000)]) refused(await ask("adverts", token), 401, "authentication_required");
  for (const token of [pass({}, "client"), pass({ canal: "herramienta", herramienta: randomUUID() }),
    pass({ canal: "herramienta", herramienta: randomUUID(), intento: randomUUID() }), pass({ personalTokenExpires: Date.now() + 60_000 })])
    refused(await ask("pictures?ids=absent", token), 403, "forbidden");
  refused(await ask(health + "?more", null), 401, "authentication_required");
  assert.deepEqual(portal.calls, []);
  portal.me.authorization_version = "b".repeat(64);
  refused(await ask("adverts"), 403, "forbidden");
  portal.me = 401;
  refused(await ask("campaigns"), 401, "expired");
});

test("incomplete, unreadable or late answers never give a partial list or even one picture", async t => {
  const { ask, portal } = await start(t, { timeout: 500 });
  const list = portal.list, me = portal.me;
  const unavailable = async path => refused(await ask(path), 503, "unavailable");
  for (const wrong of [503, "{", {}, { ...list, clientes: "cl_a" }, { ...list, clientes: ["cl_a", null] },
    { ...list, user_id: randomUUID() }, { ...list, app: "another" }, { ...list, accion: "editar" }]) {
    portal.list = wrong;
    await unavailable("adverts");
  }
  portal.list = list;
  portal.me = {};
  await unavailable("campaigns");
  portal.me = "silent";
  await unavailable("picture?id=cl_a-islas-isla");
  portal.me = me;
  portal.list.clientes = [];
  portal.scope = "{";
  await unavailable("pictures?ids=cl_a-islas-isla");
});

test("without a grant the page redirects and all the data and code stay closed", async t => {
  const { ask, portal } = await start(t);
  portal.list.clientes = [];
  for (const path of ["adverts", "campaigns", "advert?id=x", "campaign?id=x", "picture?id=x", "pictures?ids=x", PAGE + "verdict.mjs"])
    refused(await ask(path), 403, "forbidden");
  const page = await ask(PAGE + "?client=cl_a");
  assert.deepEqual([page.status, page.location], [302, "/_shell/sin-acceso/adverts/"]);
});

test("sixty pictures share one permission lookup, and a cut applies to the next picture with the same pass", async t => {
  const { ask, portal } = await start(t);
  portal.list.clientes = Array.from({ length: 10 }, (_, n) => "cl_" + n);
  const token = pass(), cards = (await ask("adverts?days=90", token)).body.adverts;
  const ids = cards.filter(card => card.picture).slice(0, 60).map(card => card.id);
  assert.equal(ids.length, 60);
  const batch = "pictures?ids=" + ids.join(",");
  portal.calls.length = 0;
  const { until, currency, invented, ...images } = (await ask(batch, token)).body;
  assert.deepEqual(portal.calls.sort(), ["list", "me"]);
  assert.deepEqual([until, currency, invented], ["2026-12-28", "EUR", true]);
  assert.deepEqual(Object.keys(images), ids);
  const first = await ask("picture?id=" + ids[0], token);
  assert.equal(first.type, "image/svg+xml");
  assert.match(first.body, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.equal(images[ids[0]], "data:image/svg+xml;base64," + Buffer.from(first.body).toString("base64"));
  const lost = cards.find(card => card.id === ids[0]).client;
  portal.list.clientes = portal.list.clientes.filter(id => id !== lost);
  refused(await ask("picture?id=" + ids[0], token), 404, "not_found");
  const left = (await ask(batch, token)).body;
  for (const card of cards.filter(card => ids.includes(card.id))) assert.equal(left[card.id], card.client === lost ? undefined : images[card.id]);
  refused(await ask(batch + ",extra"), 422, "invalid_request");
});

test("only the stated filters and times, only reads, and no server files", async t => {
  const { ask } = await start(t);
  for (const path of ["adverts?days=14", "advert?id=x&days=7.0", "campaigns?state=running", "adverts?client=other",
    "adverts?order=constructor", "adverts?where=meta", "adverts?state=active", "adverts?days=7&days=90", "picture?id=a&id=b"])
    refused(await ask(path), 422, "invalid_request");
  refused(await ask("adverts", pass(), "POST"), 405, "method_not_allowed");
  refused(await ask(PAGE + "source.mjs"), 404, "not_found");
  assert.equal((await ask(PAGE + "verdict.mjs")).status, 200);
  const all = (await ask("adverts?days=&client=&order=&where=&state=")).body;
  assert.deepEqual(all, (await ask("adverts")).body);
  assert.equal(all.byDay.length, 30);
  const hidden = all.adverts.filter(card => !card.picture).map(card => card.id);
  assert.ok(hidden.length > 1);
  refused(await ask("picture?id=" + hidden[0]), 404, "not_found");
  assert.deepEqual((await ask("pictures?ids=" + hidden.join(","))).body, { until: all.until, currency: "EUR", invented: true });
});

test("money from two currencies cannot be added or ranked", async t => {
  const data = source();
  const { ask } = await start(t, { figures(ids) {
    const result = data(ids);
    result.clients[1].currency = "USD";
    return result;
  } });
  for (const path of ["adverts", "campaigns"]) refused(await ask(path), 503, "unavailable");
});
