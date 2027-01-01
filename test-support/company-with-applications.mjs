// A company just installed that has the four applications at once: «Tareas», «Citas», «Campañas» and the panel of adverts. The real
// portal and the real server of each one, with an invented Plane, and between them what the gateway of the standalone server
// does with an application (deploy/server/Caddyfile and Gatewayfile). It is for what is the same in all of them, as the frame
// around their pages; what each one does has its own company. To look at it, with somebody's first days in it:
// `PORT=4400 node test-support/company-with-applications.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { adverts } from "../deploy/adverts/server/application.mjs";
import { source } from "../deploy/adverts/server/source.mjs";
import { appointments } from "../deploy/appointments/server/application.mjs";
import { book } from "../deploy/appointments/server/book.mjs";
import { campaigns, MOST } from "../deploy/campaigns/server/application.mjs";
import { cleanJpeg } from "../deploy/campaigns/server/jpeg.mjs";
import { pieces } from "../deploy/campaigns/server/pieces.mjs";
import { planeTasks } from "../deploy/plane-tasks/server/application.mjs";
import { readKinds } from "../deploy/plane-tasks/server/kinds.mjs";
import { openRecord } from "../deploy/plane-tasks/server/record.mjs";
import { openKeep } from "../deploy/server/way-out/keep.mjs";
import { wayOut } from "../deploy/server/way-out/way-out.mjs";
import { dayPictures } from "./agency-day.mjs";
import { putPieces, putVisits, together } from "./agency/applications.mjs";
import sample from "./agency/day.json" with { type: "json" };
import { portalDay } from "./agency/portal.mjs";
import { bookshop, memberThere, ownerThere, someTasks } from "./company-with-tasks.mjs";
import { AGENTS } from "./connected-agents.mjs";
import { inventedPlane, uuid } from "./invented-plane.mjs";
import { justInstalled } from "./just-installed.mjs";

/** Each application, by its identifier, with the address of its page and its name in the menu. */
export const PAGES = { "plane-tasks": ["/tareas/", "Tareas"], appointments: ["/citas/", "Citas"], campaigns: ["/campanas/", "Campañas"], adverts: ["/panel-de-anuncios/", "Panel de anuncios"] };
export const HUGO = uuid(0, 4), hugoThere = uuid(2, 4);
const team = { hugo: { id: HUGO, name: "Hugo Olmo" }, bea: { id: uuid(0, 6), name: sample.people.bea }, nora: { id: uuid(0, 7), name: sample.people.nora } };
const APPS = Object.keys(PAGES), TASKS = "plane-tasks", KEY = "clave:" + TASKS, ADDRESS = "https://plane.example.test/demo";
const { servidor: { salida }, agent_operations: operations } = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url), "utf8"));

/** Prepares the installation and gives what starts a company in it, as justInstalled(). `now`: one clock for the portal, the way out and Plane. `wire`: the
 * connector, with the agents that people connected (connected-agents.mjs). It gets `ask`, what it asks the portal for one of them, and with `gateway` it
 * answers instead of the applications. `hold`: how long a yes can still be taken back, for the lists of changes. */
