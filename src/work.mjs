// The portal owns the personal marks. Only installations without Plane own the underlying to-dos.
import { randomUUID } from "node:crypto";
import { allowedClients, CLIENT_ID } from "./clientes.mjs";
import { SERVICES, SITE } from "./installation.mjs";
import { byClientName, LOCAL_CLIENT_READS } from "./my-clients.mjs";
import { REGISTRY } from "./permisos.mjs";
import { UUID } from "./roles.mjs";

const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: SITE.installation.timeZone ?? "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
});
export const workDay = now => day.format(now);
const validDay = date => typeof date === "string" && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const validId = id => typeof id === "string" && UUID.test(id);
const result = (data, status = 200) => ({ status, body: { schema_version: "oiksys-work.v1", ...data } });
const error = (status, code) => ({ status, body: { error: { code } } });
const missing = () => error(404, "not_found");
const invalid = () => error(422, "invalid_request");
const forbidden = () => error(403, "forbidden");
const unavailable = () => error(403, "recipient_unavailable");

// Keep the item a single encoded segment until after matching. A slash inside an
// external ID must not change the source or the operation.
export const WORK_ROUTES = [
  ["GET", "/api/work/v1/later", "later"],
  ["POST", "/api/work/v1/:source/:id/later", "defer"],
  ["GET", "/api/work/v1/people", "people"],
  ["GET", "/api/work/v1/todos", "list"],
  ["POST", "/api/work/v1/todos", "create"],
  ["POST", "/api/work/v1/todos/:id/done", "done"],
  ["POST", "/api/work/v1/todos/:id/assign", "assign"],
];
const routes = WORK_ROUTES.map(([method, pathname, action]) => ({ method, action, pattern: new URLPattern({ pathname }) }));

export async function dispatchWork(context, method, url, readBody) {
  let matched = false;
  for (const route of routes) {
    const match = route.pattern.exec({ pathname: url.pathname });
    if (!match) continue;
    matched = true;
    if (method !== route.method) continue;
    const { action } = route, { source, id: encoded } = match.pathname.groups;
    const id = encoded && decodeURIComponent(encoded);
    if (source && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(source)) return invalid();
    if (id !== undefined && (!id.trim() || [...id].length > 512 || /[\x00-\x1f\x7f]/.test(id))) return invalid();
    const query = url.searchParams, client = query.get("client");
    if (query.size && !(action === "list" && query.size === 1 && client !== null)) return invalid();
    const write = method === "POST";
    return workRequest(context, { action, source, id, write, client }, write ? await readBody() : null);
  }
  return matched ? error(405, "method_not_allowed") : missing();
}

// Every recipient must be able to sign in, open Inicio and read the particular client.
// The three local grants are those of my-clients. Batch the directory so listing the
// team (or finding a replacement for somebody who left) takes a fixed number of queries.
async function directory(tx, { permisos, roles, issuer }, levels) {
  const members = await tx.query(`SELECT u.id, i.name, a.role FROM oiksys_users u
    JOIN local_membership m ON m.user_id=u.id AND m.member_type='team'
    JOIN oiksys_identities login ON login.user_id=u.id AND login.issuer=$1
    LEFT JOIN identities i ON i.user_id=u.id
    LEFT JOIN role_assignments a ON a.user_id=u.id
    WHERE u.status='active' AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=u.id)
    AND NOT EXISTS (SELECT 1 FROM oiksys_users d WHERE d.plane_user_id=u.id AND d.status='disabled')
    ORDER BY i.name, u.id`, [issuer]);
  const registry = await tx.query(REGISTRY);
  const templates = await permisos.templates(tx), { tree, invalid } = await permisos.exceptionRows(tx);
  const unreadable = new Set(invalid.map(row => row.user_id));
  const team = new Map();
  for (const { id, name, role: assigned } of members) {
    const { role, is_owner } = roles.effectiveRole({ id }, assigned);
    if (!validId(id) || unreadable.has(id) || !roles.canSee({ role, is_guest: false }, "home", levels[role])) continue;
    const grants = permisos.teamPermissions(role, templates[role], tree[id]).permisos;
    const clients = new Set(LOCAL_CLIENT_READS.flatMap(app =>
      allowedClients(grants[app]?.leer, registry).clientes));
    team.set(id, { id, name: name || id, clients, owner: is_owner });
  }
  return team;
}

