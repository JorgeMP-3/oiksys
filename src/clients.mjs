// OikSys's registry of clients (oiksys.client-registry.v1). The BFF owns it: each client has its own ID (`cl_` +
// 26 of Crockford's base32, opaque and never reused) and zero or one current link to a Plane project, versioned and
// with history. The modules read it through the internal listener; whoever administers edits it.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { emitClientEvent } from "./events-outbox.mjs";

export const SCHEMA = "oiksys.client-registry.v1", LINKS_SCHEMA = "oiksys.client-registry.links.v1";
export const CLIENT_ID = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
const PLANE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

// 128 random bits in 26 characters of 5 bits (the first two bits, zero).
export function newClientId(bytes = randomBytes(16)) {
  let value = BigInt("0x" + Buffer.from(bytes).toString("hex")), out = "";
  for (let i = 0; i < 26; i++) { out = ALPHABET[Number(value & 31n)] + out; value >>= 5n; }
  return "cl_" + out;
}

export class RegistryError extends Error {
  constructor(status, code, extra = {}) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
const invalid = () => new RegistryError(400, "invalid_client");
const iso = ms => new Date(Number(ms)).toISOString();

function checkName(value) {
  if (typeof value !== "string") throw invalid();
  const name = value.trim();
  if (!name || name.length > 200 || name.includes("@") || /[\u0000-\u001f\u007f]/.test(name)) throw invalid();
  return name;
}
const checkProject = value => {
  if (value === null) return null;
  if (typeof value !== "string" || !PLANE.test(value)) throw invalid();
  return value.toLowerCase();
};
const checkReason = value => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > 500) throw invalid();
  return value.trim() || null;
};
function onlyKeys(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) throw invalid();
}

const SELECT = `SELECT c.id, c.name, c.state, c.version, c.created_at, c.updated_at, l.project_id, l.link_version, l.valid_from,
    ARRAY(SELECT o.project_id::text FROM oiksys_plane_owners o WHERE o.client_id = c.id ORDER BY o.project_id) AS plane_history
  FROM oiksys_clients c LEFT JOIN oiksys_client_plane_links l ON l.client_id = c.id AND l.valid_to IS NULL`;
const view = row => ({
  id: row.id, name: row.name, state: row.state, version: Number(row.version),
  plane: row.project_id ? { project_id: row.project_id, link_version: Number(row.link_version), linked_at: iso(row.valid_from) } : null,
  plane_history: [...row.plane_history],
  created_at: iso(row.created_at), updated_at: iso(row.updated_at),
});

export class ClientRegistry {
  constructor(db, now = Date.now, outbox = false, permissions = null) {
    this.db = db; this.now = now; this.outbox = outbox; this.permissions = permissions;
  }

