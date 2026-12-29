// A company just installed that also has «Panel de anuncios» (deploy/adverts): the real portal, the real server of «Panel de anuncios» and, between
// them, what the gateway of the standalone server does with an application (deploy/server/Caddyfile and Gatewayfile). To look
// at it: `PORT=4399 node test-support/company-with-adverts.mjs`.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { adverts } from "../deploy/adverts/server/application.mjs";
import { nightStore } from "../deploy/adverts/server/night.mjs";
import { openKeep } from "../deploy/server/way-out/keep.mjs";
import { wayOut } from "../deploy/server/way-out/way-out.mjs";
import { advertiser, localDay } from "../deploy/adverts/server/source.mjs";
import { justInstalled } from "./just-installed.mjs";

const { servidor: { salida } } = JSON.parse(readFileSync(new URL("../deploy/adverts/oiksys-modulo.json", import.meta.url)));
const APP = "adverts", KEY = "clave:" + APP, MINE = /^\/(?:api\/)?panel-de-anuncios(?:\/|$)/;

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export const companyWithAdverts = async (t, options = {}) => withAdverts(await justInstalled(t, { ...options, own: { name: "Agencia Tejado", ...options.own }, applications: [APP], outside: { [APP]: "https://graph.example.test" } }));

/** What starts a company, as `start` does, with «Panel de anuncios» beside it. Its installation already has the application. `day`: today, for its server. */
async function withAdverts(start) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  return async ({ day = localDay, now = Date.now, address = "https://graph.example.test", sampleAgency = false, ...more } = {}) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"], [KEY]: ["team"] } });
    const token = randomBytes(32).toString("base64url");
    const servers = [], authorization = "Bearer " + token, folder = mkdtempSync(join(tmpdir(), "adverts-keys-"));
    const accounts = new DatabaseSync(":memory:"), snapshots = new DatabaseSync(":memory:");
    let answers, way, internal;
    async function listen(handler) {
      const server = createServer(handler).listen(0, "127.0.0.1");
      servers.push(server);
      await once(server, "listening");
      return "http://127.0.0.1:" + server.address().port;
    }
    const own = await listen((req, res) => answers(req, res)), exit = await listen((req, res) => way(req, res));
    const { receive, figures } = nightStore(snapshots, { day, authorization, wayOut: exit, sampleAgency });
    const destination = await listen(receive);
    function begin() {
      const shared = { issuer: IDENTITY_ISSUER, jwk: signer.jwk, base: internal };
      const keep = openKeep({ folder, db: accounts, credential: token, application: APP, address });
      way = wayOut({ ...shared, keep, application: APP, path: "panel-de-anuncios", credential: token, address, salida, destination, calendar: now });
      answers = adverts({ ...shared, app: APP, authorization, figures });
    }
    async function serve(req, res, { url, base, cookie }) {
      if (!MINE.test(url.pathname)) return false;
      if (!answers) { internal = base + "/internal/"; begin(); }
      const key = /^\/(?:api\/)?panel-de-anuncios\/_key\//.test(url.pathname);
      const same = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
      const writes = !["GET", "HEAD"].includes(req.method);
      const health = req.method === "GET" && req.url === "/api/panel-de-anuncios/salud";
      const pass = health ? null : await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": key ? KEY : APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...same(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass && pass.status !== 204 ? pass : await fetch((key ? exit : own) + req.url, { method: req.method, redirect: "manual",
        ...(writes ? { body: Buffer.concat(chunks) } : {}),
        headers: pass ? { "x-oiksys-identity": pass.headers.get("x-oiksys-identity") } : {} });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options", "cross-origin-resource-policy"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ [APP]: { token_sha256: tokenHash(token), apps: [APP] } }));
    const company = await start({ ...more, serve, config: { identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    const night = { accounts, snapshots, destination, exit, round: () => way.round(), restart: begin,
      service: (path, method = "GET") => fetch(exit + path, { method, headers: { authorization } }) };
    return { ...company, night, close: async () => {
      await company.close();
      for (const server of servers) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      accounts.close();
      snapshots.close();
      rmSync(folder, { recursive: true, force: true });
    } };
  };
}

/** A visit through the gateway with the session and CSRF token of this person. */
export async function enter(company, role) {
  const PAGE = "/panel-de-anuncios/", API = "/api" + PAGE + "v1/";
  const signIn = await fetch(company.address + PAGE + "?rol=" + role, { redirect: "manual" });
  assert.equal(signIn.headers.get("location"), PAGE);
  const cookie = signIn.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
  const api = async (path, method = "GET", data, headers = {}) => {
    const response = await fetch(company.address + path, { method, redirect: "manual", headers: { cookie, "content-type": "application/json",
      "x-csrf-token": session.csrf_token, ...headers }, body: JSON.stringify(data) });
    const text = await response.text();
    return { status: response.status, location: response.headers.get("location"), body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
  };
  const get = async path => {
    const { status, body } = await api(API + path);
    assert.equal(status, 200, path);
    return body;
  };
  const give = async (...changes) => {
    const path = "/api/admin/permisos", { version } = (await api(path)).body;
    assert.equal((await api(path, "PUT", { version, changes })).status, 200);
  };
  return { id: session.user.id, api, get, give };
}


/** Give the three invented advertisers random registry IDs of their kind, without creating surplus clients.
 * As in the workshop directory, set the initial roles before anyone opens the company. */
export async function prepareAgency({ db }) {
  const { ClientRegistry, newClientId } = await import("../src/clients.mjs"), { OWNER, ANA } = await import("./tools.mjs");
  const registry = new ClientRegistry(db), clients = {};
  while (Object.keys(clients).length < 3) {
    const client = newClientId(), { id, name } = advertiser(client);
    if (clients[id]) continue;
    await registry.create(OWNER, { name }, async () => true, () => client);
    clients[id] = client;
  }
  for (const [person, name] of [[OWNER, "Marta Roble"], [ANA, "Luis Lino"]])
    await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [person, name]);
  for (const [role, scope] of [["admin", "*"], ["member", [clients.brizal, clients.timon]]]) {
    for (const app of ["clientes", APP])
      await db.run("INSERT INTO permisos_rol VALUES ($1,$2,'leer',$3,$4,0)", [role, app, JSON.stringify(scope), OWNER]);
  }
  return clients;
}

/** Start a company with the bakery already read through its real private listener. */
export async function withBakery(t, start) {
  const { inventedMeta } = await import("./invented-meta.mjs");
  const { address, key } = await inventedMeta(t);
  const company = await start({ address, sampleAgency: true, day: () => "2026-12-29", now: () => new Date("2026-12-29T10:00:00").getTime() });
  t.after(company.close);
  const clients = await prepareAgency(company);
  const owner = await enter(company, "admin"), page = "/api/panel-de-anuncios/_key/";
  assert.equal((await owner.api(page + "tie", "PUT", { network: "Meta", account: "100", client: clients.lumbre, previous: null })).status, 200);
  assert.equal((await owner.api(page + "me", "PUT", { key })).status, 200);
  assert.equal((await owner.api(page + "read", "POST")).body.manual.state, "read");
  return { company, clients, owner };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithAdverts({ after: (fn) => closers.push(fn) });
  const { inventedMeta } = await import("./invented-meta.mjs");
  const { address, key } = await inventedMeta({ after: fn => closers.push(fn) });
  let hour = 1;
  const company = await start({ address, sampleAgency: true, now: () => new Date().setHours(hour), port: Number(process.env.PORT ?? 4399), host: process.env.HOST });
  const { lumbre } = await prepareAgency(company);
  const owner = await enter(company, "admin"), page = "/api/panel-de-anuncios/_key/";
  assert.equal((await owner.api(page + "tie", "PUT", { network: "Meta", account: "100", client: lumbre, previous: null })).status, 200);
  assert.equal((await owner.api(page + "me", "PUT", { key })).status, 200);
  hour = 2;
  await company.night.round();
  assert.equal((await owner.api(page + "me")).body.night.state, "read");
  for (const [name, role] of [["Marta", "admin"], ["Luis", "member"]])
    console.log(`${name}  ${company.address}/panel-de-anuncios/?rol=${role}`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
