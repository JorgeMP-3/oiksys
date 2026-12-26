// Person-defined views of the portal (contract oiksys-views.v1).
// A view is a named arrangement: which menu entries a person sees first and which blocks make up their Inicio.
// It holds catalogue IDs and nothing else. **A view never grants access**: every answer is filtered for whoever
// reads it, every write is checked against the writer's own catalogue, and no API reads a view to decide access.
import T from "./es.mjs";
import { randomUUID } from "node:crypto";
import { UUID } from "./roles.mjs";
import FRAME from "../public/_frame/v1/es.js";
import { sectionName, TOP, menuAreas } from "../public/_frame/v1/menu-model.js";

export const VIEWS_SCHEMA = "oiksys-views.v1";
export const LIMITS = { views: 50, name: 60, description: 280, menu: 40, inicio: 12 };

// Part of the frame, never an entry: no view can move or hide it.
const FRAME_ONLY = new Set(["administration"]);
// The blocks of Inicio, in the order of the built panel. `section`: the block only makes sense for who sees that
// entry. It is a display hint: each block asks its owner's API with the person's session, and that API decides.
const BLOCKS = [
  { id: "work.notices", title: T.viewBlocks.notices, route: "/api/sections/notices", section: "home" },
  // No route: it reads nothing of its own, it draws the first entries of the view's own menu (oiksys-views.v1, «A view»).
  { id: "quick.access", title: T.viewBlocks.quick, section: "home" },
  { id: "work.today", title: T.viewBlocks.today, route: "/api/sections/plan", section: "home" },
  { id: "plane.notifications", title: T.viewBlocks.notifications, route: "/api/sections/notifications", section: "home" },
  { id: "org.work", title: T.viewBlocks.organisation, route: "/api/sections/studio", section: "studio" },
  { id: "ads.clients", title: T.viewBlocks.clients, route: "/api/anuncios/v1", section: "ads" },
  { id: "reception.inbox", title: T.viewBlocks.unsorted, route: "/api/sections/inbox", section: "home" },
];

export async function forgetPerson(tx, ids) {
  for (const id of new Set(ids.filter(Boolean))) {
    await tx.run("DELETE FROM view_choices WHERE person_id=$1", [id]);
    await tx.run("DELETE FROM views WHERE author_id=$1 AND NOT shared", [id]);
    await tx.run("UPDATE views SET author_id=NULL WHERE author_id=$1 AND shared", [id]);
  }
}


/**
 * May this person see this entry of the menu? The rule of the frame (sectionVisible in /_frame/v1/menu-model.js),
 * with the role's access as the base has it now. Views are for the team: a guest sees no entry.
 * @param {object} matrix   installation roles.json
 * @param {{ is_guest: boolean, role: string | null }} person
 * @param {Record<string, string> | null} levels   the role's access (AccessStore.forRole), null without a role
 */
export function entryVisible(matrix, person, levels, id) {
  const section = matrix.sections.find(s => s.id === id);
  if (!section || section.status === "soon" || FRAME_ONLY.has(id) || person.is_guest !== false) return false;
  // Every saved view needs its home entry. Its data blocks still require their own section level.
  if (id === "home") return true;
  if (!person.role) return ["results", "studio", "paid", "webs"].includes(id);
  return ["full", "partial"].includes(levels?.[id]);
}

const fail = (status, code, extra = {}) => ({ status, body: { error: { code }, ...extra } });
const ok = (body, status = 200) => ({ status, body: { schema: VIEWS_SCHEMA, ...body } });
// Plain text the whole team reads: one line, no control characters, counted in characters a person sees.
function text(value, max, required) {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(clean)) return null;
  const length = [...clean].length;
  return length > max || (required && !length) ? null : clean;
}
function ids(value, max, allowed) {
  if (!Array.isArray(value) || value.length > max || new Set(value).size !== value.length) return null;
  return value.every(id => typeof id === "string" && allowed.has(id)) ? value : null;
}
// A menu that still has Resumen has Resultados in its place, and only once.
const placed = (menu, paid) => (paid && Array.isArray(menu) && menu.includes("paid") ? [...new Set(menu.map(id => id === "paid" ? "results" : id))] : menu);
const parse = value => { try { const list = JSON.parse(value); return Array.isArray(list) ? list.filter(id => typeof id === "string") : []; } catch { return []; } };