const person = member => member ? { id: member.id, name: member.name } : null;
const eligible = (member, client) => !!member && (!client || member.clients.has(client));

function accessTo(team, me, row) {
  const client = row.client_id;
  if (!eligible(me, client)) return null;
  const assigned = team.get(row.assignee_id);
  const assignee = eligible(assigned, client) ? assigned : null;
  const creator = team.get(row.created_by);
  // Unclaimed work goes to its creator. If neither person can open it, client work
  // returns to the client's readers. Private work can only fall back to an owner.
  const recovery = !assignee && !eligible(creator, client) && (client || me.owner);
  if (!client && !recovery && row.created_by !== me.id && assignee !== me) return null;
  return { assignee: person(assignee), mine: assignee ? assignee === me : creator === me || recovery };
}

const item = (row, access) => ({
  id: row.id, title: row.title, note: row.note, due: row.due, revision: row.revision, done: row.done,
  client: row.client_id ? { id: row.client_id, name: row.client_name } : null,
  assignee: access.assignee, can: ["done", "assign"],
});

const SELECT = `SELECT t.id, t.title, t.note, t.due::text AS due, t.done, t.revision, t.created_by,
    t.assignee_id, t.changed_by, t.client_id, c.name AS client_name
  FROM work_todos t LEFT JOIN oiksys_clients c ON c.id=t.client_id
  WHERE (t.client_id IS NULL OR c.state='active')`;

async function list(tx, team, me, client) {
  if (client !== null && !me.clients.has(client)) return missing();
  const rows = await tx.query(SELECT + (client !== null ? " AND t.client_id=$1" :
    " AND NOT t.done AND (t.client_id IS NULL OR t.client_id = ANY($1))")
    + " ORDER BY t.due, t.id", [client ?? [...me.clients]]);
  const items = [];
  for (const row of rows) {
    const access = accessTo(team, me, row);
    if (access && (client !== null || access.mine)) items.push(item(row, access));
  }
  return result({ items });
}

async function create(tx, team, me, body) {
  const { title, due = null, client_id: client = null, assignee_id: to = null } = body;
  if (typeof title !== "string" || !title.trim() || [...title.trim()].length > 200 || !title.isWellFormed()
    || /[\x00-\x1f\x7f]/.test(title) || !(due === null || validDay(due))
    || !(client === null || (typeof client === "string" && CLIENT_ID.test(client)))
    || !(to === null || validId(to))) return invalid();
  if (!eligible(me, client)) return missing();
  if (to && !eligible(team.get(to), client)) return unavailable();
  const id = randomUUID();
  await tx.run(`INSERT INTO work_todos (id,title,due,client_id,assignee_id,created_by,changed_by)
    VALUES ($1,$2,$3,$4,$5,$6,$6)`, [id, title.trim(), due, client, to, me.id]);
  const [row] = await tx.query(SELECT + " AND t.id=$1", [id]);
  return result({ item: item(row, accessTo(team, me, row)) }, 201);
}

async function change(tx, team, me, { action, id }, body) {
  const done = action === "done";
  if (!Number.isSafeInteger(body.revision) || body.revision < 1 ||
    (done ? typeof body.done !== "boolean" : !validId(body.person_id))) return invalid();
  const [row] = await tx.query(SELECT + " AND t.id=$1 FOR UPDATE OF t", [id]);
  const access = row && accessTo(team, me, row);
  if (!access) return missing();
  if (row.revision !== body.revision) {
    const by = team.get(row.changed_by)?.name;
    return { status: 409, body: { error: { code: "changed", by }, item: {
      title: row.title, due: row.due, revision: row.revision, people: access.assignee ? [access.assignee] : [],
    } } };
  }
  if (!done && !eligible(team.get(body.person_id), row.client_id)) return unavailable();
  const [updated] = await tx.query(`UPDATE work_todos SET ${done ? "done" : "assignee_id"}=$1,
    revision=revision+1, changed_by=$2 WHERE id=$3 RETURNING revision`, [done ? body.done : body.person_id, me.id, id]);
  return result({ id, revision: updated.revision });
}

