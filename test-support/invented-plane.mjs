// An invented Plane for the tests of its tasks: the part of the public API of Plane Community 1.5.1 that they use, answering as
// its published source does (docs/contracts/oiksys-plane-tasks-v1.md, section 6). Nobody and nothing in it is real.
import { once } from "node:events";
import { createServer } from "node:http";

export const uuid = (kind, n) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GROUPS = { Pendiente: "backlog", "Por hacer": "unstarted", "En curso": "started", Hecha: "completed", Cancelada: "cancelled", Archivada: "completed" };
/** The states of a project when nobody says otherwise, and the identifier of each one: the same in every project here. */
const STATES = ["Pendiente", "Por hacer", "En curso", "Hecha", "Cancelada"];
export const stateId = (name) => uuid(9, Object.keys(GROUPS).indexOf(name) + 1);

/** A task of Plane with what it has when nobody says otherwise. `state`, by its name. */
export const task = (n, more = {}) => ({ id: uuid(7, n), name: `Tarea ${n}`, target_date: null, priority: "none", state: "Por hacer", assignees: [], updated_at: "2026-12-28T10:00:00.000000Z", created: n, archived: false, ...more });
/** The short name of a project, in capitals. */
export const shortName = (project) => "P" + project.slice(0, 8).replace(/^0+/, "") + project.slice(-2);
/** A project of any size, with as many open tasks as it is said, spread over all of it. Each of `mine` ([account, how many]) has some of the open ones. */
export function largeProject(size, mine = [], open = size) {
  const part = (n) => Math.floor(n * open / size), tasks = Array.from({ length: size }, (_, n) => task(n + 1, part(n + 1) > part(n) ? {} : { state: "Hecha" })), going = tasks.filter(({ state }) => state !== "Hecha");
  for (const [account, many] of mine) for (let i = 0; i < many; i++) going[Math.floor((i + 0.5) * open / many)].assignees.push(account);
  return tasks;
}

/**
 * @param {{ workspace?: string, people?: { id: string, name?: string, email?: string, key: string }[], projects: Record<string, { members: Record<string, number>, guest_view_all_features?: boolean, reported?: object, left?: string[], tasks: object[], states?: string[], labels?: Record<string, string>, normally?: string }>, perMinute?: number, now?: () => number }} o
 *   `members`, the role of each account: 20, 15 or 5, the guest, who only sees what they created unless `guest_view_all_features` is true.
 *   `reported` changes only what Plane says in the project list. `left`, those of them who
 *   are no longer active, whom Plane goes on giving; `states`, by their names; `labels`, the identifier of each one by its name; `normally`, the account that
 *   gets what is created without anybody; `builds`, its version, if projects and labels can also be made and taken away in it. Of the people, `bot`, and `whole`, the name that is not the one that is seen
 */
