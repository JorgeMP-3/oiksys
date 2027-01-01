// A company just installed that also has Tareas (deploy/plane-tasks): the real portal, the real server of Tareas and the real way
// out, with an invented Plane, and between them what the gateway of the standalone server does. To look at it:
// `PORT=4397 node test-support/company-with-tasks.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { openKeep } from "../deploy/server/way-out/keep.mjs";
import { wayOut } from "../deploy/server/way-out/way-out.mjs";
import { appointments } from "../deploy/appointments/server/application.mjs";
import { book } from "../deploy/appointments/server/book.mjs";
import { planeTasks } from "../deploy/plane-tasks/server/application.mjs";
import { readKinds } from "../deploy/plane-tasks/server/kinds.mjs";
import { openRecord, recordAt } from "../deploy/plane-tasks/server/record.mjs";
import { inventedPlane, task, uuid } from "./invented-plane.mjs";
import { AGENTS } from "./connected-agents.mjs";
import { justInstalled } from "./just-installed.mjs";

const APP = "plane-tasks", MINE = /^\/(?:api\/)?tareas(?:\/|$)/, KEY = /^\/(?:api\/)?tareas\/_key\//;
const { servidor: { salida }, agent_operations: operations } = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url), "utf8"));
export const [ownerThere, memberThere] = [uuid(2, 1), uuid(2, 2)], [bookshop, cafe] = [uuid(3, 1), uuid(3, 2)];

/** The file with the kinds of piece of this company, as whoever installs writes it. */
const kindsWith = (image = {}, video = {}) => readKinds(JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "image", name: "Imagen", steps: ["Diseño gráfico"], ...image }, { id: "video", name: "Vídeo", labels: ["Vídeo"], steps: ["Diseño gráfico", "Vídeo"], ...video }], choices: [{ name: "Dónde sale", prefix: "Sale en: " }] }));
const labels = (kind) => ({ Vídeo: uuid(kind, 1), "Sale en: web": uuid(kind, 2), "Sale en: escaparate": uuid(kind, 3) });

/** Prepares the installation and gives what starts a company in it, as justInstalled(). `beside`: another application of `deploy/`, that is installed and has its credential but does not run. */
export const companyWithTasks = async (t, { beside, ...options } = {}) => withTasks(t, await justInstalled(t, { ...options, applications: [APP, ...(beside ? [beside] : [])], outside: { [APP]: "https://plane.example.test/demo" } }), beside);

