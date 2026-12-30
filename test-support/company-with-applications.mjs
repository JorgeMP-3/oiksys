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
import { localDay, source } from "../deploy/adverts/server/source.mjs";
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
import { bookshop, memberThere, ownerThere, someTasks } from "./company-with-tasks.mjs";
import { inventedPlane, uuid } from "./invented-plane.mjs";
import { justInstalled } from "./just-installed.mjs";

/** Each application, by its identifier, with the address of its page and its name in the menu. */
export const PAGES = { "plane-tasks": ["/tareas/", "Tareas"], appointments: ["/citas/", "Citas"], campaigns: ["/campanas/", "Campañas"], adverts: ["/panel-de-anuncios/", "Panel de anuncios"] };
export const HUGO = uuid(0, 4), hugoThere = uuid(2, 4);
const APPS = Object.keys(PAGES), TASKS = "plane-tasks", KEY = "clave:" + TASKS, ADDRESS = "https://plane.example.test/demo";
const { servidor: { salida }, agent_operations: operations } = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url), "utf8"));

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export async function companyWithApplications(t, options = {}) {
  const start = await justInstalled(t, { ...options, own: { name: "Agencia Tejado", ...options.own }, applications: APPS, outside: { [TASKS]: ADDRESS, adverts: "https://graph.example.test" } });
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  return async ({ day = localDay, ...more } = {}) => {
    const people = [{ id: ownerThere, name: "Marta", email: "marta@example.test", key: "plane_api_marta" }, { id: memberThere, name: "Luis", email: "luis@example.test", key: "plane_api_luis" }];
    people.push({ id: hugoThere, name: "Hugo", email: "hugo@example.test", key: randomBytes(36).toString("hex") });
    const projects = someTasks();
    projects[bookshop].members = { ...projects[bookshop].members, [hugoThere]: 15 };
    const plane = await inventedPlane(t, { projects, people }), outside = plane.address + "/demo", folder = mkdtempSync(join(tmpdir(), "company-keys-"));
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: Object.fromEntries([...APPS, KEY].map((app) => [app, ["team"]])) });
    const token = Object.fromEntries(APPS.map((app) => [app, randomBytes(40).toString("hex")])), kept = {}, servers = {};
    const visits = book(new DatabaseSync(":memory:"), { retention: 30, day }), own = pieces(new DatabaseSync(":memory:"), { retention: 730, day });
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
      kept[TASKS] = planeTasks({ ...shared(TASKS), outside, wayOut: at(KEY) + "/", record: openRecord(new DatabaseSync(":memory:"), { retention: 730 }), kinds: () => kinds });
      kept[KEY] = wayOut({ application: TASKS, path: "tareas", issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential: token[TASKS], address: outside, salida, operations, base,
        keep: openKeep({ folder, db: new DatabaseSync(":memory:"), credential: token[TASKS], application: TASKS, address: outside }) });
    }
    async function serve(req, res, { url, base, cookie }) {
      const app = APPS.find((id) => url.pathname.startsWith(PAGES[id][0]) || url.pathname.startsWith("/api" + PAGES[id][0]));
      if (!app) return false;
      if (!kept[app]) begin(base + "/internal/");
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
    const services = parseServices(JSON.stringify(Object.fromEntries(APPS.map((app) => [app, { token_sha256: tokenHash(token[app]), apps: [app] }]))));
    const fetchImpl = (url, options) => {
      if (url !== "http://gateway-plane-tasks:8080/api/tareas/_key/membership") throw Error("Unexpected address");
      return fetch(at(KEY) + new URL(url).pathname, options);
    };
    const company = await start({ fetchImpl, ...more, serve, config: { identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    return { ...company, plane, pieces: own, visits, close: async () => {
      await company.close();
      for (const server of Object.values(servers)) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
      rmSync(folder, { recursive: true, force: true });
    } };
  };
}

// The pictures of the pieces, which say what the name of each one says. They are ours: each is drawn in the `.svg` beside it, and a
// browser made the two JPEG of it, the whole one and the small one of the list.
const POSTERS = [["Cartel de Reyes", "kings"], ["Anuncio del horario de enero", "hours"], ["Historia de la inauguración", "opening"]];
const poster = (name, most) => cleanJpeg(readFileSync(new URL(`./posters/${name}.jpg`, import.meta.url)), most);

/**
 * What a company has after its first week, so that no application is empty: clients, who may do what, tasks with the key of each
 * person, appointments of today and tomorrow, pieces to approve, and the look of its clients and its people. Marta is the owner and Luis the other person.
 */
export async function firstWeek(company, { day = localDay() } = {}) {
  const { prepareAgency } = await import("./company-with-adverts.mjs"), { firstTasks } = await import("./company-with-tasks.mjs"), { OWNER, ANA } = await import("./tools.mjs");
  const known = await prepareAgency(company), tomorrow = new Date(Date.parse(day + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  const enter = async (who) => {
    const cookie = (await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; "), { csrf_token: token } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => { const answer = await fetch(company.address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": token }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: answer.status, body: await answer.json().catch(() => null) }; };
  };
  const [owner, other] = [await enter("dueno"), await enter("empleado")], every = ["admin", "member"], may = (role, app, action) => ({ kind: "rol", role, app, action, clients: "*" });
  await firstTasks(owner, () => every.map((role) => may(role, TASKS, "leer")));
  const { version } = (await owner("/api/admin/permisos")).body, given = await owner("/api/admin/permisos", "PUT", { version, changes: [...every.flatMap((role) => [...["leer", "editar", "llegada"].map((action) => may(role, "appointments", action)), ...["leer", "editar"].map((action) => may(role, "campaigns", action))]), may("admin", "campaigns", "aprobar"), ...every.flatMap((role) => ["leer", "editar"].map((action) => may(role, "context", action))), may("admin", "context", "confirmar")] });
  if (given.status !== 200) throw new Error("permisos " + given.status);
  for (const [person, call, name] of [[OWNER, owner, "marta"], [ANA, other, "luis"]]) for (const [who, url, body] of [[owner, "people/" + person, { account: name + "@example.test" }], [call, "me", { key: "plane_api_" + name }]]) {
    const { status } = await who("/api/tareas/_key/" + url, "PUT", body);
    if (status !== 200) throw new Error(`${url}: ${status}`);
  }
  const { INSTALLATION } = await import("../src/installation.mjs"), { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs");
  const { db } = company;
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [HUGO]);
  await new IdentityMap({ db }).bind(db, INSTALLATION.loginIssuer, "hugo", HUGO, OWNER);
  await db.run("INSERT INTO identities VALUES ($1,$2,false)", [HUGO, "Hugo Olmo"]);
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [HUGO]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [HUGO, OWNER]);
  if ((await owner("/api/tareas/_key/people/" + HUGO, "PUT", { account: "hugo@example.test" })).status !== 200) throw Error("Naming Hugo");
  const { MATRIX } = await import("../src/installation-roles.mjs"), { agencyPictures, giveLook } = await import("./agency-look.mjs");
  await giveLook({ db, config: { matrix: MATRIX, ownerIds: [OWNER], membershipMode: "1" }, portal: new URL("../src/", import.meta.url), pictures: await agencyPictures() });
  for (const [version, name, url, manage, responsible] of [
    [0, "Slack", "https://chat.example.test", "https://chat.example.test/admin", "Marta Roble"],
    [1, "Contraseñas", "https://vault.example.test", "https://vault.example.test/admin", "Luis Lino"],
    [2, "Plane", ADDRESS, ADDRESS + "/settings/members", "Marta Roble"],
  ]) {
    const saved = await owner("/api/admin/departures", "POST", { action: "save", version, name, url, manage, responsible, ...(version === 2 ? { id: "plane" } : {}) });
    if (saved.status !== 200) throw Error("Setting up programs " + saved.status);
  }
  const clients = Object.values(known);
  for (const [i, [date, time, reason]] of [[day, "09:30", "Enseñar los carteles de enero"], [day, "12:00", "Fotos del local"], [day, "17:15", "Repasar el presupuesto"], [tomorrow, "10:00", "Primera reunión"]].entries())
    company.visits.make({ id: crypto.randomUUID(), client: clients[i % clients.length], date, time, reason }, ANA);
  for (const [i, [name, file]] of POSTERS.entries()) {
    const picture = crypto.randomUUID(), client = clients[i % clients.length];
    company.pieces.keep({ id: picture, client, small: poster(file + "-small", MOST.small), picture: poster(file, MOST.picture) }, ANA);
    company.pieces.make({ id: crypto.randomUUID(), client, name, due: tomorrow, picture, file: file + "-v1.psd" }, ANA);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithApplications({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4400), host: process.env.HOST });
  await firstWeek(company);
  console.log(`A company with the four applications: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
