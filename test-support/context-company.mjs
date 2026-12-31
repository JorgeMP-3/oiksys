// An invented company for the tests of what is known of a client: the real portal over HTTP and a real database. Import it after
// setting OIKSYS_INSTALLATION_DIR to the workshop, which has no other program behind.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { AGENTS } from "./connected-agents.mjs";
import { tempDir } from "./tmp.mjs";
import { searchWaits } from "./search-waits.mjs";

const { INSTALLATION } = await import("../src/installation.mjs"), { MATRIX } = await import("../src/installation-roles.mjs");
const { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs");
const { createBffServer } = await import("../src/server.mjs"), { testDb } = await import("./pg.mjs");
export const DAY = 86_400_000, READ = "/internal/context/v1/read";
const PAYS = { title: "Cómo paga", text: "A 30 días, por transferencia." };

/** `names`: `{ <uuid>: name }`, the first one the owner. `guests` are not of the team, and `roles` says the role of each. `matrix` is the one of
 * the installation unless another comes. `wire`: the connector, with the agents that people connected (connected-agents.mjs). `tools`: the folder of the
 * published ones. Nobody has a permission, and there is no client. */
export async function company(t, { names, guests = [], roles = {}, matrix = MATRIX, accountsGateway, signer = {}, fetchImpl, search = false, wire = null, tools = null, whatsappBinding = null, dist, setTimer }) {
  const db = await testDb(t), issuer = INSTALLATION.loginIssuer, connector = randomBytes(32).toString("hex"), other = randomBytes(32).toString("hex");
  const clock = { now: Date.parse("2026-11-12T10:00:00Z") }, map = new IdentityMap({ db }), sessions = new Map();
  const [OWNER] = Object.keys(names);
  await map.firstOwner(issuer, "s-" + OWNER, OWNER);
  for (const [id, name] of Object.entries(names)) {
    if (id !== OWNER) {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
      await map.bind(db, issuer, "s-" + id, id, OWNER);
      await db.run("INSERT INTO local_membership VALUES ($1,$2)", [id, guests.includes(id) ? "client" : "team"]);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
    if (roles[id]) await db.run("INSERT INTO role_assignments VALUES ($1,$2,$3,0)", [id, roles[id], OWNER]);
  }
  const server = createBffServer({ key: randomBytes(32), dist: dist ?? await tempDir(t, "context-"), ownerIds: [OWNER], matrix, membershipMode: "1", clientsPanel: "1", agents: wire && AGENTS,
    accountsGateway, search, searchWaits, tools: tools && { dir: tools }, whatsappBinding, oidc: { signIn: true, client: { issuer } }, identity: { signer, isInternalRequest: async (req, peer) => peer === "proxy" && req.headers["x-peer"] === "proxy" },
    permissions: { services: parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(connector), apps: ["*"], scopes: ["context:read", "context:propose", "requests:agent", "apps:read"] }, crm: { token_sha256: tokenHash(other), apps: ["*"] } })) } },
  { db, setTimer, now: () => clock.now, fetchImpl: fetchImpl ?? wire?.fetch ?? (async () => { throw new Error("external request"); }) });
  assert.ok(await server.membershipReady);
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const answer = async response => ({ status: response.status, body: await response.json(), stored: response.headers.get("cache-control") });
  async function session(id) {
    if (!sessions.has(id)) sessions.set(id, await server.sessionStore.create({ provider: "oidc", issuer, subject: "s-" + id, user: { id }, name: names[id], mfa: true }, 7 * DAY));
    return sessions.get(id);
  }
  /** What a page does, with the session of that person. */
  async function as(id, method, path, body, headers = {}) {
    const { cookie, csrf } = await session(id), writes = method !== "GET";
    return answer(await fetch(base + path, { method, headers: { cookie: "__Host-nexo=" + cookie, ...(writes ? { origin: INSTALLATION.origin, "x-csrf-token": csrf, "content-type": "application/json" } : {}), ...headers },
      ...(writes ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) }));
  }
  /** What the connector does for an agent of that person. */
  async function agent(id, client, { connection = randomUUID(), program = "Claude Code", token = connector, headers = {}, method = "POST", path = READ, ...own } = {}) {
    const [{ agents_generation }] = await db.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [id]);
    return answer(await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "x-peer": "proxy", "content-type": "application/json", ...headers },
      ...(method === "GET" ? {} : { body: JSON.stringify({ person_id: id, agents_generation, connection_id: connection, program, client_id: client, ...own }) }) }));
  }
  /** The owner gives and takes away in Permisos: `give(id, client, "clientes.leer", …)` leaves that person with those of the two applications and no other. */
  async function give(id, client, ...allowed) {
    const { version } = (await as(OWNER, "GET", "/api/admin/permisos")).body;
    const changes = ["clientes.leer", "context.leer", "context.editar", "context.confirmar"].map(one => { const [app, action] = one.split(".");
      return { kind: "persona", user_id: id, app, action, clients: allowed.includes(one) ? [client].flat() : [] }; });
    const saved = await as(OWNER, "PUT", "/api/admin/permisos", { version, changes });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
  }
  async function client(name) {
    const made = await as(OWNER, "POST", "/api/admin/client-registry", { name });
    assert.equal(made.status, 201);
    return made.body.id;
  }
  const at = (one, id = "", rest = "") => `/api/bff/v1/clients/${one}/context${id && "/" + id}${rest}`;
  const page = (id, one) => as(id, "GET", at(one));
  const write = (id, one, text, version, words = PAYS) => as(id, "PUT", at(one, text), { version, ...words });
  const confirm = (id, one, text, version) => as(id, "POST", at(one, text, "/confirm"), { version });
  const remove = (id, one, text, version) => as(id, "DELETE", at(one, text), { version });
  const records = () => db.query("SELECT person_id, connection_id, program, client_id, versions, at FROM oiksys_context_reads ORDER BY id");
  return { db, server, clock, session, as, agent, give, client, at, page, write, confirm, remove, records, base };
}
