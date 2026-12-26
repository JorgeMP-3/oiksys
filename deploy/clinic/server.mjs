// Local proposal. The portal owns the sign-ins, registry, role assignments and permission checks.
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { daysAgo } from "../calendar.mjs";
import { DEMO_SESSION_MS, demoTransport, listenDemo, respond } from "../demo.mjs";
import { companyDemo, companyFrame } from "../example/company-data.mjs";
import { workRoutes } from "../work-routes.mjs";
import { problemsRoute } from "../problems-demo.mjs";
import { localDesks } from "../example/local-desks.mjs";
import { menuDesk } from "../example/profile-data.mjs";
import { build } from "../../src/build.mjs";
import { createBffServer } from "../../src/server.mjs";
import { ClientRegistry } from "../../src/clients.mjs";
import { IdentityMap } from "../../src/auth-oidc/identity-map.mjs";
import { INSTALLATION, SERVICES, SITE } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { INSTALLED } from "../../src/modules.mjs";
import { tempDir } from "../../test-support/tmp.mjs";
import { testDb } from "../../test-support/pg.mjs";
import { fixtures, patients, staff } from "./day.mjs";
import { appointments } from "./appointments.mjs";
import W from "../../public/_frame/v1/es-work.js";

const issuer = INSTALLATION.loginIssuer;
const ids = Object.fromEntries(Object.keys(staff).map(subject => [subject, randomUUID()]));
const owner = ids.ines;
const app = INSTALLED.get("appointments");

async function directory(db) {
  const identities = new IdentityMap({ db, now: daysAgo(40) });
  for (const [subject, { name, role }] of Object.entries(staff)) {
    const id = ids[subject];
    if (id === owner) await identities.firstOwner(issuer, subject, owner);
    else {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
      await identities.bind(db, issuer, subject, id, owner);
      await db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
      await db.run("INSERT INTO role_assignments VALUES ($1,$2,$3,0)", [id, role, owner]);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
  }
  const registry = new ClientRegistry(db, daysAgo(39)), clients = [];
  for (const { name, family } of patients)
    clients.push(await registry.create(owner, { name: `${name} · familia ${family}` }, async () => true));
  const scope = (...indices) => indices.map(index => clients[index].id);
  for (const [role, read] of [["admin", "*"], ["vet", scope(0, 1, 2, 3, 7)], ["assistant", scope(0, 1, 2)], ["reception", "*"]]) {
    const grants = [["clientes", "leer"]];
    if (app) {
      grants.push([app.id, "leer"]);
      if (["admin", "vet"].includes(role)) grants.push([app.id, "historia"]);
      if (["admin", "reception"].includes(role)) grants.push([app.id, "llegada"]);
    }
    for (const [module, action] of grants) {
      await db.run("INSERT INTO permisos_rol VALUES ($1,$2,$3,$4,$5,0)", [role, module, action, JSON.stringify(read), owner]);
      if (role === "vet") await db.run("INSERT INTO permisos_persona VALUES ($1,$2,$3,$4,$5,0)",
        [ids.hugo, module, action, JSON.stringify(scope(3, 4, 5, 6)), owner]);
    }
  }
  return clients;
}

function clinicSources(page) {
  if (page.data.sources.includes("todos") && ["admin", "reception"].includes(page.person.roleId)) {
    page.data.sources.push("reception");
    page.data.blocks.push({ id: "reception", label: W.home.sources.reception, href: null, simulated: false });
  }
  return page;
}

export async function startClinic({ port = 4395, host = "127.0.0.1" } = {}) {
  if (SERVICES.plane) throw new Error("Run with OIKSYS_INSTALLATION_DIR=deploy/clinic");
  const closers = [], t = { after: fn => closers.push(fn) };
  const dist = await tempDir(t, "clinic-");
  await build(dist);
  const db = await testDb(t), clients = await directory(db);
  const menus = menuDesk(session => server.pageFor(session));
  const configure = page => menus.configure(clinicSources(page));
  const server = createBffServer({
    key: randomBytes(32), dist, ownerIds: [owner], matrix: MATRIX, membershipMode: "1", clientsPanel: "1",
    accountsGateway: { send: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } },
    search: true, problems: true, oidc: { signIn: true, client: { issuer } },
  }, { db, renderFrame: companyFrame("clinic", page => company.configure(page)), fetchImpl: async () => { throw new Error("Unexpected external request"); } });
  if (!await server.membershipReady) throw new Error("Could not start the membership directory");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const session = async person => {
    const subject = Object.keys(staff).find(key => staff[key] === person);
    return (await server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id: ids[subject] },
      name: person.name, mfa: true }, DEMO_SESSION_MS)).cookie;
  };
  const transport = demoTransport("oiksys-clinic", session);
  const roles = { admin: staff.ines, vet: staff.lara, assistant: staff.alba, reception: staff.elia };
  const company = companyDemo({ kind: "clinic", site: SITE, matrix: MATRIX, server, base, transport, accounts: roles, session, configure });
  // Nobody has told anything yet, as in a company that has just been installed.
  const problems = problemsRoute({ transport, base, db: server.db, rival: [owner] });
  const desks = localDesks({ transport, base, menus });
  const extra = app && await appointments(app, server.permisosStore, clients, company.present);
  const work = workRoutes({ company: "clinic", server, base, transport, clients, owner, ids, fixtures, configure: company.configure, extra, restart: problems.restart });
  return listenDemo(company.around(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (await transport.enter(req, res, url, { roles, signIn: true, plane: false, person: staff.ines }, staff)) return;
    if (app && url.pathname === app.health && req.method === "GET") return res.writeHead(204).end();
    if (await work(req, res, url) || await problems(req, res, url) || await desks(req, res, url)) return;
    const { upstream, headers } = await transport.forward(req, base);
    return respond(req, res, url, upstream, headers);
  }), port, host, closers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const clinic = await startClinic({ port: Number(process.env.PORT ?? 4395), host: process.env.HOST });
  console.log(`OikSys is ready: ${clinic.address}/  (fictional clinic; stop with Ctrl+C)`);
  const stop = async () => { await clinic.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
