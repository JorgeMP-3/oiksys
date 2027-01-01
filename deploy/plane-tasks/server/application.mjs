// Tareas, a reviewed application of the standalone server: the tasks of Plane of whoever asks (docs/contracts/oiksys-plane-tasks-v1.md).
// The portal says who asks, for which clients and which project each one has, on every request. The way out goes to Plane with
// the key of that person, which never comes here. Nothing of a request goes to the output.
import { createPublicKey, randomUUID, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { changes, FINISH, HAND, MOVE } from "./changes.mjs";
import t from "./es.mjs";
import { GIVE, giving } from "./giving.mjs";
import { LATE, pieces } from "./pieces.mjs";
import { LOOK, planeReader, Refused } from "./plane.mjs";
import { waits } from "./waits.mjs";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/tareas/", "page.html"], ["/tareas/page.js", "page.js"], ["/tareas/piece.js", "piece.js"], ["/tareas/link.js", "link.js"], ["/tareas/page.css", "page.css"], ["/tareas/es.mjs", "es.mjs"], ["/tareas/frame-link.js", "frame-link.js"]]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// The gateway waits twelve seconds (`timeout_s`): two for who asks and eight for Plane leave room for a busy machine.
const WHO = 3000, READ = 8000, RENEW = 14 * 86400_000;
// A change leaves in the first five, or it does not; then it waits four for Plane and two to look at the task again.
const TIMES = { before: 5000, change: 4000, after: 2000 };
// Each part of a piece leaves in the first six, and the last one is waited for four: the rest is asked for again, with another pass.
const PARTS = { last: 6000, change: 4000, after: 1500 };
// Inicio is one screen. With more than these, the first ones by day, and a row says that there are more.
const ROWS = 200;
// What fits under the name of a row of Inicio (docs/contracts/oiksys-work-v1.md).
const CONTEXT = 120;
// How many tasks are given to whoever looks for some (docs/contracts/oiksys-work-v1.md). After a reading that did not come whole, Plane rests for this long.
const FOUND = 10, REST = 10_000;
const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// What an agent of a person asks for, and what it prepares (docs/contracts/oiksys-proposals-v1.md): saying what would be done, doing one part, and what became of it.
const MINE = "plane-tasks.mine@1", SEARCH = "plane-tasks.search@1", HOME = "plane-tasks.home@1", FIND = "/api/tareas/v1/buscar", COPY = "plane-tasks.copy@1", PLAN = "/api/tareas/v1/propuesta", DO = "/api/tareas/v1/aprobada", LEFT = "/api/tareas/v1/hecha";
const PREPARED = new Set([COPY, GIVE, FINISH, HAND, MOVE]);
const ACTIVITY = "plane-tasks.activity@1", ACTIVITY_PATH = "/api/tareas/v1/activity";
const TEAM = "plane-tasks.team@1", TEAM_PATH = "/api/tareas/v1/equipo";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, STATES = new Set(["not_named", "named", "connected", "refused", "ended"]);
const part = (text) => JSON.parse(Buffer.from(text, "base64url"));
const localDay = (at) => [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
/** With nothing to see in its name, one is said: the portal does not believe an answer with a row that says nothing. */
const SEEN = /[^\p{Cc}\p{Cf}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u, named = (task) => ({ ...task, title: SEEN.test(task.title) ? task.title : t.untitled });
/** What is done to one task goes one after another. */
function turns() {
  const last = new Map();
  return (id, work) => {
    const mine = (last.get(id) ?? Promise.resolve()).then(work, work), done = mine.catch(() => {});
    last.set(id, done);
    done.then(() => { if (last.get(id) === done) last.delete(id); });
    return mine;
  };
}
/** What waits for this person goes first, the longest first; then, by day. */
const inOrder = (a, b) => (a.ready && b.ready ? a.ready.since.localeCompare(b.ready.since) : Boolean(b.ready) - Boolean(a.ready)) || byDay(a, b);
const byDay = (a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title, "es") || a.id.localeCompare(b.id);

/**
 * What answers each request.
 * @param {{ app: string, issuer: string, jwk: object, authorization: string, outside: string, base?: string, wayOut?: string, reader?: object, now?: () => number, record: object, times?: object, parts?: object, kinds?: () => object | null }} o
 *   `jwk`, the portal's public key; `authorization`, the credential of this application; `outside`, the address of Plane with its workspace;
 *   `record`, where each change is written down (record.mjs); `kinds`, the kinds of piece of this company as they are now, or null (kinds.mjs)
 */
export function planeTasks({ app, issuer, jwk, authorization, outside, base = "http://proxy:8081/internal/", wayOut = "http://way-out:8082/", now = Date.now, reader = planeReader({ now }), record, times = TIMES, parts = PARTS, kinds = () => null }) {
  const inTurn = turns(), key = createPublicKey({ format: "jwk", key: jwk }), projectsOf = `out/api/v1/workspaces/${outside.split("/").at(-1)}/projects/`;
  const flow = waits({ reader, record, kinds, now });
  const passing = changes({ reader, record, may: (person, action, place, end) => onProject(person, action, place, end), endOf: (task, states) => endOf(task, states), times: { change: times.change, after: times.after }, now });
  const making = pieces({ reader, record, outside, kinds, now, times: parts });
  const forOthers = giving({ reader, record, making, may: (person, action, place, end) => onProject(person, action, place, end), late: LATE, times: parts, now });

  async function read(url, headers, signal) {
    const response = await fetch(url, { headers, signal });
    // Of the credential of this application, it is a fault. Of the pass, it ran out on the way.
    if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 403 ? "forbidden" : headers.authorization ? "authentication_required" : "expired");
    // Only an agent is told that it has asked too much.
    if (response.status === 429) throw new Refused(429, "try_later");
    if (!response.ok) throw Error();
    return response.json();
  }
  const portal = (path, headers, signal) => read(base + path, headers, signal);

  /** Who asks, by their pass. */
  function passOf(token = "") {
    const [header, claims, signature, ...rest] = token.split(".");
    if (!signature || rest.length) throw new Refused(401, "authentication_required");
    const { alg, kid, typ } = part(header), pass = part(claims), at = Math.floor(now() / 1000);
    if (alg !== "RS256" || kid !== jwk.kid || typ !== "oiksys.identity.v1+jwt" || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
      || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > at || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
    // The portal gives the same one for some seconds, and it may arrive with three left (REUSE_MARGIN, src/identity/routes.mjs).
    if (at >= pass.exp) throw new Refused(401, "expired");
    // An agent reads and prepares. What its person approved is asked for by the portal, one part at a time.
    const known = app === "plane-tasks" && UUID.test(pass.connection_id) && UUID.test(pass.jti) && UUID.test(pass.sub) && !("herramienta" in pass || "intento" in pass)
      && (pass.canal === "agent" ? [MINE, TEAM, ACTIVITY, SEARCH, HOME].includes(pass.operation) || PREPARED.has(pass.operation) : pass.canal === "approved" && PREPARED.has(pass.operation) && UUID.test(pass.approval) && UUID.test(pass.approved_part));
    if (pass.member_type !== "team" || pass.canal !== undefined && !known) throw new Refused(403, "forbidden");
    return pass;
  }
  /** The only thing that each pass without a person in front is good for. */
  function good({ operation }, asks) {
    if (operation === SEARCH) return asks.split("?")[0] === "GET " + FIND;
    if (operation === ACTIVITY) return asks === "GET " + ACTIVITY_PATH;
    if (operation === TEAM) return asks === "GET " + TEAM_PATH;
    return asks === (PREPARED.has(operation) ? "POST " + PLAN : "GET /api/tareas/v1/inicio");
  }
  /** On which clients they may do something now, and which project each one has. */
  async function clientsFor(person, action, signal) {
    const { clientes, proyectos, office } = await portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action], ["con", "proyectos"]]), { authorization }, signal);
    return { clientes, proyectos, office };
  }
  /** Which clients they may read now. */
  async function whoAsks(token, signal) {
    const pass = passOf(token), person = pass.sub;
    const [me, { clientes, proyectos, office }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": token }, signal), clientsFor(person, "leer", signal)]);
    if (me.user?.id !== person || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    // Without the projects it is not known what there is to read: it is not that there is none.
    if (!proyectos || typeof proyectos !== "object") throw Error();
    const projects = new Map(clientes.filter((id) => Object.hasOwn(proyectos, id)).map((id) => [id, proyectos[id]]));
    if ([...projects.values()].some((id) => !UUID.test(id))) throw Error();
    const agent = pass.canal === "agent", only = PREPARED.has(pass.operation);
    // A change is prepared and done only in the clients that were named: each one has to be here too, and nothing else is looked at.
    if (only) {
      if (!Array.isArray(me.clientes) || !me.clientes.length || me.clientes.some(({ id }) => !projects.has(id) || me.proyectos?.[id] !== projects.get(id))) throw new Refused(403, "forbidden");
      for (const id of [...projects.keys()]) if (!me.clientes.some((one) => one.id === id)) projects.delete(id);
      const { approval } = me;
      if (pass.canal === "approved" && (approval?.id !== pass.approval || approval.part !== pass.approved_part || approval.operation !== pass.operation || !Array.isArray(approval.seal))) throw new Refused(403, "forbidden");
      return { person, token, projects, agent, approval, operation: pass.operation, unlinked: [], waiting: null };
    }
    if (agent && pass.operation === ACTIVITY) {
      // A single client may have been named. The way out checks the same projects independently.
      if (!Array.isArray(me.clientes) || !me.clientes.length || me.clientes.some(({ id, nivel }) => nivel !== "read" || !clientes.includes(id)
          || me.proyectos?.[id] !== proyectos[id]) || !Number.isSafeInteger(me.input?.start) || !Number.isSafeInteger(me.input.end)) throw new Refused(403, "forbidden");
      const ids = new Set(me.clientes.map(one => one.id));
      for (const id of projects.keys()) if (!ids.has(id)) projects.delete(id);
      return { person, token, projects, agent, completed: me.input, unlinked: [...ids].filter(id => id !== office && !projects.has(id)), waiting: null };
    }
    // The search of the portal and Inicio, for an agent (docs/contracts/oiksys-agent-search-v1.md, oiksys-agent-home-v1.md): only the clients for which the portal has let it ask.
    if ([SEARCH, HOME].includes(pass.operation)) {
      if (!Array.isArray(me.clientes)) throw new Refused(403, "forbidden");
      for (const id of [...projects.keys()]) if (!me.clientes.some((one) => one.id === id)) projects.delete(id);
      // Inicio is the one that its person has in front, put together in the same way.
      return { person, token, projects, agent: pass.operation === SEARCH, unlinked: [], waiting: null };
    }
    if (agent && (!Array.isArray(me.clientes) || clientes.some(id => !me.clientes.some(one => one.id === id)
      || me.proyectos?.[id] !== proyectos[id]) || me.clientes.length !== clientes.length)) throw new Refused(403, "forbidden");
    return { person, token, projects, agent, unlinked: clientes.filter((id) => id !== office && !projects.has(id)), waiting: clientes.length ? null : await waitsFor(person, signal) };
  }
  /** Seeing no client is not the same as having no permission (docs/contracts/oiksys-work-v1.md). */
  async function waitsFor(person, signal) {
    const granted = (await portal("permisos/v1/personas/" + person, { authorization }, signal)).permisos[app]?.leer;
    if (granted === "*") return "company";
    if (Array.isArray(granted) && granted.length) return "person";
    throw new Refused(403, "forbidden");
  }
  /** Which account of Plane they are, and whether there is a key that works. */
  async function accountOf(token, signal) {
    const { person } = { person: passOf(token).sub }, said = await read(wayOut + "_account", { "X-Oiksys-Identity": token }, signal);
    if (said?.user_id !== person || !STATES.has(said.state) || (said.state === "connected" && !UUID.test(said.account))) throw Error();
    return said;
  }
  /** Asks Plane by the way out. With `change`, it is what a task has to have from now on or, with POST, what a new one has. */
  const asker = (token, teamRead) => async (path, signal, change, method = change ? "PATCH" : "GET") => {
    const response = await fetch(wayOut + projectsOf + path, { headers: { "X-Oiksys-Identity": token, accept: "application/json", ...teamRead && { "x-oiksys-team-read": teamRead }, ...(change ? { "content-type": "application/json" } : {}) }, redirect: "manual", signal, method, ...(change ? { body: JSON.stringify(change) } : {}) });
    const code = response.headers.get("x-oiksys-way-out") ?? undefined;
    return { status: response.status, code, wholeProject: response.headers.get("x-oiksys-whole-project") === "yes",
      body: (response.ok || response.status === 409) && !code ? await response.json() : (await response.body?.cancel(), undefined) };
  };

  /** The tasks of whoever asks and what there is to say of them. `state`: `connected`, or why there is nothing to read. */
  async function tasksOf({ person, token, projects, unlinked, waiting, agent, completed }, account, team = false) {
    const out = { state: account.state, renew: null, items: [], unread: [], outside: [], unlinked, waiting };
    if (waiting || account.state !== "connected") return out;
    if (Date.parse(account.until) - now() < RENEW) out.renew = localDay(new Date(account.until));
    // The portal can reuse a person's pass. Only requests for this one list share the check in Plane.
    const ask = asker(token, team && !agent ? randomUUID() : null), began = performance.now();
    let read;
    try { read = await reader.list({ person, account: account.account, projects, fresh: agent, team, completed, ask }); }
    catch (error) { if (error.code === "no_key") return { ...out, state: "refused", renew: null }; throw error; }
    // Nothing at all is a fault, and not a day without tasks.
    if (!team && read.some(({ why }) => why === "unread") && !read.some(({ some }) => some)) throw Error();
    for (const { client, why } of read) if (why) out[why].push(client);
    const tasks = read.flatMap((one) => one.tasks), said = agent || team ? tasks : await flow(tasks, { ask, end: AbortSignal.timeout(Math.max(1, Math.round(READ - (performance.now() - began)))) });
    out.items = said.map(({ step, parent, ...task }) => named(task)).sort(completed ? (a, b) => b.at - a.at : inOrder);
    return out;
  }
  /** One live list. Only the agent gets rows. The page names the gaps alongside any late work we did see. */
  async function teamOf(who, account) {
    if (who.waiting) throw new Refused(403, "forbidden");
    const { state, items, unread, outside: closed, unlinked } = await tasksOf(who, account, true);
    if (state !== "connected") {
      if (!who.agent) throw new Refused(409, "no_key");
      return { operation: TEAM, status: "no_key", items: [] };
    }
    const missing = new Set([...unread, ...closed, ...unlinked]);
    if (who.agent) {
      for (const { client } of items.slice(ROWS)) missing.add(client);
      return { operation: TEAM, ...missing.size ? { status: "incomplete", unread: [...missing] } : { status: "complete" },
        items: items.slice(0, ROWS).map(({ client, id, title, due, assignees, short }) =>
          ({ client: { id: client }, id, title, due, assignees, url: addressOf(id, short) })) };
    }
    // The portal checks again before delivering an agent read. For the page do it here.
    const end = AbortSignal.timeout(1000);
    const [current, checked] = await Promise.all([whoAsks(who.token, end), accountOf(who.token, end)]);
    if (checked.state !== "connected" || checked.account !== account.account || current.projects.size !== who.projects.size
      || [...who.projects].some(([client, project]) => current.projects.get(client) !== project)
      || current.unlinked.length !== unlinked.length || unlinked.some(id => !current.unlinked.includes(id))) throw new Refused(403, "forbidden");
    const today = localDay(new Date(now())), late = items.filter(one => one.due && one.due < today);
    const status = missing.size ? { status: "incomplete", unread: [...missing] } : { status: "complete" };
    if (missing.size && !late.length) return status;
    return { ...status, late: late.length, assignees: [...new Set(late.flatMap(one => one.assignees))].sort((a, b) => a.localeCompare(b, "es")),
      unassigned: late.some(one => !one.assignees.length) };
  }
  /** What is looked for: each word, and the clients that are called so. The names are only in the portal. */
  function wordsOf(ask) {
    const words = ask.getAll("word").map((one) => { const [word, ...clients] = one.split(" "); return { word: plain(word), clients: new Set(clients) }; });
    if (!words.length || words.length > 50 || words.some(({ word, clients }) => !word || word.length > 100 || clients.size > 100)) throw new Refused(422, "invalid_request");
    return words;
  }
  // Whoever writes a word asks several times in a second, and Plane counts what is asked of it: it is read once for all of them.
  const looking = new Map();
  function toLookThrough({ person, token, projects, agent }, { account }) {
    const key = JSON.stringify([person, account, agent, ...projects]), one = looking.get(key);
    if (one && one.until > now()) return one.read;
    const mine = { until: Infinity, read: reader.list({ person, account, projects, fresh: agent, keep: LOOK, ask: asker(token) }) }, over = () => { if (looking.get(key) === mine) looking.delete(key); };
    looking.set(key, mine);
    mine.read.then((read) => { if (!read.some(({ why }) => why === "unread")) return over(); mine.until = now() + REST; setTimeout(over, REST).unref(); }, over);
    return mine.read;
  }
  /** The open tasks of whoever asks that have every word, by day: also the ones that Inicio leaves out because they wait for another step. */
  async function found(ask, who, account) {
    const words = wordsOf(ask), none = { schema_version: "oiksys-work.v1", more: false, found: [] };
    // What is missing to see any is said in Inicio.
    if (who.waiting || account.state !== "connected") return none;
    const read = await toLookThrough(who, account).catch((error) => { if (error.code === "no_key") return null; throw error; });
    if (!read) return none;
    const unread = read.some(({ why }) => why === "unread");
    if (unread && !read.some(({ some }) => some)) throw Error();
    const hits = read.flatMap(({ tasks }) => tasks).map(named).filter(({ title, state, client }) => words.every(({ word, clients }) => clients.has(client) || plain(`${t.kind} ${title} ${state}`).includes(word))).sort(byDay);
    return { ...none, more: hits.length > FOUND, ...(unread ? { incomplete: true } : {}), found: hits.slice(0, FOUND).map(({ id, title, client, state, due }) => ({ id, title, client: { id: client }, ...(state && state.length <= 40 ? { state } : {}), ...(due ? { due } : {}) })) };
  }
  /** What Inicio shows. What is not a task has the day of today: without one it would be the last thing on the page. */
  function rows({ state, renew, items: open, unread, outside: closed, waiting }, projects, finishes) {
    const today = localDay(new Date(now())), items = open.filter((one) => !one.waits && !one.left), say = (id, title, context) => ({ id: "aviso." + id, title, due: today, context }), all = projects.size > 0 && closed.length === projects.size;
    const said = waiting ? [] : state === "not_named" ? [say("nombrar", t.home.unnamed, t.home.unnamedAbout)] : state === "named" ? [say("conectar", t.home.connect, t.home.connectAbout)]
      : state !== "connected" ? [say("conectar", t.home.again, t.home.againAbout)]
      : [unread.length || items.length > ROWS ? say("faltan", t.home.missing, items.length > ROWS && !unread.length ? t.home.more(items.length) : t.home.missingAbout) : null,
        all ? say("fuera", t.home.outside, t.home.outsideAbout) : null, renew ? say("renovar", t.home.renew(renew, today), t.home.renewAbout) : null].filter(Boolean);
    // Whether asking again may bring what is missing, or of which clients it will not come.
    const incomplete = unread.length ? true : waiting ? [] : state !== "connected" || all || items.length > ROWS ? [...projects.keys()] : closed;
    return { schema_version: "oiksys-work.v1", ...(incomplete === true || incomplete.length ? { incomplete } : {}), items: [...said, ...items.slice(0, ROWS).map(({ id, title, due, client, state, ready, revision }) => ({ id, title, due: ready ? today : due, client: { id: client }, context: ready ? t.ready(ready, due, today, CONTEXT) : state, revision,
      ...(finishes.has(client) && revision ? { completion: t.home.completion } : {}) }))] };
  }
  /** The address of a task in Plane. By its short name, because with the other one Plane 1.5.1 never ends for whoever still has to sign in there. */
  const addressOf = (item, short) => { const [project, id] = item.split("."); return short ? `${outside}/browse/${encodeURIComponent(short)}/` : `${outside}/projects/${project}/issues/${id}`; };

  /** Which task it is, of a client that they may read, or 404. */
  function taskNamed(item, { projects }) {
    const [project, id, ...rest] = item.split("."), client = [...projects].find(([, one]) => one === project)?.[0];
    if (!client || rest.length || !UUID.test(id)) throw new Refused(404, "not_found");
    return { client, project, id };
  }
  async function bodyOf(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) if ((size += chunk.length) <= 8192) chunks.push(chunk);
    try { const body = size > 8192 ? null : JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    throw new Refused(422, "invalid_request");
  }
  const gone = (person, task) => new Refused(404, record?.handedOver({ person, ...task }) ? "handed_over" : "not_found");
  const onProject = async (person, action, { client, project }, end) => (await clientsFor(person, action, end)).proyectos?.[client] === project;
  /**
   * Changes a task («Finishing» and «Handing over», in the contract, say why in this order). `prepare` reads what this change needs, and gives
   * `against(task)`, why it cannot be, `asks()`, what else is asked at the very end, and `body`, `is` and `receiver`, of what is sent.
   * `left()`, what there is of the time in which it may still leave.
   */
  async function changeTask({ item, revision }, action, who, account, left, prepare) {
    if (typeof item !== "string" || typeof revision !== "string") throw new Refused(422, "invalid_request");
    const named = taskNamed(item, who), { client, project, id } = named;
    if (account.state !== "connected") throw new Refused(409, "no_key");
    const ask = asker(who.token), end = AbortSignal.timeout(Math.max(1, Math.round(left())));
    // What is needed goes first: the task is read as late as it can be.
    const change = await prepare({ ...named, ask, end }), task = await reader.one({ account: account.account, client, project, id, ask, end });
    // What they had in front is no longer so, and neither is what is kept of theirs: the page reads it again now.
    if (!task?.open || task.revision !== revision) { reader.forget({ person: who.person, account: account.account }, project); throw task ? new Refused(409, "changed") : gone(who.person, named); }
    const why = change.against(task);
    if (why) throw new Refused(409, why);
    const [mine, theirs] = await Promise.all([onProject(who.person, action, named, end), change.asks?.(end) ?? null]);
    if (!mine) throw new Refused(403, "forbidden");
    if (theirs) throw new Refused(409, theirs);
    if (left() <= 0) throw new Refused(503, "unavailable");
    const ended = record.sent({ person: who.person, action, client, project, task: id, receiver: change.receiver });
    const said = await reader.change({ project, id, body: change.body, ask, times, is: change.is });
    ended(said instanceof Refused ? "refused" : said);
    if (said === "unknown") throw new Refused(502, "result_unknown");
    if (said !== "done") throw said;
    return { done: true };
  }
  /** In which state a task ends, or undefined: only a person can say it. The company names one for the steps and one for the rest (`finishes`, kinds.mjs); of what it does not name, the only one that there is. */
  function endOf({ step }, states) {
    let named;
    // Without knowing what the company says, it could end where it should not.
    try { named = kinds()?.finishes?.[step ? "step" : "piece"]; } catch { return undefined; }
    const some = named === undefined ? states : states.filter(({ name }) => name === named);
    return some.length === 1 ? some[0].id : undefined;
  }
  /** Finishes a task. */
  function finish({ id: item, revision, done }, who, account, left) {
    if (done !== true) throw new Refused(422, "invalid_request");
    return changeTask({ item, revision }, "terminar", who, account, left, async ({ project, ask, end }) => {
      const states = await reader.endings({ project, ask, end });
      let end_;
      return { against: (task) => ((end_ = endOf(task, states)) ? null : "only_inside"), get body() { return { state: end_ }; }, is: ({ state }) => state === end_ };
    });
  }
  const accountsNow = async (token, end) => (await read(wayOut + "_accounts", { "X-Oiksys-Identity": token }, end)).accounts;
  /** The other people of OikSys who may have a task of this project in Plane, with their account, the name they have there and the one they have here (`here`). */
  async function connected({ project, ask, end }, { person, token }) {
    const [members, accounts] = await Promise.all([reader.members({ project, ask, end }), accountsNow(token, end)]);
    return accounts.filter((one) => one.user_id !== person && members.has(one.account)).map((one) => ({ id: one.user_id, account: one.account, name: members.get(one.account).name || one.name || t.nameless, here: one.name }));
  }
  /** Hands a task over to `to`, a person of OikSys. */
  function hand({ item, revision, to }, who, account, left) {
    if (typeof to !== "string") throw new Refused(422, "invalid_request");
    return changeTask({ item, revision }, "pasar", who, account, left, async (named) => {
      // The way out gives the members of a project to whoever may read it: without this, whoever may not hand over would learn who can receive.
      if (!await onProject(who.person, "pasar", named, named.end)) throw new Refused(403, "forbidden");
      const receiver = (await connected(named, who)).find(({ id }) => id === to), theirs = [receiver?.account];
      return { against: (task) => (task.shared ? "shared" : receiver ? null : "cannot_receive"), receiver: to, body: { assignees: theirs }, is: ({ assignees }) => JSON.stringify(assignees) === JSON.stringify(theirs),
        // Without this client, or with another account by now, it would leave one list and appear in none.
        asks: async (end) => {
          const [sees, accounts] = await Promise.all([onProject(to, "leer", named, end), accountsNow(who.token, end)]);
          return sees && accounts.some((one) => one.user_id === to && one.account === receiver.account) ? null : "cannot_receive";
        } };
    });
  }
  /** Who can receive a task, by their name in Plane. Two with the same one also carry the one they have in OikSys. Nothing else of them goes to the page. */
  async function receivers(item, who, account, end) {
    const named = taskNamed(item, who);
    if (account.state !== "connected") throw new Refused(409, "no_key");
    if (!await onProject(who.person, "pasar", named, end)) throw new Refused(403, "forbidden");
    const some = await connected({ ...named, ask: asker(who.token), end }, who), sees = await Promise.all(some.map(({ id }) => onProject(id, "leer", named, end)));
    const people = some.filter((_, n) => sees[n]), called = (name) => people.filter((one) => one.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es")).length;
    return { people: people.map(({ id, name, here }) => ({ id, name: here && called(name) > 1 ? `${name} (${here})` : name })).sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id)) };
  }

  /** Where they may create now, with the project of each client. What they create has to be in their list, so they have to read there too. */
  async function creates({ person, projects }, end) {
    if (!record || !making.ready()) return new Map();
    const { proyectos } = await clientsFor(person, "crear", end);
    return new Map([...projects].filter(([client, project]) => proyectos?.[client] === project));
  }
  /** The project where they may create at this moment, or null: what they could read when the request came may have changed since. */
  const allowed = async (who, client) => (making.ready() ? mayCreate(who, client) : null);
  /** The same for one task that is no piece: the company may not have said which kinds of piece it has. */
  async function mayCreate(who, client) {
    const [creates_, reads] = await Promise.all(["crear", "leer"].map((action) => clientsFor(who.person, action, AbortSignal.timeout(WHO)))), project = creates_.proyectos?.[client];
    return project && who.projects.get(client) === project && reads.proyectos?.[client] === project ? project : null;
  }
  const canCreate = (who) => creates(who, AbortSignal.timeout(WHO));
  /** What there is to choose before creating, or before copying `item`: in which clients and, with `client`, what its project has. */
  async function choices(url, who, account, copies) {
    if (account.state !== "connected") throw new Refused(409, "no_key");
    const from = copies ? taskNamed(url.searchParams.get("item") ?? "", who) : null, all = await canCreate(who), client = url.searchParams.get("client");
    if (from) all.delete(from.client);
    if (client === null) return { clients: [...all.keys()] };
    if (!all.has(client)) throw new Refused(404, "not_found");
    const more = { ask: asker(who.token), end: AbortSignal.timeout(READ) }, place = { client, project: all.get(client), ...more };
    return from ? making.proposal({ ...from, ...more }, place, account.account) : making.form(place, account.account);
  }
  /** Of which one a task is a copy, or null: it is none, or whoever asks may not read that client now, or Plane does not open it to them. Which of them is not said. */
  async function originOf({ project, id }, { projects, token }) {
    const [from, first] = record?.origin(project, id)?.split(".") ?? [], client = [...projects].find(([, one]) => one === from)?.[0];
    const one = client && await reader.called({ project: from, id: first, ask: asker(token), end: AbortSignal.timeout(WHO) }).catch(() => null);
    return one ? { title: one.title, client, url: addressOf(`${from}.${first}`, one.short) } : null;
  }
  /** What copying a piece would do in each client, for whoever will read it before saying yes. It changes nothing (docs/contracts/oiksys-proposals-v1.md). */
  async function planCopy({ input, ...more }, who, account) {
    const { item, copies } = input ?? {}, wrong = () => { throw new Refused(422, "invalid_request"); };
    if (Object.keys(more).length || typeof item !== "string" || !Array.isArray(copies) || !copies.length) wrong();
    const once = new Set(copies.map((one) => JSON.stringify([one?.client, one?.title, one?.due, one?.replace])));
    if (once.size !== copies.length) throw new Refused(409, "repeated");
    if (account.state !== "connected") throw new Refused(409, "no_key");
    // Neither the task nor the client is wrong: the company has not said yet which kinds of piece it has, and then nobody creates anything.
    let ready;
    try { ready = making.ready(); } catch { throw new Refused(409, "kinds_unreadable"); }
    if (!ready) throw new Refused(409, "no_kinds");
    // Who each account is here is only for a photo beside the name: without it, the name is enough.
    const from = { ...taskNamed(item, who), ask: asker(who.token), end: AbortSignal.timeout(READ) }, [may, known] = await Promise.all([canCreate(who), accountsNow(who.token, AbortSignal.timeout(WHO)).catch(() => [])]);
    if (copies.some(({ client }) => client === from.client)) throw new Refused(409, "same_client");
    if (copies.some(({ client }) => !may.has(client))) throw new Refused(404, "not_found");
    const people = new Map(known.map((one) => [one.account, one.user_id])), first = await making.original(from, account.account).catch(theirs).catch(later);
    const all = await Promise.all(copies.map((copy) => making.planned(copy, first, { from, item, account: account.account, place: { client: copy.client, project: may.get(copy.client), ask: from.ask, end: from.end } }))).catch(later);
    return { operation: COPY, subject: all[0].subject, parts: all.map(({ parts: items, text, without, last }, n) => ({ client: { id: copies[n].client }, do: { ...copies[n], item, last }, text, without,
      items: items.map(({ who: those, ...one }) => ({ ...one, who: those.map(({ name, account: id }) => ({ name, person: people.get(id) ?? null })) })) })) };
  }
  // The person has that client, so it is the task: it is of somebody else or it is not there, and which of them is not said.
  const theirs = (error) => { throw error.code === "not_found" ? new Refused(409, "not_theirs") : error; };
  // An agent is not told to wait here, as a page is: it asks its person, and that needs to know why.
  const later = (error) => { throw error.busy ? new Refused(429, "try_later") : error; };
  const changing = (who, account) => ({ person: who.person, account: account.account, ask: asker(who.token), taskNamed: (item) => taskNamed(item, who) });
  /** What a change that an agent asked for would do, one part for each thing that is done in one go. */
  async function plan(body, who, account) {
    if (who.operation === COPY) return planCopy(body, who, account);
    const { input, ...more } = body, end = AbortSignal.timeout(READ);
    if (Object.keys(more).length) throw new Refused(422, "invalid_request");
    if (account.state !== "connected") throw new Refused(409, "no_key");
    const o = { ...changing(who, account), accounts: [FINISH, MOVE].includes(who.operation) ? [] : await accountsNow(who.token, end), end };
    return (who.operation === GIVE ? forOthers.planned(input, { ...o, projects: who.projects }) : passing.planned(who.operation, input, o)).catch(later);
  }
  const busy = (error) => { throw error.busy ? new Refused(503, "too_many") : error; };
  /** What a part of an approved list, and the page, need to create in the name of whoever asks. */
  const creating = (who, account, since) => ({ person: who.person, account: account.account, ask: asker(who.token), since, may: (client) => allowed(who, client), hands: (client, project, end) => onProject(who.person, "pasar", { client, project }, end), taskNamed: (item) => taskNamed(item, who) });
  /** One part of a list that its person approved. The pass says which one, and the portal what they saw. */
  function fulfil({ id, do: copy, ...more }, who, account, since) {
    if (Object.keys(more).length || id !== who.approval.part || !copy || typeof copy !== "object") throw new Refused(422, "invalid_request");
    if (account.state !== "connected") throw new Refused(409, "no_key");
    const accounts = () => accountsNow(who.token, AbortSignal.timeout(WHO)), { seal, client, project, id: list } = who.approval;
    // Two people who ask at once for the same one make one: in a project they go one after another.
    if (who.operation === GIVE) return inTurn("give " + project, () => forOthers.fulfil(id, { ...creating(who, account, since), may: (one) => mayCreate(who, one), client, project, seal, list, accounts }).catch(busy));
    if (who.operation !== COPY) return inTurn(copy.item, () => passing.fulfil(id, copy, { ...changing(who, account), operation: who.operation, seal, since, accounts }).catch(busy));
    return inTurn(`${who.person} ${id}`, () => making.fulfil(id, copy, { ...creating(who, account, since), seal, list }).catch(busy));
  }
  function make(body, who, account, since) {
    if (account.state !== "connected") throw new Refused(409, "no_key");
    return inTurn(`${who.person} ${body.id}`, async () => {
      // The page waits longer, and says why.
      const said = await making.make(body, creating(who, account, since)).catch(busy);
      if (!said.item) return said;
      // It is there already: without its short name it is answered all the same.
      const { project, id } = taskNamed(said.item, who), one = await reader.called({ project, id, ask: asker(who.token), end: AbortSignal.timeout(parts.after) }).catch(() => null);
      return { ...said, url: addressOf(said.item, one?.short) };
    });
  }

  async function answer(req, url, who, account, left, since) {
    if (who.completed) {
      const { state, items, unread, outside: closed, unlinked } = await tasksOf(who, account, true);
      if (state !== "connected") throw new Refused(409, "no_key");
      const checked = await accountOf(who.token, AbortSignal.timeout(1000));
      if (checked.state !== "connected" || checked.account !== account.account) throw new Refused(403, "forbidden");
      const missing = [...new Set([...unread, ...closed, ...unlinked])];
      return { operation: ACTIVITY, partial: missing.length > 0, unread: missing, more: items.length > 100,
        items: items.slice(0, 100).map(({ client, id, title, at, assignees, short }) => ({ client, id, title, at, assignees, short })) };
    }
    if (req.method === "GET" && req.url === TEAM_PATH) return teamOf(who, account);
    const path = url.pathname.startsWith("/api/tareas/v1/") ? url.pathname.slice("/api/tareas/v1/".length) : "";
    if (!["inicio", "lista", "buscar", "tarea", "personas", "pasar", "crear", "copiar", ...(who.agent || who.approval ? ["propuesta", "aprobada"] : [])].includes(path)) throw new Refused(404, "not_found");
    if (!record && req.method === "POST") throw new Refused(503, "unavailable");
    if (url.pathname === PLAN || url.pathname === DO) {
      if (req.method !== "POST" || url.search) throw new Refused(405, "method_not_allowed");
      const body = await bodyOf(req);
      return url.pathname === PLAN ? plan(body, who, account) : fulfil(body, who, account, since);
    }
    if (path === "inicio" && req.method === "POST") { const body = await bodyOf(req); return inTurn(body.id, () => finish(body, who, account, left)); }
    if (path === "pasar" && req.method === "POST") { const body = await bodyOf(req); return inTurn(body.item, () => hand(body, who, account, left)); }
    if (path === "crear" && req.method === "POST") return make(await bodyOf(req), who, account, since);
    if (req.method !== "GET" || path === "pasar") throw new Refused(405, "method_not_allowed");
    if (path === "buscar") return found(url.searchParams, who, account);
    if (path === "crear" || path === "copiar") return choices(url, who, account, path === "copiar");
    if (path === "personas") return receivers(url.searchParams.get("item") ?? "", who, account, AbortSignal.timeout(READ));
    if (path === "tarea") {
      const one = taskNamed(url.searchParams.get("item") ?? "", who);
      if (account.state !== "connected") throw new Refused(409, "no_key");
      // Without knowing whether they may hand it over, or copy it, it is not offered.
      const [task, may, others, origin] = await Promise.all([reader.one({ account: account.account, ...one, ask: asker(who.token), short: true }), onProject(who.person, "pasar", one, AbortSignal.timeout(WHO)).catch(() => false), canCreate(who).catch(() => new Map()), originOf(one, who)]);
      if (!task) { reader.forget({ person: who.person, account: account.account }, one.project); throw gone(who.person, one); }
      const { step, short, ...rest } = named(task);
      return { ...rest, url: addressOf(rest.id, short), hand: Boolean(record) && may && task.open, copies: !step && [...others.keys()].some((client) => client !== one.client), origin, today: localDay(new Date(now())) };
    }
    // Without knowing where they may finish, none is offered.
    const [tasks, finishes, open] = await Promise.all([tasksOf(who, account), path === "inicio" && !who.agent ? clientsFor(who.person, "terminar", AbortSignal.timeout(WHO)).then(({ clientes }) => new Set(clientes), () => new Set()) : null, path === "lista" && account.state === "connected" ? canCreate(who).catch(() => new Map()) : new Map()]);
    if (path === "inicio") {
      const home = rows(tasks, who.projects, finishes ?? new Set());
      if (!who.agent) return home;
      const status = tasks.state !== "connected" ? "no_key" : home.incomplete || tasks.waiting ? "incomplete" : "complete";
      return { operation: "plane-tasks.mine@1", status, items: home.items.filter(one => one.client)
        .map(({ id, title, due, context, revision, client }) => ({ id, title, due, state: context, revision: revision ?? null, client: { id: client.id } })) };
    }
    // Whoever administers links them there, with the address that each project has in Plane.
    return { ...tasks, ...(tasks.unlinked.length ? { place: outside } : {}),
      ...(tasks.state === "connected" && who.projects.size ? { team: outside + "/workspace-views/all-issues/" } : {}),
      today: localDay(new Date(now())), creates: open.size > 0, ...(record ? { unfinished: making.unfinished(who.person, open) } : { readOnly: true, unfinished: [] }) };
  }

  return async (req, res) => {
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const began = performance.now(), since = () => performance.now() - began, left = () => times.before - since();
    const url = new URL(req.url, "http://application"), file = files.get(url.pathname), token = req.headers["x-oiksys-identity"], signal = AbortSignal.timeout(WHO);
    try {
      if (!token && req.url === "/api/tareas/salud" && req.method === "GET") return json(200, { ok: true });
      const pass = passOf(token), asks = req.method + " " + req.url;
      if (pass.canal === "agent" && !good(pass, asks)) throw new Refused(403, "forbidden");
      if (pass.canal === "approved") {
        // What is written down here of its own part, for the portal. Nothing leaves, and nobody has to have any permission left.
        if (asks === `GET ${LEFT}?id=${pass.approved_part}`) { if (!record) throw new Refused(503, "unavailable"); return json(200, { items: ([COPY, GIVE].includes(pass.operation) ? making : record).became(pass.sub, pass.approved_part) }); }
        if (asks !== "POST " + DO) throw new Refused(403, "forbidden");
      }
      if (url.pathname.startsWith("/api/")) {
        // The pass may have three seconds left: the way out sees it now, and not after the portal has answered.
        const [who, account] = await Promise.all([whoAsks(token, signal), accountOf(token, signal)]);
        return json(200, await answer(req, url, who, account, left, since));
      }
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      const opens = url.pathname === "/tareas/" && ["GET", "HEAD"].includes(req.method);
      const who = await whoAsks(token, signal).catch((error) => { if (opens && error.status === 403) return null; throw error; });
      if (!who) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      if (!file) return json(404, { error: { code: "not_found" } });
      if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
      return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
    } catch (error) {
      // Whoever opens the page does not read a code: it is asked for again, and the portal gives another pass, or the sign-in.
      if (error.code === "expired" && file && ["GET", "HEAD"].includes(req.method)) return res.writeHead(302, { location: url.pathname + url.search, "cache-control": "no-store" }).end();
      return error instanceof Refused ? json(error.status, { error: { code: error.code }, ...error.more }) : json(503, { error: { code: "unavailable" } });
    }
  };
}
