// Each person's permissions by application, client and action (oiksys.permisos.v1). The role is the
// template and each person may have exceptions; what is not given is denied. The MCP and the modules ask for them
// through the internal listener of the proxy, with their service credential; each destination API checks them again.
import { createHash, timingSafeEqual } from "node:crypto";
import { UUID } from "./roles.mjs";
import { beforeRemoval, rememberRemoval } from "./project-departures.mjs";
import { CLIENT_ID, allowedClients, clientAllowed, registryIndex } from "./clients.mjs";
import { COMPANY as OFFICE } from "../public/_frame/v1/es-known-topics.js";

import { availableName } from "../devkit/modules/application.mjs";
import { CLIENT_NOUN } from "./installation.mjs";
import { CLIENT_MODULES, APPS, ACTIONS, APP_ACTIONS, AGENT_APPS, ACTION_LABELS, INSTALLED, namedApps } from "./modules.mjs";

export const PERMISSIONS_SCHEMA = "oiksys.permisos.v1";
export { APPS, ACTIONS, APP_ACTIONS };
export const actionsFor = id => APP_ACTIONS[id] ?? ACTIONS;
// What everybody of the team has until somebody takes it away: connecting an agent of their own, to read. It opens no
// data, because in each application an agent only has what its person has there. A guest is not of the team.
export const TEAM_DEFAULT = Object.freeze({ mcp: { leer: "*" } });
const byDefault = (appId, action) => TEAM_DEFAULT[appId]?.[action] !== undefined;
// The list «Clientes» is the limit of the others, so whoever has every client but one needs a longer one. One that was
// written longer than this (prepareList) still counts, but nobody saves another until it is shorter.
export const MAX_CLIENTS = 500, MAX_LISTED = 1000;
const most = appId => appId === "clientes" ? MAX_LISTED : MAX_CLIENTS;
const AGENT_ID = /^ag_[a-z2-7]{20}$/;
const app = id => APPS.find(a => a.id === id);
// Whoever administers sees which roles an installed application admits: for any other, person() counts no grant of it.
const admitted = own => INSTALLED.has(own.id) ? { ...own, roles: INSTALLED.get(own.id).roles } : own;
async function publishedTools(registry) {
  if (!registry || typeof registry.published !== "function") throw new Error("herramientas_no_disponibles");
  const list = await registry.published();
  if (!Array.isArray(list) || list.some(item => !UUID.test(item?.id ?? ""))) throw new Error("herramientas_no_disponibles");
  return list.filter(item => item.publicacion.nivel !== "personal");
}


// The directory has always used registry IDs. Older applications still receive Plane project UUIDs.
const validClient = (appId, id) => typeof id === "string" && (CLIENT_ID.test(id) || (appId !== "clientes" && UUID.test(id)));

// Return a normalized scope or undefined if the grant is invalid.
export function scope(appId, clients, max = most(appId)) {
  const target = app(appId);
  if (!target) return undefined;
  if (clients === "*") return "*";
  // [] is «taken away» in any app, also in those that are not by client (MCP): an exception that takes away is stored
  // and denies; null, instead, returns to the template.
  if (Array.isArray(clients) && clients.length === 0) return [];
  if (!target.por_cliente || !Array.isArray(clients) || clients.length > max
    || clients.some(c => !validClient(appId, c))) return undefined;
  const out = [...new Set(clients.map(c => c.toLowerCase()))].sort();
  return out.length === clients.length ? out : undefined;
}
function stored(appId, text) { try { return scope(appId, JSON.parse(text), appId === "clientes" ? Infinity : MAX_CLIENTS); } catch { return undefined; } }
const LIMITED = APPS.filter(a => a.por_cliente && a.id !== "clientes");
/** Only an installed application with an accepted address has a key owner. */
export const keyOwner = appId => {
  const installed = INSTALLED.get(appId);
  return installed?.outside && installed.keyOf;
};
/** Whether it keeps the mailboxes of the people: only that one is told which address is of whom. */
export const keepsMail = appId => keyOwner(appId) === "persona" && "correo" in INSTALLED.get(appId).manifest.servidor;
// An application of the installation only counts for the roles it admits.
const admits = (appId, role) => !INSTALLED.has(appId) || INSTALLED.get(appId).roles.includes(role);
const projectOwners = async handle => new Map((await handle.query("SELECT project_id::text AS project, client_id FROM oiksys_plane_owners")).map(row => [row.project, row.client_id]));
// Who signs in the log the lists that the update wrote.
export const LIST_WRITER = "bff:clients-list";
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function put(tree, key, appId, action, value) { ((tree[key] ??= {})[appId] ??= {})[action] = value; }

// The registry of clients, as the bridge needs it: each ID, its state and every Plane project it has had.
// Which project each client has now. The bridge of permissions uses all the ones it ever had.
const PROJECTS = "SELECT client_id, project_id::text AS project FROM oiksys_client_plane_links WHERE valid_to IS NULL AND project_id IS NOT NULL";
const REGISTRY = `SELECT c.id, c.state, ARRAY(SELECT o.project_id::text FROM oiksys_plane_owners o WHERE o.client_id = c.id) AS plane_history, c.name
  FROM oiksys_clients c`;

