// The way out of one installed application (docs/contracts/oiksys-way-out-v1.md): the only program that goes to the address that
// whoever installed it accepted, with the key of the person who is asking. The application asks here and never has a key.
// Nothing of a request goes to the output, and neither does an error of the outside.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { companyReader } from "./company.mjs";

export class Refused extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }
const no = (status, code) => { throw new Refused(status, code); };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, EMAIL = /^[^\s@]{1,64}@[^\s@]{1,189}$/, KEY = /^[\x21-\x7e]{1,255}$/;
const TASKS = "plane-tasks.mine@1", SEARCH = "plane-tasks.search@1", TEAM = "plane-tasks.team@1", ACTIVITY = "plane-tasks.activity@1";
const LIST = "?per_page=250&order_by=state__group&expand=state&fields=id,name,target_date,priority,state,assignees,updated_at";
const ACTIVITY_LIST = "?per_page=250&order_by=state__group&expand=state,assignees,project&fields=id,name,completed_at,state,assignees,project,sequence_id";
const TEAM_LIST = "?per_page=250&order_by=state__group&expand=state,assignees,project&fields=id,name,target_date,state,assignees,project,sequence_id";
const PASS = 15_000, WAIT = 10_000, SHORT = 3000, PORTAL = 3000, MINUTE = 60_000, MOST = 4 * 1024 * 1024, CHANGE = 16 * 1024, AT_ONCE = 16;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const FILES = ["page.html", "page.js", "page.css", "es.mjs"].map((name) => [name, TYPES[name.split(".").at(-1)], readFileSync(new URL(name, import.meta.url), "utf8")]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const part = (text) => JSON.parse(Buffer.from(text, "base64url"));

/** The routes that the manifest declares, as they are looked for: `{espacio}` is of the accepted address, and `{proyecto}` is taken out. */
function routesOf(declared, workspace) {
  return declared.map(({ metodo, ruta, accion, campos }) => ({ method: metodo, action: accion, fields: campos, path: new RegExp("^" + ruta.split("/").map((piece) =>
    piece === "{espacio}" ? workspace : piece === "{proyecto}" ? "(?<project>[A-Za-z0-9_-]{1,64})" : piece === "*" ? "[A-Za-z0-9_-]{1,64}" : piece.replace(/[^\w-]/g, "\\$&")).join("/") + "$") }));
}
/** What a declared change may ask outside while it is prepared and while it is done (docs/contracts/oiksys-proposals-v1.md): the whole route and the whole query. */
function cardOf({ salida }, workspace) {
  const query = (text) => new RegExp("^" + text.split(/(\{n\}|\{id\})/).map((piece) => (piece === "{n}" ? "(?:[0-9]|[1-3][0-9])" : piece === "{id}" ? "(?<id>[0-9a-f]{32}(?::|%3A)[0-9]{1,3})" : RegExp.escape(piece))).join("") + "$");
  const some = (all) => routesOf(all, workspace).map((one, n) => ({ ...one, query: query(all[n].query ?? ""), fields: all[n].campos }));
  // What Inicio asks for is only read: there is nothing to do.
  return Array.isArray(salida) ? { prepare: some(salida), do: null } : { prepare: some(salida.prepare), do: some(salida.do) };
}
/** So many at a time; the rest wait in the order they came. */
function gate(most) {
  let busy = 0;
  const line = [];
  return async (work) => {
    if (busy < most) busy++; else await new Promise((go) => line.push(go));
    try { return await work(); } finally { line.length ? line.shift()() : busy--; }
  };
}
/**
 * Looks for a key in what the outside answers: as it is, or as a program writes a text (in an address, in JSON, in base64). A piece of
 * sixteen characters is enough, or all of a key that has fewer than 32. Capitals are the same, and a letter such as «ñ» is found in Latin 1 and in UTF-8. It is given the answer in pieces, in order.
 */
export function repeated(key) {
  const { found, most } = lookFor(key);
  let last = "";
  return (more) => {
    const text = last + Buffer.from(more).toString("latin1").toLowerCase();
    last = text.slice(-most);
    return found(text);
  };
}
/** The same for a text that is whole: `found` looks in one written in latin1 and without capitals, and remembers nothing. It costs to make and not to use. `most`, how long the longest way of writing the key is. */
export function lookFor(key) {
  // In base64 it reads in three ways, by what is before it. The characters at both ends that share something else are left out.
  const coded = (before) => Buffer.from(" ".repeat(before) + key).toString("base64").slice([0, 2, 3][before], Math.floor((before + key.length) * 4 / 3));
  const written = [key, encodeURIComponent(key), JSON.stringify(key).slice(1, -1), coded(0), coded(1), coded(2)].flatMap((text) => [text, Buffer.from(text).toString("latin1")].map((one) => one.toLowerCase()));
  const every = (text, size, step) => Array.from({ length: Math.floor((text.length - size) / step) + 1 }, (_, n) => text.slice(n * step, n * step + size));
  // Sixteen in a row always have one of these eights whole. It is looked for in one pass, and only then the sixteen, as the start of a key is public.
  const long = key.length >= 32, eights = new RegExp([...new Set(written.flatMap((text) => (long ? every(text, 8, 8) : [text])))].map(RegExp.escape).join("|"));
  const pieces = [...new Set(written.flatMap((text) => (long ? every(text, 16, 1) : [text])))], most = Math.max(...written.map(({ length }) => length));
  return { most, found: (text) => eights.test(text) && pieces.some((piece) => text.includes(piece)) };
}
/** What is done to one person goes one after another. */
function turns() {
  const last = new Map();
  return (person, work) => {
    const mine = (last.get(person) ?? Promise.resolve()).then(work, work), done = mine.catch(() => {});
    last.set(person, done);
    done.then(() => { if (last.get(person) === done) last.delete(person); });
    return mine;
  };
}

/**
 * @param {{ application: string, path: string, issuer: string, jwk: object, credential: string, address: string, salida: object, keep: object, base?: string, wait?: number }} o
 *   `path`, the one of the application, without bars; `credential`, its own, to ask the portal; `address`, the accepted one; `salida`, what its manifest declares
 * @returns the function that answers each request, with `round()`, which looks at every key
 */
export function wayOut({ application, path, issuer, jwk, credential, address, salida, operations = [], keep, base = "http://proxy:8081/internal/", destination = "http://app-" + application + ":8083", calendar, wait = WAIT }) {
  // Only the open and completed team lists may expand assignees and project. Search shares the personal list.
  const lists = new Map();
  for (const [id, query] of [[TASKS, LIST], [TEAM, TEAM_LIST], [ACTIVITY, ACTIVITY_LIST]]) {
    const out = operations.find(op => op.id + "@" + op.version === id && op.tipo === (id === ACTIVITY ? "activity" : "lectura"))?.salida;
    if (application === "plane-tasks" && out?.metodo === "GET" && out.accion === "leer" && out.maxPages === 40
      && out.ruta === "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/" && "?" + out.query === query) lists.set(id, query);
  }
  if (lists.has(TASKS) && operations.some(op => op.tipo === "busqueda" && op.id + "@" + op.version === SEARCH)) lists.set(SEARCH, LIST);
  const cards = new Map(operations.filter((op) => ["accion", "inicio"].includes(op.tipo) && op.salida).map((op) => [op.id + "@" + op.version, cardOf(op, new URL(address).pathname.slice(1))]));
  const { now } = keep, publicKey = createPublicKey({ format: "jwk", key: jwk }), accepted = new URL(address), own = salida.rutas.some(({ ruta }) => ruta.includes("{espacio}"));
  const origin = accepted.origin, routes = routesOf(salida.rutas, own ? accepted.pathname.slice(1) : ""), { cabecera, quien, crear, pasos } = salida.clave;
  const files = new Map(FILES.map(([name, type, body]) => [name === "page.html" ? "" : name, { type, body: body.replace("{{application}}", application) }]));
  const known = new Map(), calls = new Map(), checked = new Map(), room = gate(AT_ONCE), inTurn = turns();

  // ---- Who asks

  function verified(token) {
    const [header, claims, signature, ...rest] = String(token ?? "").split(".");
    try {
      const { alg, kid, typ } = part(header), pass = part(claims), at = Math.floor(now() / 1000);
      if (!rest.length && alg === "RS256" && kid === jwk.kid && typ === "oiksys.identity.v1+jwt" && verify("RSA-SHA256", Buffer.from(header + "." + claims), publicKey, Buffer.from(signature, "base64url"))
        && pass.iss === issuer && UUID.test(pass.sub) && [pass.iat, pass.exp].every(Number.isSafeInteger) && pass.iat === pass.nbf && pass.nbf <= at && pass.exp > pass.iat && pass.exp - pass.iat <= 15) return pass;
    } catch { /* not a pass */ }
    return no(401, "authentication_required");
  }
  /** The pass of a request. It has to be valid when it first comes; then it serves for fifteen seconds, with what the portal answered to it. */
  function passOf(req, audience) {
    const token = req.headers["x-oiksys-identity"];
    for (const [one, { until }] of known) if (until <= now()) known.delete(one);
    for (const [id, call] of calls) if (call.until <= now()) calls.delete(id);
    // Only the application can reuse a pass across pages of a list. A visit to the key always checks it afresh.
    const keyPage = audience === "clave:" + application;
    const pass = (!keyPage && known.get(token)) || { claims: verified(token), until: now() + PASS, said: new Map(), token };
    if (pass.claims.aud !== audience) no(401, "authentication_required");
    const claims = pass.claims;
    if ((keyPage || !known.has(token)) && claims.exp * 1000 <= now()) {
      if (keyPage && claims.member_type === "team" && claims.canal === undefined && claims.herramienta === undefined && claims.intento === undefined) no(401, "expired");
      no(401, "authentication_required");
    }
    if (claims.member_type !== "team") no(403, "forbidden");
    if (["agent", "approved"].includes(claims.canal)) {
      // An agent reads its list or Inicio, or prepares a change. What its person approved is asked for by the portal, one part with each pass.
      const does = claims.canal === "approved", list = !does && [TASKS, SEARCH, TEAM, ACTIVITY].includes(claims.operation), home = cards.get(claims.operation)?.do === null;
      if (!(list ? lists.has(claims.operation) : cards.get(claims.operation)?.[does ? "do" : "prepare"]) || audience !== application
          || !UUID.test(claims.connection_id) || !UUID.test(claims.jti) || claims.herramienta !== undefined || claims.intento !== undefined
          || (does ? !UUID.test(claims.approval) || !UUID.test(claims.approved_part) : claims.approval !== undefined || claims.approved_part !== undefined)
          || !(req.method === "GET" && (req.url === "/_account" || !list && !home && req.url === "/_accounts") || req.url.startsWith("/out/") && (does || req.method === "GET"))) no(403, "forbidden");
      // A single budget per live call, even if the same signature is written another way.
      if (claims.exp * 1000 <= now()) no(401, "authentication_required");
      const prior = calls.get(claims.jti);
      if (prior) return prior;
      pass.until = claims.exp * 1000;
      pass.remaining = does ? 120 : home ? 80 : 40;
      pass.card = list ? null : cards.get(claims.operation)[does ? "do" : "prepare"];
      calls.set(claims.jti, pass);
      return pass;
    }
    if (claims.canal !== undefined || claims.approval !== undefined) no(403, "forbidden");
    if (!keyPage) known.set(token, pass);
    return pass;
  }

  async function portal(route, headers) {
    const response = await fetch(base + route, { headers, signal: AbortSignal.timeout(PORTAL) }).catch(() => no(503, "unavailable"));
    if (!response.ok) {
      await response.body?.cancel();
      // With the pass of a person it is about them. With the credential of the application, it is that nobody could answer.
      if (headers["X-Oiksys-Identity"] && response.status === 401) no(401, "authentication_required");
      if (headers["X-Oiksys-Identity"] && response.status === 403) no(403, "forbidden");
      no(503, "unavailable");
    }
    return response.json().catch(() => no(503, "unavailable"));
  }
  const authorization = "Bearer " + credential;
  const company = salida.clave.de === "empresa"
    ? companyReader({ keep, application, origin, salida, authorization, destination, calendar, portal, repeated, no }) : null;
  /** What the portal knows of a person now. An answer that is not whole is none. */
  async function person(id) {
    const said = await portal("permisos/v1/personas/" + id, { authorization });
    if (said?.user_id !== id || !["team", "client", null].includes(said.member_type) || !said.permisos || !(said.agents_generation === null || UUID.test(said.agents_generation))) no(503, "unavailable");
    return { generation: said.agents_generation, name: typeof said.name === "string" ? said.name : null, team: said.member_type === "team", may: said.member_type === "team" && Object.keys(said.permisos[application] ?? {}).length > 0 };
  }
  async function projectsFor(id, action) {
    const { proyectos } = await portal("permisos/v1/clientes?" + new URLSearchParams([["persona", id], ["app", application], ["accion", action], ["con", "proyectos"]]), { authorization });
    return proyectos && typeof proyectos === "object" ? new Set(Object.values(proyectos)) : no(503, "unavailable");
  }
  /** What is asked once for each pass. What failed is asked again. */
  function once(pass, name, work) {
    if (!pass.said.has(name)) pass.said.set(name, work().catch((error) => { pass.said.delete(name); throw error; }));
    return pass.said.get(name);
  }

  // ---- The outside

  // Plane counts requests, not questions. All connections and passes of one person share this rolling
  // minute. Leave 20 of the usual 60 for the person, and stop agents earlier after a busy page.
  const spent = new Map();
  function charge(person, agent = false) {
    if (!lists.size) return;
    const at = now();
    for (const [id, times] of spent) if (at - times.at(-1).at >= MINUTE) spent.delete(id);
    const recent = (spent.get(person) ?? []).filter(one => at - one.at < MINUTE);
    if (agent && (recent.length >= 48 || recent.filter(one => one.agent).length >= 40)) no(429, "try_later");
    // Only the most recent 48 can affect the decision. A page is never refused here.
    spent.set(person, [...recent.slice(-47), { at, agent }]);
  }

  async function outside(target, key, time, { accept = "application/json", method = "GET", body, signal } = {}) {
    const response = await fetch(origin + target, { method, body, redirect: "manual", headers: { accept, ...(body === undefined ? {} : { "content-type": "application/json" }), [cabecera]: key }, signal: AbortSignal.any([AbortSignal.timeout(time), ...(signal ? [signal] : [])]) }), chunks = [];
    const type = response.headers.get("content-type") ?? "application/octet-stream", later = response.headers.get("retry-after"), has = repeated(key);
    let size = 0, repeats = has(type + "\n" + (later ?? "") + "\n");
    for await (const chunk of response.body ?? []) { if ((size += chunk.length) > MOST) throw Error("too large"); repeats ||= has(chunk); chunks.push(chunk); }
    return { status: response.status, type, later, body: Buffer.concat(chunks), repeats };
  }
  /**
   * Whose a key is: `{ id, email }`, or `{ refused: true }`; `undefined`, nobody knows. `ended`: the outside said it with the words that the
   * manifest gives, so it is not something in front of it, like a proxy, that refuses everybody.
   */
  async function whose(key, time, person, agent = false) {
    charge(person, agent);
    try {
      const { status, body } = await outside(quien.ruta, key, time);
      if (agent && status === 429) return { busy: true };
      if ([401, 403].includes(status)) return { refused: true, ended: refusedAs(body) };
      const said = status === 200 ? JSON.parse(body) : {}, id = said[quien.id], email = said[quien.correo];
      return typeof id === "string" && id && typeof email === "string" && EMAIL.test(email) && !repeated(key)(id + "\n" + email) ? { id, email: email.toLowerCase() } : undefined;
    } catch { return undefined; }
  }
  const refusedAs = (body) => { try { const said = JSON.parse(body); return quien.rechazo !== undefined && Object.entries(quien.rechazo).every(([field, words]) => said[field] === words); } catch { return false; } };
  // Check only a personal key. A late answer must never retire a replacement, even in the same millisecond.
  const same = (a, b) => a && b && a.since === b.since && a.account === b.account && a.email === b.email && a.generation === b.generation;
  /** Plane counts only the rows visible to the caller. Even a perfect count of zero can be a guest's view.
   * Only this check can ask for roles. Never pass the workspace list or the roles to the application. */
  async function wholeProjects(pass, row, began, signal) {
    try {
      const { sub: person, canal } = pass.claims;
      const me = canal === "agent" ? await live(pass) : null;
      const projects = me ? new Set(me.clientes.map(({ id }) => me.proyectos[id]))
        : await once(pass, "projects leer", () => projectsFor(person, "leer"));
      const current = keep.row(person), time = Math.min(wait - (now() - began), SHORT);
      if (time <= 0 || signal.aborted || !same(row, current) || current.state !== "connected" || current.until <= now()
          || (me && (current.generation !== me.agents_generation || current.account !== pass.account))) return null;
      const key = keep.keyOf(current);
      if (key === null) return null;
      charge(person, canal === "agent");
      const path = "/api/v1/workspaces" + accepted.pathname + "/projects/?per_page=1000&fields=id,member_role,guest_view_all_features";
      const { status, body, repeats } = await outside(path, key, time, { signal });
      if (status !== 200 || repeats || !same(row, keep.row(person))) return null;
      const { results } = JSON.parse(body);
      if (!Array.isArray(results)) return null;
      const seen = new Set(), whole = new Set();
      for (const { id, member_role: role, guest_view_all_features: all } of results) {
        if (!projects.has(id)) continue;
        if (seen.has(id)) whole.delete(id);
        else if (role === 20 || role === 15 || (role === 5 && all === true)) whole.add(id);
        seen.add(id);
      }
      return { row, whole };
    } catch { return null; }
  }
  async function owner(row, key, agent = false) {
    const id = row.person, said = await whose(key, SHORT, id, agent), current = keep.row(id);
    if (!same(row, current) || keep.keyOf(current) !== key) no(409, "no_key");
    if (!said) no(503, "unavailable");
    if (said.busy) no(429, "try_later");
    if (said.refused) {
      if (current.state === "connected") {
        keep.note(null, id, "refused");
        keep.state(id, "refused");
        checked.set(id, { at: now(), answer: Promise.resolve("refused") });
      }
      return "refused";
    }
    if (said.id !== row.account || said.email !== row.email) {
      erase(row, "account_changed", { state: "ended" });
      return "ended";
    }
    if (current.state === "refused") keep.state(id, "connected");
    return "connected";
  }
  /** After a refusal, try again once a minute at most. A successful answer never replaces a fresh ownership check. */
  function looked(row, key) {
    const last = checked.get(row.person);
    if (last && now() - last.at < MINUTE) return last.answer;
    const answer = owner(row, key).catch(() => row.state);
    checked.set(row.person, { at: now(), answer });
    return answer;
  }

  // ---- How a key ends

  /**
   * Erases the key of a person and gives whether it still works outside. The line is written before the file goes, and is taken out
   * only when the outside says that the key is of no use there.
   */
  function erase(row, reason, { by = null, state = "named" } = {}) {
    const had = ["connected", "refused"].includes(row.state), key = had ? keep.keyOf(row) : null, n = had ? keep.leave(row, reason) : null;
    keep.remove(row.person, state);
    checked.delete(row.person);
    keep.note(by, row.person, had ? "erased" : "unnamed", reason);
    // The outside just confirmed that this key works for another account. Never send it again.
    return reason === "account_changed" || leftBehind(n, key, row.person);
  }
  async function leftBehind(n, key, person) {
    if (n === null) return false;
    if (key === null || !(await whose(key, SHORT, person))?.ended) return true;
    // If this cannot be written, the line stays: it says too much, and never too little.
    try { keep.forgive(n); return false; } catch { return true; }
  }
  /** The row of a person, once it is known that nothing has ended since it was named. */
  function alive(id, generation) {
    const row = keep.row(id);
    if (row && row.state !== "ended" && row.generation !== generation) { erase(row, "access_ended", { state: "ended" }); return keep.row(id); }
    return row;
  }
  /** Looks at everybody. The portal has to give a whole answer: with any other, nothing is erased, and nothing opens either. */
  async function round() {
    for (const name of keep.strays()) { const id = name.split(".")[0], row = keep.row(id); if (row && name === id) keep.leave(row, "cut_short"); keep.discard(name); }
    for (const { person: id } of keep.rows()) await inTurn(id, async () => {
      const said = await person(id).catch(() => null), row = keep.row(id);
      if (!said || !row || row.state === "ended") return;
      if (row.generation !== said.generation) erase(row, "access_ended", { state: "ended" });
      else if (row.state !== "named" && !said.may) erase(row, "no_permission");
      else if (row.state !== "named" && row.until <= now()) erase(row, "a_year");
    });
    keep.rounded();
  }

  // ---- What the application asks

  // No cached permission, pass extension or key repair for an agent.
  async function live(pass) {
    const me = await portal("identity/v1/me", { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.claims.sub || me.user.member_type !== "team" || me.authorization_version !== pass.claims.authorization_version
        || !UUID.test(me.agents_generation) || pass.until <= now()) no(403, "forbidden");
    return me;
  }
  async function agentAccount(pass) {
    const me = await live(pass), id = pass.claims.sub, row = keep.row(id);
    if (!row || row.generation !== me.agents_generation) return { user_id: id, state: "not_named" };
    if (row.state !== "connected" || row.until <= now()) return { user_id: id, state: row.state === "connected" ? "ended" : row.state };
    pass.account ??= row.account;
    if (pass.account !== row.account) no(403, "forbidden");
    return { user_id: id, state: row.state, account: row.account, until: new Date(row.until).toISOString() };
  }
  async function account(pass, check = true) {
    if (pass.claims.canal !== undefined) return agentAccount(pass);
    const id = pass.claims.sub, { may, generation } = await once(pass, "person", () => person(id));
    if (!may) no(403, "forbidden");
    let row = alive(id, generation);
    if (check && row?.state === "connected") {
      // Each request starts here, including a list that Tareas can serve from memory with a reused pass.
      await room(async () => {
        if (!same(row, keep.row(id))) no(409, "no_key");
        const key = keep.keyOf(row);
        if (key === null) erase(row, "unreadable");
        else if (await owner(row, key) === "connected") pass.owner = row;
      });
      row = keep.row(id);
    }
    const state = row?.state ?? "not_named";
    // One that was refused is tried again, for the next request: a fault outside mends itself.
    if (state === "refused") { const key = keep.keyOf(row); if (key !== null) looked(row, key); }
    return { user_id: id, account: row?.account ?? null, state, until: row?.until ? new Date(row.until).toISOString() : null };
  }
  /** Everybody who has connected their account and whose access goes on, each with it and with their name here: who may be given something of this program. */
  async function accounts(pass) {
    // While a change is prepared or done nobody is in front. The program needs it to say who each account is, and only their person reads it.
    if (pass.claims.canal !== undefined) { if (!pass.card) no(403, "forbidden"); await live(pass); }
    else await account(pass, false);
    const some = gate(AT_ONCE), all = await Promise.all(keep.rows().filter(({ state }) => state === "connected").map(({ person: id }) => some(async () => {
      const { may, generation, name } = await person(id), row = may ? alive(id, generation) : null;
      return row?.state === "connected" && row.until > now() ? [{ user_id: id, account: row.account, name }] : [];
    })));
    return { accounts: all.flat() };
  }
  /**
   * The body of a change: `{ text, actions }`. Only declared fields, and one at least: without any there would be no permission to ask
   * for. It goes out written again from what was checked, and not as it came.
   */
  async function changeOf(req, fields) {
    const chunks = [];
    let size = 0, body;
    for await (const chunk of req) if ((size += chunk.length) <= CHANGE) chunks.push(chunk);
    try { body = size > CHANGE ? null : JSON.parse(Buffer.concat(chunks)); } catch { /* the same as a body of another shape */ }
    const names = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [];
    if (!names.length || !names.every((name) => Object.hasOwn(fields, name))) no(403, "not_declared");
    return { text: JSON.stringify(body), actions: [...new Set(names.map((name) => fields[name]))] };
  }
  /**
   * One change of a part that its person approved (docs/contracts/oiksys-proposals-v1.md, section 4), compared with what they saw just before it leaves. A task is
   * created with the identifier that this part gives it, with the same words, day and labels, and for the same people or for nobody yet; a step, inside its piece.
   * Then only the people of a step that was created here can be set, and only those. A task that was already there is changed only in what they saw, and only while it
   * is as it was seen: `task`, `revision`, `state` and `people` of the seal, with `change`, and `to`, who receives it. It gives which thing of the part it is.
   */
  function asSeen(pass, method, project, target, { text }, approval) {
    const body = JSON.parse(text), { sub, approval: list, approved_part: part, operation } = pass.claims, wrong = () => no(403, "forbidden");
    if (approval?.id !== list || approval.part !== part || approval.operation !== operation || approval.project !== project || !Array.isArray(approval.seal)) wrong();
    const same_ = (people, those) => Array.isArray(people) && JSON.stringify([...people].sort()) === JSON.stringify(those), task = target.split("/work-items/")[1].split("/")[0];
    const there = method === "PATCH" ? approval.seal.findIndex((one) => one?.change && one.task === task) : -1;
    if (there >= 0) {
      const { change, revision, state, people, to } = approval.seal[there], now_ = pass.looked?.get(task), [field, ...more] = Object.keys(body);
      if (more.length || Object.keys(change).join() !== field || !now_ || now_.revision !== revision || now_.state !== state || !same_(now_.people, people) || !people.includes(pass.account)) wrong();
      if (field === "state") { if (!UUID.test(body.state) || body.state !== change.state) wrong(); return there; }
      // Another day, and never none: taking it away is not something that anybody can have read.
      if (field === "target_date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(body.target_date) || body.target_date !== change.target_date) wrong(); return there; }
      // It leaves only for the account that the person chosen by its owner has connected now, and nobody else can lose it.
      const receiver = field === "assignees" && to !== sub && approval.people?.includes(to) ? keep.row(to) : null;
      if (people.length !== 1 || receiver?.state !== "connected" || receiver.until <= now() || !same_(body.assignees, change.assignees) || !same_(body.assignees, [receiver.account])) wrong();
      return there;
    }
    if (method === "PATCH") {
      const n = keep.created(part).findIndex((one) => one === task);
      if (n < 1 || !same_(body.assignees, approval.seal[n]?.people)) wrong();
      return n;
    }
    const [own_, at] = String(body.external_id).split(":"), n = Number(at), seen = approval.seal[n];
    if (method !== "POST" || task || body.external_source !== "oiksys" || own_ !== nameOf(sub, part) || String(n) !== at || !seen) wrong();
    // One new task: its words are in the seal as its person left them, and it leaves only for the account that whoever was named has connected now. If nobody was, for their own.
    if (seen.title !== undefined) {
      const receiver = (seen.to === sub ? !approval.people : approval.people?.includes(seen.to)) ? keep.row(seen.to) : null;
      if (approval.seal.length !== 1 || body.name !== seen.title || (body.description_html ?? null) !== (seen.text ? paragraphs(seen.text) : null) || (body.target_date ?? null) !== seen.due || body.labels?.length || body.parent !== undefined
        || seen.by !== pass.account || receiver?.state !== "connected" || receiver.until <= now() || !same_(body.assignees, seen.people) || !same_(body.assignees, [receiver.account])) wrong();
      return n;
    }
    if (createHash("sha256").update(JSON.stringify([body.name, body.description_html ?? null, body.target_date ?? null, [...body.labels ?? []].sort()])).digest("hex") !== seen.digest
        || !(same_(body.assignees, seen.people) || n > 0 && same_(body.assignees, []))
        || (n ? !body.parent || body.parent !== keep.created(part)[0] : body.parent !== undefined)) wrong();
    return n;
  }
  /** A text without any format as a program of outside keeps it, one paragraph for each line: what the application made of it has to be this. */
  const paragraphs = (text) => text.split("\n").map((line) => `<p>${line.replace(/[&<>]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[sign])}</p>`).join("");
  const nameOf = (person, part) => createHash("sha256").update(`${person} ${part}`).digest("hex").slice(0, 32);
  /** `gone`: whoever asks has closed the request, and nobody waits for the answer. */
  async function goOut(req, pass, gone) {
    const began = now(), id = pass.claims.sub, target = req.url.slice("/out".length), [route] = target.split("?");
    const found = routes.filter(({ method }) => method === req.method).map((one) => ({ ...one, match: one.path.exec(route) })).find(({ match }) => match) ?? no(403, "not_declared");
    // `agent`: nobody is in front, so everything is asked again each time. `card`: only what a change declares, while it is prepared or done.
    const agent = pass.claims.canal !== undefined, does = pass.claims.canal === "approved";
    let external = null;
    if (pass.card) {
      const query = target.slice(route.length + 1), one = pass.card.find((each) => each.method === req.method && each.path.test(route) && each.query.test(query));
      if (!one || !UUID.test(found.match.groups.project) || !pass.account || pass.remaining-- <= 0) no(403, "not_declared");
      external = decodeURIComponent(one.query.exec(query).groups?.id ?? "") || null;
      if (external && external.split(":")[0] !== nameOf(id, pass.claims.approved_part)) no(403, "not_declared");
      if (one.fields) found.fields = Object.fromEntries(one.fields.map((name) => [name, found.fields[name]]));
    } else if (agent) {
      const project = found.match.groups.project;
      const list = "/api/v1/workspaces/" + accepted.pathname.slice(1) + "/projects/" + project + "/work-items/" + lists.get(pass.claims.operation);
      if (found.action !== "leer" || found.fields || !UUID.test(project) || !target.startsWith(list)
          || !/^(?:&cursor=250:(?:[1-9]|[12][0-9]|3[0-9]):0)?$/.test(target.slice(list.length))
          || !pass.account || pass.remaining-- <= 0) no(403, "not_declared");
    }
    const change = found.fields ? await changeOf(req, found.fields) : null, usable = (...states) => {
      const row = keep.row(id);
      if (!states.includes(row?.state)) no(409, "no_key");
      const key = keep.keyOf(row);
      if (key === null) { erase(row, "unreadable"); no(409, "no_key"); }
      return [row, key];
    };
    /** Whether the portal says yes to each action, now or, with `once`, once for each pass. */
    async function allowed(actions, ask) {
      const [{ may, generation }, ...lists] = await Promise.all([ask("person", () => person(id)), ...actions.map((action) => ask("projects " + action, () => projectsFor(id, action)))]);
      if (!may || !lists.every((projects) => projects.has(found.match.groups.project))) no(403, "forbidden");
      alive(id, generation);
    }
    let row, key, thing = null;
    if (!change && !agent) {
      await allowed([found.action], (name, work) => once(pass, name, work));
      [row, key] = usable("connected", "refused");
      if (row.state === "refused" && await looked(row, key) !== "connected") no(409, "no_key");
    }
    const answer = await room(async () => {
      // The last thing before a change leaves is the question about it, and its yes is for nothing else.
      if (change) await allowed(change.actions, (name, work) => work());
      if (!agent) {
        [row, key] = usable("connected");
        if (change || !same(pass.owner, row)) {
          if (await owner(row, key) !== "connected") no(409, "no_key");
          if (change) await allowed(change.actions, (name, work) => work());
        }
      }
      if (agent) {
        let me = await live(pass);
        if (!pass.owner) {
          if (!me.clientes?.some(({ id }) => me.proyectos?.[id] === found.match.groups.project)) no(403, "forbidden");
          await once(pass, "owner", async () => {
            const [one, secret] = usable("connected");
            if (one.generation !== me.agents_generation || one.account !== pass.account || one.until <= now()
                || await owner(one, secret, !does) !== "connected") no(409, "no_key");
            pass.owner = one;
          });
          me = await live(pass);
        }
        if (!me.clientes?.some(({ id }) => me.proyectos?.[id] === found.match.groups.project)) no(403, "forbidden");
        row = keep.row(id);
        if (!same(pass.owner, row) || row.state !== "connected" || row.generation !== me.agents_generation || row.account !== pass.account
            || row.until <= now() || gone.aborted) no(409, "no_key");
        if (change) thing = asSeen(pass, req.method, found.match.groups.project, route, change, me.approval);
      }
      const left = wait - (now() - began);
      // Nobody waits for it any more, or there is no time to know what became of it: it has not left, and that is known.
      if (change && (gone.aborted || left <= 0)) no(503, "unavailable");
      if (left <= 0) no(504, "outside_timeout");
      // Read again after the wait: a key that was cut meanwhile does not go out.
      if (agent) {
        key = keep.keyOf(row);
        if (key === null) no(409, "no_key");
      } else {
        const [current, secret] = usable("connected");
        if (!same(row, current) || key !== secret) no(409, "no_key");
      }
      charge(id, agent && !does);
      return outside(target, key, left, { accept: agent ? "application/json" : req.headers.accept, method: req.method, body: change?.text, signal: gone }).catch((error) => no(...(error.name === "TimeoutError" ? [504, "outside_timeout"] : [502, "outside_failed"])));
    });
    // The outside says the same of a dead key and of a project where this person is not. Only it knows which one it is.
    if (agent && (answer.status === 401 || answer.status === 403 && refusedAs(answer.body))) no(409, "no_key");
    if (!agent && [401, 403].includes(answer.status) && await looked(row, key) !== "connected") no(409, "no_key");
    // An outside that repeats what it receives would give the key to the application.
    if (answer.repeats) no(502, "outside_failed");
    // One check shared by the first pages of this team read. The page can reuse a pass across several reads.
    const read = agent ? pass.claims.jti : req.headers["x-oiksys-team-read"], project = found.match.groups.project;
    const team = agent ? pass.claims.operation : TEAM;
    if ([TEAM, ACTIVITY].includes(team) && lists.has(team) && UUID.test(read) && req.method === "GET" && found.action === "leer" && answer.status === 200
        && target === "/api/v1/workspaces" + accepted.pathname + "/projects/" + project + "/work-items/" + lists.get(team)) {
      const coverage = await once(pass, "team " + read, () => room(() => wholeProjects(pass, row, began, gone)));
      return { ...answer, whole: same(coverage?.row, row) && coverage.whole.has(project) };
    }
    // Which task each thing is, for what comes after it. Also after a cut: the outside says it to whoever asks by its identifier.
    if (does && (req.method === "POST" || external) && [200, 201, 409].includes(answer.status)) {
      const made = JSON.parse(answer.body)?.id;
      if (UUID.test(made)) keep.creates(pass.claims.approved_part, thing ?? Number(external.split(":")[1]), made);
    }
    // How a task was the last time that this part looked at it: what is changed has to be still what its person saw.
    if (does && req.method === "GET" && answer.status === 200 && route.includes("/work-items/")) {
      const { id: task, updated_at: revision, state, assignees } = JSON.parse(answer.body);
      if (task && revision !== undefined) (pass.looked ??= new Map()).set(task, { revision, state: state?.id, people: assignees });
    }
    return answer;
  }

  // ---- The page of the key

  async function bodyOf(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 4096) no(413, "too_large"); chunks.push(chunk); }
    try { const body = JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    return no(422, "invalid_request");
  }
  const day = (at) => (at ? new Date(at).toISOString() : null);
  const lines = (id = null) => keep.left(id).map(({ n, person: whom, email, reason, at }) => ({ n, user_id: whom, account: email, reason, at: day(at) }));
  function about(id, administers) {
    const row = keep.row(id), state = row?.state ?? "not_named";
    return { schema_version: "oiksys.way-out.v1", state, named: row && state !== "ended" ? row.email : null, account: row?.account ?? null, since: day(row?.since), until: day(row?.until), pending: lines(id),
      program: salida.programa, create: origin + crear, steps: pasos, administers };
  }
  async function connect(id, key) {
    const before = keep.row(id);
    if (typeof key !== "string" || !KEY.test(key)) no(422, "key_refused");
    if (!before || before.state === "ended") no(409, "account_not_named");
    const said = await whose(key, wait, id), refuse = (status, code) => { keep.note(id, id, "refused_on_arrival", code); no(status, code); };
    if (said === undefined) refuse(503, "outside_unavailable");
    if (said.refused) refuse(422, "key_refused");
    if (said.email !== before.email || before.account && said.id !== before.account) {
      if (before.account && (said.id === before.account || keep.keyOf(before) === key)) erase(before, "account_changed", { state: "ended" });
      refuse(409, "another_account");
    }
    // It has taken a while outside: whoever left meanwhile is not connected.
    const { may, generation } = await person(id);
    if (!may) no(403, "forbidden");
    const row = alive(id, generation), had = row.state !== "named";
    if (!same(before, row) || row.state === "ended") no(409, "account_not_named");
    // From here to the end there is no wait: of two people with the same account, one of them finds it taken.
    if (keep.taken({ person: id, account: said.id })) refuse(409, "account_taken");
    const old = had ? keep.keyOf(row) : null;
    if (old === key) { keep.state(id, "connected"); return false; }
    // One that does not open any more may still work outside: nobody knows, so it is written down as well.
    const n = had ? keep.leave(row, "replaced") : null;
    keep.connect({ person: id, account: said.id, key });
    checked.delete(id);
    keep.note(id, id, "connected");
    return leftBehind(n, old, id);
  }
  async function people(req, id, by) {
    if (!id) { if (req.method !== "GET") no(405, "method_not_allowed"); return { people: keep.rows().map((row) => ({ user_id: row.person, account: row.email, state: row.state, since: day(row.since), until: day(row.until) })), pending: lines() }; }
    if (!["PUT", "DELETE"].includes(req.method)) no(405, "method_not_allowed");
    const email = req.method === "PUT" ? String((await bodyOf(req)).account ?? "").trim().toLowerCase() : null;
    if (email !== null && !EMAIL.test(email)) no(422, "invalid_request");
    return inTurn(id, async () => {
      const { team, generation } = await person(id), row = keep.row(id);
      if (email === null) { if (row && row.state !== "ended") return { still_works: await erase(row, "cut", { by, state: "ended" }) }; return { still_works: false }; }
      if (!team || !generation) no(404, "not_found");
      if (keep.taken({ person: id, email })) no(409, "account_taken");
      // Naming always starts again, also with the same e-mail.
      const still = row && ["connected", "refused"].includes(row.state) ? erase(row, "named_again", { by }) : false;
      keep.name({ person: id, email, generation });
      keep.note(by, id, "named", email);
      return { still_works: await still };
    });
  }
  // What an administrator read of a place serves the other lines of that place that the page looks at by itself (`recent`), for a moment and with the same key.
  // Those looks leave them half of their minute in Plane. Whoever presses the button reads again, whatever is left.
  const RECENT = 20_000, HALF = 30, readings = new Map();
  const spentBy = (id) => (spent.get(id) ?? []).filter(({ at }) => now() - at < MINUTE).length;
  // One decision only, to the portal. The signed target is never supplied by Tareas or by a browser.
  async function membership(pass, target) {
    const by = pass.claims.sub, subject = keep.row(target.person);
    if (application !== "plane-tasks" || !own || !UUID.test(target.person) || target.person === by
        || (target.project !== undefined && !UUID.test(target.project))
        || !UUID.test(target.generation) || subject?.generation !== target.generation) no(503, "unavailable");
    const verify = async () => {
      const [me, user] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), person(by)]);
      if (me?.user?.id !== by || me.user.member_type !== "team" || me.capabilities?.manage_people !== true
          || me.authorization_version !== pass.claims.authorization_version || !user.may) no(403, "forbidden");
      if (target.project && !(await projectsFor(by, "leer")).has(target.project)) no(403, "forbidden");
      const row = keep.row(by);
      if (!["connected", "refused"].includes(row?.state) || row.until <= now() || row.generation !== user.generation
          || row.account === subject.account || row.email === subject.email) no(409, "no_key");
      return row;
    };
    return room(async () => {
      const row = await verify(), key = keep.keyOf(row), place = `${by}/${target.project ?? "all"}`;
      for (const [one, { at }] of readings) if (now() - at >= RECENT) readings.delete(one);
      const lately = (what) => { const last = target.recent && row.state === "connected" ? readings.get(what) : null; return same(last?.row, row) ? last : null; };
      if (!key) no(409, "no_key");
      let rows = lately(place)?.rows;
      if (rows) return { member: memberOf(rows, target, subject) };
      if (target.recent && spentBy(by) >= HALF) no(429, "try_later");
      // One that was refused is asked about again, once a minute at most, as when they open the application.
      if (!lately(by)) {
        if (await (row.state === "refused" ? looked(row, key) : owner(row, key)) !== "connected") no(409, "no_key");
        readings.set(by, { at: now(), row });
      }
      const current = await verify();
      if (!same(row, current) || current.state !== "connected" || keep.keyOf(current) !== key) no(409, "no_key");
      const members = target.project ? "/projects/" + target.project + "/project-members-lite/" : "/members-lite/";
      const route = "/api/v1/workspaces" + accepted.pathname + members + "?per_page=1000";
      charge(by);
      const answer = await outside(route, key, SHORT);
      if (answer.status !== 200 || answer.repeats) no(503, "unavailable");
      const data = JSON.parse(answer.body);
      rows = data?.results;
      if (!Array.isArray(rows) || data.total_count !== rows.length || data.next_page_results !== false
          || rows.some(one => !UUID.test(one?.id) || typeof one.is_active !== "boolean" || !EMAIL.test(one.email))
          || new Set(rows.map(one => one.id)).size !== rows.length
          || !rows.some(one => one.id === row.account && one.is_active && one.email.toLowerCase() === row.email)) no(503, "unavailable");
      readings.set(place, { at: now(), row, rows });
      return { member: memberOf(rows, target, subject) };
    });
  }
  /** Whether somebody is in a whole list of members. */
  function memberOf(rows, target, subject) {
    if (!same(subject, keep.row(target.person))) no(503, "unavailable");
    const matches = rows.filter(one => one.id === subject.account || one.email.toLowerCase() === subject.email);
    // An inactive account with the named email may be a different person. Only a verified ID can prove absence.
    const member = matches.some(one => one.is_active);
    if ((!subject.account && !member) || matches.length > 1 || matches.some(one => one.email.toLowerCase() !== subject.email
        || subject.account && one.id !== subject.account)) no(503, "unavailable");
    return member;
  }
  async function keyPage(req, route) {
    const pass = passOf(req, "clave:" + application), by = pass.claims.sub, api = `/api/${path}/_key/`, page = `/${path}/_key/`;
    const target = pass.claims.membership_check;
    if (target !== undefined || route === api + "membership") {
      if (!target || req.method !== "POST" || req.url !== api + "membership" || company
          || ["canal", "herramienta", "intento", "approval"].some(field => Object.hasOwn(pass.claims, field))
          || req.headers["transfer-encoding"] || Number(req.headers["content-length"] ?? 0)) no(403, "forbidden");
      return json(200, await membership(pass, target));
    }
    if (route.startsWith(page)) {
      const file = files.get(route.slice(page.length)) ?? no(404, "not_found");
      if (!["GET", "HEAD"].includes(req.method)) no(405, "method_not_allowed");
      return { status: 200, type: file.type, body: file.body, headers: { "content-security-policy": CSP, "x-content-type-options": "nosniff" } };
    }
    if (company) {
      const what = route.slice(api.length);
      if (req.url !== route || !["me", "tie", "read"].includes(what)) no(404, "not_found");
      if (["canal", "herramienta", "intento", "approval"].some(field => Object.hasOwn(pass.claims, field))) no(403, "forbidden");
      const body = req.method === "PUT" || what === "tie" && req.method === "DELETE" ? await bodyOf(req) : {};
      const [me, scope] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }),
        portal("permisos/v1/clientes?" + new URLSearchParams({ persona: by, app: application, accion: "leer" }), { authorization })]);
      if (me?.schema_version !== "oiksys.identity.v1" || me.user?.id !== by || me.user.member_type !== "team"
        || me.capabilities?.manage_people !== true || me.authorization_version !== pass.claims.authorization_version
        || scope?.schema_version !== "oiksys.permisos.v1" || scope.user_id !== by || scope.app !== application || scope.accion !== "leer"
        || typeof scope.todos !== "boolean" || !Array.isArray(scope.clientes) || (!scope.todos && !scope.clientes.length)
        || !scope.clientes.every(id => typeof id === "string" && /^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(id))) no(403, "forbidden");
      if (req.method === "POST" && (req.headers["transfer-encoding"] || Number(req.headers["content-length"] ?? 0))) no(422, "invalid_request");
      return json(200, await company.administer(by, req.method, what, body, scope));
    }
    // Each time, and not once for each pass: here everything changes something or shows it.
    const [me, { may, generation }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), person(by)]);
    if (me?.user?.id !== by || me.user.member_type !== "team" || !may) no(403, "forbidden");
    const administers = me.capabilities?.manage_people === true, [what, whom, ...rest] = route.slice(api.length).split("/");
    alive(by, generation);
    if (what === "me" && whom === undefined) {
      if (req.method === "GET") return json(200, about(by, administers));
      if (req.method === "PUT") { const { key } = await bodyOf(req), still = await inTurn(by, () => connect(by, key)); return json(200, { ...about(by, administers), still_works: still }); }
      if (req.method === "DELETE") { const still = await inTurn(by, async () => { const row = keep.row(by); return row && ["connected", "refused"].includes(row.state) ? erase(row, "disconnected", { by }) : false; }); return json(200, { ...about(by, administers), still_works: still }); }
      no(405, "method_not_allowed");
    }
    if (what !== "people" || rest.length || (whom !== undefined && !UUID.test(whom))) no(404, "not_found");
    if (!administers) no(403, "forbidden");
    return json(200, await people(req, whom, by));
  }
  const json = (status, body, headers = {}) => ({ status, type: "application/json", body: JSON.stringify(body), headers });

  async function answer(req, res) {
    let out;
    const [route] = req.url.split("?"), closed = new AbortController();
    res.on("close", () => closed.abort());
    try {
      if (/^\/(?:api\/)?[a-z0-9-]+\/_key\//.test(route)) out = route.startsWith(`/${path}/_key/`) || route.startsWith(`/api/${path}/_key/`) ? await keyPage(req, route) : no(404, "not_found");
      else if (company) {
        // The installer probes the private listener with an unsigned GET after a route update.
        if (!req.headers.authorization && !req.headers["x-oiksys-identity"]) no(401, "authentication_required");
        if (req.url !== "/_publications" || req.method !== "GET" || req.headers.authorization !== authorization
          || req.headers["x-oiksys-identity"]) no(403, "forbidden");
        out = json(200, { publications: company.publications() });
      }
      else if (route === "/_account" && req.method === "GET") out = json(200, await account(passOf(req, application)));
      else if (route === "/_accounts" && req.method === "GET") out = json(200, await accounts(passOf(req, application)));
      else if (route.startsWith("/out/")) {
        const { status, type, body, later, whole } = await goOut(req, passOf(req, application), closed.signal);
        out = { status, type, body, headers: { ...later && { "retry-after": later }, ...whole && { "x-oiksys-whole-project": "yes" } } };
      }
      else no(404, "not_found");
    } catch (error) {
      const { status, code } = error instanceof Refused ? error : { status: 503, code: "unavailable" };
      // Only a known static file with a valid signature and the right audience can ask for a fresh pass.
      const page = `/${path}/_key/`;
      if (code === "expired" && ["GET", "HEAD"].includes(req.method) && route.startsWith(page) && files.has(route.slice(page.length)))
        return res.writeHead(302, { location: req.url, "cache-control": "private, no-store" }).end();
      out = json(status, { error: { code } }, { "x-oiksys-way-out": code });
    }
    res.writeHead(out.status, { "content-type": out.type, "cache-control": "private, no-store", ...out.headers }).end(req.method === "HEAD" ? undefined : out.body);
  }
  return Object.assign(answer, { round: company?.round ?? round });
}
