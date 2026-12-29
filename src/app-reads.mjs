// The first read by an agent of a person. Neither end of the call takes an address from the agent.
import { createHash } from "node:crypto";
import { agentDoor, connected, ContextError, fail } from "./context.mjs";
import { INSTALLED } from "./modules.mjs";
import { UUID } from "./roles.mjs";

const APP = "plane-tasks", MINE = "plane-tasks.mine@1", HOME = "/api/tareas/v1/inicio";
const LIST = "/internal/app-reads/v1/list";
const READ = "/internal/app-reads/v1/read", TEN_MINUTES = 600_000;
const hidden = () => fail(404, "not_found");
const unavailable = () => fail(503, "unavailable");
const version = clients => createHash("sha256").update(JSON.stringify(clients)).digest("hex");

// Bound and project even a response from a reviewed package. Only the portal names clients.
async function tasks(response, clients) {
  if (response.status !== 200 || !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) {
    await response.body?.cancel();
    unavailable();
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    if ((size += chunk.length) > 1024 * 1024) unavailable();
    chunks.push(chunk);
  }
  const body = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(Buffer.concat(chunks)));
  if (body?.operation !== MINE || !["complete", "incomplete", "no_key"].includes(body.status)
      || !Array.isArray(body.items) || body.items.length > 200 || (body.status === "no_key" && body.items.length)) unavailable();
  const byId = new Map(clients.map(one => [one.id, one]));
  const items = body.items.map(({ id, title, due, context, revision, client }) => {
    const known = byId.get(client?.id);
    if (!known?.project || typeof id !== "string" || !id.startsWith(known.project + ".") || !UUID.test(id.slice(37))
        || typeof title !== "string" || !title || title.length > 2048 || typeof context !== "string" || context.length > 300
        || !(due === null || typeof due === "string" && /^\d{4}-\d\d-\d\d$/.test(due))
        || !(revision == null || typeof revision === "string" && revision.length <= 100)) unavailable();
    return { id, title, due, state: context, revision: revision ?? null, client: { id: known.id, name: known.name } };
  });
  return { operation: MINE, status: body.status, items };
}

export class AppReads {
  #grants = new Map();
  #calls = new Map();

  constructor({ context, agents, signer, fetchImpl }) {
    Object.assign(this, { context, agents, signer, fetchImpl });
    const app = INSTALLED.get(APP);
    this.installed = Boolean(app?.outside && app.manifest.interfaz.inicio === HOME && signer?.allowsMember(APP, "team"));
  }

  async offered(person) {
    if (!this.installed) return false;
    const who = await this.context.permissions.snapshot(tx => this.context.permissions.person(person, tx));
    return Boolean(who?.role && who.permisos[APP]?.leer && who.permisos.clientes?.leer);
  }

  grant(id) {
    for (const [key, grant] of this.#grants) if (grant.until <= this.context.now()) this.#grants.delete(key);
    return this.#grants.get(id);
  }

  // The connection must still be held by the same person, with the same generation and permission.
  async connection(person, id) {
    const found = (await this.agents.cuts.read(() => this.agents.client.of(person))).find(one => one.id === id);
    if (!found || found.ended_at !== null || !["read", "write"].includes(found.areas.mcp)) hidden();
    return found;
  }

  async access(tx, given) {
    const person = await this.context.holder(tx, given).catch(error => {
      if (error instanceof ContextError && error.status === 403) hidden();
      throw error;
    });
    const permissions = this.context.permissions;
    const who = await permissions.person(person, tx);
    if (!this.installed || !who?.role || !who.permisos[APP]?.leer || !who.permisos.clientes?.leer) hidden();
    const listed = await permissions.clients(person, "clientes", "leer", tx);
    const { clientes, proyectos } = await permissions.clients(person, APP, "leer", tx, true);
    const open = new Set(listed.clientes);
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id",
      [clientes.filter(id => open.has(id))]);
    return rows.map(row => ({ ...row, project: proyectos[row.id] ?? null }));
  }