export class ViewsStore {
  /**
   * @param {{ db: object, matrix: object, roles: object, access: object, now?: () => number }} o
   *   roles: the RoleStore (who administers); access: the AccessStore (the role's access to each section).
   */
  constructor({ db, matrix, roles, access, now = Date.now }) {
    this.db = db; this.matrix = matrix; this.roles = roles; this.access = access; this.now = now;
    this.roleIds = matrix.roles.map(r => r.id).filter(id => id !== "client");
  }

  // What this person may arrange. tools: [{ id, title, path }], the published tools they can use now.
  async catalogue(person, tools, handle = this.db) {
    const levels = person.role ? (await this.access.matrix(handle))[person.role] ?? this.access.seedFor(person.role) : null;
    const sees = id => entryVisible(this.matrix, person, levels, id);
    // Resumen, of Paid Media, is in Resultados and Piezas now (person-menu.mjs): its permission opens both, and it is no entry.
    const paid = sees("paid"), visible = this.matrix.sections.filter(s => s.id !== "paid" && (sees(s.id) || (paid && s.status !== "soon" && ["results", "studio"].includes(s.id))));
    const order = [...TOP, ...menuAreas(this.matrix).flatMap(area => area.entries)];
    const ordered = [...order.map(id => visible.find(s => s.id === id)).filter(Boolean),
      ...visible.filter(s => !order.includes(s.id))];
    const entries = ordered.map(s => ({ id: s.id, title: sectionName(this.matrix, s), kind: s.status === "module" ? "module" : "section" }));
    entries.push({ id: "clients", title: FRAME.frame.entries.clients, kind: "section" });
    for (const tool of tools) entries.push({ id: `tool:${tool.id}`, title: tool.title, kind: "tool", path: tool.path });
    const seen = new Set(entries.map(e => e.id));
    const blocks = BLOCKS.filter(b => seen.has(b.section)).filter(b => person.role ? ["full", "partial"].includes(levels?.[b.section]) : ["home", "results", "studio", "paid"].includes(b.section)).map(({ id, title, route }) => (route ? { id, title, route } : { id, title }));
    const roleMenu = this.matrix.roles.find(role => role.id === person.role)?.menu;
    const builtin = roleMenu && placed(roleMenu.map(id => id.startsWith("tool:") ? entries.find(e => e.path === "/m/" + id.slice(5) + "/")?.id : id), paid)
      .filter(id => seen.has(id));
    return { entries, blocks, paid, builtin: builtin ?? [...seen], entryIds: seen, blockIds: new Set(blocks.map(b => b.id)) };
  }