async function withTasks(t, start, beside) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs"), { applicationOf } = await import("../src/modules.mjs");
  /** `projects`, `people`: the ones of the invented Plane. `kinds`, what its two kinds have of their own. `now`: the clock of the application and of the way out. `hold`: how long after a yes a list begins.
   * What it gives has `kinds()`, the file with the kinds of piece, and with an argument it is that one from then on: null, there is none; a function, what reading it does. */
  return async ({ projects = {}, people = [], kinds = [], wire, recordPath, hold = 0, ...more } = {}) => {
    let file = kindsWith(...kinds);
    // What docs/install.md asks of the Plane of a company: with the 60 it comes with, a copy to several clients waits for the next minute.
    const plane = await inventedPlane(t, { projects, people, perMinute: 300 });
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"], ["clave:" + APP]: ["team"], ...(beside ? { [beside]: ["team"] } : {}) } });
    const token = randomBytes(40).toString("hex"), folder = mkdtempSync(join(tmpdir(), "company-keys-")), address = plane.address + "/demo", received = [];
    const keep = openKeep({ folder, db: new DatabaseSync(":memory:"), credential: token, application: APP, address });
    const written = new DatabaseSync(":memory:"), record = recordPath ? recordAt(recordPath, { retention: 730 }) : openRecord(written, { retention: 730 });
    let tasks = null, way = null;
    const listen = async (answer) => { const server = createServer(answer); server.listen(0, "127.0.0.1"); await once(server, "listening"); return { server, own: "http://127.0.0.1:" + server.address().port }; };
    const app = await listen((req, res) => { received.push(req.method + " " + req.url); return tasks(req, res); }), out = await listen((req, res) => way(req, res));
    const visits = beside === "appointments" && wire ? book(new DatabaseSync(":memory:"), { retention: 30, day: () => "2030-01-08" }) : null;
    let calendar, portal;
    const calendarServer = visits && await listen((req, res) => calendar(req, res));
    async function serve(req, res, { url, base, cookie }) {
      portal = base;
      if (visits) calendar ??= appointments({ app: beside, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + other, visits, base: base + "/internal/" });
      // What only the proxy may ask of the portal, asked by a test: `path`, and `headers` for it.
      if (url.pathname === "/__internal") {
        const answer = await fetch(base + url.searchParams.get("path"), { redirect: "manual", headers: { cookie, ...JSON.parse(url.searchParams.get("headers") ?? "{}") } });
        const text = await answer.text();
        res.writeHead(200).end(JSON.stringify({ status: answer.status, location: answer.headers.get("location"), pass: answer.headers.get("x-oiksys-identity"), body: text ? JSON.parse(text) : null }));
        return true;
      }
      // The portal answers both at its own address, which is not known before.
      tasks ??= planeTasks({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, outside: address, base: base + "/internal/", wayOut: out.own + "/", record, kinds: () => (typeof file === "function" ? file() : file) });
      way ??= wayOut({ application: APP, path: "tareas", issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential: token, address, salida, operations, keep, base: base + "/internal/" });
      const appointment = calendarServer && url.pathname.startsWith("/api/citas/");
      if (!appointment && !MINE.test(url.pathname)) return false;
      const kept = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : []))), key = KEY.test(url.pathname);
      const writes = !["GET", "HEAD"].includes(req.method), pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": appointment ? beside : (key ? "clave:" : "") + APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...kept(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch((appointment ? calendarServer : key ? out : app).own + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}), headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...kept(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const other = randomBytes(40).toString("hex"), service = (name, secret) => ({ [name]: { token_sha256: tokenHash(secret), apps: [name] } });
    const secret = randomBytes(40).toString("hex");
    const services = parseServices(JSON.stringify({ ...(wire ? { mcp: { token_sha256: tokenHash(secret), apps: ["*"], scopes: ["apps:read", "apps:propose"] } } : {}), ...service(APP, token), ...(beside ? service(beside, other) : {}) }));
    // Both come through the gateway of the application, and the portal looks for the peer by the application.
    const fetchImpl = async (url, options) => {
      if (calendarServer && url.startsWith("http://gateway-appointments:8080/")) return fetch(calendarServer.own + new URL(url).pathname, options);
      if (!url.startsWith("http://gateway-plane-tasks:8080/")) return wire.fetch(url, options);
      wire.pass = options.headers["X-Oiksys-Identity"];
      const { pathname, search } = new URL(url);
      return wire.gateway ? wire.gateway(app.own + pathname + search, options) : fetch(app.own + pathname + search, options);
    };
    // To the program directly, as only its gateway can.
    if (wire) wire.gate = (path, options) => fetch(app.own + path, options);
    /** What the connector asks for when an agent prepares a change that a program declares. */
    const prepare = async (connection, input, operation = "plane-tasks.copy@1", more = {}) => {
      const response = await fetch(portal + "/internal/proposals/v1/prepare", { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({ person_id: connection.person_id, agents_generation: connection.agents_generation, connection_id: connection.id, program: connection.program, operation, input, ...more }) });
      return { status: response.status, body: await response.json() };
    };
    /** And when it takes one back. */
    const withdraw = async (connection, change, more = {}) => {
      const response = await fetch(portal + "/internal/proposals/v1/withdraw", { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({ person_id: connection.person_id, agents_generation: connection.agents_generation, connection_id: connection.id, program: connection.program, change, ...more }) });
      return { status: response.status, body: await response.json() };
    };
    const readApp = async (connection, extra = {}, action = extra === null ? "list" : "read") => {
      const body = { person_id: connection.person_id, agents_generation: connection.agents_generation, connection_id: connection.id,
        program: connection.program, ...extra === null ? {} : { operation: "plane-tasks.mine@1", ...extra } };
      const response = await fetch(portal + "/internal/app-reads/v1/" + action, { method: "POST",
        headers: { authorization: "Bearer " + secret, "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    };
    const company = await start({ ...more, serve, ...(wire ? { fetchImpl } : {}), config: { proposalHold: hold, ...(wire ? { agents: AGENTS } : {}), identity: { signer, isInternalRequest: async (req, purpose) => purpose === applicationOf(purpose) }, permissions: { services } } });
    return { ...company, visits, readApp, prepare, withdraw, kinds: (...other) => (other.length ? ([file] = other) : file), listReads: connection => readApp(connection, null), readHome: connection => readApp(connection, null, "home"), plane, keep, written, received, signer, authorization: "Bearer " + token, besides: "Bearer " + other, keys: () => readdirSync(folder), round: () => way?.round(),
      close: async () => { await company.close(); for (const { server } of [app, out, calendarServer].filter(Boolean)) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } rmSync(folder, { recursive: true, force: true }); } };
  };
}

/** What the owner does the first day, with their own session: two clients with their project, and who may see the tasks of which. */
export async function firstTasks(api, grants) {
  const yes = ({ status, body }, what) => { if (![200, 201].includes(status)) throw Error(what + " " + status + " " + JSON.stringify(body)); return body; };
  const [a, b] = [yes(await api("/api/admin/client-registry", "POST", { name: "Librería Papel de Río", plane_project_id: bookshop }), "client"), yes(await api("/api/admin/client-registry", "POST", { name: "Café de la Plazuela", plane_project_id: cafe }), "client")];
  const { version } = (await api("/api/admin/permisos")).body;
  yes(await api("/api/admin/permisos", "PUT", { version, changes: grants(a.id, b.id).flatMap((one) => [one, { ...one, app: "clientes" }]) }), "permisos");
  return [a.id, b.id];
}
/** Tasks for each day of this week, of one person or both. The day is the one of the company: at half past midnight in Madrid it is still yesterday in UTC. */
export function someTasks(day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", dateStyle: "short" }).format(Date.now() + n * 86400_000)) {
  const mine = [ownerThere], his = [memberThere], members = { [ownerThere]: 20, [memberThere]: 15 };
  return { [bookshop]: { members, labels: labels(41), tasks: [task(1, { name: "Revisar el presupuesto de la estantería", assignees: mine, target_date: day(0), state: "En curso", priority: "high" }), task(2, { name: "Pedir las fotos nuevas", assignees: mine, target_date: day(2) }),
    task(3, { name: "Llamar al transportista", assignees: his, target_date: day(0) }), task(4, { name: "Factura de noviembre", assignees: mine, target_date: day(-1), priority: "urgent" }), task(5, { name: "Ya está hecha", assignees: mine, state: "Hecha" })] },
  [cafe]: { members, labels: labels(42), tasks: [task(20, { name: "Cartel de Reyes", assignees: [...mine, ...his], target_date: day(4), priority: "medium" }), task(21, { name: "Ideas para la primavera", assignees: mine })] } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithTasks({ after: (fn) => closers.push(fn) });
  const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_mateo" }];
  const company = await start({ port: Number(process.env.PORT ?? 4397), host: process.env.HOST, projects: someTasks(), people });
  console.log(`A company with Tareas: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. The keys: plane_api_lucia and plane_api_mateo. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
