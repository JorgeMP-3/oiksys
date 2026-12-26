import { allowedClients } from "../../../src/clientes.mjs";
import { equalSecret, randomToken } from "../../../src/session-store.mjs";
import { CSP } from "../../../src/serve.mjs";
import { demoOrigin, respond } from "../../demo.mjs";
import { laterPage } from "../company-data.mjs";
import { roster, samples, seed } from "./fixtures.mjs";
import { createBoard, deny, missing, Rejection, validate } from "./board.mjs";
import { clientRows, homeRows } from "./rows.mjs";
import { pageFiles } from "./page.mjs";
import { storyGuide } from "./guide.mjs";

// Use the BFF's real directory and session instead of the agency's global
// sample lists. The workshop already uses those endpoints directly.
const directoryPaths = new Set(["/auth/session", "/api/bff/v1/clientes", "/api/bff/v1/my-clients",
  "/api/bff/v1/my-permissions", "/api/bff/v1/buscar"]);
const root = "/api/requests/v1/", page = "/requests/";
const agentPath = root + "agent";
const reads = new Set(["board", "home", "client", "my-agent", "guide"]), writes = new Set(["person", "simulate", "home", "my-agent", "demo"]);

async function scopeFor(store, tx, who, { areas, people }) {
  const id = who.person_id, person = await store.person(id, tx);
  // A move to another team invalidates the demo assignment, including its adapter.
  if (person?.member_type !== "team" || person.role !== areas[who.area].role) deny();
  await store.comprobarCatalogo(id, tx);
  const clients = await tx.query(`SELECT c.id, c.name, c.state,
    ARRAY(SELECT project_id::text FROM oiksys_plane_owners WHERE client_id=c.id) AS plane_history
    FROM oiksys_clients c`);
  const app = person.permisos.requests;
  let read = allowedClients(app?.leer, clients).clientes;
  if (who.agent) {
    const subject = await store.agent(who.id, tx);
    if (subject.state !== "active" || person.permisos.mcp?.leer !== "*") deny();
    const personal = allowedClients(subject.permisos.requests?.leer, clients).clientes;
    read = read.filter(client => personal.includes(client));
  }
  const grants = { leer: read };
  const responsible = people[areas[who.area].lead].id === id;
  for (const action of ["ask", "answer", "approve", "close"]) {
    const granted = allowedClients(app?.[action], clients).clientes;
    const blocked = (!responsible && ["approve", "answer"].includes(action))
      || (who.agent && (action === "approve" || person.permisos.mcp?.editar !== "*"));
    grants[action] = blocked ? [] : read.filter(client => granted.includes(client));
  }
  return { actor: who, grants, clients: clients.filter(c => read.includes(c.id)).map(({ id, name }) => ({ id, name })) };
}

function unauthorized() { throw new Rejection(401, "unauthorized"); }
function invalid() { throw new Rejection(400, "invalid_request"); }
async function body(req) {
  if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json") invalid();
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 32768) invalid();
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { invalid(); }
}

function send(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store",
    "x-content-type-options": "nosniff" }).end(JSON.stringify(data));
}

/**
 * @param {object} config  the case of a company (agency.json, requests.json)
 * @param {{ desk?: object | ((o: object) => object) | null, other?: string | null }} [o]
 *   desk: who answers for the agents (docs/contracts/oiksys-requests-my-agent-v1.md); a function receives what it needs of here.
 *   other: the address of the other company's demonstration
 */
