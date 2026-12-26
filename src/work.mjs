// The portal owns the personal marks. Only installations without Plane own the underlying to-dos.
import { createHash, randomUUID } from "node:crypto";
import { allowedClients, CLIENT_ID } from "./clients.mjs";
import { SERVICES, TIME_ZONE } from "./installation.mjs";
import { byClientName, LOCAL_CLIENT_READS } from "./my-clients.mjs";
import { REGISTRY } from "./permissions.mjs";
import { UUID } from "./roles.mjs";

const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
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
  ["GET", "/api/work/v1/done", "finished"],
  ["GET", "/api/work/v1/outcome", "outcome"],
  ["GET", "/api/work/v1/todos", "list"],
  ["POST", "/api/work/v1/todos", "create"],
  ["POST", "/api/work/v1/todos/:id/done", "done"],
  ["POST", "/api/work/v1/todos/:id/assign", "assign"],
  ["POST", "/api/work/v1/todos/:id/edit", "edit"],
  ["POST", "/api/work/v1/todos/:id/delete", "delete"],
  ["POST", "/api/work/v1/todo-notices/:id/seen", "seen"],
];
// Anything else in a body is refused: whoever sent it would believe that it was saved.
const EDITABLE = ["title", "note", "due", "client_id", "assignee_id"];
const FIELDS = {
  defer: ["until"], seen: ["seen"], create: ["request_id", ...EDITABLE], edit: ["revision", ...EDITABLE],
  done: ["revision", "done"], assign: ["revision", "person_id"], delete: ["revision"],
};
const acceptable = (action, body) => !!body && typeof body === "object" && !Array.isArray(body)
  && Object.keys(body).every(key => FIELDS[action].includes(key));
const routes = WORK_ROUTES.map(([method, pathname, action]) => ({ method, action, pattern: new URLPattern({ pathname }) }));

export async function dispatchWork(context, method, url, readBody) {
  let matched = false;
  for (const route of routes) {
    const match = route.pattern.exec({ pathname: url.pathname });
    if (!match) continue;
    matched = true;
    if (method !== route.method) continue;
    const { action } = route, { source, id: encoded } = match.pathname.groups;
    let id;
    try { id = action === "outcome" ? url.searchParams.get("id") ?? "" : encoded && decodeURIComponent(encoded); } catch { return invalid(); }
    if (source && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(source)) return invalid();
    if (id !== undefined && (!id.trim() || [...id].length > 512 || /[\x00-\x1f\x7f]/.test(id))) return invalid();
    const query = url.searchParams, client = query.get("client"), sent = query.get("sent") === "1";
    const asked = action === "outcome" ? { source: query.get("source"), id } : { source, id };
    if (action === "outcome" ? query.size !== 2 || !asked.source
      : query.size && !(action === "list" && query.size === 1 && (client !== null || sent))) return invalid();
    const write = method === "POST";
    return workRequest(context, { action, ...asked, write, client, sent }, write ? await readBody() : null);
  }
  return matched ? error(405, "method_not_allowed") : missing();
}

// Every recipient must be able to sign in, open Inicio and read the particular client.
// The three local grants are those of my-clients. Batch the directory so listing the
// team (or finding a replacement for somebody who left) takes a fixed number of queries.
// `left` has the deactivated accounts. Whoever is neither there nor in the map is only away.
async function directory(tx, { permissions, roles, issuer }, levels) {
  const members = await tx.query(`SELECT u.id, i.name, a.role FROM oiksys_users u
    JOIN local_membership m ON m.user_id=u.id AND m.member_type='team'
    JOIN oiksys_identities login ON login.user_id=u.id AND login.issuer=$1
    LEFT JOIN identities i ON i.user_id=u.id
    LEFT JOIN role_assignments a ON a.user_id=u.id
    WHERE u.status='active' AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=u.id)
    AND NOT EXISTS (SELECT 1 FROM oiksys_users d WHERE d.plane_user_id=u.id AND d.status='disabled')
    ORDER BY i.name, u.id`, [issuer]);
  const registry = await tx.query(REGISTRY);
  const { tree: templates, invalidRoles } = await permissions.templateRows(tx);
  const { tree, invalid } = await permissions.exceptionRows(tx);
  const unreadable = new Set(invalid.map(row => row.user_id));
  const team = new Map();
  team.left = new Set((await tx.query(`SELECT id FROM oiksys_users WHERE status='disabled'
    UNION SELECT plane_user_id FROM oiksys_users WHERE status='disabled'`)).map(row => row.id));
  for (const { id, name, role: assigned } of members) {
    const { role, is_owner } = roles.effectiveRole({ id }, assigned);
    if (!validId(id) || unreadable.has(id) || invalidRoles.has(role)
      || !roles.canSee({ role, is_guest: false }, "home", levels[role])) continue;
    const grants = permissions.teamPermissions(role, templates[role], tree[id]).permisos;
    const clients = new Set(LOCAL_CLIENT_READS.flatMap(app =>
      allowedClients(grants[app]?.leer, registry).clientes));
    // An address used as a name does not come out, here as in the rest of the portal.
    team.set(id, { id, name: name && !name.includes("@") ? name : id, clients, owner: is_owner });
  }
  return team;
}