export async function companyWithApplications(t, options = {}) {
  const start = await justInstalled(t, { ...options, own: { name: "Agencia Tejado", ...options.own }, applications: APPS, outside: { [TASKS]: ADDRESS, adverts: "https://graph.example.test" } });
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  const { TIME_ZONE } = await import("../src/installation.mjs");
  return async ({ day = () => new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date()), now = Date.now, wire, hold, pageDrafts, draftClients, draftPace = 0, ...more } = {}) => {
    const people = [{ id: ownerThere, name: "Marta", email: "marta@example.test", key: "plane_api_marta" }, { id: memberThere, name: "Luis", email: "luis@example.test", key: "plane_api_luis" }];
    people.push({ id: hugoThere, name: "Hugo", email: "hugo@example.test", key: randomBytes(36).toString("hex") });
    const projects = someTasks();
    projects[bookshop].members = { ...projects[bookshop].members, [hugoThere]: 15 };
    const plane = await inventedPlane(t, { projects, people, now }), outside = plane.address + "/demo", folder = mkdtempSync(join(tmpdir(), "company-keys-"));
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: Object.fromEntries([...APPS, KEY].map((app) => [app, ["team"]])) });
    const token = Object.fromEntries(APPS.map((app) => [app, randomBytes(40).toString("hex")])), kept = {}, servers = {}, received = [], secret = randomBytes(40).toString("hex");
    let portal;
    const calendar = new DatabaseSync(":memory:"), gallery = new DatabaseSync(":memory:");
    const visits = book(calendar, { retention: 30, day }), own = pieces(gallery, { retention: 730, day });
    for (const name of [...APPS, KEY]) {
      const server = createServer((req, res) => kept[name](req, res)).listen(0, "127.0.0.1");
      await once(server, "listening");
      servers[name] = server;
    }
    const at = (name) => "http://127.0.0.1:" + servers[name].address().port;
    // The portal answers them at its own address, which is not known before.
    function begin(base) {
      const shared = (app) => ({ app, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token[app], base });
      const kinds = readKinds(JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "image", name: "Imagen", steps: ["Diseño gráfico"] }], choices: [] }));
      kept.appointments = appointments({ ...shared("appointments"), visits });
      kept.campaigns = campaigns({ ...shared("campaigns"), pieces: own });
      kept.adverts = adverts({ ...shared("adverts"), figures: source(day, { sampleAgency: true }) });
      kept[TASKS] = planeTasks({ ...shared(TASKS), outside, wayOut: at(KEY) + "/", record: openRecord(new DatabaseSync(":memory:"), { retention: 730 }), kinds: () => kinds, now });
      kept[KEY] = wayOut({ application: TASKS, path: "tareas", issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential: token[TASKS], address: outside, salida, operations, base,
        keep: openKeep({ folder, db: new DatabaseSync(":memory:"), credential: token[TASKS], application: TASKS, address: outside, now }) });
    }
    async function serve(req, res, { url, base, cookie }) {
      // An agent may ask before anybody has opened a page of them.
      if (!kept.campaigns) begin(base + "/internal/");
      portal = base;
      const app = APPS.find((id) => url.pathname.startsWith(PAGES[id][0]) || url.pathname.startsWith("/api" + PAGES[id][0]));
      if (!app) return false;
      received.push(req.method + " " + url.pathname);
      const name = app === TASKS && /^\/(?:api\/)?tareas\/_key\//.test(url.pathname) ? KEY : app, writes = !["GET", "HEAD"].includes(req.method), chunks = [];
      const same = (names) => Object.fromEntries(names.flatMap((one) => (req.headers[one] ? [[one, req.headers[one]]] : [])));
      const pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": name, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...same(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch(at(name) + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}),
        headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...same(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([one]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(one)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ ...Object.fromEntries(APPS.map((app) => [app, { token_sha256: tokenHash(token[app]), apps: [app] }])),
      ...(wire ? { mcp: { token_sha256: tokenHash(secret), apps: ["*"], scopes: ["identidad:person", "context:read", "context:propose", "requests:agent", "apps:read", "apps:propose"] } } : {}) }));
    if (wire) wire.ask = async (agent, path, more = {}) => {
      const answer = await fetch(portal + "/internal/" + path, { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({ person_id: agent.person_id, agents_generation: agent.agents_generation, connection_id: agent.id, program: agent.program, ...more }) });
      return { status: answer.status, body: await answer.json() };
    };
    const fetchImpl = (url, options) => {
      const app = wire && /^http:\/\/gateway-([a-z-]+):8080\/api\/[a-z-]+\/v1\//.exec(url)?.[1];
      if (app) return (wire.gateway ?? fetch)(at(app) + url.slice(url.indexOf("/api/")), options);
      if (wire && !url.startsWith("http://gateway-")) return wire.fetch(url, options);
      if (url !== "http://gateway-plane-tasks:8080/api/tareas/_key/membership") throw Error("Unexpected address");
      return fetch(at(KEY) + new URL(url).pathname, options);
    };
    const company = await start({ fetchImpl, now, ...more, team, serve, config: { pageDrafts, draftClients, draftPace, ...(wire ? { agents: AGENTS, mcpPerson: true, ...(hold === undefined ? {} : { proposalHold: hold }) } : {}), identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    // `received`: what has come for the applications, also what was refused, which no browser tells of a page that has gone.
    return { ...company, received, plane, pieces: own, visits, gallery, calendar, close: async () => {
      await company.close();
      for (const server of Object.values(servers)) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
      calendar.close();
      gallery.close();
      rmSync(folder, { recursive: true, force: true });
    } };
  };
}

/** The same three transactions as the installed agency, here in the same process. */
export async function giveDay({ db, calendar, gallery, visits }, { day = visits.today(), pictures } = {}) {
  const { MATRIX } = await import("../src/installation-roles.mjs"), { OWNER } = await import("./tools.mjs");
  pictures ??= await dayPictures();
  const config = { matrix: MATRIX, ownerIds: [OWNER], membershipMode: "1" };
  return portalDay({ db, config, portal: new URL("../src/", import.meta.url), sample, day }, plan =>
    together(calendar, day, plan.visits, () => putVisits(calendar, visits, plan.visits), appointments =>
      together(gallery, day, plan.pieces, () => putPieces(gallery, { pieces, MOST, cleanJpeg }, plan.pieces, pictures),
        campaigns => [...plan.lines, ...appointments, ...campaigns])));
}

/**
 * What a company has after its first week, so that no application is empty: clients, who may do what, tasks with the key of each
 * person, appointments, pieces to approve, and the look of its clients and its people. Marta owns it, Nora uploads and Bea decides.
 */
export async function firstWeek(company, { day = company.visits.today() } = {}) {
  const { prepareAgency } = await import("./company-with-adverts.mjs"), { firstTasks } = await import("./company-with-tasks.mjs"), { OWNER, ANA } = await import("./tools.mjs");
  const known = await prepareAgency(company), { db } = company;
  await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [ANA, sample.people.luis]);
  const enter = async (who) => {
    const cookie = (await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; "), { csrf_token: token } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => { const answer = await fetch(company.address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": token }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: answer.status, body: await answer.json().catch(() => null) }; };
  };
  const [owner, other] = [await enter("dueno"), await enter("empleado")], every = ["admin", "member"], may = (role, app, action) => ({ kind: "rol", role, app, action, clients: "*" });
  // Give them their four clients from the start. Taking the café away later would record two departures from Plane.
  await firstTasks(owner, book => [
    ...every.map(role => may(role, TASKS, "leer")),
    ...[team.bea, team.nora].map(({ id }) => ({ kind: "persona", user_id: id, app: TASKS, action: "leer", clients: [known.lumbre, known.brizal, known.timon, book] })),
  ]);
  const { version } = (await owner("/api/admin/permisos")).body, given = await owner("/api/admin/permisos", "PUT", { version, changes: [
    ...every.flatMap(role => ["leer", "editar", "llegada"].map(action => may(role, "appointments", action))),
    ...every.flatMap(role => ["campaigns", "context"].flatMap(app => ["leer", "editar"].map(action => may(role, app, action)))),
    may("admin", "campaigns", "aprobar"), may("admin", "context", "confirmar"),
  ] });
  if (given.status !== 200) throw new Error("permisos " + given.status);
  for (const [person, call, name] of [[OWNER, owner, "marta"], [ANA, other, "luis"]]) for (const [who, url, body] of [[owner, "people/" + person, { account: name + "@example.test" }], [call, "me", { key: "plane_api_" + name }]]) {
    const { status } = await who("/api/tareas/_key/" + url, "PUT", body);
    if (status !== 200) throw new Error(`${url}: ${status}`);
  }
  if ((await owner("/api/tareas/_key/people/" + HUGO, "PUT", { account: "hugo@example.test" })).status !== 200) throw Error("Naming Hugo");
  const { MATRIX } = await import("../src/installation-roles.mjs"), { agencyPictures, giveLook } = await import("./agency-look.mjs");
  await giveLook({ db, config: { matrix: MATRIX, ownerIds: [OWNER], membershipMode: "1" }, portal: new URL("../src/", import.meta.url), pictures: await agencyPictures() });
  for (const [version, name, url, manage, responsible] of [
    [0, "Slack", "https://chat.example.test", "https://chat.example.test/admin", "Marta Roble"],
    [1, "Contraseñas", "https://vault.example.test", "https://vault.example.test/admin", sample.people.luis],
    [2, "Plane", ADDRESS, ADDRESS + "/settings/members", "Marta Roble"],
  ]) {
    const saved = await owner("/api/admin/departures", "POST", { action: "save", version, name, url, manage, responsible, ...(version === 2 ? { id: "plane" } : {}) });
    if (saved.status !== 200) throw Error("Setting up programs " + saved.status);
  }
  return giveDay(company, { day });
}