export function createExtension(config, { desk: plugged = null, other = null } = {}) {
  const { areas } = config;
  const team = roster(config), { actor, lead, names, ids: people } = team;
  const agents = Object.fromEntries(Object.entries(areas).filter(([, area]) => area.agent_id).map(([id]) => [id, randomToken()]));
  const guide = storyGuide({ config, team, root: page, other });
  return { people, names, agents, team: Object.values(people), strip: guide.strip, async mount({ server, base, transport }) {
    const store = server.permisosStore, files = await pageFiles(page);
    const regrant = await seed(server, config);
    const leads = Object.fromEntries(Object.entries(areas).map(([id, area]) => [id, { lead: config.people[area.lead].name, agent: area.agent_id ? area.agent : null,
      clients: config.people[area.lead].clients.map(client => config.clients[client].id) }]));
    let run;
    const begin = () => { run = createBoard({ ...samples(config, team, Date.now()), leads }, areas, Date.now, area => desk?.spent?.(area) === true); run.client = config.clients[config.change.client].id; };

    /** The permissions of now, for this action. What cannot be asked of an area is not there. */
    const scoped = (who, command) => store.snapshot(async tx => {
      const current = await scopeFor(store, tx, who, config);
      if (command.action === "ask") {
        if (!Object.hasOwn(areas, command.to) || !current.grants.ask.includes(command.client_id)) missing();
        const destination = await scopeFor(store, tx, lead(command.to), config);
        if (!destination.grants.approve.includes(command.client_id) || !destination.grants.answer.includes(command.client_id)) missing();
      }
      return current;
    });
    const perform = async (who, command) => run(await scoped(who, command), command);
    // An agent that is acted goes through the same door as the button «simulate»: same actions, same permissions, same quota.
    const desk = typeof plugged === "function" ? plugged({ config, team, perform: (key, command) => perform({ ...actor(key, true), simulated: true }, validate(command, true)) }) : plugged;
    begin();

    /** Whoever answers for the agents finds out about what has just happened. */
    function tell(command, { item }) {
      if (!item || command.action === "acknowledge") return;
      if (item.state === "open") desk?.asked?.(item);
      if (item.state === "answered") desk?.answered?.(item);
    }

    async function route(req, url) {
      const path = url.pathname;
      if (path === "/api/requests/health" && req.method === "GET" && !req.headers.authorization) return { ok: true };
      if (path === agentPath) {
        const key = Object.keys(agents).find(k => equalSecret(req.headers.authorization, "Bearer " + agents[k]));
        if (!key || req.headers.cookie !== undefined) unauthorized();
        const command = validate(await body(req), true), result = await perform(lead(key, true), command);
        tell(command, result);
        return result;
      }
      // Never forward a bearer to the example's passwordless person switch,
      // other simulated services or the BFF, even alongside a valid cookie.
      if (req.headers.authorization !== undefined) deny();
      const get = req.method === "GET", detail = /^\/api\/requests\/v1\/threads\/([a-z0-9-]{1,80})$/.exec(path), name = path.startsWith(root) ? path.slice(root.length) : "";
      if (get ? !(detail || reads.has(name)) : !writes.has(name)) missing();
      const input = get ? undefined : await body(req);
      const session = await fetch(base + "/auth/session", { redirect: "error",
        headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
      if (session.status === 401) unauthorized();
      if (!session.ok) throw new Rejection(503, "unavailable");
      const { user, csrf_token } = await session.json();
      if (!get && (req.headers.origin !== demoOrigin(req) || !equalSecret(req.headers["x-csrf-token"], csrf_token))) deny();
      if (user.is_guest !== false) deny();
      const key = Object.keys(people).find(k => people[k] === user.id);
      // The guide is over the page of anybody who tries the example, also of somebody who has nothing to do with Peticiones.
      if (name === "guide") return guide.read(run, await standing(), key ?? null, { ver: url.searchParams.get("ver"), item: url.searchParams.get("item") });
      if (name === "demo") return control(input);
      if (!key) deny();
      const { area } = actor(key), simulate = name === "simulate";
      // With real agents connected, the last write of a day may be the one a turn has kept for its answer: nobody plays them.
      if (simulate && (areas[area].lead !== key || !Object.hasOwn(agents, area) || (desk && desk.acted !== true))) deny();
      const who = actor(key, simulate);
      if (simulate) who.simulated = true;
      if (name === "my-agent") return mine(key, who, input);
      if (name === "home" && !get) return seen(who, input);
      const command = get ? (detail ? { action: "search", id: detail[1] } : { action: "board" }) : validate(input, simulate);
      const result = await perform(who, command);
      if (name === "home") return homeRows(result);
      if (name === "client") {
        const client = url.searchParams.get("client");
        if (!result.grants.leer.includes(client)) missing();
        return clientRows(result, client);
      }
      tell(command, result);
      return result;
    }

    /** «Visto» on a row of Inicio, and taking it back: the same write as in the page, with the same permission. */
    async function seen(who, input) {
      const { id, revision, done } = input ?? {};
      if (Object.keys(input ?? {}).length !== 3 || typeof done !== "boolean") invalid();
      await perform(who, validate({ action: "acknowledge", id, revision, undo: !done }, false));
      return { revision, done };
    }

    /** The page of one's own agent. Without a desk there is no such part, and the page does not offer it. */
    async function mine(key, who, input) {
      if (!desk) missing();
      const { grants } = await scoped(who, { action: "board" }), own = areas[who.area].lead === key && Object.hasOwn(agents, who.area) ? who.area : null;
      const answer = await desk.page({ area: own, clients: grants.leer, command: input });
      if (input !== undefined) return answer;
      guide.give(key, answer.turns);
      // The errand to offer starts the case and names its client: only for whoever starts it, until it has begun and while they may ask about that client.
      return own === config.change.from && grants.ask.includes(run.client) && !guide.begun(run) ? answer : { ...answer, example: null };
    }

    /** What the agents are doing, for the guide: it says nothing of any request. */
    const standing = async () => {
      if (!desk) return null;
      // Of the agent of whoever asks, what its person can read of it: that is what their page draws.
      const area = Object.hasOwn(agents, config.change.from) ? config.change.from : null, own = area && await scoped(lead(area), { action: "board" }).catch(() => null);
      const { agent, code, turns, agents: all } = await desk.page({ area, clients: own?.grants.leer ?? [] });
      return { acted: desk.acted === true, set: Boolean(desk.set), agents: all, asker: { state: agent?.state ?? null, code, turns } };
    };

    /** What only a demonstration has: an agent that is off or has nothing left for today, and starting again. */
    async function control(input) {
      const fields = Object.keys(input ?? {}).sort().join();
      if (fields === "restart" && input.restart === true) {
        guide.restart();
        await regrant();
        // When this ends no turn of before can write any more, so the requests start again right after it.
        await desk?.restart?.();
        begin();
        return { ok: true };
      }
      if (fields !== "area,mode" || !desk?.set || typeof input.area !== "string" || !Object.hasOwn(areas, input.area)) invalid();
      await desk.set(input.area, input.mode);
      return { ok: true };
    }

    /** The document. The first visit, signing in and changing person belong to the example's transport, as in every page. */
    async function show(req, res, url) {
      const cookie = transport.upstreamCookie(req.headers.cookie);
      if (url.searchParams.has("rol") || cookie.endsWith("=")) return false;
      const session = await fetch(base + "/auth/session", { headers: { cookie } });
      const away = to => { res.writeHead(302, { location: to, "cache-control": "no-store" }).end(); return true; };
      if (!session.ok) return away("/next/");
      const own = await session.json(), written = await server.pageFor(own);
      if (!written || !written.data.catalogue.some(group => group.items.some(item => item.id === "requests"))) return away("/next/");
      const key = Object.keys(people).find(k => people[k] === own.user.id);
      if (key) guide.visit(key);
      const html = files.document({ agent: Boolean(desk && key && areas[actor(key).area].lead === key && Object.hasOwn(agents, actor(key).area)) });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": CSP }).end(laterPage(html, written));
      return true;
    }

    return async (req, res) => {
      const url = new URL(req.url, "http://localhost"), path = url.pathname, plain = ["GET", "HEAD"].includes(req.method) && req.headers.authorization === undefined;
      if (req.method === "GET" && plain && directoryPaths.has(path)) {
        const { upstream, headers } = await transport.forward(req, base);
        await respond(req, res, url, upstream, headers);
        return true;
      }
      if (plain && path === page) return show(req, res, url);
      if (plain && path.startsWith(page)) {
        const file = files.file(path), step = /^\/requests\/step\/([a-z]{2,12})$/.exec(path), to = step && guide.step(step[1], run, await standing());
        if (file) res.writeHead(200, { "content-type": file.type, "cache-control": "no-cache", "x-content-type-options": "nosniff" }).end(file.body);
        else if (to) res.writeHead(302, { location: to, "cache-control": "no-store" }).end();
        else res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }).end("");
        return true;
      }
      if (!path.startsWith("/api/requests/") && req.headers.authorization === undefined) return false;
      try {
        const asks = [...url.searchParams.keys()].join();
        if (path !== req.url && !(req.method === "GET" && ((path === root + "client" && asks === "client") || (path === root + "guide" && ["ver", "item", "ver,item"].includes(asks))))) invalid();
        send(res, 200, await route(req, url));
      } catch (error) {
        if (error instanceof Rejection) send(res, error.status, error.body);
        else { console.error(req.method, path, error); send(res, 503, { error: { code: "unavailable" } }); }
      }
      return true;
    };
  } };
}