async function marks(tx, userId, today, team) {
  const rows = await tx.query(`SELECT source, item_id AS id, until_day::text AS until FROM work_later
    WHERE user_id=$1 AND until_day>$2 ORDER BY source,item_id`, [userId, today]);
  if (!rows.some(row => row.source === "todos")) return result({ items: rows });
  const mine = new Set();
  if (team) {
    const todos = await tx.query(SELECT + ` AND NOT t.done AND t.id IN
      (SELECT item_id FROM work_later WHERE user_id=$1 AND source='todos' AND until_day>$2)`, [userId, today]);
    for (const row of todos) if (accessTo(team, team.get(userId), row)?.mine) mine.add(row.id);
  }
  return result({ items: rows.filter(row => row.source !== "todos" || mine.has(row.id)) });
}

async function defer(tx, userId, today, team, { source, id }, { until }) {
  if (until !== null && (!validDay(until) || until <= today)) return invalid();
  let revision = null;
  if (source === "todos") {
    const [row] = await tx.query(SELECT + " AND t.id=$1 AND NOT t.done FOR SHARE OF t", [id]);
    if (!row || !accessTo(team, team.get(userId), row)?.mine) return missing();
    revision = row.revision;
  }
  // An external key is opaque. Never probe another application or infer that the item exists.
  if (until === null) await tx.run("DELETE FROM work_later WHERE user_id=$1 AND source=$2 AND item_id=$3", [userId, source, id]);
  else await tx.run(`INSERT INTO work_later (user_id,source,item_id,until_day) VALUES ($1,$2,$3,$4)
    ON CONFLICT (user_id,source,item_id) DO UPDATE SET until_day=excluded.until_day`, [userId, source, id, until]);
  return result({ id, revision });
}

async function workRequest(context, route, body) {
  const { db, now, identity, roles, sectionAccess, permisos, authorized } = context;
  const { action, source, write, client } = route;
  if (identity.is_guest !== false) return forbidden();
  if (SERVICES.plane && (source === "todos" || !["later", "defer"].includes(action))) return missing();
  if (write && (!body || typeof body !== "object" || Array.isArray(body))) return invalid();
  let committing = false;
  try {
    return await db.tx(async tx => {
      // The same order as Administration. Shared locks let unrelated work proceed.
      if (write) {
        await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('bff.ajustes'))");
        await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('oiksys.identity-map'))");
        if (!await authorized(tx)) return forbidden();
      } else await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const levels = await sectionAccess.matrix(tx);
      const actor = await permisos.person(identity.id, tx);
      if (actor?.member_type !== "team" || !roles.canSee({ role: actor.role, is_guest: false }, "home", levels[actor.role])) return forbidden();
      const today = workDay(now());
      let team, me;
      if (!SERVICES.plane && (action !== "defer" || source === "todos")) {
        await permisos.comprobarCatalogo(identity.id, tx);
        team = await directory(tx, context, levels);
        me = team.get(identity.id);
        if (!me) return forbidden();
      }
      if (action === "people") {
        const clients = (await tx.query("SELECT id,name FROM oiksys_clients WHERE state='active'"))
          .filter(row => me.clients.has(row.id)).sort(byClientName).map(row => row.id);
        return result({ people: [...team.values()].map(member => ({
          ...person(member), client_ids: clients.filter(id => member.clients.has(id)),
        })) });
      }
      if (action === "list") return list(tx, team, me, client);
      if (action === "later") return marks(tx, identity.id, today, team);
      const answer = action === "defer" ? await defer(tx, identity.id, today, team, route, body)
        : action === "create" ? await create(tx, team, me, body) : await change(tx, team, me, route, body);
      committing = answer.status < 300;
      return answer;
    });
  } catch {
    return error(503, committing ? "result_unknown" : "unavailable");
  }
}