/**
 * Somebody who comes in today for the first time, after the first week of the company: Marta invited them a while ago and gave them the four clients,
 * and what the company knows of itself.
 * They open it with `/__entrar?quien=pendiente`. `at`: when the mail left.
 */
export async function newcomer({ db, address }, { name = "Nuria Vega", at = Date.now() - 2 * 3_600_000 } = {}) {
  const { OWNER, BEA: ID } = await import("./tools.mjs"), { COMPANY } = await import("../public/_frame/v1/es-known-topics.js"), id = uuid(9, 1), subject = "pendiente";
  await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [ID, name]);
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [ID]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [ID, OWNER]);
  await db.run(`INSERT INTO invitations (id,user_id,name,email,role,actor,state,operation_id,next_attempt,created,updated,subject,plane_requested)
    VALUES ($1,$2,$3,'nuria@example.test','member',$4,'sent',$5,0,$6,$6,$7,false)`, [id, ID, name, OWNER, uuid(9, 2), at, subject]);
  await db.run("INSERT INTO invitation_audit (at,actor,invitation_id,action) VALUES ($1,$2,$3,'sent')", [at, OWNER, id]);
  const cookie = (await fetch(`${address}/__entrar?quien=dueno`, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; "), { csrf_token: token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
  const ask = async (url, method, body) => { const answer = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": token }, ...(body ? { body: JSON.stringify(body) } : {}) }); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.json(); };
  const { id: office } = await ask("/api/admin/client-registry", "POST", { name: COMPANY });
  const clients = (await db.query("SELECT id FROM oiksys_clients WHERE name = ANY($1)", [Object.values(sample.clients)])).map((one) => one.id), { version } = await ask("/api/admin/permisos", "GET");
  await ask("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: ID, app: "clientes", action: "leer", clients: [...clients, office] }] });
  return { id: ID, clients, office };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithApplications({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4400), host: process.env.HOST });
  await firstWeek(company);
  console.log(`A company with the four applications: ${company.address}/  (Marta. Use /__entrar?quien=bea, nora or empleado. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