export class PermissionsStore {
  // roles: the RoleStore, which gives each person's current role with the same snapshot as the transaction.
  constructor(db, matrix, roles, now = Date.now, noun = CLIENT_NOUN) {
    this.db = db; this.roles = roles; this.now = now; this.call(noun);
    // roles.seen withdraws through here what was seeded for somebody who first signs in as a guest.
    if (roles && !roles.permissions) roles.permissions = this;
    this.editable = matrix.roles.filter(r => r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  }
  /** The list of clients as the company calls it, that can change while the portal runs. */
  call(noun) { this.apps = namedApps(noun); }
  // Rows that are no longer valid (a role, app or action that left the catalogue, a badly formed scope) do not count:
  // they deny. One of a role whose clients cannot be read comes out in `invalid`, as those of a person below.
  async templateRows(handle = this.db, role = null) {
    const invalid = [], out = Object.fromEntries(this.editable.filter(r => !role || r.id === role).map(r => [r.id, structuredClone(TEAM_DEFAULT)]));
    const rows = await handle.query(`SELECT role, app, action, clients FROM permisos_rol${role ? " WHERE role=$1" : ""}`, role ? [role] : []);
    for (const row of rows) {
      const value = stored(row.app, row.clients);
      if (!actionsFor(row.app).includes(row.action) || !this.editable.some(r => r.id === row.role)) continue;
      if (value === undefined && app(row.app)) invalid.push({ role: row.role, app: row.app, action: row.action });
      // One that cannot be read denies: it does not leave the default standing.
      if (value !== undefined || byDefault(row.app, row.action)) put(out, row.role, row.app, row.action, value ?? []);
    }
    return { tree: out, invalid };
  }
  async templates(handle = this.db, role = null) { return (await this.templateRows(handle, role)).tree; }
  // An exception that exists but cannot be understood (a scope unreadable after a migration, a row put by hand) is not
  // a missing exception: it denies ([]) and never falls back to the template of the role. It comes out in `invalid` so
  // that the panel sees it and can repair it.
  async exceptionRows(handle = this.db, userId = null) {
    const tree = {}, invalid = [];
    const rows = await handle.query(`SELECT user_id, app, action, clients FROM permisos_persona WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=permisos_persona.user_id)${userId ? " AND user_id=$1" : ""}`, userId ? [userId] : []);
    for (const row of rows) {
      if (!app(row.app) || !actionsFor(row.app).includes(row.action)) continue;
      const value = stored(row.app, row.clients);
      if (value === undefined) invalid.push({ user_id: row.user_id, app: row.app, action: row.action });
      put(tree, row.user_id, row.app, row.action, value ?? []);
    }
    return { tree, invalid };
  }
  async exceptions(handle = this.db, userId = null) { return (await this.exceptionRows(handle, userId)).tree; }
  // agente · administrar for this person with this role, which may be the one they are about to get: their
  // exception decides, and an unreadable one denies; without one, the role template. agente is not per client: only
  // "*" grants. MfaSync.required asks this, because whoever configures the agents needs the second factor.
  async administersAgents(handle, userId, role) {
    const [own] = await handle.query(`SELECT clients FROM permisos_persona WHERE user_id=$1 AND app='agente' AND action='administrar'
      AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=permisos_persona.user_id)`, [userId.toLowerCase()]);
    if (own) return stored("agente", own.clients) === "*";
    if (!role || !this.editable.some(r => r.id === role)) return false;
    const [template] = await handle.query("SELECT clients FROM permisos_rol WHERE role=$1 AND app='agente' AND action='administrar'", [role]);
    return template ? stored("agente", template.clients) === "*" : false;
  }
  async version(handle = this.db) { return (await handle.query("SELECT count(*)::int AS n FROM permisos_audit"))[0].n; }

  async read(actor, registry = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const publishedNow = registry ? await publishedTools(registry) : null;
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const templates = await this.templateRows(tx), exceptions = await this.exceptionRows(tx);
      const body = { schema_version: PERMISSIONS_SCHEMA, version: await this.version(tx), apps: this.apps.map(admitted), actions: ACTIONS, app_actions: APP_ACTIONS,
        agent_apps: AGENT_APPS, action_labels: ACTION_LABELS,
        roles: this.editable, team_default: TEAM_DEFAULT, templates: templates.tree, exceptions: exceptions.tree, invalid: [...templates.invalid, ...exceptions.invalid] };
      body.agents = await tx.query("SELECT agent_id, name, state FROM agent_subjects WHERE state <> 'deleted' ORDER BY name, agent_id");
      body.agent_grants = await this.agentGrants(tx);
      if (publishedNow) {
        const published = new Map(publishedNow.map(tool => [tool.id, tool])), roles = {}, people = {};
        const registered = await tx.query("SELECT id, name, title, state FROM tool_registry ORDER BY name, id");
        const tools = registered.map(tool => ({ id: tool.id, nombre: tool.name, titulo: published.get(tool.id)?.titulo ?? tool.title,
          state: tool.state === "retired" ? "retired" : published.has(tool.id) ? "published" : "unpublished" }));
        const missing = new Set();
        for (const [table, target, subject, legacy] of [["permisos_herramientas_rol", roles, "role", false],
          ["permisos_herramientas_persona", people, "user_id", false], ["legacy_tool_role_grants", roles, "role", true],
          ["legacy_tool_person_grants", people, "user_id", true]]) {
          for (const row of await tx.query(`SELECT ${subject}, herramienta, permitido FROM ${table}${subject === "user_id" ? ` WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=${table}.user_id)` : ""}`)) {
            const id = legacy ? `legacy:${Buffer.from(row.herramienta).toString("base64url")}` : row.herramienta;
            (target[row[subject]] ??= {})[id] = row.permitido;
            if (legacy) { missing.add(id); if (!tools.some(tool => tool.id === id)) tools.push({ id, nombre: row.herramienta, titulo: row.herramienta, state: "orphan" }); }
            else if (!published.has(id)) missing.add(id);
          }
        }
        Object.assign(body, { herramientas: tools, herramientas_no_publicadas: [...missing].sort(), herramientas_roles: roles, herramientas_personas: people });
      }
      return { status: 200, body };
    });
  }

  // authorized(tx): the actor's current role, read again inside the transaction (guest or not, role, session and OIDC
  // anchor), or null. It is currentActor of src/access.mjs.
  async update(actor, body, authorized, registry = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const changes = body?.changes, seen = new Set(), invalid = { status: 400, body: { error: "invalid_permissions" } };
    if (!Number.isInteger(body?.version) || !Array.isArray(changes) || !changes.length || changes.length > 200) return invalid;
    const clean = [];
    const hasTools = changes.some(c => c && Object.hasOwn(c, "herramienta"));
    if (hasTools && !registry) return { status: 503, body: { error: "herramientas_no_disponibles" } };
    const available = hasTools ? new Set((await publishedTools(registry)).map(tool => tool.id)) : null;
    for (const c of changes) {
      if (c && Object.hasOwn(c, "herramienta")) {
        const allowed = c.kind === "rol" ? ["kind", "role", "herramienta", "action", "permitido"] : ["kind", "user_id", "herramienta", "action", "permitido"];
        if (Object.keys(c).some(key => !allowed.includes(key)) || typeof c.herramienta !== "string" || !(UUID.test(c.herramienta) || (c.permitido === null && /^legacy:[A-Za-z0-9_-]{1,2048}$/.test(c.herramienta)))
          || (!available.has(c.herramienta) && c.permitido !== null) || c.action !== "usar"
          || ![true, false, null].includes(c.permitido)
          || (c.kind === "rol" ? !this.editable.some(r => r.id === c.role) : c.kind !== "persona" || !UUID.test(c.user_id ?? ""))) return invalid;
        const subject = c.kind === "rol" ? c.role : c.user_id.toLowerCase(), key = [c.kind, subject, "herramienta", c.herramienta].join("\u0000");
        if (seen.has(key)) return invalid;
        seen.add(key); clean.push({ kind: c.kind, subject, herramienta: c.herramienta, permitido: c.permitido }); continue;
      }
      // Said apart from the other faults: it is what somebody can run into without doing anything wrong.
      if (Array.isArray(c?.clients) && c.clients.length > most(c.app)) return { status: 400, body: { error: "too_many_clients", max: most(c.app) } };
      if (c?.kind === "agente") {
        if (["editar", "borrar"].includes(c.action)) return { status: 400, body: { error: "agent_action_not_enabled" } };
        if (typeof c.agent_id !== "string" || !AGENT_ID.test(c.agent_id) || !AGENT_APPS.includes(c.app) || c.action !== "leer") return invalid;
        const value = c.clients === null ? null : scope(c.app, c.clients);
        if (value === undefined) return invalid;
        const key = [c.kind, c.agent_id, c.app, c.action].join("\u0000");
        if (seen.has(key)) return invalid;
        seen.add(key); clean.push({ kind: c.kind, subject: c.agent_id, app: c.app, action: c.action, clients: value }); continue;
      }
      if (!c || typeof c !== "object" || !app(c.app) || !actionsFor(c.app).includes(c.action)) return invalid;
      const value = c.clients === null ? null : scope(c.app, c.clients);
      if (value === undefined) return invalid;
      if (c.kind === "rol" ? !this.editable.some(r => r.id === c.role)
        : c.kind !== "persona" || typeof c.user_id !== "string" || !UUID.test(c.user_id)) return invalid;
      const subject = c.kind === "rol" ? c.role : c.user_id.toLowerCase(), key = [c.kind, subject, c.app, c.action].join("\u0000");
      if (seen.has(key)) return invalid;
      seen.add(key);
      // For a role, null is nothing: what it has by default is taken away with a row, not by deleting it.
      clean.push({ kind: c.kind, subject, app: c.app, action: c.action, clients: value === null && c.kind === "rol" && byDefault(c.app, c.action) ? [] : value });
    }
    return this.db.tx(async tx => {
      // The same lock as settings, roles and access: who administers does not change in the middle of this write.
      await this.lock(tx);
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.tool_registry'))");
      for (const c of clean.filter(c => c.herramienta && c.permitido !== null)) {
        if (!(await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND state='active'", [c.herramienta])).length) return invalid;
      }
      const me = await authorized(tx);
      const targets = clean.filter(c => c.kind === "persona").map(c => c.subject);
      if (targets.length && (await tx.query("SELECT 1 FROM sonda_principales WHERE id = ANY($1)", [targets])).length) return invalid;
      if (!me) return { status: 403, body: { error: "forbidden" } };
      // Check the whole batch, including tools and removing an exception to restore the role's grant.
      const templatesChanged = clean.filter(c => c.kind === "rol").map(c => c.subject);
      if (!await this.roles.mayManage(tx, actor.id, { people: targets, roles: templatesChanged }))
        return { status: 403, body: { error: "own_permissions" } };
      // Ordinary withdrawals are possible even for a guest. In a handover, removing an
      // exception can grant the role's scope, so check every recipient.
      const people = body.handover !== undefined ? [...new Set(targets)] :
        clean.filter(c => c.kind === "persona" && (c.herramienta ? c.permitido !== null : c.clients !== null)).map(c => c.subject);
      if (people.length) {
        if (await this.roles.membership?.current(tx) === '1') {
          for (const id of people) if (await this.roles.membership.resolve(id, null, tx, true, '1') !== false) return invalid;
        } else {
        const team = new Set((await tx.query("SELECT user_id FROM identities WHERE user_id = ANY($1) AND NOT is_guest FOR SHARE", [people])).map(r => r.user_id));
        // Also whoever is linked to Plane in the own login and has not signed in yet (no row in identities): the
        // seeding leaves their exceptions ready. They do not count until the person signs in as team: person() gives
        // null without identities, and if they sign in as a guest they come out as a client, with no permissions. Only
        // if their OikSys id is their Plane UUID (the adopted ones): «Entrar con Plane» writes identities with the
        // Plane UUID, so it would never reach whoever has them different (created and then linked). Those, 400.
        const pending = people.filter(id => !team.has(id));
        const unseen = pending.length ? new Set((await tx.query(`SELECT u.id FROM oiksys_users u WHERE u.id = ANY($1)
          AND u.status = 'active' AND u.plane_user_id = u.id AND NOT EXISTS (SELECT 1 FROM identities i WHERE i.user_id = u.id)
          FOR SHARE OF u`, [pending])).map(r => r.id)) : new Set();
        if (pending.some(id => !unseen.has(id))) return invalid;
        }
      }
      const agents = clean.filter(c => c.kind === "agente");
      for (const id of new Set(agents.map(c => c.subject))) {
        if (!(await tx.query("SELECT 1 FROM agent_subjects WHERE agent_id=$1 AND state <> 'deleted'", [id])).length) return invalid;
      }
      const current = await this.version(tx);
      if (current !== body.version) return { status: 409, body: { error: "version_conflict", version: current } };
      const grants = await this.agentChanges(tx, agents);
      if (!await this.mayGrantAgents(tx, actor.id, grants))
        return { status: 403, body: { error: "agent_grant_out_of_scope" } };
      const { tree: templates, invalid: ofRoles } = await this.templateRows(tx), { tree: exceptions, invalid: ofPeople } = await this.exceptionRows(tx), unreadable = [...ofRoles, ...ofPeople];
      if (body.handover !== undefined && !await this.#handover(tx, body.handover, clean, templates, exceptions, unreadable))
        return { status: 409, body: { error: "version_conflict", version: current } };
      const mfa = this.roles?.mfa ? await this.mfaBefore(tx, clean) : null;
      // A disabled person has no access, but an edit still changes the list they will have on return.
      // Only the withdrawal record compares stored lists. No permission check sees a disabled person's grants.
      const assigned = async id => {
        const person = await this.#assignment(id, tx, true);
        return allowedClients(person?.permisos.clientes?.leer, await tx.query(REGISTRY)).clientes;
      };
      const before = await beforeRemoval(assigned, clean);
      await this.write(tx, actor.id, clean.filter(c => !c.herramienta && c.kind !== "agente"), templates, exceptions, unreadable);
      await rememberRemoval(tx, assigned, before, this.now());
      await this.writeAgents(tx, actor.id, grants);
      await this.writeTools(tx, actor.id, clean.filter(c => c.herramienta));
      if (mfa) await this.mfaAfter(tx, mfa);
      return { status: 200, body: { version: await this.version(tx) } };
    });
  }
  // The panel version covers grants, but not a change of role or of project. Under the same
  // lock, verify every addition against the departed person's stored, limited assignment.
  // Never use a disabled person's assignment to authorize a request.
  async #handover(tx, request, changes, templates, exceptions, invalid) {
    const { from, roles, revision } = request ?? {};
    if (typeof from !== "string" || !UUID.test(from) || !roles || !Number.isSafeInteger(revision) ||
        changes.some(c => c.kind !== "persona" || c.herramienta || !app(c.app).por_cliente || c.subject === from)) return false;
    const ids = [...new Set([from, ...changes.map(c => c.subject)])];
    const [{ revision: now }] = await tx.query("SELECT revision FROM oiksys_client_registry");
    if (Number(now) !== revision) return false;
    const accounts = await tx.query("SELECT id, plane_user_id, status FROM oiksys_users WHERE id = ANY($1) OR plane_user_id = ANY($1) FOR SHARE", [ids]);
    const out = new Set(accounts.filter(row => row.status === "disabled").flatMap(row => [row.id, row.plane_user_id]));
    if (!out.has(from) || changes.some(c => out.has(c.subject))) return false;
    const admins = await this.roles.adminRoles(tx);
    const assignments = await tx.query("SELECT user_id, role FROM role_assignments WHERE user_id = ANY($1)", [ids]);
    if (assignments.length !== ids.length || assignments.some(({ user_id, role }) =>
      roles[user_id] !== role || this.roles.owners.has(user_id) || admins.includes(role))) return false;
    const source = await this.#assignment(from, tx, true);
    if (source?.member_type !== "team" || source.role !== roles[from]) return false;

    const registry = await tx.query(REGISTRY), index = registryIndex(registry);
    const active = new Set(registry.filter(one => one.state === "active").map(one => one.id));
    const lists = new Map();
    for (const c of changes) {
      const role = roles[c.subject], own = exceptions[c.subject]?.[c.app]?.[c.action];
      if (!admits(c.app, role) || invalid.some(row => row.app === c.app && row.action === c.action &&
          (row.user_id === c.subject || (own === undefined && row.role === role)))) return false;
      const inherited = templates[role]?.[c.app]?.[c.action] ?? [];
      const before = own ?? inherited, after = c.clients ?? inherited;
      if (!Array.isArray(before) || !Array.isArray(after) || before.some(id => !after.includes(id))) return false;
      const added = after.filter(id => !before.includes(id));
      const had = source.permisos[c.app]?.[c.action];
      if (!added.length || added.some(id => !active.has(id) || !clientAllowed(had, id, index) || clientAllowed(before, id, index))) return false;
      if (c.app === "clientes") lists.set(c.subject, new Set(added));
      c.handover = { from, added };
    }
    return changes.every(c => c.handover.added.every(id => lists.get(c.subject)?.has(id)));
  }

  // Granting or removing agente · administrar (person exception or role template) changes who needs the second factor:
  // every person whose requirement changes is queued, in the same transaction, for MfaSync.drain, which tells
  // IAM with its own retries. No IAM call happens inside this write, so an unknown IAM result cannot strand anyone: until
  // IAM catches up, the Agentes gate of identity.v1 already asks this person for the factor.
  async mfaBefore(tx, clean) {
    const touched = clean.filter(c => !c.herramienta && c.kind !== "agente" && c.app === "agente" && c.action === "administrar");
    if (!touched.length) return null;
    const values = await this.roles.settings.values(tx), before = [];
    for (const { userId, role } of await this.mfaPeople(tx, touched)) before.push({ userId, role, required: await this.roles.mfa.required(tx, userId, role, values) });
    return { values, before };
  }
  // Who a change of agente · administrar can move: the people of its exceptions and everyone holding its roles.
  async mfaPeople(tx, touched) {
    const people = new Map();
    for (const c of touched.filter(c => c.kind === "persona")) people.set(c.subject, null);
    const roles = touched.filter(c => c.kind === "rol").map(c => c.subject);
    const assigned = await tx.query("SELECT user_id, role FROM role_assignments WHERE user_id = ANY($1) OR role = ANY($2)", [[...people.keys()], roles]);
    for (const row of assigned) people.set(row.user_id, row.role);
    return [...people].map(([userId, role]) => ({ userId, role }));
  }
  async mfaAfter(tx, { values, before }) {
    for (const { userId, role, required } of before) {
      const after = await this.roles.mfa.required(tx, userId, role, values);
      if (required !== after) await this.roles.mfa.queue(tx, userId);
    }
  }
  async agentGrants(tx, id = null) {
    const tree = {};
    const rows = await tx.query(`SELECT agent_id, app, action, clients FROM agent_grants${id ? " WHERE agent_id=$1" : ""}`, id ? [id] : []);
    for (const row of rows) {
      const value = stored(row.app, row.clients);
      if (value !== undefined && AGENT_APPS.includes(row.app) && row.action === "leer")
        put(tree, row.agent_id, row.app, row.action, value);
    }
    return tree;
  }
  // Read once under bff.ajustes. The authorization and the audit compare against the same grant.
  async agentChanges(tx, changes) {
    const grants = [];
    for (const c of changes) {
      const [row] = await tx.query("SELECT clients FROM agent_grants WHERE agent_id=$1 AND app=$2 AND action=$3", [c.subject, c.app, c.action]);
      const before = row ? stored(c.app, row.clients) : null;
      if (row && before === undefined) throw new Error("invalid_agent_grant");
      if (!same(before, c.clients)) grants.push({ ...c, before });
    }
    return grants;
  }
  // Only additions require access. A previous grant can also name the same client by an old Plane project.
  async mayGrantAgents(tx, actorId, grants) {
    if (!grants.length || this.roles.owners.has(actorId)) return true;
    let permissions, index;
    for (const { app, before, clients } of grants) {
      if (before === "*" || !clients?.length) continue;
      const kept = new Set(before);
      const added = clients === "*" ? "*" : clients.filter(id => !kept.has(id));
      if (!added.length) continue;
      permissions ??= (await this.person(actorId, tx))?.permisos ?? {};
      const mine = permissions[app]?.leer;
      if (added === "*") {
        if (mine !== "*") return false;
      } else {
        index ??= registryIndex(await tx.query(REGISTRY));
        if (added.some(id => !clientAllowed(before, id, index) && !clientAllowed(mine, id, index))) return false;
      }
    }
    return true;
  }
  async writeAgents(tx, actorId, changes) {
    for (const c of changes) {
      const { before } = c;
      if (c.clients === null) await tx.run("DELETE FROM agent_grants WHERE agent_id=$1 AND app=$2 AND action=$3", [c.subject, c.app, c.action]);
      else await tx.run(`INSERT INTO agent_grants VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (agent_id,app,action)
        DO UPDATE SET clients=excluded.clients, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
        [c.subject, c.app, c.action, JSON.stringify(c.clients), actorId, this.now()]);
      await tx.run(`INSERT INTO permisos_audit (actor_id,scope,target_id,app,action,previous_clients,new_clients,changed_at)
        VALUES ($1,'agente',$2,$3,$4,$5,$6,$7)`, [actorId, c.subject, c.app, c.action,
        before === null ? null : JSON.stringify(before), c.clients === null ? null : JSON.stringify(c.clients), this.now()]);
    }
  }
  async setAgent(id, name, state) {
    return this.db.tx(async tx => {
      await this.lock(tx);
      const [old] = await tx.query("SELECT state FROM agent_subjects WHERE agent_id=$1", [id]);
      if (old?.state === "deleted" && state !== "deleted") return false;
      await tx.run(`INSERT INTO agent_subjects VALUES ($1,$2,$3) ON CONFLICT (agent_id) DO UPDATE SET name=excluded.name,state=excluded.state`, [id, name, state]);
      if (state === "deleted") {
        const rows = await tx.query("SELECT app,action FROM agent_grants WHERE agent_id=$1", [id]);
        const changes = rows.map(r => ({ subject: id, app: r.app, action: r.action, clients: null }));
        await this.writeAgents(tx, "service:agente", await this.agentChanges(tx, changes));
      }
      return true;
    });
  }
  async agent(id, tx) {
    const [subject] = await tx.query("SELECT state FROM agent_subjects WHERE agent_id=$1", [id]);
    const grants = (await this.agentGrants(tx, id))[id] ?? {};
    const permissions = Object.fromEntries(Object.entries(grants).flatMap(([app, actions]) => {
      const filtered = Object.fromEntries(Object.entries(actions).filter(([, value]) => value === "*" || value.length));
      return Object.keys(filtered).length ? [[app, filtered]] : [];
    }));
    return { state: subject?.state ?? null, permisos: permissions };
  }
  async checkAgent(id, appId, action, client) {
    return this.snapshot(async tx => {
      const index = client === null ? null : registryIndex(await tx.query(REGISTRY));
      const found = await this.agent(id, tx), granted = found.permisos[appId]?.[action];
      if (found.state !== "active" || granted === undefined) return { permitido: false, fuente: "ninguna" };
      return { permitido: client === null ? granted === "*" : clientAllowed(granted, client, index), fuente: "agente" };
    });
  }
  async writeTools(tx, actorId, changes) {
    for (let c of changes) {
      const legacy = c.herramienta.startsWith("legacy:");
      const table = legacy ? (c.kind === "rol" ? "legacy_tool_role_grants" : "legacy_tool_person_grants")
        : (c.kind === "rol" ? "permisos_herramientas_rol" : "permisos_herramientas_persona");
      if (legacy) c = { ...c, herramienta: Buffer.from(c.herramienta.slice(7), "base64url").toString("utf8") };
      const column = c.kind === "rol" ? "role" : "user_id";
      const [row] = await tx.query(`SELECT permitido FROM ${table} WHERE ${column}=$1 AND herramienta=$2`, [c.subject, c.herramienta]);
      const previous = row?.permitido ?? null;
      if (previous === c.permitido) continue;
      if (c.permitido === null) await tx.run(`DELETE FROM ${table} WHERE ${column}=$1 AND herramienta=$2`, [c.subject, c.herramienta]);
      else await tx.run(`INSERT INTO ${table} VALUES ($1,$2,$3,$4,$5) ON CONFLICT (${column}, herramienta)
        DO UPDATE SET permitido=excluded.permitido, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
        [c.subject, c.herramienta, c.permitido, actorId, this.now()]);
      await tx.run(`INSERT INTO permisos_audit (actor_id, scope, role, target_id, app, action, previous_clients, new_clients, changed_at)
        VALUES ($1,$2,$3,$4,$5,'usar',$6,$7,$8)`, [actorId, c.kind, c.kind === "rol" ? c.subject : null,
        c.kind === "persona" ? c.subject : null, "herramientas:" + c.herramienta,
        previous === null ? null : JSON.stringify(previous), c.permitido === null ? null : JSON.stringify(c.permitido), this.now()]);
    }
  }

  // One snapshot for all tool grants. A personal decision (including false) takes precedence over the role.
  async allowedTools(personId, handle = this.db, tool = null) {
    if (!UUID.test(personId ?? "")) return new Set();
    if (handle === this.db) return this.snapshot(tx => this.allowedTools(personId, tx, tool));
    const person = await this.person(personId, handle);
    if (person?.member_type !== "team") return new Set();
    const role = this.editable.some(r => r.id === person.role) ? person.role : null;
    const rows = await handle.query(`SELECT DISTINCT ON (herramienta) herramienta, permitido FROM (
      SELECT herramienta, permitido, true AS personal FROM permisos_herramientas_persona WHERE user_id=$1
      UNION ALL
      SELECT herramienta, permitido, false AS personal FROM permisos_herramientas_rol WHERE role=$2
    ) grants WHERE $3::uuid IS NULL OR herramienta=$3 ORDER BY herramienta, personal DESC`, [personId.toLowerCase(), role, tool]);
    const allowed = new Set();
    for (const row of rows) {
      if (typeof row.permitido !== "boolean") throw new Error("permiso_herramienta_invalido");
      if (row.permitido) allowed.add(row.herramienta);
    }
    return allowed;
  }
  async mayUseTool(personId, name, handle = this.db) {
    if (typeof name !== "string" || !UUID.test(name)) return false;
    return (await this.allowedTools(personId, handle, name.toLowerCase())).has(name.toLowerCase());
  }

  // Lock of every write in permisos_*: the version is the number of rows of permisos_audit, and whoever compares it
  // (update) and whoever raises it have to go one after the other.
  async lock(tx) { await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))"); }
  // For whoever only reads permissions and acts on them in that transaction: a change waits for them and they wait for a change, and not for one another.
  // Never `lock` after it: two that did it would wait for each other.
  async share(tx) { await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('bff.ajustes'))"); }
  // Writes and audits the changes already validated; each audit row raises the version. Only with the lock taken.
  async write(tx, actorId, clean, templates, exceptions, unreadable) {
      const broken = new Set(unreadable.map(i => [i.user_id ?? i.role, i.app, i.action].join("\u0000")));
      for (const c of clean) {
        const table = c.kind === "rol" ? "permisos_rol" : "permisos_persona", column = c.kind === "rol" ? "role" : "user_id";
        const before = (c.kind === "rol" ? templates : exceptions)[c.subject]?.[c.app]?.[c.action] ?? null;
        // An unreadable one is always rewritten or deleted, even if what is asked matches what is denied today.
        if (same(before, c.clients) && !broken.has([c.subject, c.app, c.action].join("\u0000"))) continue;
        if (c.clients === null) await tx.run(`DELETE FROM ${table} WHERE ${column}=$1 AND app=$2 AND action=$3`, [c.subject, c.app, c.action]);
        else await tx.run(`INSERT INTO ${table} VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (${column}, app, action)
          DO UPDATE SET clients=excluded.clients, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
          [c.subject, c.app, c.action, JSON.stringify(c.clients), actorId, this.now()]);
        await tx.run(`INSERT INTO permisos_audit (actor_id, scope, role, target_id, app, action, previous_clients, new_clients, changed_at, handover_from, added_clients)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`, [actorId, c.kind, c.kind === "rol" ? c.subject : null, c.kind === "persona" ? c.subject : null,
          c.app, c.action, before === null ? null : JSON.stringify(before), c.clients === null ? null : JSON.stringify(c.clients), this.now(),
          c.handover?.from ?? null, c.handover?.added ?? null]);
      }
      await this.changed?.(tx);
  }
  // What was seeded in advance for somebody who first signs in as a guest: it is withdrawn in the same way as a
  // PUT (write, with its audit and its version). roles.seen calls it with the lock.
  async withdrawSeeded(tx, userId) {
    const { tree, invalid } = await this.exceptionRows(tx, userId);
    const clean = Object.entries(tree[userId] ?? {}).flatMap(([app, actions]) =>
      Object.keys(actions).map(action => ({ kind: "persona", subject: userId, app, action, clients: null })));
    await this.write(tx, "bff:alta-invitada", clean, {}, tree, invalid);
    const tools = await tx.query("SELECT herramienta FROM permisos_herramientas_persona WHERE user_id=$1", [userId]);
    const legacy = await tx.query("SELECT herramienta FROM legacy_tool_person_grants WHERE user_id=$1", [userId]);
    await this.writeTools(tx, "bff:alta-invitada", [...tools.map(row => row.herramienta), ...legacy.map(row => `legacy:${Buffer.from(row.herramienta).toString("base64url")}`)]
      .map(tool => ({ kind: "persona", subject: userId, herramienta: tool, permitido: null })));
  }

  // Effective permissions of a person, with the source of each one. null: unknown, removed or a guest.
  async person(userId, handle = this.db) { return this.#assignment(userId, handle, false); }
  async #assignment(userId, handle, includeDisabled) {
    if (typeof userId !== "string" || !UUID.test(userId)) return null;
    const id = userId.toLowerCase();
    const [synthetic] = await handle.query("SELECT cliente, concedido, expires FROM sonda_principales WHERE id=$1", [id]);
    if (synthetic) {
      if (synthetic.expires <= this.now()) return null;
      const rows = await handle.query("SELECT app, action, clients FROM permisos_persona WHERE user_id=$1", [id]);
      const permissions = {}, sources = {};
      for (const row of rows) {
        if (synthetic.concedido && ["anuncios", "tableros"].includes(row.app) && row.action === "leer"
          && row.clients === JSON.stringify([synthetic.cliente])) {
          permissions[row.app] = { leer: [synthetic.cliente] }; sources[row.app] = { leer: "persona" };
        }
      }
      return { member_type: "team", role: null, permisos: permissions, sources };
    }
    const mode = await this.roles.membership?.current(handle);
    const [row] = mode === '1' ? [] : await handle.query("SELECT is_guest FROM identities WHERE user_id=$1", [id]);
    const guest = mode === '1' ? await this.roles.membership.resolve(id, null, handle, false, mode) : row ? Boolean(row.is_guest) : null;
    if (guest === null) return null;
    if (guest) return { member_type: "client", role: "client", permisos: {}, sources: {} };
    // A removal in the own login closes their permissions too, even if a module still has an assertion of theirs.
    if (!includeDisabled && (await handle.query("SELECT 1 FROM oiksys_users WHERE (id=$1 OR plane_user_id=$1) AND status='disabled'", [id])).length) return null;
    const { role } = await this.roles.effective({ id, is_guest: false }, handle);
    const template = role ? (await this.templates(handle, role))[role] ?? {} : TEAM_DEFAULT, own = (await this.exceptions(handle, id))[id] ?? {};
    const permissions = {}, sources = {};
    for (const { id: appId } of APPS) for (const action of actionsFor(appId)) {
      if (!admits(appId, role)) continue;
      const fromPerson = own[appId]?.[action], value = fromPerson !== undefined ? fromPerson : template[appId]?.[action];
      if (value === undefined) continue;
      ((sources[appId] ??= {})[action] = fromPerson !== undefined ? "persona" : "rol");
      // [] is «taken away»: it decides, but nothing is granted.
      if (value === "*" || value.length) ((permissions[appId] ??= {})[action] = value);
    }
    await this.withinList(permissions, handle);
    return { member_type: "team", role: role ?? null, permisos: permissions, sources };
  }
  // The list «Clientes» is the limit of every application by client: each may give less than the list, never more. So one
  // change takes a client away everywhere, also from the applications that are given later. The project of a client counts
  // as that client. One that belongs to nobody is in no list: it goes on where it was given by itself, and not with "*".
  async withinList(permissions, handle) {
    const list = permissions.clientes?.leer ?? [];
    if (list === "*") return;
    const listed = new Set(list);
    let owners = null;
    for (const { id } of LIMITED) for (const [action, value] of Object.entries(permissions[id] ?? {})) {
      if (value !== "*" && !owners && value.some(client => !CLIENT_ID.test(client))) owners = await projectOwners(handle);
      const kept = value === "*" ? list : value.filter(client => { const known = CLIENT_ID.test(client) ? client : owners.get(client); return !known || listed.has(known); });
      if (kept.length) { permissions[id][action] = kept; continue; }
      delete permissions[id][action];
      if (!Object.keys(permissions[id]).length) delete permissions[id];
    }
  }
  // Once in the life of a company, when the portal starts with this rule for the first time (migration 40), before it answers
  // anybody. It writes in each list the clients that the role, or the person, already reached in some application, so that
  // everybody goes on reaching the same. In one transaction, with its audit, under the lock of every change of permissions.
  async prepareList() {
    const waiting = async handle => {
      const [mark] = await handle.query("SELECT done_at FROM oiksys_clients_list");
      if (!mark) throw new Error("clients_list_missing");
      return mark.done_at === null;
    };
    return this.db.tx(async tx => {
      if (!await waiting(tx)) return false;
      await this.lock(tx);
      if (!await waiting(tx)) return false;
      const owners = await projectOwners(tx), templates = await this.templates(tx), { tree: exceptions, invalid } = await this.exceptionRows(tx);
      // Until today a list of more than MAX_CLIENTS was not read, and denied. It does not open names now.
      const read = value => value === "*" ? value : Array.isArray(value) && value.length <= MAX_CLIENTS ? [...value].sort() : [];
      const reached = (role, given) => {
        const out = new Set();
        // `context` always asked for the list too: what is outside it was not reached, and it stays so below.
        for (const { id } of [{ id: "clientes" }, ...LIMITED]) if (id !== "context" && admits(id, role)) for (const action of actionsFor(id)) {
          const value = id === "clientes" ? read(given(id, action)) : given(id, action) ?? [];
          if (value === "*") return "*";
          for (const client of value) { const known = CLIENT_ID.test(client) ? client : owners.get(client); if (known) out.add(known); }
        }
        return [...out].sort();
      };
      // What a scope of `context` gives with that list. The list that is written now can be wider than the one of until today,
      // and then the scope is cut to the earlier one: nobody reads, writes or confirms about a client that they did not.
      const within = (value, list) => value === "*" ? list : list === "*" ? value
        : value.filter(client => list.includes(CLIENT_ID.test(client) ? client : owners.get(client))).sort();
      const clean = [], lists = {}, known = {}, add = (kind, subject, clients, app = "clientes", action = "leer") => clean.push({ kind, subject, app, action, clients });
      for (const { id: role } of this.editable) {
        const now = templates[role].clientes?.leer ?? [];
        lists[role] = reached(role, (app, action) => templates[role][app]?.[action]);
        if (!same(lists[role], now)) add("rol", role, lists[role]);
        known[role] = { ...templates[role].context };
        for (const [action, value] of Object.entries(known[role])) {
          const had = within(value, read(now));
          if (!same(had, within(value, lists[role]))) add("rol", role, known[role][action] = had, "context", action);
        }
      }
      // Whoever has something of their own is counted by itself, whatever their account is today: with only the list of the
      // role, the names of what was taken from them would open.
      for (const [id, own] of Object.entries(exceptions)) {
        if (!Object.keys(own).some(app => app === "clientes" || LIMITED.some(one => one.id === app))) continue;
        const { role } = await this.roles.effective({ id, is_guest: false }, tx), template = role ? templates[role] ?? {} : TEAM_DEFAULT;
        const list = reached(role, (app, action) => own[app]?.[action] ?? template[app]?.[action]);
        if (!same(list, own.clientes?.leer ?? lists[role] ?? [])) add("persona", id, list);
        const earlier = read(own.clientes?.leer ?? template.clientes?.leer);
        for (const [action, value] of Object.entries({ ...template.context, ...own.context })) {
          const had = within(value, earlier);
          if (!same(had, within(own.context?.[action] ?? known[role]?.[action] ?? value, list))) add("persona", id, had, "context", action);
        }
      }
      await this.write(tx, LIST_WRITER, clean, templates, exceptions, invalid);
      await tx.run("UPDATE oiksys_clients_list SET done_at=$1", [this.now()]);
      return true;
    });
  }
  async snapshot(callback) {
    return this.db.tx(async tx => { await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"); return callback(tx); });
  }
  // A permission that cannot be read is a no (person), Administración says which one it is, and its person goes on with the rest. It stops here only
  // when the answer would say that there is nothing and nobody knows: the list «Clientes», the limit of all the others, and what the caller lists (`needs`).
  async checkCatalogue(userId, tx, needs = []) {
    const person = await this.person(userId, tx), id = userId.toLowerCase();
    if (person?.member_type !== "team") throw new Error("permisos_no_disponibles");
    const { tree, invalid } = await this.exceptionRows(tx, id), ofRole = person.role ? (await this.templateRows(tx, person.role)).invalid : [];
    if (["clientes", ...needs].some(one => (tree[id]?.[one]?.leer === undefined ? ofRole : invalid).some(row => row.app === one && row.action === "leer")))
      throw new Error("permisos_no_disponibles");
    const revision = await tx.query("SELECT revision FROM oiksys_client_registry");
    if (revision.length !== 1) throw new Error("registro_no_disponible");
    await tx.query(REGISTRY);
    await tx.query("SELECT count(*)::int AS n FROM permisos_cambios");
    return person;
  }
  // A global check requires "*". For legacy applications a Plane project and a client ID both resolve to the
  // canonical key of the registry of clients (oiksys.client-registry.v1, «Bridge of permissions») with `plane_history`,
  // read in the same snapshot as the permissions. A `cl_` that does not exist denies, also with "*"; a UUID that is of
  // no client only matches itself, as before. With a client, the registry is always read, and before anything else: if
  // it cannot be, it fails (503) even if the answer was going to be «no».
  async check(userId, appId, action, client = null, tx = null) {
    const read = async tx => {
      const registry = client === null ? null : await tx.query(REGISTRY);
      const found = await this.person(userId, tx), granted = found?.permisos[appId]?.[action];
      let allowed = false;
      if (found?.member_type === "team" && granted !== undefined) {
        if (client === null) allowed = granted === "*";
        else if (appId === "clientes") allowed = allowedClients(granted, registry).clientes.includes(client);
        else allowed = clientAllowed(granted, client, registryIndex(registry));
      }
      return { permitido: allowed, fuente: found?.sources[appId]?.[action] ?? "ninguna" };
    };
    return tx ? read(tx) : this.snapshot(read);
  }
  /** Of these people, the active ones of the team: `[{ id, role, may(app, action) }]` about one client, by the rule of `check`
   * and in the transaction of whoever calls. The registry is read once for all of them. */
  async among(people, client, tx) {
    const registry = await tx.query(REGISTRY), index = registryIndex(registry), listed = registry.some(row => row.id === client && row.state === "active");
    // All of them at once: they go one after the other in the same connection, without waiting for each answer to send the next.
    const found = await Promise.all([...new Set(people)].map(async id => [id, await this.person(id, tx)]));
    return found.filter(([, person]) => person?.member_type === "team").map(([id, person]) => ({ id, role: person.role, may: (appId, action) => {
      const granted = person.permisos[appId]?.[action];
      return granted !== undefined && (appId !== "clientes" || listed) && clientAllowed(granted, client, index);
    } }));
  }
  /** The same about every active client: `may(app, action, client)`. Each one's permissions are read once. `every`: they see all the clients, and not each one by its name. */
  async amongAll(people, tx) {
    const registry = await tx.query(REGISTRY), found = await Promise.all([...new Set(people)].map(async id => [id, await this.person(id, tx)]));
    return found.filter(([, person]) => person?.member_type === "team").map(([id, person]) => {
      const open = new Map(), clients = (appId, action) => new Set(allowedClients(person.permisos[appId]?.[action], registry).clientes);
      return { id, role: person.role, every: person.permisos.clientes?.leer === "*", may: (appId, action, client) => {
        const key = `${appId}.${action}`;
        if (!open.has(key)) open.set(key, clients(appId, action));
        return open.get(key).has(client);
      } };
    });
  }
  // «Which clients may X see (or edit…) in the app P?»: the `cl_` of the active clients that their
  // scope opens, reduced with the bridge and the registry read in the same snapshot as the permissions, before anything
  // else (if it cannot be, 503). It carries the versions it was reduced with: the `revision` of the registry and that
  // of the effective scope, the rows of `permisos_cambios` (migration 15), which go up with templates, exceptions, the
  // assignment of a role and the state of the person (with the panel's `version`, a change of role or a removal
  // did not move it).
  // `projects`: also the current project of each of them that has one.
  async clients(userId, appId, action, tx = null, projects = false) {
    const read = async tx => {
      const [{ revision }] = await tx.query("SELECT revision FROM oiksys_client_registry"), registry = await tx.query(REGISTRY);
      const found = await this.person(userId, tx), granted = found?.member_type === "team" ? found.permisos[appId]?.[action] : undefined;
      const allowed = allowedClients(granted, registry), open = new Set(allowed.clientes);
      // The company's own context needs no Plane project. Identify only a unique office in this person's scope.
      const offices = projects && appId === "plane-tasks" && action === "leer" ? registry.filter(c => open.has(c.id) && c.name === OFFICE) : [];
      return { ...allowed, registro_version: Number(revision),
        permisos_version: (await tx.query("SELECT count(*)::int AS n FROM permisos_cambios"))[0].n,
        ...(offices.length === 1 ? { office: offices[0].id } : {}),
        ...(projects ? { proyectos: Object.fromEntries((await tx.query(PROJECTS)).filter(row => open.has(row.client_id)).map(row => [row.client_id, row.project])) } : {}) };
    };
    return tx ? read(tx) : this.snapshot(read);
  }
  /**
   * Of the active clients that a person reads in an application, the ones where somebody else of the team reads and has that action
   * too. It says neither who nor how many. It stops at the first one of each client: whoever has the whole team in front looks at few.
   */
  async others(userId, appId, action) {
    return this.snapshot(async tx => {
      const registry = await tx.query(REGISTRY), found = [];
      const of = async id => { const person = await this.person(id, tx); return ["leer", action].map(one => new Set(allowedClients(person?.member_type === "team" ? person.permisos[appId]?.[one] : undefined, registry).clientes)); };
      const [left] = await of(userId), rows = await tx.query("SELECT user_id FROM identities UNION SELECT user_id FROM role_assignments");
      for (const id of new Set([...this.roles.owners, ...rows.map(row => row.user_id)].map(one => one.toLowerCase()))) {
        if (!left.size) break;
        if (id === userId.toLowerCase()) continue;
        const [reads, may] = await of(id);
        for (const client of [...left]) if (reads.has(client) && may.has(client)) { found.push(client); left.delete(client); }
      }
      return found.sort();
    });
  }
  /**
   * What this person may do now, and of which active clients, as one short text: with the same permissions it is the same text. Whoever
   * keeps something of theirs that was read with another one lets it go (docs/contracts/oiksys-busqueda-v1.md). It comes only from what
   * they have, so nothing in it says that somebody else, or a client that they do not see, has changed.
   */
  async mark(userId) {
    return this.snapshot(async tx => {
      const registry = await tx.query(REGISTRY), person = await this.person(userId, tx);
      if (person?.member_type !== "team") throw new Error("permisos_no_disponibles");
      const may = Object.entries(person.permisos).flatMap(([appId, actions]) => Object.entries(actions).map(([action, granted]) => {
        // Of what is not by client, only that they have it: every active client would say that one they do not see has come or gone.
        if (!app(appId)?.por_cliente) return [appId + ":" + action, granted];
        const { todos, clientes } = allowedClients(granted, registry);
        return [appId + ":" + action, todos, clientes];
      })).sort(([a], [b]) => (a < b ? -1 : 1));
      return createHash("sha256").update(JSON.stringify([userId.toLowerCase(), person.role, may])).digest("base64url");
    });
  }
  /** The clients that a person reaches with each of these pairs, `[app, action]`, reading them once, in the transaction of whoever calls. */
  async reaches(userId, pairs, tx) {
    const registry = await tx.query(REGISTRY), found = await this.person(userId, tx);
    return pairs.map(([appId, action]) => new Set(allowedClients(found?.member_type === "team" ? found.permisos[appId]?.[action] : undefined, registry).clientes));
  }
  // One snapshot for the menu, using the same scope reduction as clients(). An unreadable exception denies access.
  // An installed application whose permissions are not by client is read with a plain `leer`.
  async readableModules(userId) {
    return this.snapshot(async tx => {
      const person = await this.person(userId, tx);
      if (person?.member_type !== "team") return new Set();
      const registry = await tx.query(REGISTRY);
      const plain = [...INSTALLED.values()].filter(app => !app.perClient && person.permisos[app.id]?.leer === "*").map(app => app.id);
      return new Set([...plain, ...CLIENT_MODULES.filter(id => {
        const { todos, clientes } = allowedClients(person.permisos[id]?.leer, registry);
        return todos || clientes.length > 0;
      })]);
    });
  }

  async identityClients(userId, appId, legacyClients, compare, guest = false) {
    return this.snapshot(async tx => {
      const result = await this.clients(userId, appId, "leer", tx);
      if (guest) result.clientes = [];
      if (!compare) return { clientes: result.clientes };
      const index = registryIndex(await tx.query(REGISTRY));
      const panel = new Set(result.clientes), mapped = new Set();
      let unresolved = 0;
      for (const client of legacyClients) {
        const id = index.byProject.get(client.id.toLowerCase());
        if (id) mapped.add(id); else unresolved++;
      }
      return { clientes: result.clientes, counts: {
        panel: panel.size, plane: legacyClients.length,
        missing_from_plane: [...panel].filter(id => !mapped.has(id)).length,
        missing_from_panel: [...mapped].filter(id => !panel.has(id)).length + unresolved,
        unresolved,
      } };
    });
  }
}

// Service credentials: {name: {token_sha256, apps: ["*"] | [app…], scopes?: ["identidad:resolve"], directorio?: "read",
// jev?: "productor"}}. Only the hash is stored. `directorio: "read"` is the scope of oiksys.directorio.v1: it is
// given service by service and `apps: ["*"]` does not imply it. `jev: "productor"` is that of oiksys.jev-lectura.v1:
// reading Jev's settings and leaving its state; with it, `apps` may be empty. Its own parser reads other keys
// (client_registry, that of oiksys.client-registry.v1).
export function parseServices(text, report = console.error) {
  const raw = JSON.parse(text), out = new Map();
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.keys(raw).length) throw new Error("invalid_permisos_services");
  const hashes = new Set();
  for (const [name, value] of Object.entries(raw)) {
    const apps = value?.apps, scopes = value?.scopes ?? [], directory = value?.directorio, jev = value?.jev, agentSubjects = value?.agent_subjects;
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || !/^[0-9a-f]{64}$/.test(value?.token_sha256 ?? "") || hashes.has(value.token_sha256)
      || !Array.isArray(scopes) || new Set(scopes).size !== scopes.length || scopes.some(s => !["identidad:resolve", "identidad:person", "mcp-connect-consent", "context:read", "context:propose", "requests:agent", "apps:read", "apps:propose"].includes(s))
      || ["mcp-connect-consent", "context:read", "context:propose", "requests:agent", "apps:read", "apps:propose"].some(s => scopes.includes(s)) && name !== "mcp"
      || ![undefined, "write"].includes(agentSubjects) || agentSubjects === "write" && name !== "agente"
      || ![undefined, "read"].includes(directory) || ![undefined, "productor"].includes(jev)
      || !Array.isArray(apps) || (!apps.length && !scopes.length && jev === undefined && agentSubjects === undefined) || new Set(apps).size !== apps.length
      || !(apps.length === 1 && apps[0] === "*") && apps.some(a => !app(a) && !availableName(a))) throw new Error("invalid_permisos_services");
    hashes.add(value.token_sha256);
    const allowed = apps[0] === "*" ? APPS.filter(a => a.id !== "agente").map(a => a.id) : apps.filter(app);
    for (const id of apps) if (id !== "*" && !app(id))
      report("Ignoring OIKSYS_PERMISOS_SERVICES_FILE." + name + ".apps entry " + id + " because the application is not enabled in roles.json");
    // A withdrawn application cannot retain its other scopes via a stale credential.
    if (apps.length && (!allowed.length || (apps.includes(name) && !app(name)))) {
      report("Dropping service credential " + name + " because its application is disabled or its scope is empty");
      continue;
    }
    out.set(name, { name, hash: Buffer.from(value.token_sha256, "hex"), apps: allowed, scopes,
      directorio: directory === "read", jev: jev === "productor", agentSubjects: agentSubjects === "write" });
  }
  return out;
}
export const tokenHash = token => createHash("sha256").update(token).digest("hex");
export function authenticatedService(services, authorization) {
  const bearer = /^Bearer ([\x21-\x7e]{16,512})$/.exec(authorization ?? "")?.[1];
  const given = bearer && Buffer.from(tokenHash(bearer), "hex");
  return given && [...services.values()].find(s => timingSafeEqual(s.hash, given)) || null;
}

const PREFIX = "/internal/permisos/v1/", PERSON = /^\/internal\/permisos\/v1\/personas\/([0-9A-Fa-f-]{36})$/;
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
function send(req, res, body) {
  const text = JSON.stringify(body), etag = `"${createHash("sha256").update(text).digest("base64url")}"`;
  const headers = { "cache-control": "private, no-cache", etag };
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, headers).end();
  res.writeHead(200, { ...headers, "content-type": "application/json; charset=utf-8" }).end(text);
}

// services: the Map of parseServices, or null (API off: 404). isProxy(req): the connection comes from the peer «proxy».
// issuer(): the issuer of the own login configured, or null (without the own login, nobody has an address).
export function createPermissionsService({ store, services, isProxy, issuer = () => null }) {
  return async function handlePermissions(req, res) {
    const url = req.url ?? "", path = url.split("?")[0];
    if (path !== PREFIX.slice(0, -1) && !path.startsWith(PREFIX)) return false;
    try {
      if (!services || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      if (req.method !== "GET" && !(req.method === "PUT" && /^\/internal\/permisos\/v1\/agentes\/ag_[a-z2-7]{20}$/.test(path))) fail(405, "method_not_allowed");
      const service = authenticatedService(services, req.headers.authorization);
      if (!service) fail(401, "invalid_service");
      const agentId = /^\/internal\/permisos\/v1\/agentes\/(ag_[a-z2-7]{20})$/.exec(path)?.[1];
      if (agentId && req.method === "PUT") {
        if (!service.agentSubjects) fail(403, "forbidden");
        if (url !== path || !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) fail(400, "invalid_request");
        let bytes = 0; const chunks = [];
        for await (const chunk of req) { bytes += chunk.length; if (bytes > 4096) fail(400, "invalid_request"); chunks.push(chunk); }
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { fail(400, "invalid_request"); }
        if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).sort().join(",") !== "name,state"
          || typeof body.name !== "string" || !body.name.trim() || Buffer.byteLength(body.name, "utf8") > 256 || !["active", "paused", "deleted"].includes(body.state)) fail(400, "invalid_request");
        if (!await store.setAgent(agentId, body.name, body.state)) fail(400, "invalid_request");
        res.writeHead(204, { "cache-control": "no-store" }).end(); return true;
      }
      if (req.method !== "GET") fail(405, "method_not_allowed");
      if (agentId) {
        if (url !== path) fail(400, "invalid_request");
        if (!service.apps.length) fail(403, "app_forbidden");
        const found = await store.snapshot(tx => store.agent(agentId, tx));
        return send(req, res, { schema_version: PERMISSIONS_SCHEMA, agent_id: agentId, state: found.state,
          permisos: Object.fromEntries(Object.entries(found.permisos).filter(([a]) => service.apps.includes(a))) }), true;
      }
      const person = PERSON.exec(path)?.[1];
      if (person) {
        if ((await store.db.query("SELECT 1 FROM sonda_principales WHERE id=$1", [person.toLowerCase()])).length) fail(404, "not_found");
        if (url !== path) fail(400, "invalid_request");
        if (!service.apps.length) fail(403, "app_forbidden");
        // The keys of an application with a way out end with the access of their person, and it tells apart two people by their name here (oiksys.way-out.v1, sections 3 and 6).
        const keeps = keyOwner(service.name) === "persona", mail = keepsMail(service.name);
        // Of a mailbox, also the address that this person proved (oiksys.directorio.v1). One that two people have proved is not known to be of either.
        // And whether they administer now: a mailbox of the company takes a while to connect, longer than the pass of whoever does it lasts.
        const [found, one, mine, rank] = await store.snapshot(async tx => [await store.person(person, tx), keeps ? (await tx.query(`SELECT u.agents_generation, COALESCE(NULLIF(i.name, ''), p.name) AS name
          FROM oiksys_users u LEFT JOIN identities i ON i.user_id=u.id LEFT JOIN identities p ON p.user_id=u.plane_user_id WHERE u.id=$1`, [person]))[0] : null,
        mail ? await tx.query(`SELECT i.email FROM oiksys_identities i WHERE i.user_id = $1 AND i.issuer = $2 AND i.email_verified_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM oiksys_identities o
          JOIN oiksys_users u ON u.id = o.user_id WHERE o.issuer = i.issuer AND o.email = i.email AND o.user_id <> i.user_id AND u.status = 'active')`, [person, issuer()]) : [],
        mail ? await store.roles.effective({ id: person.toLowerCase(), is_guest: false }, tx) : null]);
        const permissions = Object.fromEntries(Object.entries(found?.member_type === "team" ? found.permisos : {}).filter(([a]) => service.apps.includes(a)));
        return send(req, res, { schema_version: PERMISSIONS_SCHEMA, user_id: person.toLowerCase(), member_type: found?.member_type ?? null,
          role: found?.member_type === "team" ? found.role : null, permisos: permissions, ...(keeps ? { agents_generation: one?.agents_generation ?? null, name: found?.member_type === "team" ? one?.name ?? null : null } : {}),
          ...(mail ? { email: found?.member_type === "team" && mine.length === 1 ? mine[0].email : null, manage_people: found?.member_type === "team" && rank.can_manage_roles === true } : {}) }), true;
      }
      const list = path === PREFIX + "clientes";
      if (!list && path !== PREFIX + "comprobar") fail(404, "not_found");
      const params = new URLSearchParams(url.slice(path.length + 1)), keys = [...params.keys()];
      if (keys.some(k => !["persona", "app", "accion", ...list ? ["con"] : ["cliente", "agente"]].includes(k)) || new Set(keys).size !== keys.length) fail(400, "invalid_request");
      const personId = params.get("persona"), agent = params.get("agente"), appId = params.get("app"), action = params.get("accion"), client = params.get("cliente");
      // Only a company reader needs to check a tie without a person. Never include a name, a project or a permission.
      if (list && params.get("con") === "activos") {
        if (!appId || keys.length !== 2) fail(400, "invalid_request");
        if (service.name !== appId || !service.apps.includes(appId) || keyOwner(appId) !== "empresa") fail(403, "app_forbidden");
        const rows = await store.db.query("SELECT id FROM oiksys_clients WHERE state='active' ORDER BY id");
        return send(req, res, { schema_version: PERMISSIONS_SCHEMA, app: appId, clientes: rows.map(row => row.id) }), true;
      }
      if ((agent === null ? !UUID.test(personId ?? "") : personId !== null || !AGENT_ID.test(agent)) || !app(appId) || !actionsFor(appId).includes(action) || (client !== null && (!validClient(appId, client) || !app(appId).por_cliente)))
        fail(400, "invalid_request");
      // «clientes» only makes sense in an app by client: in the MCP, the question is «comprobar» with no client.
      if (list && !app(appId).por_cliente) fail(400, "invalid_request");
      const more = params.get("con");
      if (more !== null && !(["proyectos", "otros"].includes(more) && agent === null)) fail(400, "invalid_request");
      if (!service.apps.includes(appId)) fail(403, "app_forbidden");
      // The projects are of the outside program: only for the application that goes out to it, asking for itself (oiksys.way-out.v1, section 9).
      if (more === "proyectos" && !(service.name === appId && keyOwner(appId) === "persona")) fail(403, "app_forbidden");
      // Whether somebody else can do it is of the whole team: only for an installed application, asking for itself.
      if (more === "otros" && !(service.name === appId && INSTALLED.has(appId))) fail(403, "app_forbidden");
      if (agent !== null) return send(req, res, { schema_version: PERMISSIONS_SCHEMA, ...await store.checkAgent(agent, appId, action, client) }), true;
      if ((await store.db.query("SELECT 1 FROM sonda_principales WHERE id=$1", [personId.toLowerCase()])).length
        && (service.name !== appId || !["anuncios", "tableros"].includes(appId))) fail(404, "not_found");
      if (list) return send(req, res, { schema_version: PERMISSIONS_SCHEMA, user_id: personId.toLowerCase(), app: appId, accion: action,
        ...await store.clients(personId, appId, action, null, more === "proyectos"), ...(more === "otros" ? { otros: await store.others(personId, appId, action) } : {}) }), true;
      return send(req, res, { schema_version: PERMISSIONS_SCHEMA, ...await store.check(personId, appId, action, client) }), true;
    } catch (error) {
      const status = [400, 401, 403, 404, 405, 503].includes(error.status) ? error.status : 503;
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      return true;
    }
  };
}