export async function inventedPlane(t, { workspace = "demo", people = [], projects, perMinute = 60, now = Date.now, builds = null }) {
  const asked = [], dead = new Set(), counted = new Map();
  /** `fault(request)`: for one request, a status, `hang` or `garbage` instead of its answer; `lost`, it does what it is asked and does not answer. `before(request)`: something that happens in Plane just before it, and `after(request)`, between what it does or reads and its answer. */
  const plane = { asked, projects, people, dead, fault: () => null, before: () => {}, after: () => {}, most: 0, workspace };
  let open = 0;
  let changes = 0;
  function answer(path, query, key, change, method) {
    const person = people.find((one) => one.key === key);
    // A key that no longer works is the same 403 as a project where one is not (Django REST framework, `handle_exception`).
    if (!person || dead.has(key)) return [403, { detail: "Given API token is not valid" }];
    const recent = (counted.get(key) ?? []).filter((at) => now() - at < 60_000);
    counted.set(key, [...recent, now()]);
    if (recent.length >= perMinute) return [429, { detail: "Request was throttled.", error_code: 5900 }];
    if (path === "/api/v1/users/me/") return [200, { id: person.id, email: person.email, display_name: person.name }];
    if (method === "GET" && path === "/api/v1/workspaces/" + workspace + "/projects/" && query.get("fields") === "id,member_role,guest_view_all_features") {
      const results = Object.entries(projects).filter(([, p]) => p.members[person.id] && !p.left?.includes(person.id))
        .map(([id, p]) => ({ id, member_role: p.members[person.id], guest_view_all_features: p.guest_view_all_features ?? false, ...p.reported }));
      return [200, { results, next_page_results: false, total_count: results.length }];
    }
    if (path === "/api/v1/workspaces/" + workspace + "/members-lite/" && method === "GET") {
      const results = people.map(({ id, email, active = true }) => ({ id, email, is_active: active }));
      return [200, { results, next_page_results: false, total_count: results.length }];
    }
    const [, , built, part] = builds ? /^\/api\/v1\/workspaces\/([^/]+)\/projects\/(?:([^/]+)\/(labels\/)?)?$/.exec(path) ?? [] : [];
    if (builds && method === "POST" && path.endsWith("/projects/")) { const id = uuid(5, ++changes); projects[id] = { members: { [person.id]: 20 }, tasks: [], labels: {}, short: change.identifier }; return [201, { id, ...change }]; }
    if (built && part && method === "POST") { const id = uuid(6, ++changes); projects[built].labels[change.name] = id; return [201, { id }]; }
    if (built && !part && method === "DELETE") { delete projects[built]; return [204, undefined]; }
    const [, space, id, what, one] = /^\/api\/v1\/workspaces\/([^/]+)\/projects\/([^/]+)\/(work-items|states|labels|project-members-lite)\/(?:([^/]+)\/)?$/.exec(path) ?? [], project = projects[id], active = (account) => (project?.left?.includes(account) ? 0 : project?.members[account] ?? 0), role = active(person.id);
    if (!space) return [404, { error: "Page not found." }];
    if (space !== workspace || !role) return [403, { detail: "You do not have permission to perform this action." }];
    const fields = query.get("fields")?.split(",").filter(Boolean), expands = query.get("expand")?.split(",") ?? [];
    const named = Object.entries(project.labels ?? {});
    const assignee = (id) => {
      const { name = "", whole = name, email = "" } = people.find(one => one.id === id) ?? {};
      return { id, first_name: whole, last_name: "", display_name: name, email, avatar: "", avatar_url: null };
    };
    const drawn = ({ created, archived, state, external, ...rest }) => { const all = { parent: null, completed_at: null, description_html: "<p></p>", ...rest,
      assignees: expands.includes("assignees") ? rest.assignees.map(assignee) : rest.assignees, sequence_id: created, project: expands.includes("project") ? { id, identifier: project.short ?? shortName(id) } : id, labels: (rest.labels ?? []).map((name) => (expands.includes("labels") ? { id: project.labels[name], name, color: "#60646C" } : project.labels[name])), state: state && (expands.includes("state") ? { id: stateId(state), name: state, color: "#60646C", group: GROUPS[state] } : stateId(state)) }; return fields ? Object.fromEntries(Object.entries(all).filter(([name]) => fields.includes(name))) : all; };
    if (what === "states") { const all = project.states ?? STATES; return [200, { grouped_by: null, total_count: all.length, next_page_results: false, results: all.map((name) => ({ id: stateId(name), name, group: GROUPS[name], default: name === "Pendiente" })) }]; }
    if (what === "labels") return [200, { grouped_by: null, total_count: named.length, next_page_results: false, results: named.map(([name, id]) => ({ id, name, color: "#60646C" })) }];
    if (what === "project-members-lite") { const all = Object.entries(project.members); return [200, { grouped_by: null, total_count: all.length, next_page_results: false, results: all.map(([account, one]) => { const { name = "", whole = name, email = "", bot = false } = people.find(({ id }) => id === account) ?? {}; return { id: account, first_name: whole, last_name: "", email, avatar: "", avatar_url: null, display_name: name, role: one, is_active: active(account) > 0, is_bot: bot }; }) }]; }
    if (!one && method === "POST") {
      if (role === 5) return [403, { detail: "You do not have permission to perform this action." }];
      const strangers = (change.assignees ?? []).filter((account) => active(account) < 15), foreign = (change.labels ?? []).filter((id) => !named.some(([, own]) => own === id));
      if (strangers.length || foreign.length) return [400, { non_field_errors: [strangers.length ? `Assignees ${JSON.stringify(strangers)} are not active members of this project` : `Labels ${JSON.stringify(foreign)} do not belong to this project`] }];
      if (!change.name || [...change.name].length > 255) return [400, { name: ["Ensure this field has no more than 255 characters."] }];
      if (change.parent && !project.tasks.some(({ id }) => id === change.parent)) return [400, { non_field_errors: ["Parent is not valid issue_id please pass a valid issue_id"] }];
      const first = change.external_id && project.tasks.find(({ external }) => external === change.external_source + " " + change.external_id);
      if (first) return [409, { error: "Issue with the same external id and external source already exists", id: first.id }];
      const { external_source, external_id, labels = [], assignees = [], ...rest } = change, n = 9000 + ++changes;
      const made = { ...task(n, { name: "", parent: null, ...rest }), created: Math.max(0, ...project.tasks.map((each) => each.created)) + 1, state: (project.states ?? STATES)[0], external: external_source + " " + external_id, created_by: person.id,
        labels: labels.map((id) => named.find(([, own]) => own === id)[0]), assignees: assignees.length ? assignees : project.normally ? [project.normally] : [] };
      project.tasks.push(made);
      return [201, drawn(made)];
    }
    const outer = !one && query.get("external_id");
    if (outer) { const found = project.tasks.find(({ external }) => external === query.get("external_source") + " " + outer); return found ? [200, drawn(found)] : [404, { error: "The requested resource does not exist." }]; }
    const seen = project.tasks.filter((each) => !each.archived && (role !== 5 || project.guest_view_all_features === true || each.created_by === person.id));
    if (one) {
      const found = seen.find((each) => each.id === one);
      if (!found) return [404, { error: "The requested resource does not exist." }];
      if (!change) return [200, drawn(found)];
      if (role === 5) return [403, { detail: "You do not have permission to perform this action." }];
      const state = "state" in change ? (project.states ?? STATES).find((name) => stateId(name) === change.state) : found.state;
      if (!state) return [400, { state: ["Invalid pk - object does not exist."] }];
      const strangers = (change.assignees ?? []).filter((account) => active(account) < 15);
      if (strangers.length) return [400, { non_field_errors: [`Assignees ${JSON.stringify(strangers)} are not active members of this project`] }];
      // The date moves with each change.
      Object.assign(found, { state, ...("state" in change ? { completed_at: GROUPS[state] === "completed" ? new Date(now()).toISOString() : null } : {}), updated_at: `2026-12-28T11:00:00.${String(++changes).padStart(6, "0")}Z`, updated_by: person.id, ...("assignees" in change ? { assignees: change.assignees } : {}), ...("target_date" in change ? { target_date: change.target_date } : {}) });
      return [200, drawn(found)];
    }
    const per = Number(query.get("per_page") ?? 1000), [size, page = 0] = (query.get("cursor") ?? `${per}:0:0`).split(":").map(Number);
    if (per > 1000 || size > 1000) return [400, { detail: "Invalid per_page value. Cannot exceed 1000." }];
    // It ignores a filter by person, as the real one does.
    const place = ({ state }) => (query.get("order_by") === "state__group" ? [...Object.keys(GROUPS), null].indexOf(state) : 0);
    const sorted = [...seen].sort((a, b) => place(a) - place(b) || b.created - a.created), results = sorted.slice(page * per, (page + 1) * per), next = sorted.length > (page + 1) * per;
    return [200, { grouped_by: null, sub_grouped_by: null, total_count: sorted.length, next_cursor: `${per}:${page + 1}:0`, prev_cursor: `${per}:${page - 1}:1`, next_page_results: next, prev_page_results: page > 0,
      count: results.length, total_pages: Math.ceil(sorted.length / per), total_results: sorted.length, extra_stats: null, results: results.map(drawn) }];
  }
  const server = createServer(async (req, res) => {
    if (builds && req.url === "/api/instances/") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ instance: { current_version: builds } }));
    const url = new URL(req.url, "http://plane"), request = { method: req.method, path: url.pathname, query: url.search.slice(1), page: Number(url.searchParams.get("cursor")?.split(":")[1] ?? 0), project: url.pathname.split("/projects/")[1]?.split("/")[0], key: req.headers["x-api-key"], n: asked.length };
    asked.push(request);
    if (["PATCH", "POST"].includes(req.method)) { let text = ""; for await (const chunk of req) text += chunk; Object.assign(request, { text, type: req.headers["content-type"] }); }
    plane.most = Math.max(plane.most, ++open);
    res.on("close", () => { open--; });
    await plane.before(request);
    const fault = plane.fault(request);
    if (fault === "hang") return;
    if (fault === "garbage") return res.writeHead(200, { "content-type": "application/json" }).end("<html>");
    const done = () => (["GET", "PATCH", "POST", ...(builds ? ["DELETE"] : [])].includes(req.method) ? answer(url.pathname, url.searchParams, req.headers["x-api-key"], request.text === undefined ? undefined : JSON.parse(request.text), req.method) : [405, {}]);
    if (fault === "lost") return void done();
    const [status, body] = fault ? [fault, { detail: "fault" }] : done();
    await plane.after(request);
    res.writeHead(status, { "content-type": "application/json" }).end(status === 204 ? undefined : JSON.stringify(body));
  });
  plane.address = await listening(t, server);
  /** It closes every connection in the middle of what it was doing. */
  plane.cut = () => server.closeAllConnections();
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
 * In the place of the way out (docs/contracts/oiksys-way-out-v1.md): who is who, and the key of whoever asks.
 * It checks nothing of what the real one has to check. `accounts`: by person of OikSys, `{ account, state, until, key }`, and `name`, the one they have in OikSys.
 */