const person = member => member ? { id: member.id, name: member.name } : null;
const eligible = (member, client) => !!member && (!client || member.clients.has(client));

function accessTo(team, me, row) {
  const client = row.client_id;
  if (!eligible(me, client)) return null;
  const able = id => eligible(team.get(id), client) ? team.get(id) : null;
  const created = row.created_by === me.id, gave = row.assigned_by === me.id;
  const assignee = able(row.assignee_id);
  // Unclaimed work goes back to its creator, and private work then to whoever sent it. With none of them, client work
  // returns to the client's readers. Private work waits for whoever is only away. An owner recovers it when
  // everybody in it has left, never before.
  const holder = assignee ?? able(row.created_by) ?? (client ? null : able(row.assigned_by));
  const abandoned = [row.created_by, row.assignee_id, row.assigned_by].every(id => !id || team.left.has(id));
  const mine = holder ? holder === me : !!client || (me.owner && abandoned);
  const sent = !!assignee && assignee !== me && (created || gave);
  // Whoever has just given it back can undo that while nobody else has touched it.
  const returned = !row.assignee_id && row.changed_by === me.id;
  const manage = mine || created || sent || returned;
  if (!client && !manage) return null;
  return { assignee: person(assignee), mine, sent, manage, erase: created };
}

const item = (row, access) => ({
  id: row.id, title: row.title, note: row.note, due: row.due, revision: row.revision, done: row.done,
  client: row.client_id ? { id: row.client_id, name: row.client_name } : null, assignee: access.assignee,
  can: ["done", "assign", ...(access.manage ? ["edit"] : []), ...(access.erase ? ["delete"] : [])],
});

const SELECT = `SELECT t.id, t.title, t.note, t.due::text AS due, t.done, t.revision, t.created_by,
    t.assignee_id, t.assigned_by, t.changed_by, t.done_by, t.done_at, t.client_id, c.name AS client_name
  FROM work_todos t LEFT JOIN oiksys_clients c ON c.id=t.client_id
  WHERE (t.client_id IS NULL OR c.state='active')`;

async function list(tx, team, me, client, sent) {
  if (client !== null && !me.clients.has(client)) return missing();
  const rows = await tx.query(SELECT + (sent ? " AND t.assignee_id<>$1 AND (t.created_by=$1 OR t.assigned_by=$1)" : client !== null ? " AND t.client_id=$1" :
    " AND NOT t.done AND (t.client_id IS NULL OR t.client_id = ANY($1))")
    + " ORDER BY t.due, t.id", [sent ? me.id : client ?? [...me.clients]]);
  const items = [];
  for (const row of rows) {
    const access = accessTo(team, me, row);
    if (access && (sent ? access.sent : client !== null || access.mine)) items.push(item(row, access));
  }
  if (sent || client !== null) return result({ items });
  return result({ items, notices: await notices(tx, team, me) });
}

const iso = ms => ms === null ? null : new Date(Number(ms)).toISOString();
const FINISHED_DAYS = 14, FINISHED_ROWS = 200;