  async consent(person, id, allow) {
    if (!allow) {
      if (this.grant(id)?.person === person) this.#grants.delete(id);
      return { until: null };
    }
    const one = await this.connection(person, id);
    await this.context.permissions.snapshot(tx => this.access(tx, { ...one, connection_id: id }));
    const until = this.context.now() + TEN_MINUTES;
    this.#grants.set(id, { person, generation: one.agents_generation, until });
    return { until };
  }

  check(call) {
    const { given, grant, claims } = call;
    if (this.grant(given.connection_id) !== grant || this.context.cuts.has(given.connection_id, given.person_id)
        || claims && this.context.now() >= claims.exp * 1000) hidden();
  }

  async active(call) {
    this.check(call);
    const one = await this.connection(call.given.person_id, call.given.connection_id);
    if (one.agents_generation !== call.grant.generation) hidden();
  }

  async current(tx, call) {
    const clients = await this.access(tx, call.given);
    this.check(call);
    if (version(clients) !== call.claims.authorization_version) hidden();
    return clients;
  }

  // The signer and the peer were checked by the identity handler. No browser session or reusable snapshot.
  async me(claims) {
    const call = this.#calls.get(claims.jti);
    if (!call || claims.aud !== APP || claims.operation !== MINE || claims.sub !== call.given.person_id
        || claims.connection_id !== call.given.connection_id || claims.authorization_version !== call.claims.authorization_version) hidden();
    await this.active(call);
    const clients = await this.context.permissions.snapshot(tx => this.current(tx, call));
    if (this.#calls.get(claims.jti) !== call) hidden();
    return { schema_version: "oiksys.identity.v1", user: { id: claims.sub, member_type: "team" },
      authorization_version: claims.authorization_version, valid_until: new Date(claims.exp * 1000).toISOString(),
      agents_generation: call.grant.generation, clientes: clients.map(({ id }) => ({ id, nivel: "read" })),
      proyectos: Object.fromEntries(clients.filter(one => one.project).map(one => [one.id, one.project])) };
  }

  async list(given) {
    const grant = this.grant(given.connection_id);
    if (!grant || grant.person !== given.person_id || grant.generation !== given.agents_generation) return { operations: [] };
    const call = { given, grant };
    try {
      await this.active(call);
      await this.context.permissions.snapshot(tx => this.access(tx, given));
      this.check(call);
      return { operations: [{ id: MINE, purpose: "Ver mis tareas abiertas con cliente, estado y fecha", inputs: [] }] };
    } catch (error) {
      if (error instanceof ContextError && error.status === 404) return { operations: [] };
      throw error;
    }
  }

  async read(given) {
    const grant = this.grant(given.connection_id);
    if (!grant || grant.person !== given.person_id || grant.generation !== given.agents_generation || given.operation !== MINE) hidden();
    const call = { given, grant };
    await this.active(call);
    const clients = await this.context.permissions.snapshot(tx => this.access(tx, given));
    this.check(call);
    const now = this.context.now();
    const { token, claims } = this.signer.issue({ user: { id: given.person_id, member_type: "team", email: null, email_verified: false, language: "es" },
      authorization_version: version(clients), audience: APP, canal: "agent", connection_id: given.connection_id, operation: MINE, startedAt: now, now });
    call.claims = claims;
    this.#calls.set(claims.jti, call);
    let result;
    try {
      const response = await this.fetchImpl("http://gateway-plane-tasks:8080" + HOME, { method: "GET", redirect: "manual",
        headers: { "X-Oiksys-Identity": token, accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
      result = await tasks(response, clients);
    } finally { this.#calls.delete(claims.jti); }
    await this.active(call);
    await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      await this.current(tx, call);
      await tx.run("INSERT INTO oiksys_app_reads (person_id, connection_id, operation, clients, at) VALUES ($1,$2,$3,$4,$5)",
        [given.person_id, given.connection_id, MINE, JSON.stringify(clients.filter(one => one.project).map(one => one.id)), this.context.now()]);
    });
    this.check(call);
    return result;
  }
}

export const createAppReadService = ({ store, ...door }) => agentDoor({ ...door, scope: "apps:read", most: 4096,
  routes: path => path === LIST ? body => store ? store.list(connected(body)) : { operations: [] }
    : path === READ && (body => store ? store.read(connected(body, "operation")) : hidden()) });