export async function standInWayOut(t, plane, accounts) {
  const own = (res, status, code) => res.writeHead(status, { "content-type": "application/json", "x-oiksys-way-out": code }).end(JSON.stringify({ error: { code } }));
  return listening(t, createServer(async (req, res) => {
    const person = JSON.parse(Buffer.from((req.headers["x-oiksys-identity"] ?? "..").split(".")[1] || "e30", "base64url")).sub, one = accounts[person] ?? { state: "not_named" };
    if (one.down) return own(res, 503, "unavailable");
    if (req.url === "/_account") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ user_id: person, account: one.account ?? null, state: one.state, until: one.until ?? null }));
    if (req.url === "/_accounts") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ accounts: Object.entries(accounts).filter(([, { state }]) => state === "connected").map(([user_id, { account, name = null }]) => ({ user_id, account, name })) }));
    if (one.state !== "connected") return own(res, 409, "no_key");
    let body;
    if (req.method !== "GET") { body = ""; for await (const chunk of req) body += chunk; }
    // The real one asks the portal about each change, and about the states of a project: here, when the test says so.
    if ((body !== undefined || /\/(states|project-members-lite)\/(\?|$)/.test(req.url)) && one.may?.(req) === false) return own(res, 403, "forbidden");
    const answer = await fetch(plane.address + req.url.slice("/out".length), { method: req.method, body, redirect: "manual", headers: { "x-api-key": one.key, ...(body === undefined ? {} : { "content-type": "application/json" }) } }).catch(() => null);
    if (!answer) return own(res, 502, "outside_failed");
    // The real one asks whose the key is when Plane says no, once a minute at most: here, when the test says so.
    if (answer.status === 403 && one.notices) { one.state = "refused"; return own(res, 409, "no_key"); }
    const project = plane.projects[req.url.split("/projects/")[1]?.split("/")[0]], role = project?.members[one.account];
    const whole = role === 20 || role === 15 || (role === 5 && project.guest_view_all_features === true);
    res.writeHead(answer.status, { "content-type": "application/json", ...whole && { "x-oiksys-whole-project": "yes" } }).end(Buffer.from(await answer.arrayBuffer()));
  }));
}