  // The whole registry, from a single snapshot. The same for the panel and for the modules.
  async list() {
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const [{ revision }] = await tx.query("SELECT revision FROM oiksys_client_registry");
      return { schema_version: SCHEMA, revision: Number(revision), clients: (await tx.query(SELECT + " ORDER BY c.id")).map(view) };
    });
  }

  async history(id) {
    if (!CLIENT_ID.test(id)) throw new RegistryError(404, "not_found");
    const [client] = await this.db.query("SELECT 1 FROM oiksys_clients WHERE id=$1", [id]);
    if (!client) throw new RegistryError(404, "not_found");
    const rows = await this.db.query("SELECT * FROM oiksys_client_plane_links WHERE client_id=$1 ORDER BY link_version DESC", [id]);
    return { schema_version: LINKS_SCHEMA, client_id: id, links: rows.map(row => ({
      link_version: Number(row.link_version), project_id: row.project_id ?? null, from: iso(row.valid_from),
      to: row.valid_to === null ? null : iso(row.valid_to), actor: row.actor, reason: row.reason ?? null })) };
  }

  // Whoever calls gives `authorized(tx)`: it checks again inside the transaction, under bff.ajustes, that the actor
  // still administers (role, session, anchor). Without it nothing is written.
  async write(authorized, work) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (!await authorized(tx)) throw new RegistryError(403, "forbidden");
      await tx.run("UPDATE oiksys_client_registry SET revision = revision + 1");
      return work(tx);
    });
  }

  async link(tx, id, previous, project, actor, reason, at) {
    if (project) {
      // The first client a project is linked to owns it for ever; it never goes to another.
      const [owner] = await tx.query("SELECT client_id FROM oiksys_plane_owners WHERE project_id=$1", [project]);
      if (owner && owner.client_id !== id) throw new RegistryError(409, "plane_project_taken", { client_id: owner.client_id });
      if (!owner) {
        // A grant for this project alone would now include the client and all its projects, and one for the client, by its ID or by
        // a project it had, would now include this one. Each is asked as if it were given by hand, under bff.ajustes and before the
        // project becomes an alias. A first load has no person to grant it.
        const own = (await tx.query("SELECT project_id::text AS project FROM oiksys_plane_owners WHERE client_id=$1", [id])).map(row => row.project);
        const affected = await tx.query("SELECT app, clients::jsonb AS before FROM agent_grants WHERE lower(clients)::jsonb ?| $1::text[]", [[project, id, ...own]]);
        if (affected.length && !await this.permissions?.mayGrantAgents(tx, actor, affected.map(row => ({ ...row, clients: [id, project] }))))
          throw new RegistryError(403, "agent_grant_out_of_scope");
        await tx.run("INSERT INTO oiksys_plane_owners VALUES ($1, $2, $3)", [project, id, at]);
      }
    }
    await tx.run("UPDATE oiksys_client_plane_links SET valid_to=$2 WHERE client_id=$1 AND valid_to IS NULL", [id, at]);
    await tx.run(`INSERT INTO oiksys_client_plane_links (client_id, link_version, project_id, valid_from, actor, reason)
      VALUES ($1, $2, $3, $4, $5, $6)`, [id, (previous?.link_version ?? 0) + 1, project, at, actor, reason]);
    await this.audit(tx, at, actor, id, project ? "plane_linked" : "plane_unlinked", previous?.project_id ?? null, project);
  }

  audit(tx, at, actor, id, action, before, after) {
    return tx.run("INSERT INTO oiksys_client_audit (at, actor, client_id, action, before, after) VALUES ($1, $2, $3, $4, $5, $6)",
      [at, actor, id, action, before === null ? null : JSON.stringify(before), after === null ? null : JSON.stringify(after)]);
  }

  /** Only the portal administrator who can already read the client audit sees who archived each client.
   * A rename or a link may be newer than the last archive. The audit sequence, not the clock, orders changes. */
  async archived(context) {
    return this.db.tx(async tx => {
      const rows = await tx.query(`SELECT DISTINCT ON (c.id) c.id, c.name, c.version, a.actor, a.at
        FROM oiksys_clients c LEFT JOIN oiksys_client_audit a ON a.client_id = c.id AND a.action = 'client_archived'
        WHERE c.state = 'archived' ORDER BY c.id, a.id DESC`);
      const who = await context.people(tx, rows.map(row => row.actor));
      return { schema_version: "oiksys.archived-clients.v1", clients: rows.map(row => ({
        id: row.id, name: row.name, version: Number(row.version), state: "archived",
        archived: row.at == null ? null : { by: who(row.actor), at: iso(row.at) },
      })) };
    });
  }

  async create(actorId, body, authorized, newId = newClientId, initialize) {
    onlyKeys(body, ["name", "plane_project_id", "reason"]);
    const name = checkName(body.name), project = body.plane_project_id === undefined ? null : checkProject(body.plane_project_id);
    const reason = checkReason(body.reason);
    return this.write(authorized, async tx => {
      const id = newId(), at = this.now();
      await tx.run("INSERT INTO oiksys_clients VALUES ($1, $2, 'active', 1, $3, $3)", [id, name, at]);
      await this.audit(tx, at, actorId, id, "client_created", null, name);
      if (project) await this.link(tx, id, null, project, actorId, reason, at);
      if (initialize) await initialize(tx, id, at);
      const client = view((await tx.query(SELECT + " WHERE c.id=$1", [id]))[0]);
      if (this.outbox) await emitClientEvent(tx, client, ["client_created", ...(project ? ["plane_linked"] : [])], actorId, at);
      return client;
    });
  }

  async update(actorId, id, body, authorized) {
    if (!CLIENT_ID.test(id)) throw new RegistryError(404, "not_found");
    onlyKeys(body, ["version", "name", "state", "plane_project_id", "reason"]);
    if (!Number.isInteger(body.version)) throw invalid();
    const name = body.name === undefined ? undefined : checkName(body.name);
    if (body.state !== undefined && !["active", "archived"].includes(body.state)) throw invalid();
    const project = body.plane_project_id === undefined ? undefined : checkProject(body.plane_project_id);
    const reason = checkReason(body.reason);
    return this.write(authorized, async tx => {
      const [row] = await tx.query(SELECT + " WHERE c.id=$1 FOR UPDATE OF c", [id]);
      if (!row) throw new RegistryError(404, "not_found");
      if (Number(row.version) !== body.version) throw new RegistryError(409, "version_conflict", { version: Number(row.version) });
      const at = this.now(), current = row.project_id ?? null;
      const changes = [name !== undefined && name !== row.name, body.state !== undefined && body.state !== row.state,
        project !== undefined && project !== current];
      if (!changes.some(Boolean)) throw invalid();
      if (changes[0]) await this.audit(tx, at, actorId, id, "client_renamed", row.name, name);
      if (changes[1]) await this.audit(tx, at, actorId, id, body.state === "archived" ? "client_archived" : "client_restored", row.state, body.state);
      if (changes[2]) await this.link(tx, id, row.link_version === null ? null : { link_version: Number(row.link_version), project_id: current }, project, actorId, reason, at);
      await tx.run("UPDATE oiksys_clients SET name=$2, state=$3, version=version+1, updated_at=$4 WHERE id=$1",
        [id, changes[0] ? name : row.name, changes[1] ? body.state : row.state, at]);
      const client = view((await tx.query(SELECT + " WHERE c.id=$1", [id]))[0]);
      const actions = [changes[0] && "client_renamed", changes[1] && (body.state === "archived" ? "client_archived" : "client_restored"),
        changes[2] && (project ? "plane_linked" : "plane_unlinked")].filter(Boolean);
      if (this.outbox) await emitClientEvent(tx, client, actions, actorId, at);
      return client;
    });
  }

  // First load (src/seed-clients.mjs): idempotent by Plane project. With a project already linked it creates
  // nothing, and warns if the name differs. `apply: false` does everything and undoes it at the end.
  async seed(entries, { actor = "sembrar-clientes", apply = false } = {}) {
    if (!Array.isArray(entries) || !entries.length) throw invalid();
    const list = entries.map(entry => { onlyKeys(entry, ["plane_project_id", "name"]); return { project: checkProject(entry.plane_project_id), name: checkName(entry.name) }; });
    if (list.some(e => !e.project) || new Set(list.map(e => e.project)).size !== list.length) throw invalid();
    const report = [];
    const run = tx => (async () => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await tx.run("UPDATE oiksys_client_registry SET revision = revision + 1");
      for (const { project, name } of list) {
        const [found] = await tx.query(SELECT + " WHERE c.id = (SELECT client_id FROM oiksys_plane_owners WHERE project_id=$1)", [project]);
        if (found) { report.push({ plane_project_id: project, id: found.id, action: found.name === name ? "exists" : "exists_other_name", name: found.name }); continue; }
        const id = newClientId(), at = this.now();
        await tx.run("INSERT INTO oiksys_clients VALUES ($1, $2, 'active', 1, $3, $3)", [id, name, at]);
        await this.audit(tx, at, actor, id, "client_created", null, name);
        await this.link(tx, id, null, project, actor, "alta inicial desde Anuncios", at);
        if (this.outbox) await emitClientEvent(tx, view((await tx.query(SELECT + " WHERE c.id=$1", [id]))[0]), ["client_created", "plane_linked"], actor, at);
        report.push({ plane_project_id: project, id, action: "created", name });
      }
      if (!apply) throw Object.assign(new Error("rehearsal"), { rehearsal: true });
    })();
    try { await this.db.tx(run); }
    catch (error) { if (!error.rehearsal) throw error; }
    return report;
  }
}

