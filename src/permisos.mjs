// Permisos de cada persona por aplicación, cliente y acción (oiksys.permisos.v1, oiksys-app#255). El rol es la
// plantilla y cada persona puede tener excepciones; lo no dado se deniega. Lo consultan el MCP y los módulos por el
// listener interno del proxy, con su credencial de servicio; cada API de destino vuelve a comprobarlo.
import { createHash, timingSafeEqual } from "node:crypto";
import { UUID } from "./roles.mjs";
import { CLIENT_ID, allowedClients, clientAllowed, registryIndex } from "./clientes.mjs";

export const PERMISOS_SCHEMA = "oiksys.permisos.v1";
// Catálogo fijo: añadir una app es aditivo dentro de v1. El MCP no tiene áreas propias: lo que un agente puede en P
// es lo que su persona puede en P y en «mcp».
export const APPS = [
  { id: "plane", label: "Plane", por_cliente: true },
  { id: "anuncios", label: "Anuncios", por_cliente: true },
  { id: "crm", label: "CRM", por_cliente: true },
  { id: "tableros", label: "Tableros", por_cliente: true },
  { id: "mcp", label: "Agentes (MCP)", por_cliente: false },
  // oiksys.reception.v1 §6: not per client; an item has no client until a person decides.
  { id: "reception", label: "Recepción", por_cliente: false },
  { id: "agente", label: "Agentes", por_cliente: false },
];
export const ACTIONS = ["leer", "editar", "borrar"];
export const APP_ACTIONS = { agente: ["usar", "contexto", "crear", "administrar"] };
const actionsFor = id => APP_ACTIONS[id] ?? ACTIONS;
export const MAX_CLIENTS = 500;
const AGENT_ID = /^ag_[a-z2-7]{20}$/;
const AGENT_APPS = ["plane", "anuncios", "crm", "tableros"];
const app = id => APPS.find(a => a.id === id);
async function publicadas(registro) {
  if (!registro || typeof registro.publicadas !== "function") throw new Error("herramientas_no_disponibles");
  const list = await registro.publicadas();
  if (!Array.isArray(list) || list.some(item => !UUID.test(item?.id ?? ""))) throw new Error("herramientas_no_disponibles");
  return list.filter(item => item.publicacion.nivel !== "personal");
}


// "*", [] or a sorted, duplicate-free list of registry IDs and legacy Plane project UUIDs.
// Devuelve el alcance normalizado o undefined si no vale.
export function scope(appId, clients) {
  const target = app(appId);
  if (!target) return undefined;
  if (clients === "*") return "*";
  // [] es «quitado» en cualquier app, también en las que no van por cliente (MCP): una excepción que quita se guarda
  // y deniega; null, en cambio, vuelve a la plantilla (NO APTO de cx4 en 6d087b7).
  if (Array.isArray(clients) && clients.length === 0) return [];
  if (!target.por_cliente || !Array.isArray(clients) || clients.length > MAX_CLIENTS
    || clients.some(c => typeof c !== "string" || !(UUID.test(c) || CLIENT_ID.test(c)))) return undefined;
  const out = [...new Set(clients.map(c => c.toLowerCase()))].sort();
  return out.length === clients.length ? out : undefined;
}
function stored(appId, text) { try { return scope(appId, JSON.parse(text)); } catch { return undefined; } }
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function put(tree, key, appId, action, value) { ((tree[key] ??= {})[appId] ??= {})[action] = value; }

// El registro de clientes, como lo necesita el puente: cada ID, su estado y todos los proyectos de Plane que ha tenido.
const REGISTRY = `SELECT c.id, c.state, ARRAY(SELECT o.project_id::text FROM oiksys_plane_owners o WHERE o.client_id = c.id) AS plane_history
  FROM oiksys_clients c`;