  // A stored view as this reader may see it: only the IDs of their own catalogue.
  #view(row, catalogue) {
    return { id: row.id, name: row.name, description: row.description,
      // A name with @ is an address: it does not come out, as in the directory.
      author: row.author_id && row.author_active ? { id: row.author_id, name: row.author_name?.includes("@") ? "" : row.author_name ?? "" } : null, shared: row.shared === true,
      menu: placed(parse(row.menu), catalogue.paid).filter(id => catalogue.entryIds.has(id)), inicio: parse(row.inicio).filter(id => catalogue.blockIds.has(id)),
      revision: Number(row.revision), updated_at: new Date(Number(row.updated_at)).toISOString() };
  }
  // Without a saved view, use the installed role order, limited to entries in this catalogue.
  #builtin(catalogue) {
    return { id: null, name: "", description: "", author: null, shared: false, menu: catalogue.builtin,
      inicio: catalogue.blocks.map(b => b.id), revision: 0, updated_at: null };
  }
  static #SELECT = `SELECT v.*, i.name AS author_name,
    (NOT EXISTS (SELECT 1 FROM oiksys_users u WHERE (u.id=v.author_id OR u.plane_user_id=v.author_id) AND u.status='disabled')
      AND CASE WHEN (SELECT mode FROM local_membership_mode WHERE id=1)='1'
        THEN EXISTS (SELECT 1 FROM local_membership m WHERE m.user_id=v.author_id AND m.member_type='team')
        ELSE i.is_guest=false END) AS author_active
    FROM views v LEFT JOIN identities i ON i.user_id=v.author_id`;
  #row(handle, id, lock = false) {
    return handle.query(`${ViewsStore.#SELECT} WHERE v.id=$1${lock ? " FOR UPDATE OF v" : ""}`, [id]).then(rows => rows[0] ?? null);
  }
  #lock(tx) { return tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.views'))"); }
  #person(identity, me) { return { id: identity.id, is_guest: false, role: me.role, can_manage_roles: me.can_manage_roles === true }; }

  // Which view applies (oiksys-views.v1, «Which one applies»): the one the person chose, if it is theirs or still shared; the starting view
  // of their role; the installation's; the built-in one. A default only counts while its view is shared.
  async #resolve(handle, person) {
    const [chosen] = await handle.query(`${ViewsStore.#SELECT} JOIN view_choices c ON c.view_id=v.id
      WHERE c.person_id=$1 AND (v.author_id=$1 OR v.shared)`, [person.id]);
    if (chosen) return { source: "chosen", row: chosen };
    for (const [source, scope] of [["role", person.role ? `role:${person.role}` : null], ["installation", "installation"]]) {
      if (!scope) continue;
      const [row] = await handle.query(`${ViewsStore.#SELECT} JOIN view_defaults d ON d.view_id=v.id WHERE d.scope=$1 AND v.shared`, [scope]);
      if (row) return { source, row };
    }
    return { source: "builtin", row: null };
  }
  async #active(handle, person, catalogue) {
    const { source, row } = await this.#resolve(handle, person);
    const view = row ? this.#view(row, catalogue) : this.#builtin(catalogue);
    // A view arranges; it never takes away a destination the person has.
    return ok({ source, view, more: catalogue.entries.map(e => e.id).filter(id => !view.menu.includes(id)) });
  }
  #read(callback) {
    return this.db.tx(async tx => { await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"); return callback(tx); });
  }

  // Internal only. The page filters this order against its own current catalogue (including tool IDs).
  menuOrder(person) {
    return this.#read(async tx => {
      const { row } = await this.#resolve(tx, person);
      return row ? parse(row.menu) : undefined;
    });
  }

  /** GET /active */
  active(person, tools) { return this.#read(async tx => this.#active(tx, person, await this.catalogue(person, tools, tx))); }

  /** GET /catalogue */
  async catalogueFor(person, tools) {
    const { entries, blocks } = await this.catalogue(person, tools);
    return ok({ entries, blocks, limits: LIMITS });
  }

  /** GET / : the person's own views, the shared ones and the defaults that concern them. */
  list(person, tools) {
    return this.#read(async tx => {
      const catalogue = await this.catalogue(person, tools, tx);
      const rows = await tx.query(`${ViewsStore.#SELECT} WHERE v.author_id=$1 OR v.shared ORDER BY lower(v.name), v.id`, [person.id]);
      const defaults = Object.fromEntries((await tx.query("SELECT d.scope, d.view_id FROM view_defaults d JOIN views v ON v.id=d.view_id WHERE v.shared")).map(d => [d.scope, d.view_id]));
      // Everyone learns the default of the installation and of their own role; who manages roles, every role's.
      const roles = person.can_manage_roles ? this.roleIds : person.role ? [person.role] : [];
      const { source, row } = await this.#resolve(tx, person);
      return ok({ own: rows.filter(r => r.author_id === person.id).map(r => this.#view(r, catalogue)),
        shared: rows.filter(r => r.shared && r.author_id !== person.id).map(r => this.#view(r, catalogue)),
        defaults: { installation: defaults.installation ?? null, roles: Object.fromEntries(roles.map(id => [id, defaults[`role:${id}`] ?? null])) },
        active: { source, view_id: row?.id ?? null } });
    });
  }

  // The fields of a view a person may write, checked against their own catalogue: an ID outside it is the same
  // answer as an ID that does not exist.
  #fields(body, catalogue, fallback = {}) {
    const name = text(body?.name, LIMITS.name, true), description = text(body?.description ?? "", LIMITS.description, false);
    const menu = ids(placed(body?.menu, catalogue.paid), LIMITS.menu, catalogue.entryIds), home = ids(body?.inicio ?? [], LIMITS.inicio, catalogue.blockIds);
    const shared = body?.shared ?? fallback.shared ?? false;
    if (name === null || description === null || !menu || !home || !menu.includes("home") || typeof shared !== "boolean") return null;
    return { name, description, menu, inicio: home, shared };
  }
  async #nameTaken(tx, authorId, name, except = null) {
    return (await tx.query("SELECT 1 FROM views WHERE author_id=$1 AND name=$2 AND id IS DISTINCT FROM $3", [authorId, name, except])).length > 0;
  }
  async #count(tx, authorId) { return (await tx.query("SELECT count(*)::int AS n FROM views WHERE author_id=$1", [authorId]))[0].n; }

  // Every write runs here: one at a time, and with the person checked again inside the transaction (still in the
  // team, session alive, OIDC anchor holding). authorized(tx) → their role now, or null.
  #write(identity, authorized, tools, callback) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await this.#lock(tx);
      const me = await authorized(tx);
      if (!me) return fail(403, "forbidden");
      const person = this.#person(identity, me);
      const visibleTools = typeof tools === "function" ? await tools(person, tx) : tools;
      return callback(tx, person, await this.catalogue(person, visibleTools, tx));
    });
  }

  /** POST / */
  create(identity, body, authorized, tools) {
    return this.#write(identity, authorized, tools, async (tx, person, catalogue) => {
      const fields = this.#fields(body, catalogue);
      if (!fields) return fail(400, "invalid_view");
      if (await this.#count(tx, person.id) >= LIMITS.views) return fail(409, "view_limit");
      if (await this.#nameTaken(tx, person.id, fields.name)) return fail(409, "name_exists");
      const id = randomUUID(), at = this.now();
      await tx.run("INSERT INTO views (id, author_id, name, description, shared, menu, inicio, revision, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,1,$8,$8)",
        [id, person.id, fields.name, fields.description, fields.shared, JSON.stringify(fields.menu), JSON.stringify(fields.inicio), at]);
      return ok({ view: this.#view(await this.#row(tx, id), catalogue) }, 201);
    });
  }

  /** POST /<id>/copy : a private view of the person, from one they can see. */
  copy(identity, id, authorized, tools) {
    if (!UUID.test(id ?? "")) return fail(404, "not_found");
    return this.#write(identity, authorized, tools, async (tx, person, catalogue) => {
      const row = await this.#row(tx, id);
      if (!row || (row.author_id !== person.id && !row.shared)) return fail(404, "not_found");
      if (await this.#count(tx, person.id) >= LIMITS.views) return fail(409, "view_limit");
      // The copy holds what its new author may see; Inicio is always there.
      const seen = this.#view(row, catalogue), menu = seen.menu.includes("home") ? seen.menu : ["home", ...seen.menu];
      let name = null;
      for (let n = 1; n <= LIMITS.views + 1 && name === null; n++) {
        const suffix = n === 1 ? " (copia)" : ` (copia ${n})`, candidate = [...row.name].slice(0, LIMITS.name - suffix.length).join("") + suffix;
        if (!await this.#nameTaken(tx, person.id, candidate)) name = candidate;
      }
      if (name === null) return fail(409, "name_exists");
      const copy = randomUUID(), at = this.now();
      await tx.run("INSERT INTO views (id, author_id, name, description, shared, menu, inicio, revision, created_at, updated_at) VALUES ($1,$2,$3,$4,false,$5,$6,1,$7,$7)",
        [copy, person.id, name, row.description, JSON.stringify(menu), JSON.stringify(seen.inicio), at]);
      return ok({ view: this.#view(await this.#row(tx, copy), catalogue) }, 201);
    });
  }

  // The view to change, for its author or for who can manage roles. Someone else's private view does not exist for
  // who cannot manage roles; a shared one they can see but not change.
  async #mine(tx, person, id) {
    const row = await this.#row(tx, id, true);
    if (!row || (!row.shared && row.author_id !== person.id && !person.can_manage_roles)) return fail(404, "not_found");
    if (row.author_id !== person.id && !person.can_manage_roles) return fail(403, "forbidden");
    return row;
  }
  async #isDefault(tx, id) { return (await tx.query("SELECT 1 FROM view_defaults WHERE view_id=$1", [id])).length > 0; }

  /** PUT /<id> : replaces the view. What the writer cannot see is dropped from it. */
  update(identity, id, body, authorized, tools) {
    if (!UUID.test(id ?? "")) return fail(404, "not_found");
    return this.#write(identity, authorized, tools, async (tx, person, catalogue) => {
      const row = await this.#mine(tx, person, id);
      if (row.status) return row;
      if (!Number.isInteger(body?.revision)) return fail(400, "invalid_view");
      if (body.revision !== Number(row.revision)) return fail(409, "revision_conflict", { view: this.#view(row, catalogue) });
      const fields = this.#fields(body, catalogue, { shared: row.shared });
      if (!fields) return fail(400, "invalid_view");
      if (row.shared && !fields.shared && await this.#isDefault(tx, id)) return fail(409, "view_is_default");
      // A view without an author (they left the team) stays shared: nobody could reach it otherwise.
      if (!row.author_id && !fields.shared) return fail(400, "invalid_view");
      if (row.author_id && await this.#nameTaken(tx, row.author_id, fields.name, id)) return fail(409, "name_exists");
      await tx.run("UPDATE views SET name=$2, description=$3, shared=$4, menu=$5, inicio=$6, revision=revision+1, updated_at=$7 WHERE id=$1",
        [id, fields.name, fields.description, fields.shared, JSON.stringify(fields.menu), JSON.stringify(fields.inicio), this.now()]);
      // Private again: it stops applying to those who followed it.
      if (row.shared && !fields.shared) await tx.run("DELETE FROM view_choices WHERE view_id=$1 AND person_id IS DISTINCT FROM $2", [id, row.author_id]);
      return ok({ view: this.#view(await this.#row(tx, id), catalogue) });
    });
  }

  /** DELETE /<id> : its followers fall back to the default. */
  remove(identity, id, authorized, tools) {
    if (!UUID.test(id ?? "")) return fail(404, "not_found");
    return this.#write(identity, authorized, tools, async (tx, person) => {
      const row = await this.#mine(tx, person, id);
      if (row.status) return row;
      if (await this.#isDefault(tx, id)) return fail(409, "view_is_default");
      await tx.run("DELETE FROM views WHERE id=$1", [id]);
      return ok({ deleted: true });
    });
  }

  /** PUT /active : follow one of the person's views or a shared one; null returns to the default. */
  choose(identity, body, authorized, tools) {
    const id = body?.view_id;
    if (id !== null && !UUID.test(typeof id === "string" ? id : "")) return fail(400, "invalid_view");
    return this.#write(identity, authorized, tools, async (tx, person, catalogue) => {
      if (id === null) await tx.run("DELETE FROM view_choices WHERE person_id=$1", [person.id]);
      else {
        const row = await this.#row(tx, id);
        if (!row || (row.author_id !== person.id && !row.shared)) return fail(404, "not_found");
        await tx.run(`INSERT INTO view_choices (person_id, view_id, chosen_at) VALUES ($1,$2,$3)
          ON CONFLICT (person_id) DO UPDATE SET view_id=excluded.view_id, chosen_at=excluded.chosen_at`, [person.id, id, this.now()]);
      }
      return this.#active(tx, person, catalogue);
    });
  }

  /** PUT /defaults : the starting view of the installation and of each role. authorized: who can manage roles. */
  setDefaults(identity, body, authorized) {
    const changes = [];
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !["installation", "roles"].includes(key))) return fail(400, "invalid_defaults");
    if (Object.hasOwn(body, "installation")) changes.push(["installation", body.installation]);
    if (Object.hasOwn(body, "roles")) {
      if (!body.roles || typeof body.roles !== "object" || Array.isArray(body.roles)) return fail(400, "invalid_defaults");
      for (const [role, view] of Object.entries(body.roles)) {
        if (!this.roleIds.includes(role)) return fail(400, "invalid_defaults");
        changes.push([`role:${role}`, view]);
      }
    }
    if (!changes.length || changes.some(([, view]) => view !== null && !UUID.test(typeof view === "string" ? view : ""))) return fail(400, "invalid_defaults");
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await this.#lock(tx);
      const me = await authorized(tx);
      if (!me?.can_manage_roles) return fail(403, "forbidden");
      for (const [, view] of changes) {
        // Only a shared view can be a default: everyone has to be able to see where they start.
        if (view !== null && !(await tx.query("SELECT 1 FROM views WHERE id=$1 AND shared FOR UPDATE", [view])).length) return fail(400, "invalid_defaults");
      }
      const at = this.now();
      for (const [scope, view] of changes) {
        const [before] = await tx.query("SELECT view_id FROM view_defaults WHERE scope=$1", [scope]);
        if ((before?.view_id ?? null) === view) continue;
        if (view === null) await tx.run("DELETE FROM view_defaults WHERE scope=$1", [scope]);
        else await tx.run(`INSERT INTO view_defaults (scope, view_id, updated_by, updated_at) VALUES ($1,$2,$3,$4)
          ON CONFLICT (scope) DO UPDATE SET view_id=excluded.view_id, updated_by=excluded.updated_by, updated_at=excluded.updated_at`, [scope, view, identity.id, at]);
        await tx.run("INSERT INTO view_defaults_audit (actor_id, scope, previous_view, new_view, changed_at) VALUES ($1,$2,$3,$4,$5)", [identity.id, scope, before?.view_id ?? null, view, at]);
      }
      const defaults = Object.fromEntries((await tx.query("SELECT scope, view_id FROM view_defaults")).map(d => [d.scope, d.view_id]));
      return ok({ defaults: { installation: defaults.installation ?? null, roles: Object.fromEntries(this.roleIds.map(id => [id, defaults[`role:${id}`] ?? null])) } });
    });
  }
}