/** What this person finished in the last two weeks and may still see, the latest first. */
async function finished(tx, team, me, now) {
  const rows = await tx.query(SELECT + ` AND t.done AND t.done_by=$1 AND t.done_at>$2
    ORDER BY t.done_at DESC, t.id LIMIT ${FINISHED_ROWS}`, [me.id, now - FINISHED_DAYS * 86400_000]);
  return result({ items: rows.filter(row => accessTo(team, me, row)).map(row => ({
    source: "todos", id: row.id, title: row.title, client: item(row, {}).client,
    done_at: iso(row.done_at), revision: row.revision, can: ["done"],
  })) });
}

/** Who finished something that no longer waits. What still waits, does not exist or is not theirs to see is the same 404. */
async function outcome(tx, team, me, { source, id }) {
  if (source !== "todos") return missing();
  const [row] = await tx.query(SELECT + " AND t.done AND t.id=$1", [id]);
  if (!row || !accessTo(team, me, row)) return missing();
  return result({ outcome: { source, id, title: row.title, client: item(row, {}).client, action: "done",
    by: person(team.get(row.done_by)), at: iso(row.done_at) } });
}

// A notice holds only references. Recheck the item, recipient and assignment before
// returning its current contents, even if an old tab still knows the notice ID.
function currentNotice(team, me, row) {
  const access = accessTo(team, me, row);
  if (!access || (row.kind === "assigned" ? row.done || row.assignee_id !== me.id
    : !row.done || ![row.created_by, row.assigned_by].includes(me.id))) return null;
  return { id: row.notice_id, kind: row.kind, from: person(team.get(row.actor_id)), item: item(row, access),
    at: iso(row.notice_at), seen: row.seen, can: ["seen"] };
}

const NOTICES = `SELECT todo.*, n.id AS notice_id, n.kind, n.actor_id, n.seen, n.created_at AS notice_at FROM (${SELECT}) todo
  JOIN work_todo_notices n ON n.todo_id=todo.id WHERE n.user_id=$1`;

async function notices(tx, team, me) {
  return (await tx.query(NOTICES + " ORDER BY n.id", [me.id])).map(row => currentNotice(team, me, row)).filter(Boolean);
}

async function seen(tx, team, me, id, body) {
  if (typeof body.seen !== "boolean") return invalid();
  const [row] = await tx.query(NOTICES + " AND n.id=$2 FOR UPDATE OF n", [me.id, id]);
  if (!row || !currentNotice(team, me, row)) return missing();
  await tx.run("UPDATE work_todo_notices SET seen=$1 WHERE id=$2", [body.seen, id]);
  return result({ id, revision: null });
}