export class PermisosStore {
  // roles: el RoleStore, que da el rol vigente de cada persona con la misma foto de la transacción.
  constructor(db, matrix, roles, now = Date.now) {
    this.db = db; this.roles = roles; this.now = now;
    // roles.seen retira por aquí lo sembrado a quien entra por primera vez como invitada (#328).
    if (roles && !roles.permisos) roles.permisos = this;
    this.editable = matrix.roles.filter(r => r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  }
  // Filas que ya no valen (rol, app o acción que salieron del catálogo, alcance mal formado) no cuentan: deniegan.
  async templates(handle = this.db, role = null) {
    const out = {}, rows = await handle.query(`SELECT role, app, action, clients FROM permisos_rol${role ? " WHERE role=$1" : ""}`, role ? [role] : []);
    for (const row of rows) {
      const value = stored(row.app, row.clients);
      if (value !== undefined && actionsFor(row.app).includes(row.action) && this.editable.some(r => r.id === row.role)) put(out, row.role, row.app, row.action, value);
    }
    return out;
  }
  // Una excepción que existe pero no se entiende (alcance ilegible tras una migración, una fila puesta a mano) no es
  // una excepción ausente: deniega ([]) y nunca deja caer a la plantilla del rol (NO APTO de cx4 en 27f6b94). Sale en
  // `invalid` para que el panel la vea y la pueda reparar.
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
  // agente · administrar for this person with this role, which may be the one they are about to get (#1530): their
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

  async read(actor, registro = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const herramientas = registro ? await publicadas(registro) : null;
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const body = { schema_version: PERMISOS_SCHEMA, version: await this.version(tx), apps: APPS, actions: ACTIONS, app_actions: APP_ACTIONS,
        roles: this.editable, templates: await this.templates(tx), ...await this.exceptionRows(tx).then(({ tree, invalid }) => ({ exceptions: tree, invalid })) };
      body.agents = await tx.query("SELECT agent_id, name, state FROM agent_subjects WHERE state <> 'deleted' ORDER BY name, agent_id");
      body.agent_grants = await this.agentGrants(tx);
      if (herramientas) {
        const published = new Map(herramientas.map(tool => [tool.id, tool])), roles = {}, personas = {};
        const registered = await tx.query("SELECT id, name, title, state FROM tool_registry ORDER BY name, id");
        const tools = registered.map(tool => ({ id: tool.id, nombre: tool.name, titulo: published.get(tool.id)?.titulo ?? tool.title,
          state: tool.state === "retired" ? "retired" : published.has(tool.id) ? "published" : "unpublished" }));
        const missing = new Set();
        for (const [table, target, subject, legacy] of [["permisos_herramientas_rol", roles, "role", false],
          ["permisos_herramientas_persona", personas, "user_id", false], ["legacy_tool_role_grants", roles, "role", true],
          ["legacy_tool_person_grants", personas, "user_id", true]]) {
          for (const row of await tx.query(`SELECT ${subject}, herramienta, permitido FROM ${table}${subject === "user_id" ? ` WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=${table}.user_id)` : ""}`)) {
            const id = legacy ? `legacy:${Buffer.from(row.herramienta).toString("base64url")}` : row.herramienta;
            (target[row[subject]] ??= {})[id] = row.permitido;
            if (legacy) { missing.add(id); if (!tools.some(tool => tool.id === id)) tools.push({ id, nombre: row.herramienta, titulo: row.herramienta, state: "orphan" }); }
            else if (!published.has(id)) missing.add(id);
          }
        }
        Object.assign(body, { herramientas: tools, herramientas_no_publicadas: [...missing].sort(), herramientas_roles: roles, herramientas_personas: personas });
      }
      return { status: 200, body };
    });
  }

  // authorized(tx): el rol vigente del actor, leído otra vez dentro de la transacción (invitado o no, rol, sesión y
  // ancla OIDC), o null. Es currentActor de src/acceso.mjs.
  async update(actor, body, authorized, registro = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const changes = body?.changes, seen = new Set(), invalid = { status: 400, body: { error: "invalid_permissions" } };
    if (!Number.isInteger(body?.version) || !Array.isArray(changes) || !changes.length || changes.length > 200) return invalid;
    const clean = [];
    const hayHerramientas = changes.some(c => c && Object.hasOwn(c, "herramienta"));
    if (hayHerramientas && !registro) return { status: 503, body: { error: "herramientas_no_disponibles" } };
    const disponibles = hayHerramientas ? new Set((await publicadas(registro)).map(tool => tool.id)) : null;
    for (const c of changes) {
      if (c && Object.hasOwn(c, "herramienta")) {
        const allowed = c.kind === "rol" ? ["kind", "role", "herramienta", "action", "permitido"] : ["kind", "user_id", "herramienta", "action", "permitido"];
        if (Object.keys(c).some(key => !allowed.includes(key)) || typeof c.herramienta !== "string" || !(UUID.test(c.herramienta) || (c.permitido === null && /^legacy:[A-Za-z0-9_-]{1,2048}$/.test(c.herramienta)))
          || (!disponibles.has(c.herramienta) && c.permitido !== null) || c.action !== "usar"
          || ![true, false, null].includes(c.permitido)
          || (c.kind === "rol" ? !this.editable.some(r => r.id === c.role) : c.kind !== "persona" || !UUID.test(c.user_id ?? ""))) return invalid;
        const subject = c.kind === "rol" ? c.role : c.user_id.toLowerCase(), key = [c.kind, subject, "herramienta", c.herramienta].join("\u0000");
        if (seen.has(key)) return invalid;
        seen.add(key); clean.push({ kind: c.kind, subject, herramienta: c.herramienta, permitido: c.permitido }); continue;
      }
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
      clean.push({ kind: c.kind, subject, app: c.app, action: c.action, clients: value });
    }
    return this.db.tx(async tx => {
      // El mismo bloqueo que ajustes, roles y acceso: quién administra no cambia a mitad de esta escritura.
      await this.lock(tx);
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.tool_registry'))");
      for (const c of clean.filter(c => c.herramienta && c.permitido !== null)) {
        if (!(await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND state='active'", [c.herramienta])).length) return invalid;
      }
      const me = await authorized(tx);
      const targets = clean.filter(c => c.kind === "persona").map(c => c.subject);
      if (targets.length && (await tx.query("SELECT 1 FROM sonda_principales WHERE id = ANY($1)", [targets])).length) return invalid;
      if (!me) return { status: 403, body: { error: "forbidden" } };
      // Nadie se da permisos a sí mismo: ni sus excepciones ni, si su rol no es admin, su plantilla. Un propietario sí.
      if (!me.is_owner && clean.some(c => c.kind === "persona" ? c.subject === actor.id.toLowerCase() : c.subject === me.role && me.role !== "admin"))
        return { status: 403, body: { error: "own_permissions" } };
      // Retirar una excepción (clients: null) vale siempre, sea quien sea: borrar no concede nada. Así se puede deshacer
      // lo sembrado a quien después entró como invitada, o la vuelta de la siembra (#328, NO APTO 3 de cx4 a #524).
      // Lo que se comprueba es quién recibe una concesión.
      const people = clean.filter(c => c.kind === "persona" && (c.herramienta ? c.permitido !== null : c.clients !== null)).map(c => c.subject);
      if (people.length) {
        if (await this.roles.membership?.current(tx) === '1') {
          for (const id of people) if (await this.roles.membership.resolve(id, null, tx, true, '1') !== false) return invalid;
        } else {
        const team = new Set((await tx.query("SELECT user_id FROM identities WHERE user_id = ANY($1) AND NOT is_guest FOR SHARE", [people])).map(r => r.user_id));
        // También quien está vinculado a Plane en el login propio y aún no ha entrado (sin fila en identities): la
        // siembra de M2 le deja sus excepciones por adelantado. No le valen hasta que entre
        // como equipo: person() da null sin identities, y si entra como invitado sale como cliente, sin permisos.
        // Solo si su id de OikSys es su UUID de Plane (las adoptadas): «Entrar con Plane» escribe identities con el UUID
        // de Plane, así que a quien los tiene distintos (crear + vincular) no le llegaría nunca. Esas, 400 (NO APTO 2 de
        // cx4 a #524); si las hay, las cubre otro corte (#328).
        const pending = people.filter(id => !team.has(id));
        const unseen = pending.length ? new Set((await tx.query(`SELECT u.id FROM oiksys_users u WHERE u.id = ANY($1)
          AND u.status = 'active' AND u.plane_user_id = u.id AND NOT EXISTS (SELECT 1 FROM identities i WHERE i.user_id = u.id)
          FOR SHARE OF u`, [pending])).map(r => r.id)) : new Set();
        if (pending.some(id => !unseen.has(id))) return invalid;
        }
      }
      for (const id of new Set(clean.filter(c => c.kind === "agente").map(c => c.subject))) {
        if (!(await tx.query("SELECT 1 FROM agent_subjects WHERE agent_id=$1 AND state <> 'deleted'", [id])).length) return invalid;
      }
      const current = await this.version(tx);
      if (current !== body.version) return { status: 409, body: { error: "version_conflict", version: current } };
      const templates = await this.templates(tx), { tree: exceptions, invalid: unreadable } = await this.exceptionRows(tx);
      const mfa = this.roles?.mfa ? await this.mfaBefore(tx, clean) : null;
      await this.write(tx, actor.id, clean.filter(c => !c.herramienta && c.kind !== "agente"), templates, exceptions, unreadable);
      await this.writeAgents(tx, actor.id, clean.filter(c => c.kind === "agente"));
      await this.writeHerramientas(tx, actor.id, clean.filter(c => c.herramienta));
      if (mfa) await this.mfaAfter(tx, mfa);
      return { status: 200, body: { version: await this.version(tx) } };
    });
  }
  // Granting or removing agente · administrar (person exception or role template) changes who needs the second factor
  // (#1530): every person whose requirement changes is queued, in the same transaction, for MfaSync.drain, which tells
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
  async writeAgents(tx, actorId, changes) {
    for (const c of changes) {
      const [row] = await tx.query("SELECT clients FROM agent_grants WHERE agent_id=$1 AND app=$2 AND action=$3", [c.subject, c.app, c.action]);
      const before = row ? stored(c.app, row.clients) : null;
      if (row && before === undefined) throw new Error("invalid_agent_grant");
      if (same(before, c.clients)) continue;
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
        await this.writeAgents(tx, "service:agente", rows.map(r => ({kind:"agente",subject:id,app:r.app,action:r.action,clients:null})));
      }
      return true;
    });
  }
  async agent(id, tx) {
    const [subject] = await tx.query("SELECT state FROM agent_subjects WHERE agent_id=$1", [id]);
    const grants = (await this.agentGrants(tx, id))[id] ?? {};
    const permisos = Object.fromEntries(Object.entries(grants).flatMap(([app, actions]) => {
      const filtered = Object.fromEntries(Object.entries(actions).filter(([, value]) => value === "*" || value.length));
      return Object.keys(filtered).length ? [[app, filtered]] : [];
    }));
    return { state: subject?.state ?? null, permisos };
  }
  async checkAgent(id, appId, action, client) {
    return this.snapshot(async tx => {
      const index = client === null ? null : registryIndex(await tx.query(REGISTRY));
      const found = await this.agent(id, tx), granted = found.permisos[appId]?.[action];
      if (found.state !== "active" || granted === undefined) return { permitido: false, fuente: "ninguna" };
      return { permitido: client === null ? granted === "*" : clientAllowed(granted, client, index), fuente: "agente" };
    });
  }
  async writeHerramientas(tx, actorId, changes) {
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

  // El shell valida el nombre contra el registro publicado; una lectura fallida se propaga a su llamador.
  async puedeUsarHerramienta(personaId, nombre, handle = this.db) {
    if (!UUID.test(personaId ?? "") || !UUID.test(nombre ?? "")) return false;
    if (handle === this.db) return this.snapshot(tx => this.puedeUsarHerramienta(personaId, nombre, tx));
    const person = await this.person(personaId, handle);
    if (person?.member_type !== "team") return false;
    const [own] = await handle.query("SELECT permitido FROM permisos_herramientas_persona WHERE user_id=$1 AND herramienta=$2", [personaId.toLowerCase(), nombre]);
    if (own) {
      if (typeof own.permitido !== "boolean") throw new Error("permiso_herramienta_invalido");
      return own.permitido;
    }
    if (!person.role) return false;
    const [role] = await handle.query("SELECT permitido FROM permisos_herramientas_rol WHERE role=$1 AND herramienta=$2", [person.role, nombre]);
    if (!role) return false;
    if (typeof role.permitido !== "boolean") throw new Error("permiso_herramienta_invalido");
    return role.permitido;
  }

  // Candado de toda escritura en permisos_*: la versión es el número de filas de permisos_audit, y quien la compara
  // (update) y quien la sube tienen que ir en fila.
  async lock(tx) { await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))"); }
  // Escribe y audita los cambios ya validados; cada fila de auditoría sube la versión. Solo con el candado tomado.
  async write(tx, actorId, clean, templates, exceptions, unreadable) {
      const broken = new Set(unreadable.map(i => [i.user_id, i.app, i.action].join("\u0000")));
      for (const c of clean) {
        const table = c.kind === "rol" ? "permisos_rol" : "permisos_persona", column = c.kind === "rol" ? "role" : "user_id";
        const before = (c.kind === "rol" ? templates : exceptions)[c.subject]?.[c.app]?.[c.action] ?? null;
        // Una excepción ilegible se reescribe o se borra siempre, aunque lo pedido coincida con lo que hoy deniega.
        if (same(before, c.clients) && !(c.kind === "persona" && broken.has([c.subject, c.app, c.action].join("\u0000")))) continue;
        if (c.clients === null) await tx.run(`DELETE FROM ${table} WHERE ${column}=$1 AND app=$2 AND action=$3`, [c.subject, c.app, c.action]);
        else await tx.run(`INSERT INTO ${table} VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (${column}, app, action)
          DO UPDATE SET clients=excluded.clients, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
          [c.subject, c.app, c.action, JSON.stringify(c.clients), actorId, this.now()]);
        await tx.run(`INSERT INTO permisos_audit (actor_id, scope, role, target_id, app, action, previous_clients, new_clients, changed_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [actorId, c.kind, c.kind === "rol" ? c.subject : null, c.kind === "persona" ? c.subject : null,
          c.app, c.action, before === null ? null : JSON.stringify(before), c.clients === null ? null : JSON.stringify(c.clients), this.now()]);
      }
  }
  // Lo sembrado por adelantado a quien entra por primera vez como invitada (#328, NO APTO 3 y 4 de cx4 a #524): se
  // retira por el mismo camino que un PUT (write, con su auditoría y su versión). Lo llama roles.seen con el candado.
  async retirarLatentes(tx, userId) {
    const { tree, invalid } = await this.exceptionRows(tx, userId);
    const clean = Object.entries(tree[userId] ?? {}).flatMap(([app, actions]) =>
      Object.keys(actions).map(action => ({ kind: "persona", subject: userId, app, action, clients: null })));
    await this.write(tx, "bff:alta-invitada", clean, {}, tree, invalid);
    const herramientas = await tx.query("SELECT herramienta FROM permisos_herramientas_persona WHERE user_id=$1", [userId]);
    const legacy = await tx.query("SELECT herramienta FROM legacy_tool_person_grants WHERE user_id=$1", [userId]);
    await this.writeHerramientas(tx, "bff:alta-invitada", [...herramientas.map(row => row.herramienta), ...legacy.map(row => `legacy:${Buffer.from(row.herramienta).toString("base64url")}`)]
      .map(herramienta => ({ kind: "persona", subject: userId, herramienta, permitido: null })));
  }

  // Permisos efectivos de una persona, con la fuente de cada uno. null: desconocida, dada de baja o invitada.
  async person(userId, handle = this.db) {
    if (typeof userId !== "string" || !UUID.test(userId)) return null;
    const id = userId.toLowerCase();
    const [synthetic] = await handle.query("SELECT cliente, concedido, expires FROM sonda_principales WHERE id=$1", [id]);
    if (synthetic) {
      if (synthetic.expires <= this.now()) return null;
      const rows = await handle.query("SELECT app, action, clients FROM permisos_persona WHERE user_id=$1", [id]);
      const permisos = {}, sources = {};
      for (const row of rows) {
        if (synthetic.concedido && ["anuncios", "tableros"].includes(row.app) && row.action === "leer"
          && row.clients === JSON.stringify([synthetic.cliente])) {
          permisos[row.app] = { leer: [synthetic.cliente] }; sources[row.app] = { leer: "persona" };
        }
      }
      return { member_type: "team", role: null, permisos, sources };
    }
    const mode = await this.roles.membership?.current(handle);
    const [row] = mode === '1' ? [] : await handle.query("SELECT is_guest FROM identities WHERE user_id=$1", [id]);
    const guest = mode === '1' ? await this.roles.membership.resolve(id, null, handle, false, mode) : row ? Boolean(row.is_guest) : null;
    if (guest === null) return null;
    if (guest) return { member_type: "client", role: "client", permisos: {}, sources: {} };
    // Una baja en el login propio cierra también sus permisos, aunque un módulo aún tenga una aserción suya.
    if ((await handle.query("SELECT 1 FROM oiksys_users WHERE (id=$1 OR plane_user_id=$1) AND status='disabled'", [id])).length) return null;
    const { role } = await this.roles.effective({ id, is_guest: false }, handle);
    const template = role ? (await this.templates(handle, role))[role] ?? {} : {}, own = (await this.exceptions(handle, id))[id] ?? {};
    const permisos = {}, sources = {};
    for (const { id: appId } of APPS) for (const action of actionsFor(appId)) {
      const fromPerson = own[appId]?.[action], value = fromPerson !== undefined ? fromPerson : template[appId]?.[action];
      if (value === undefined) continue;
      ((sources[appId] ??= {})[action] = fromPerson !== undefined ? "persona" : "rol");
      // [] es «quitado»: decide, pero no se concede nada.
      if (value === "*" || value.length) ((permisos[appId] ??= {})[action] = value);
    }
    return { member_type: "team", role: role ?? null, permisos, sources };
  }
  async snapshot(callback) {
    return this.db.tx(async tx => { await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"); return callback(tx); });
  }
  // El descubrimiento distingue una revocación explícita de un alcance ilegible, incluso con catálogo vacío.
  // Las APIs de permisos conservan su regla existente: una excepción ilegible deniega sin caer al rol.
  async comprobarCatalogo(userId, tx) {
    const person = await this.person(userId, tx);
    if (person?.member_type !== "team") throw new Error("permisos_no_disponibles");
    const { invalid } = await this.exceptionRows(tx, userId.toLowerCase());
    if (invalid.length) throw new Error("permisos_no_disponibles");
    const rows = await tx.query("SELECT role, app, action, clients FROM permisos_rol WHERE role=$1", [person.role]);
    if (rows.some(row => app(row.app) && actionsFor(row.app).includes(row.action) && stored(row.app, row.clients) === undefined))
      throw new Error("permisos_no_disponibles");
    const revision = await tx.query("SELECT revision FROM oiksys_client_registry");
    if (revision.length !== 1) throw new Error("registro_no_disponible");
    await tx.query(REGISTRY);
    await tx.query("SELECT count(*)::int AS n FROM permisos_cambios");
  }
  // «¿Puede X hacer A sobre el cliente C en la app P?». Sin cliente, solo con "*". C es un UUID de proyecto de Plane o
  // un ID de cliente `cl_` (puente del tiempo 1, oiksys-app#297): los dos, y cada elemento de la lista guardada, se
  // reducen a la clave canónica del registro de clientes (oiksys.client-registry.v1, «Puente de permisos») con
  // `plane_history`, leído en la misma foto que los permisos. Un `cl_` que no existe deniega, también con "*"; un UUID
  // que no es de ningún cliente solo coincide consigo mismo, como antes. Con cliente, el registro se lee siempre y
  // antes que nada: si no se puede, falla (503) aunque la respuesta fuera a ser «no» (NO APTO de cxj en 0849da0).
  async check(userId, appId, action, client = null, tx = null) {
    const read = async tx => {
      const index = client === null ? null : registryIndex(await tx.query(REGISTRY));
      const found = await this.person(userId, tx), granted = found?.permisos[appId]?.[action];
      let permitido = false;
      if (found?.member_type === "team" && granted !== undefined)
        permitido = client === null ? granted === "*" : clientAllowed(granted, client, index);
      return { permitido, fuente: found?.sources[appId]?.[action] ?? "ninguna" };
    };
    return tx ? read(tx) : this.snapshot(read);
  }
  // «¿Qué clientes puede X ver (o editar…) en la app P?» (oiksys-app#662): los `cl_` de los clientes activos que abre su
  // alcance, reducido con el puente y el registro leído en la misma foto que los permisos, antes que nada (si no se
  // puede, 503). Lleva las versiones con las que se redujo: la `revision` del registro y la del alcance efectivo, las
  // filas de `permisos_cambios` (migración 15), que suben con plantillas, excepciones, asignación de rol y estado de la
  // persona (NO APTO de cx6 a #664: con la `version` del panel, un cambio de rol o una baja no la movían).
  async clients(userId, appId, action, tx = null) {
    const read = async tx => {
      const [{ revision }] = await tx.query("SELECT revision FROM oiksys_client_registry"), registry = await tx.query(REGISTRY);
      const found = await this.person(userId, tx), granted = found?.member_type === "team" ? found.permisos[appId]?.[action] : undefined;
      return { ...allowedClients(granted, registry), registro_version: Number(revision),
        permisos_version: (await tx.query("SELECT count(*)::int AS n FROM permisos_cambios"))[0].n };
    };
    return tx ? read(tx) : this.snapshot(read);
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

// Credenciales de servicio: {nombre: {token_sha256, apps: ["*"] | [app…], scopes?: ["identidad:resolve"],
// directorio?: "read", jev?: "productor"}}. Solo se guarda el hash. `directorio: "read"` es el alcance de
// oiksys.directorio.v1 (#446): se da servicio a servicio y `apps: ["*"]` no lo implica. `jev: "productor"` es el de
// oiksys.jev-lectura.v1 (#634): leer los ajustes de Jev y dejar su estado; con él, `apps` puede ir vacío. Otras claves (client_registry, la de
// oiksys.client-registry.v1) las lee su propio analizador.
export function parseServices(text) {
  const raw = JSON.parse(text), out = new Map();
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.keys(raw).length) throw new Error("invalid_permisos_services");
  const hashes = new Set();
  for (const [name, value] of Object.entries(raw)) {
    const apps = value?.apps, scopes = value?.scopes ?? [], directorio = value?.directorio, jev = value?.jev, agentSubjects = value?.agent_subjects;
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || !/^[0-9a-f]{64}$/.test(value?.token_sha256 ?? "") || hashes.has(value.token_sha256)
      || !Array.isArray(scopes) || new Set(scopes).size !== scopes.length || scopes.some(s => !["identidad:resolve", "identidad:person", "mcp-connect-consent"].includes(s))
      || scopes.includes("mcp-connect-consent") && name !== "mcp"
      || ![undefined, "write"].includes(agentSubjects) || agentSubjects === "write" && name !== "agente"
      || ![undefined, "read"].includes(directorio) || ![undefined, "productor"].includes(jev)
      || !Array.isArray(apps) || (!apps.length && !scopes.length && jev === undefined && agentSubjects === undefined) || new Set(apps).size !== apps.length
      || !(apps.length === 1 && apps[0] === "*") && apps.some(a => !app(a))) throw new Error("invalid_permisos_services");
    hashes.add(value.token_sha256);
    out.set(name, { name, hash: Buffer.from(value.token_sha256, "hex"), apps: apps[0] === "*" ? APPS.filter(a => a.id !== "agente").map(a => a.id) : apps, scopes,
      directorio: directorio === "read", jev: jev === "productor", agentSubjects: agentSubjects === "write" });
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

// services: el Map de parseServices, o null (API apagada: 404). isProxy(req): la conexión viene del peer «proxy».
export function createPermisosService({ store, services, isProxy }) {
  return async function handlePermisos(req, res) {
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
        return send(req, res, { schema_version: PERMISOS_SCHEMA, agent_id: agentId, state: found.state,
          permisos: Object.fromEntries(Object.entries(found.permisos).filter(([a]) => service.apps.includes(a))) }), true;
      }
      const person = PERSON.exec(path)?.[1];
      if (person) {
        if ((await store.db.query("SELECT 1 FROM sonda_principales WHERE id=$1", [person.toLowerCase()])).length) fail(404, "not_found");
        if (url !== path) fail(400, "invalid_request");
        if (!service.apps.length) fail(403, "app_forbidden");
        const found = await store.snapshot(tx => store.person(person, tx));
        const permisos = Object.fromEntries(Object.entries(found?.member_type === "team" ? found.permisos : {}).filter(([a]) => service.apps.includes(a)));
        return send(req, res, { schema_version: PERMISOS_SCHEMA, user_id: person.toLowerCase(), member_type: found?.member_type ?? null,
          role: found?.member_type === "team" ? found.role : null, permisos }), true;
      }
      const list = path === PREFIX + "clientes";
      if (!list && path !== PREFIX + "comprobar") fail(404, "not_found");
      const params = new URLSearchParams(url.slice(path.length + 1)), keys = [...params.keys()];
      if (keys.some(k => !["persona", "app", "accion", ...list ? [] : ["cliente", "agente"]].includes(k)) || new Set(keys).size !== keys.length) fail(400, "invalid_request");
      const persona = params.get("persona"), agent = params.get("agente"), appId = params.get("app"), action = params.get("accion"), client = params.get("cliente");
      if ((agent === null ? !UUID.test(persona ?? "") : persona !== null || !AGENT_ID.test(agent)) || !app(appId) || !actionsFor(appId).includes(action) || (client !== null && (!(UUID.test(client) || CLIENT_ID.test(client)) || !app(appId).por_cliente)))
        fail(400, "invalid_request");
      // «clientes» solo tiene sentido en una app por cliente: en el MCP, la pregunta es «comprobar» sin cliente.
      if (list && !app(appId).por_cliente) fail(400, "invalid_request");
      if (!service.apps.includes(appId)) fail(403, "app_forbidden");
      if (agent !== null) return send(req, res, { schema_version: PERMISOS_SCHEMA, ...await store.checkAgent(agent, appId, action, client) }), true;
      if ((await store.db.query("SELECT 1 FROM sonda_principales WHERE id=$1", [persona.toLowerCase()])).length
        && (service.name !== appId || !["anuncios", "tableros"].includes(appId))) fail(404, "not_found");
      if (list) return send(req, res, { schema_version: PERMISOS_SCHEMA, user_id: persona.toLowerCase(), app: appId, accion: action,
        ...await store.clients(persona, appId, action) }), true;
      return send(req, res, { schema_version: PERMISOS_SCHEMA, ...await store.check(persona, appId, action, client) }), true;
    } catch (error) {
      const status = [400, 401, 403, 404, 405, 503].includes(error.status) ? error.status : 503;
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      return true;
    }
  };
}
