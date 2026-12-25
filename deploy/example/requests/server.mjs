import { allowedClients } from "../../../src/clientes.mjs";
import { equalSecret, randomToken } from "../../../src/session-store.mjs";
import { demoOrigin, respond } from "../../demo.mjs";
import { roster, samples, seed } from "./fixtures.mjs";
import { createBoard, deny, missing, Rejection, validate } from "./board.mjs";

// Use the BFF's real directory and session instead of the agency's global
// sample lists. The workshop already uses those endpoints directly.
const directoryPaths = new Set(["/auth/session", "/api/bff/v1/clientes", "/api/bff/v1/my-clients",
  "/api/bff/v1/my-permissions", "/api/bff/v1/buscar"]);
const root = "/api/requests/v1/";
const agentPath = root + "agent", minePath = root + "my-agent";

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

// desk answers what a person asks their own agent for (oiksys-requests-my-agent-v1). Who that person is, and which
// clients they may read now, is decided here. Without a desk that route does not exist.
export function createExtension(config, { desk = null } = {}) {
  const { areas } = config;
  const team = roster(config), { actor, lead, names, ids: people } = team;
  const agents = Object.fromEntries(Object.entries(areas).filter(([, area]) => area.agent_id).map(([id]) => [id, randomToken()]));
  return { people, names, agents, team: Object.values(people), async mount(f, transport) {
    const store = f.server.permisosStore;
    await seed(f.server, config);
    const run = createBoard(samples(config, team, Date.now()), areas);

    async function route(req, path) {
      if (path === "/api/requests/health" && req.method === "GET" && !req.headers.authorization) return { ok: true };
      let who, command;
      if (path === agentPath) {
        const key = Object.keys(agents).find(k => equalSecret(req.headers.authorization, "Bearer " + agents[k]));
        if (!key || req.headers.cookie !== undefined) unauthorized();
        who = lead(key, true);
        command = validate(await body(req), true);
      } else {
        // Never forward a bearer to the example's passwordless person switch,
        // other simulated services or the BFF, even alongside a valid cookie.
        if (req.headers.authorization !== undefined) deny();
        const get = req.method === "GET", mine = desk !== null && path === minePath, detail = /^\/api\/requests\/v1\/threads\/([a-z0-9-]{1,80})$/.exec(path);
        if (!mine && (get ? !(detail || path === root + "board") : ![root + "person", root + "simulate"].includes(path))) missing();
        const input = get ? null : await body(req);
        const session = await fetch(f.base + "/auth/session", { redirect: "error",
          headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
        if (session.status === 401) unauthorized();
        if (!session.ok) throw new Rejection(503, "unavailable");
        const { user, csrf_token } = await session.json();
        if (!get && (req.headers.origin !== demoOrigin(req) || !equalSecret(req.headers["x-csrf-token"], csrf_token))) deny();
        const key = Object.keys(people).find(k => people[k] === user.id);
        const simulate = path === root + "simulate";
        if (!key || user.is_guest !== false) deny();
        const { area } = actor(key);
        if (simulate && (areas[area].lead !== key || !Object.hasOwn(agents, area))) deny();
        who = actor(key, simulate);
        if (mine) {
          const { grants } = await store.snapshot(tx => scopeFor(store, tx, who, config));
          return desk.page({ area: areas[area].lead === key && Object.hasOwn(agents, area) ? area : null, clients: grants.leer, command: get ? undefined : input });
        }
        if (simulate) who.simulated = true;
        command = get ? (detail ? { action: "search", id: detail[1] } : { action: "board" }) : validate(input, simulate);
      }
      const scope = await store.snapshot(async tx => {
        const current = await scopeFor(store, tx, who, config);
        if (command.action === "ask") {
          if (!Object.hasOwn(areas, command.to) || !current.grants.ask.includes(command.client_id)) missing();
          const destination = await scopeFor(store, tx, lead(command.to), config);
          if (!destination.grants.approve.includes(command.client_id) || !destination.grants.answer.includes(command.client_id)) missing();
        }
        return current;
      });
      return run(scope, command);
    }

    return async (req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (req.method === "GET" && req.headers.authorization === undefined && directoryPaths.has(url.pathname)) {
        const { upstream, headers } = await transport.forward(req, f.base);
        await respond(req, res, url, upstream, headers);
        return true;
      }
      if (!url.pathname.startsWith("/api/requests/") && req.headers.authorization === undefined) return false;
      try {
        if (url.pathname !== req.url) invalid();
        send(res, 200, await route(req, url.pathname));
      } catch (error) {
        if (error instanceof Rejection) send(res, error.status, error.body);
        else send(res, 503, { error: { code: "unavailable" } });
      }
      return true;
    };
  } };
}
