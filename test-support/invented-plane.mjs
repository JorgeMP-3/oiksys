// An invented Plane for the tests of its tasks: the part of the public API of Plane Community 1.5.1 that they use, answering as
// its published source does (docs/contracts/oiksys-plane-tasks-v1.md, section 6). Nobody and nothing in it is real.
import { once } from "node:events";
import { createServer } from "node:http";

export const uuid = (kind, n) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GROUPS = { Pendiente: "backlog", "Por hacer": "unstarted", "En curso": "started", Hecha: "completed", Cancelada: "cancelled" };

/** A task of Plane with what it has when nobody says otherwise. `state`, by its name. */
export const task = (n, more = {}) => ({ id: uuid(7, n), name: `Tarea ${n}`, target_date: null, priority: "none", state: "Por hacer", assignees: [], updated_at: "2026-12-28T10:00:00.000000Z", created: n, archived: false, ...more });
/** A project of any size, with as many open tasks as it is said, spread over all of it. Each of `mine` ([account, how many]) has some of the open ones. */
export function largeProject(size, mine = [], open = size) {
  const part = (n) => Math.floor(n * open / size), tasks = Array.from({ length: size }, (_, n) => task(n + 1, part(n + 1) > part(n) ? {} : { state: "Hecha" })), going = tasks.filter(({ state }) => state !== "Hecha");
  for (const [account, many] of mine) for (let i = 0; i < many; i++) going[Math.floor((i + 0.5) * open / many)].assignees.push(account);
  return tasks;
}

/**
 * @param {{ workspace?: string, people?: { id: string, name?: string, email?: string, key: string }[], projects: Record<string, { members: Record<string, number>, tasks: object[] }>, perMinute?: number, now?: () => number }} o
 *   `members`, the role of each account: 20, 15 or 5, the guest, who only sees what they created
 */
export async function inventedPlane(t, { workspace = "demo", people = [], projects, perMinute = 60, now = Date.now }) {
  const asked = [], dead = new Set(), counted = new Map();
  /** `fault(request)`: for one request, a status, `hang` or `garbage` instead of its answer. `before(request)`: something that happens in Plane just before it. */
  const plane = { asked, projects, dead, fault: () => null, before: () => {}, most: 0, workspace };
  let open = 0;
  function answer(path, query, key) {
    const person = people.find((one) => one.key === key);
    // A key that no longer works is the same 403 as a project where one is not (Django REST framework, `handle_exception`).
    if (!person || dead.has(key)) return [403, { detail: "Given API token is not valid" }];
    const recent = (counted.get(key) ?? []).filter((at) => now() - at < 60_000);
    counted.set(key, [...recent, now()]);
    if (recent.length >= perMinute) return [429, { detail: "Request was throttled.", error_code: 5900 }];
    if (path === "/api/v1/users/me/") return [200, { id: person.id, email: person.email, display_name: person.name }];
    const [, space, id, one] = /^\/api\/v1\/workspaces\/([^/]+)\/projects\/([^/]+)\/work-items\/(?:([^/]+)\/)?$/.exec(path) ?? [], project = projects[id], role = project?.members[person.id];
    if (!space) return [404, { error: "Page not found." }];
    if (space !== workspace || !role) return [403, { detail: "You do not have permission to perform this action." }];
    const fields = query.get("fields")?.split(",").filter(Boolean), expands = query.get("expand")?.split(",") ?? [];
    const drawn = ({ created, archived, state, ...rest }) => { const all = { ...rest, state: state && (expands.includes("state") ? { id: uuid(9, 1), name: state, color: "#60646C", group: GROUPS[state] } : uuid(9, 1)) }; return fields ? Object.fromEntries(Object.entries(all).filter(([name]) => fields.includes(name))) : all; };
    const seen = project.tasks.filter((each) => !each.archived && (role !== 5 || each.created_by === person.id));
    if (one) { const found = seen.find((each) => each.id === one); return found ? [200, drawn(found)] : [404, { error: "The requested resource does not exist." }]; }
    const per = Number(query.get("per_page") ?? 1000), [size, page = 0] = (query.get("cursor") ?? `${per}:0:0`).split(":").map(Number);
    if (per > 1000 || size > 1000) return [400, { detail: "Invalid per_page value. Cannot exceed 1000." }];
    // It ignores a filter by person, as the real one does.
    const place = ({ state }) => (query.get("order_by") === "state__group" ? [...Object.keys(GROUPS), null].indexOf(state) : 0);
    const sorted = [...seen].sort((a, b) => place(a) - place(b) || b.created - a.created), results = sorted.slice(page * per, (page + 1) * per), next = sorted.length > (page + 1) * per;
    return [200, { grouped_by: null, sub_grouped_by: null, total_count: sorted.length, next_cursor: `${per}:${page + 1}:0`, prev_cursor: `${per}:${page - 1}:1`, next_page_results: next, prev_page_results: page > 0,
      count: results.length, total_pages: Math.ceil(sorted.length / per), total_results: sorted.length, extra_stats: null, results: results.map(drawn) }];
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://plane"), request = { method: req.method, path: url.pathname, page: Number(url.searchParams.get("cursor")?.split(":")[1] ?? 0), project: url.pathname.split("/projects/")[1]?.split("/")[0], key: req.headers["x-api-key"], n: asked.length };
    asked.push(request);
    plane.most = Math.max(plane.most, ++open);
    res.on("close", () => { open--; });
    await plane.before(request);
    const fault = plane.fault(request);
    if (fault === "hang") return;
    if (fault === "garbage") return res.writeHead(200, { "content-type": "application/json" }).end("<html>");
    const [status, body] = fault ? [fault, { detail: "fault" }] : req.method === "GET" ? answer(url.pathname, url.searchParams, req.headers["x-api-key"]) : [405, {}];
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  plane.address = await listening(t, server);
  return plane;
}

/** Puts a server in a port of its own and takes it away with the test. */
export async function listening(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  return "http://127.0.0.1:" + server.address().port;
}

/**
 * In the place of the way out (docs/contracts/oiksys-way-out-v1.md) until it is built: who is who, and the key of whoever asks.
 * It checks nothing of what the real one has to check. `accounts`: by person of OikSys, `{ account, state, until, key }`.
 */
export async function standInWayOut(t, plane, accounts) {
  const own = (res, status, code) => res.writeHead(status, { "content-type": "application/json", "x-oiksys-way-out": code }).end(JSON.stringify({ error: { code } }));
  return listening(t, createServer(async (req, res) => {
    const person = JSON.parse(Buffer.from((req.headers["x-oiksys-identity"] ?? "..").split(".")[1] || "e30", "base64url")).sub, one = accounts[person] ?? { state: "not_named" };
    if (one.down) return own(res, 503, "unavailable");
    if (req.url === "/_account") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ user_id: person, account: one.account ?? null, state: one.state, until: one.until ?? null }));
    if (one.state !== "connected") return own(res, 409, "no_key");
    const answer = await fetch(plane.address + req.url.slice("/out".length), { redirect: "manual", headers: { "x-api-key": one.key } }).catch(() => null);
    if (!answer) return own(res, 502, "outside_failed");
    // The real one asks whose the key is when Plane says no, once a minute at most: here, when the test says so.
    if (answer.status === 403 && one.notices) { one.state = "refused"; return own(res, 409, "no_key"); }
    res.writeHead(answer.status, { "content-type": "application/json" }).end(Buffer.from(await answer.arrayBuffer()));
  }));
}
