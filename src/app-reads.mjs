// Reads by the agent of a person. Neither end of the call takes an address from the agent.
import { createHash } from "node:crypto";
import { agentDoor, connected, ContextError, fail } from "./context.mjs";
import { programs, programState, requireProgram } from "./agent-programs.mjs";
import { INSTALLED } from "./modules.mjs";
import { inputOf, resultOf } from "./app-read-schema.mjs";
import { proposalsFor, mayPropose } from "./task-proposals.mjs";

const LIST = "/internal/app-reads/v1/list";
const READ = "/internal/app-reads/v1/read";
const hidden = () => fail(404, "not_found");
const version = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Manifest objects have no key order. Arrays, including the list of statuses, do.
function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

const permitted = (who, op) => who?.role && who.permisos[op.dueno]?.leer && who.permisos.clientes?.leer;

function catalogue(signer) {
  const reads = new Map();
  for (const app of INSTALLED.values()) {
    if (!signer?.allowsMember(app.id, "team")) continue;
    for (const op of app.manifest.agent_operations ?? []) {
      if (op.tipo !== "lectura") continue;
      const id = op.id + "@" + op.version, instance = app.readInstances[id];
      if (!instance) continue;
      const stamp = version([instance, ordered(op), app.outside]);
      const previousStamp = version([instance, op, app.outside]);
      reads.set(id, { ...op, id, stamp, previousStamp, url: "http://gateway-" + app.id + ":8080" + op.path,
        listed: { id, purpose: op.purpose, inputs: Object.keys(op.input) } });
    }
  }
  return reads;
}

export class AppReads {
  #calls = new Map();
  granting = new Set(); // Pending PUTs in this portal, registered before even looking up the session.

  constructor({ context, agents, signer, fetchImpl, noun = () => null }) {
    Object.assign(this, { context, agents, signer, fetchImpl, noun });
    this.reads = catalogue(signer);
  }