// Reading for services (oiksys.client-registry.v1, «Reading, for services»): the same credential per service as
// oiksys.permisos.v1, in its file (OIKSYS_PERMISOS_SERVICES_FILE), with the optional key client_registry: "read". Only
// the SHA-256 is stored. Returns {name: {hash, read}}; a service without the key exists but does not read (403).
export function parseRegistryServices(text) {
  const raw = JSON.parse(text), out = new Map(), hashes = new Set();
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.keys(raw).length) throw new Error("invalid_registry_services");
  for (const [name, value] of Object.entries(raw)) {
    const hash = value?.token_sha256, access = value?.client_registry;
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash) || hashes.has(hash)
      || ![undefined, "read"].includes(access)) throw new Error("invalid_registry_services");
    hashes.add(hash);
    out.set(name, { hash: Buffer.from(hash, "hex"), read: access === "read" });
  }
  return out;
}
// The service of an Authorization: Bearer, or null.
export function registryService(services, authorization) {
  const bearer = /^Bearer ([\x21-\x7e]{16,512})$/.exec(authorization ?? "")?.[1];
  if (!bearer) return null;
  const given = createHash("sha256").update(bearer).digest();
  return [...services.values()].find(service => timingSafeEqual(service.hash, given)) ?? null;
}

// Bridge of permissions of time 1 (oiksys.client-registry.v1, «Bridge of permissions»): the reference implementation
// for oiksys.permisos.v1. `index` comes from registryIndex(list of the registry). It denies by default.
export function registryIndex(clients) {
  const ids = new Set(), byProject = new Map();
  for (const client of clients) {
    ids.add(client.id);
    for (const project of client.plane_history ?? []) byProject.set(project.toLowerCase(), client.id);
  }
  return { ids, byProject };
}
function canonical(value, { ids, byProject }) {
  if (typeof value !== "string") return null;
  if (CLIENT_ID.test(value)) return ids.has(value) ? value : null;
  if (PLANE.test(value)) return byProject.get(value.toLowerCase()) ?? "plane:" + value.toLowerCase();
  return null;
}
export function clientAllowed(scope, asked, index) {
  // First, what is asked: a cl_ that does not exist (or something that is neither a cl_ nor a UUID) is denied before
  // looking at the scope, also with "*". An orphan UUID is evaluated, as today.
  const target = canonical(asked, index);
  if (target === null) return false;
  if (scope === "*") return true;
  return Array.isArray(scope) && scope.some(entry => canonical(entry, index) === target);
}

// The `cl_` of the active clients that a scope opens (GET /internal/permisos/v1/clientes). The same
// reduction as clientAllowed: a UUID that is of no client and a `cl_` that does not exist do not come out; with "*",
// all the active ones. `clients` is the whole registry (id, state, plane_history), read in the same snapshot as the
// scope.
export function allowedClients(scope, clients) {
  const active = clients.filter(c => c.state === "active").map(c => c.id).sort();
  if (scope === "*") return { todos: true, clientes: active };
  if (!Array.isArray(scope) || !scope.length) return { todos: false, clientes: [] };
  const index = registryIndex(clients), keys = new Set(scope.map(entry => canonical(entry, index)));
  return { todos: false, clientes: active.filter(id => keys.has(id)) };
}