async function notify(tx, now, actor, itemId, kind, ...recipients) {
  await tx.run("DELETE FROM work_todo_notices WHERE todo_id=$1", [itemId]);
  for (const recipient of new Set(recipients)) if (recipient && recipient !== actor) {
    await tx.run(`INSERT INTO work_todo_notices (id,todo_id,user_id,actor_id,kind,created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
      [randomUUID(), itemId, recipient, actor, kind, now]);
  }
}

function fields(body) {
  const { title, note = "", due = null, client_id: client = null, assignee_id: to = null } = body;
  if (typeof title !== "string" || !title.trim() || [...title.trim()].length > 200 || !title.isWellFormed()
    || /[\x00-\x1f\x7f]/.test(title) || !(due === null || validDay(due))
    || typeof note !== "string" || !note.isWellFormed() || note.includes("\0") || [...note].length > 2000
    || !(client === null || (typeof client === "string" && CLIENT_ID.test(client)))
    || !(to === null || validId(to))) return null;
  return { title: title.trim(), note, due, client, to };
}

async function create(tx, team, me, body, now) {
  const values = fields(body);
  if (!values || (body.request_id !== undefined && !validId(body.request_id))) return invalid();
  const { title, note, due, client, to } = values;
  const request = body.request_id?.toLowerCase();
  if (request) {
    const fingerprint = createHash("sha256").update(JSON.stringify(values)).digest("hex");
    // Reserve the attempt before inserting. A concurrent retry waits for the winner's
    // transaction, including the row and its notice. A rollback leaves no reservation.
    const first = await tx.run(`INSERT INTO work_todo_requests (user_id,request_id,fingerprint)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [me.id, request, fingerprint]);
    if (!first) {
      // What was saved is answered as it is now, before looking at whether it could be created again today.
      const [saved] = await tx.query("SELECT fingerprint,todo_id FROM work_todo_requests WHERE user_id=$1 AND request_id=$2", [me.id, request]);
      if (saved.fingerprint !== fingerprint) return invalid();
      const [row] = await tx.query(SELECT + " AND t.id=$1 FOR SHARE OF t", [saved.todo_id]);
      const access = row && accessTo(team, me, row);
      return access ? result({ item: item(row, access) }) : missing();
    }
  }
  const refused = !eligible(me, client) ? missing() : to && !eligible(team.get(to), client) ? unavailable() : null;
  if (refused) {
    // Nothing was saved, so the same attempt can still succeed later.
    if (request) await tx.run("DELETE FROM work_todo_requests WHERE user_id=$1 AND request_id=$2", [me.id, request]);
    return refused;
  }
  const id = randomUUID();
  await tx.run(`INSERT INTO work_todos (id,title,note,due,client_id,assignee_id,created_by,changed_by,assigned_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8)`, [id, title, note, due, client, to, me.id, to ? me.id : null]);
  if (request) await tx.run("UPDATE work_todo_requests SET todo_id=$1 WHERE user_id=$2 AND request_id=$3", [id, me.id, request]);
  if (to) await notify(tx, now, me.id, id, "assigned", to);
  const [row] = await tx.query(SELECT + " AND t.id=$1", [id]);
  return result({ item: item(row, accessTo(team, me, row)) }, 201);
}

async function edit(tx, team, me, row, shown, body, now) {
  const values = fields({ ...row, assignee_id: shown, ...body });
  if (!values || Object.keys(body).length < 2) return invalid();
  const { title, note, due, client, to } = values;
  if (!eligible(me, client)) return missing();
  const moved = client !== row.client_id;
  if (moved && me.id !== row.created_by) {
    // Only the creator can change whether the note is private or shared with a client's readers.
    if (!row.client_id || !client) return forbidden();
    // Losing access to the old client or to Inicio does not mean the creator has left.
    if (!team.left.has(row.created_by) && !eligible(team.get(row.created_by), client)) return forbidden();
  }
  // Somebody who is away is not on the page, so what it sends says nothing about them. They keep
  // the work until it moves to another client or to another person.
  const assignee = moved || to !== shown ? to : row.assignee_id;
  if (to && !eligible(team.get(to), client)) return unavailable();
  const sender = assignee === row.assignee_id ? row.assigned_by : assignee && me.id;
  await tx.run(`UPDATE work_todos SET title=$1,note=$2,due=$3,client_id=$4,assignee_id=$5,
    assigned_by=$6,changed_by=$7,revision=revision+1 WHERE id=$8`, [title, note, due, client, assignee, sender, me.id, row.id]);
  if (moved || assignee !== row.assignee_id) await notify(tx, now, me.id, row.id, "assigned", row.done ? null : assignee);
  const [updated] = await tx.query(SELECT + " AND t.id=$1", [row.id]);
  const access = accessTo(team, me, updated);
  return result({ id: row.id, revision: updated.revision, ...(access && { item: item(updated, access) }) });
}