  // The portal is updated before its applications. While the installed declarations
  // still have their original order, carry over only exact matches from that portal.
  async prepare() {
    if (!this.reads.size) return;
    await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      for (const { id, stamp, previousStamp } of this.reads.values()) {
        if (stamp !== previousStamp) await tx.run(`UPDATE oiksys_app_read_grants SET stamp=$1
          WHERE operation=$2 AND stamp=$3`, [stamp, id, previousStamp]);
      }
    });
  }

  // Even if a permission was lost, its person can still remove a stored consent.
  async offered(person) {
    if (!this.reads.size) return () => [];
    return this.context.permissions.snapshot(async tx => {
      const who = await this.context.permissions.person(person, tx);
      const grants = await tx.query("SELECT connection_id, generation, stamp FROM oiksys_app_read_grants WHERE person_id=$1", [person]);
      const choices = [...this.reads.values(), ...proposalsFor(this.reads)];
      return (one, may) => choices.flatMap(op => {
        const allowed = grants.some(g => g.connection_id === one.id && g.generation === one.agents_generation && g.stamp === op.stamp);
        const available = may && ["read", "write"].includes(one.areas.mcp) && permitted(who, op) && mayPropose(who, op, one);
        return allowed || available ? [{ id: op.id, purpose: op.purpose, stamp: op.stamp, allowed,
          ...(op.tipo === "accion" ? { proposal: true } : {}) }] : [];
      });
    });
  }

  // The connection must still be held by the same person, with the same generation and permission.
  async connection(person, id) {
    const found = (await this.agents.cuts.read(() => this.agents.client.of(person))).find(one => one.id === id);
    if (!found || found.ended_at !== null || !["read", "write"].includes(found.areas.mcp)) hidden();
    return found;
  }

  async holder(tx, given) {
    const person = await this.context.holder(tx, given).catch(error => {
      if (error instanceof ContextError && error.status === 403) hidden();
      throw error;
    });
    return this.context.permissions.person(person, tx);
  }

  async access(tx, call) {
    const { given, op } = call, person = given.person_id;
    const who = await this.holder(tx, given);
    const [grant] = await tx.query(`SELECT id FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2
      AND generation=$3 AND operation=$4 AND stamp=$5`, [person, given.connection_id, given.agents_generation, op?.id ?? "", op?.stamp ?? ""]);
    if (!grant || !op || !permitted(who, op) || call.grant && call.grant !== grant.id) hidden();
    call.grant = grant.id;
    inputOf(op, given);
    const permissions = this.context.permissions;
    const listed = await permissions.clients(person, "clientes", "leer", tx);
    const { clientes, proyectos } = await permissions.clients(person, op.dueno, "leer", tx, Boolean(op.salida));
    const open = new Set(listed.clientes);
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id",
      [clientes.filter(id => open.has(id))]);
    if (given.client !== undefined) {
      const name = s => s.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
      const plain = s => name(s).normalize("NFKD").replace(/\p{M}/gu, "");
      const requested = name(given.client);
      const exact = rows.filter(row => row.id === given.client || name(row.name) === requested);
      const matches = exact.length ? exact : rows.filter(row => plain(row.name) === plain(requested));
      if (matches.length !== 1) hidden();
      return matches;
    }
    return rows.map(row => ({ ...row, project: proyectos?.[row.id] ?? null }));
  }

  async consent(personId, attempt, allow) {
    const { id, stamp } = attempt;
    const choices = attempt.proposal ? proposalsFor(this.reads) : [...this.reads.values()];
    const op = choices.find(one => one.stamp === stamp) ?? hidden();
    const person = await personId() ?? fail(403, "forbidden");
    if (!allow) {
      for (const pending of this.granting) {
        if (pending.id === id && pending.stamp === stamp) pending.withdrawn.add(person);
      }
    }
    const one = allow ? await this.connection(person, id) : null;
    return this.saveConsent(person, op, one, attempt);
  }

  async saveConsent(person, op, one, { id, stamp, withdrawn }) {
    return this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      if (!one) {
        await tx.run("DELETE FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND stamp=$3", [person, id, stamp]);
      } else {
        const who = await this.holder(tx, { ...one, connection_id: id });
        // Once we own the lock a later DELETE must follow this write. A completed one already marked it.
        if (withdrawn.has(person) || !permitted(who, op) || !mayPropose(who, op, one)) hidden();
        // A changed definition or a new connection generation must get a new id. A waiting
        // change remembers both grant ids and must not survive a fresh consent.
        await tx.run(`DELETE FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND operation=$3
          AND (generation<>$4 OR stamp<>$5)`, [person, id, op.id, one.agents_generation, stamp]);
        await tx.run(`INSERT INTO oiksys_app_read_grants (person_id, connection_id, generation, operation, stamp, at)
          VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (person_id, connection_id, operation) DO UPDATE
          SET generation=EXCLUDED.generation, stamp=EXCLUDED.stamp, at=EXCLUDED.at`,
          [person, id, one.agents_generation, op.id, stamp, this.context.now()]);
      }
      return { allowed: Boolean(one) };
    });
  }

  check({ given, claims }) {
    if (this.context.cuts.has(given.connection_id, given.person_id)
        || claims && this.context.now() >= claims.exp * 1000) hidden();
  }

  async active(call) {
    this.check(call);
    const one = await this.connection(call.given.person_id, call.given.connection_id);
    if (one.agents_generation !== call.given.agents_generation) hidden();
  }

  async current(tx, call) {
    const clients = await this.access(tx, call);
    this.check(call);
    if (version(clients) !== call.claims.authorization_version) hidden();
    await requireProgram(tx, call.op.dueno, call.programVersion);
    return clients;
  }

  // The signer and the peer were checked by the identity handler. No browser session or reusable snapshot.
  async me(claims) {
    const call = this.#calls.get(claims.jti);
    if (!call || claims.aud !== call.op.dueno || claims.operation !== call.op.id || claims.sub !== call.given.person_id
        || claims.connection_id !== call.given.connection_id || claims.authorization_version !== call.claims.authorization_version) hidden();
    await this.active(call);
    const clients = await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      return this.current(tx, call);
    });
    if (this.#calls.get(claims.jti) !== call) hidden();
    return { schema_version: "oiksys.identity.v1", user: { id: claims.sub, member_type: "team" },
      authorization_version: claims.authorization_version, valid_until: new Date(claims.exp * 1000).toISOString(),
      ...(call.preparing ? { preparing: call.preparing } : {}),
      agents_generation: call.given.agents_generation, clientes: clients.map(({ id }) => ({ id, nivel: "read" })),
      proyectos: Object.fromEntries(clients.filter(one => one.project).map(one => [one.id, one.project])) };
  }

  async list(given) {
    try {
      await this.active({ given });
      const disabled = new Set();
      const operations = await this.context.db.tx(async tx => {
        await this.context.permissions.lock(tx);
        const who = await this.holder(tx, given);
        const grants = await tx.query(`SELECT operation, stamp FROM oiksys_app_read_grants
          WHERE person_id=$1 AND connection_id=$2 AND generation=$3`, [given.person_id, given.connection_id, given.agents_generation]);
        const available = [];
        for (const op of this.reads.values()) {
          if (!permitted(who, op) || !grants.some(g => g.operation === op.id && g.stamp === op.stamp)) continue;
          if ((await programState(tx, op.dueno)).enabled) available.push(op.listed);
          else {
            const [clients, app] = await this.context.permissions.reaches(given.person_id, [["clientes", "leer"], [op.dueno, "leer"]], tx);
            if (!clients.isDisjointFrom(app)) disabled.add(programs.get(op.dueno).label);
          }
        }
        return available;
      });
      this.check({ given });
      return disabled.size ? { operations, disabled: [...disabled] } : { operations };
    } catch (error) {
      if (error instanceof ContextError && error.status === 404) return { operations: [] };
      throw error;
    }
  }

  /** `change`: the one that the portal reads this for. The agent does not get what was read then, so the record does not say that it did. */
  async read(given, preparing, previousVersion, change = null) {
    await this.active({ given });
    const op = this.reads.get(given.operation);
    // Only the portal's proposal path supplies preparation details, never an agent input.
    const call = { given, op, preparing };
    const clients = await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      const allowed = await this.access(tx, call);
      if (!allowed.length) hidden();
      call.programVersion = await requireProgram(tx, op.dueno, previousVersion);
      return allowed;
    });
    this.check(call);
    const now = this.context.now();
    const { token, claims } = this.signer.issue({ user: { id: given.person_id, member_type: "team", email: null, email_verified: false, language: "es" },
      authorization_version: version(clients), audience: op.dueno, canal: "agent", connection_id: given.connection_id, operation: op.id, startedAt: now, now });
    call.claims = claims;
    this.#calls.set(claims.jti, call);
    let result;
    try {
      const response = await this.fetchImpl(op.url, { method: "GET", redirect: "manual",
        headers: { "X-Oiksys-Identity": token, accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
      if (preparing && response.status === 403) {
        await response.body?.cancel();
        hidden();
      }
      result = await resultOf(response, op, clients);
    } catch (error) {
      // The application may have refused its own identity check after a cut.
      await this.active(call);
      await this.context.permissions.snapshot(tx => this.current(tx, call));
      throw error;
    } finally { this.#calls.delete(claims.jti); }
    await this.active(call);
    await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      await this.current(tx, call);
      await tx.run("INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at) VALUES ($1,$2,$3,$4,$5,$6)",
        [given.person_id, given.connection_id, given.program, change ?? op.id, JSON.stringify(clients.filter(one => !op.salida || one.project).map(one => one.id)), this.context.now()]);
    });
    this.check(call);
    const noun = this.noun();
    return noun ? { ...result, client_noun: noun } : result;
  }
}

export const createAppReadService = ({ store, ...door }) => agentDoor({ ...door, scope: "apps:read", most: 4096,
  routes: path => path === LIST ? body => store ? store.list(connected(body)) : { operations: [] }
    : path === READ && (body => store ? store.read(connected(body, "operation", ...Object.hasOwn(body ?? {}, "client") ? ["client"] : [])) : hidden()) });
