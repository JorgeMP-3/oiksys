// Tareas, a reviewed application of the standalone server: the tasks of Plane of whoever asks (docs/contracts/oiksys-plane-tasks-v1.md).
// The portal says who asks, for which clients and which project each one has, on every request. The way out goes to Plane with
// the key of that person, which never comes here. Nothing of a request goes to the output.
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import t from "./es.mjs";
import { planeReader, Refused } from "./plane.mjs";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/tareas/", "page.html"], ["/tareas/page.js", "page.js"], ["/tareas/page.css", "page.css"], ["/tareas/es.mjs", "es.mjs"], ["/tareas/frame-link.js", "frame-link.js"]]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// The gateway waits twelve seconds (`timeout_s`): two for who asks and eight for Plane leave room for a busy machine.
const WHO = 3000, RENEW = 14 * 86400_000;
// Inicio is one screen. With more than these, the first ones by day, and a row says that there are more.
const ROWS = 200;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, STATES = new Set(["not_named", "named", "connected", "refused", "ended"]);
const part = (text) => JSON.parse(Buffer.from(text, "base64url"));
const localDay = (at) => [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const named = (task) => ({ ...task, title: task.title || t.untitled });
const byDay = (a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title, "es") || a.id.localeCompare(b.id);

/**
 * What answers each request.
 * @param {{ app: string, issuer: string, jwk: object, authorization: string, outside: string, base?: string, wayOut?: string, reader?: object, now?: () => number }} o
 *   `jwk`, the portal's public key; `authorization`, the credential of this application; `outside`, the address of Plane with its workspace
 */
export function planeTasks({ app, issuer, jwk, authorization, outside, base = "http://proxy:8081/internal/", wayOut = "http://way-out:8082/", now = Date.now, reader = planeReader({ now }) }) {
  const key = createPublicKey({ format: "jwk", key: jwk }), projectsOf = `out/api/v1/workspaces/${outside.split("/").at(-1)}/projects/`;

  async function read(url, headers, signal) {
    const response = await fetch(url, { headers, signal });
    if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 401 ? "authentication_required" : "forbidden");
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
      || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > at || at >= pass.exp || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
    // No tool, personal key or agent sees the tasks of a person.
    if (pass.member_type !== "team" || pass.canal !== undefined) throw new Refused(403, "forbidden");
    return pass;
  }
  /** Which clients they may read now, and which project each one has. */
  async function whoAsks(token, signal) {
    const pass = passOf(token), person = pass.sub;
    const [me, { clientes, proyectos }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": token }, signal),
      portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", "leer"], ["con", "proyectos"]]), { authorization }, signal)]);
    if (me.user?.id !== person || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    // Without the projects it is not known what there is to read: it is not that there is none.
    if (!proyectos || typeof proyectos !== "object") throw Error();
    const projects = new Map(clientes.filter((id) => Object.hasOwn(proyectos, id)).map((id) => [id, proyectos[id]]));
    if ([...projects.values()].some((id) => !UUID.test(id))) throw Error();
    return { person, token, projects, unlinked: clientes.filter((id) => !projects.has(id)), waiting: clientes.length ? null : await waitsFor(person, signal) };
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
  const asker = (token) => async (path, signal) => {
    const response = await fetch(wayOut + projectsOf + path, { headers: { "X-Oiksys-Identity": token, accept: "application/json" }, redirect: "manual", signal });
    const code = response.headers.get("x-oiksys-way-out") ?? undefined;
    return { status: response.status, code, body: response.ok && !code ? await response.json() : (await response.body?.cancel(), undefined) };
  };

  /** The tasks of whoever asks and what there is to say of them. `state`: `connected`, or why there is nothing to read. */
  async function tasksOf({ person, token, projects, unlinked, waiting }, account) {
    const out = { state: account.state, renew: null, items: [], unread: [], outside: [], unlinked, waiting };
    if (waiting || account.state !== "connected") return out;
    if (Date.parse(account.until) - now() < RENEW) out.renew = localDay(new Date(account.until));
    let read;
    try { read = await reader.list({ person, account: account.account, projects, ask: asker(token) }); }
    catch (error) { if (error.code === "no_key") return { ...out, state: "refused", renew: null }; throw error; }
    // Nothing at all is a fault, and not a day without tasks.
    if (read.some(({ why }) => why === "unread") && !read.some(({ some }) => some)) throw Error();
    for (const { client, why } of read) if (why) out[why].push(client);
    out.items = read.flatMap(({ tasks }) => tasks).map(named).sort(byDay);
    return out;
  }
  /** What Inicio shows. What is not a task has the day of today: without one it would be the last thing on the page. */
  function rows({ state, renew, items, unread, outside: closed, waiting }, projects) {
    const today = localDay(new Date(now())), say = (id, title, context) => ({ id: "aviso." + id, title, due: today, context }), all = projects.size > 0 && closed.length === projects.size;
    const said = waiting || state === "not_named" ? [] : state === "named" ? [say("conectar", t.home.connect, t.home.connectAbout)]
      : state !== "connected" ? [say("conectar", t.home.again, t.home.againAbout)]
      : [unread.length || items.length > ROWS ? say("faltan", t.home.missing, items.length > ROWS && !unread.length ? t.home.more(items.length) : t.home.missingAbout) : null,
        all ? say("fuera", t.home.outside, t.home.outsideAbout) : null, renew ? say("renovar", t.home.renew(renew), t.home.renewAbout) : null].filter(Boolean);
    // Each of these rows, except the one of the renewal, is there because this person may have more tasks than the ones that follow.
    // Without a name in Plane, or with one project closed to them, nobody knows, and there is no row: they cannot solve it, and the page says who can.
    const incomplete = (state === "not_named" && !waiting) || closed.length > 0 || said.some(({ id }) => id !== "aviso.renovar");
    return { schema_version: "oiksys-work.v1", ...(incomplete ? { incomplete } : {}), items: [...said, ...items.slice(0, ROWS).map(({ id, title, due, client, state: context, revision }) => ({ id, title, due, client: { id: client }, context, revision }))] };
  }
  const linked = (task) => { const [project, id] = task.id.split("."); return { ...task, url: `${outside}/projects/${project}/issues/${id}` }; };

  async function answer(req, url, who, account) {
    const path = url.pathname.startsWith("/api/tareas/v1/") ? url.pathname.slice("/api/tareas/v1/".length) : "";
    if (!["inicio", "lista", "tarea"].includes(path)) throw new Refused(404, "not_found");
    if (req.method !== "GET") throw new Refused(405, "method_not_allowed");
    if (path === "tarea") {
      const [project, id, ...rest] = (url.searchParams.get("item") ?? "").split("."), client = [...who.projects].find(([, one]) => one === project)?.[0];
      if (!client || rest.length || !UUID.test(id)) throw new Refused(404, "not_found");
      if (account.state !== "connected") throw new Refused(409, "no_key");
      const task = await reader.one({ account: account.account, client, project, id, ask: asker(who.token) });
      if (!task) throw new Refused(404, "not_found");
      return { ...linked(named(task)), today: localDay(new Date(now())) };
    }
    const tasks = await tasksOf(who, account);
    return path === "inicio" ? rows(tasks, who.projects) : { ...tasks, today: localDay(new Date(now())), items: tasks.items.map(linked) };
  }

  return async (req, res) => {
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const url = new URL(req.url, "http://application"), file = files.get(url.pathname), token = req.headers["x-oiksys-identity"], signal = AbortSignal.timeout(WHO);
    try {
      if (req.url === "/api/tareas/salud" && req.method === "GET") return json(200, { ok: true });
      if (url.pathname.startsWith("/api/")) {
        // The pass may have three seconds left: the way out sees it now, and not after the portal has answered.
        const [who, account] = await Promise.all([whoAsks(token, signal), accountOf(token, signal)]);
        return json(200, await answer(req, url, who, account));
      }
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      const opens = url.pathname === "/tareas/" && ["GET", "HEAD"].includes(req.method);
      const who = await whoAsks(token, signal).catch((error) => { if (opens && error.status === 403) return null; throw error; });
      if (!who) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      if (!file) return json(404, { error: { code: "not_found" } });
      if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
      return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
    } catch (error) {
      return error instanceof Refused ? json(error.status, { error: { code: error.code } }) : json(503, { error: { code: "unavailable" } });
    }
  };
}