async function change(tx, team, me, { action, id }, body, now) {
  if (!Number.isSafeInteger(body.revision) || body.revision < 1 ||
    (action === "done" && typeof body.done !== "boolean") ||
    (action === "assign" && body.person_id !== null && !validId(body.person_id))) return invalid();
  const [row] = await tx.query(SELECT + " AND t.id=$1 FOR UPDATE OF t", [id]);
  const access = row && accessTo(team, me, row);
  if (!access) return missing();
  if ((action === "edit" && !access.manage) || (action === "delete" && !access.erase)) return forbidden();
  if (row.revision !== body.revision) {
    const by = team.get(row.changed_by);
    return { status: 409, body: { error: { code: "changed", ...(by && by.name !== by.id && { by: by.name }) }, item: {
      ...item(row, access), people: access.assignee ? [access.assignee] : [],
    } } };
  }
  if (action === "edit") return edit(tx, team, me, row, access.assignee?.id ?? null, body, now);
  if (action === "delete") {
    await tx.run("DELETE FROM work_later WHERE source='todos' AND item_id=$1", [id]);
    await tx.run("DELETE FROM work_todos WHERE id=$1", [id]);
  } else if (action === "assign") {
    const to = body.person_id;
    if (to && !eligible(team.get(to), row.client_id)) return unavailable();
    if (to === row.assignee_id) return result({ id, revision: row.revision });
    await tx.run(`UPDATE work_todos SET assignee_id=$1, assigned_by=$2, changed_by=$3,
      revision=revision+1 WHERE id=$4`, [to, to ? me.id : null, me.id, id]);
    await notify(tx, now, me.id, id, "assigned", row.done ? null : to);
  } else {
    // Whoever says it again has not finished it: who did, and when, stays.
    if (body.done === row.done) return result({ id, revision: row.revision });
    // Deactivating somebody releases their open work. What they had finished is released on reopening it.
    const assignee = !body.done && team.left.has(row.assignee_id) ? null : row.assignee_id;
    await tx.run("UPDATE work_todos SET done=$1,done_by=$2,done_at=$3,assignee_id=$4,changed_by=$5,revision=revision+1 WHERE id=$6",
      [body.done, body.done ? me.id : null, body.done ? now : null, assignee, me.id, id]);
    await notify(tx, now, me.id, id, "completed", ...(body.done ? [row.assigned_by, row.created_by] : []));
  }
  return result({ id, revision: row.revision + 1 });
}

async function marks(tx, userId, today, team) {
  const rows = await tx.query(`SELECT source, item_id AS id, until_day::text AS until FROM work_later
    WHERE user_id=$1 AND until_day>$2 ORDER BY source,item_id`, [userId, today]);
  if (!rows.some(row => row.source === "todos")) return result({ items: rows });
  const mine = new Set();
  if (team) {
    const open = await tx.query(SELECT + ` AND NOT t.done AND t.id IN
      (SELECT item_id FROM work_later WHERE user_id=$1 AND source='todos' AND until_day>$2)`, [userId, today]);
    for (const row of open) if (accessTo(team, team.get(userId), row)?.mine) mine.add(row.id);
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
  const { db, now, identity, roles, sectionAccess, permissions, authorized } = context;
  const { action, source, write, client } = route;
  if (identity.is_guest !== false) return forbidden();
  if (SERVICES.plane && (source === "todos" || !["later", "defer"].includes(action))) return missing();
  if (write && !acceptable(action, body)) return invalid();
  let committing = false;
  try {
    return await db.tx(async tx => {
      // The same order as Administration. Shared locks let unrelated work proceed.
      if (write) {
        // An invitation holds the first lock while the accounts service answers. Refuse soon and unsaved, instead
        // of keeping every connection of the portal waiting for it.
        await tx.query("SET LOCAL lock_timeout = '2s'");
        await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('bff.ajustes'))");
        await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('oiksys.identity-map'))");
        if (!await authorized(tx)) return forbidden();
      } else await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const levels = await sectionAccess.matrix(tx);
      const actor = await permissions.person(identity.id, tx);
      if (actor?.member_type !== "team" || !roles.canSee({ role: actor.role, is_guest: false }, "home", levels[actor.role])) return forbidden();
      const today = workDay(now());
      let team, me;
      if (!SERVICES.plane && (action !== "defer" || source === "todos")) {
        await permissions.checkCatalogue(identity.id, tx);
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
      if (action === "list") return list(tx, team, me, client, route.sent);
      if (action === "finished") return finished(tx, team, me, now());
      if (action === "outcome") return outcome(tx, team, me, route);
      if (action === "later") return marks(tx, identity.id, today, team);
      const answer = action === "defer" ? await defer(tx, identity.id, today, team, route, body)
        : action === "create" ? await create(tx, team, me, body, now())
        : action === "seen" ? await seen(tx, team, me, route.id, body) : await change(tx, team, me, route, body, now());
      committing = answer.status < 300;
      return answer;
    });
  } catch {
    return error(503, committing ? "result_unknown" : "unavailable");
  }
}
