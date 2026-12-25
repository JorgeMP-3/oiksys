// A local demo. The portal owns the directory, permissions and sessions. Work stays in memory.
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DEMO_SESSION_MS, demoTransport, listenDemo, respond } from "../demo.mjs";
import { renderWork, workRoutes } from "../work-routes.mjs";
import { answerHelp, helpDesk } from "../example/help-data.mjs";
import { menuDesk } from "../example/profile-data.mjs";
import { build } from "../../src/build.mjs";
import { createBffServer } from "../../src/server.mjs";
import { ClientRegistry } from "../../src/clientes.mjs";
import { IdentityMap } from "../../src/auth-oidc/identity-map.mjs";
import { INSTALLATION, SERVICES } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { tempDir } from "../../test-support/tmp.mjs";
import { testDb } from "../../test-support/pg.mjs";
import { adminRoutes, workshopAdmin } from "../example/admin-data.mjs";
import { attachToolFixtures, manifiesto, publicar, OWNER, ANA, BEA, GUEST } from "../../test-support/herramientas.mjs";

const issuer = INSTALLATION.loginIssuer;
const people = {
  dueno: { id: OWNER, name: "Lucía Roble", membership: "team" },
  empleado: { id: ANA, name: "Mateo Lino", membership: "team" },
  invitado: { id: GUEST, name: "Clara Prado", membership: "client" },
  pendiente: { id: BEA, name: "Bruno Olmo" },
};

async function directory(db) {
  const identities = new IdentityMap({ db });
  for (const [subject, { id, name, membership }] of Object.entries(people)) {
    if (id === OWNER) await identities.firstOwner(issuer, subject, OWNER);
    else {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
      await identities.bind(db, issuer, subject, id, OWNER);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
    if (membership && id !== OWNER) await db.run("INSERT INTO local_membership VALUES ($1,$2)", [id, membership]);
  }
  await db.run("INSERT INTO role_assignments VALUES ($1, 'carpentry', $2, 0)", [ANA, OWNER]);
  const clients = new ClientRegistry(db);
  const first = await clients.create(OWNER, { name: "Librería Papel de Río" }, async () => true);
  const second = await clients.create(OWNER, { name: "Café de la Plazuela" }, async () => true);
  const third = await clients.create(OWNER, { name: "Hostal Las Balconadas" }, async () => true);
  for (const [role, scope] of [["admin", "*"], ["carpentry", [first.id]]]) {
    await db.run("INSERT INTO permisos_rol VALUES ($1,'clientes','leer',$2,$3,0)", [role, JSON.stringify(scope), OWNER]);
    await db.run("INSERT INTO permisos_herramientas_rol SELECT $1,id,true,$2,0 FROM tool_registry WHERE name='cortes'", [role, OWNER]);
  }
  return [first, second, third];
}

async function publishTool(root) {
  const file = name => readFile(new URL("./cut/" + name, import.meta.url), "utf8");
  await publicar(root, manifiesto("cortes", {
    titulo: "Lista de cortes", descripcion: "Calcula los metros de listón que necesitas.",
    dueno: { nombre: people.dueno.name, correo: "taller@veta.example" }, capacidades: [], permisos: [],
  }), { "index.html": await file("index.html"), "assets/app-AbCd1234.js": await file("app.js"),
    "assets/cuts-CmMe1234.css": await file("style.css") });
}

export async function startWorkshop({ port = 4394, host = "127.0.0.1", dist: built = null } = {}) {
  if (SERVICES.plane) throw new Error("Run pnpm start:workshop with the workshop installation");
  const closers = [], t = { after: fn => closers.push(fn) };
  const root = await tempDir(t, "workshop-"), dist = built ?? join(root, "portal"), dir = join(root, "tools");
  if (!built) await build(dist);
  const db = await testDb(t);
  attachToolFixtures(t, dir, db);
  await publishTool(dir);
  const clients = await directory(db);
  const menus = menuDesk((session) => server.pageFor(session));
  const server = createBffServer({
    key: randomBytes(32), dist, ownerIds: [OWNER], matrix: MATRIX, membershipMode: "1", clientesPanel: "1",
    // The local directory accepts an invitation, without delivering mail to the example address.
    puertaAltas: { orden: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } },
    buscador: true, herramientas: { dir }, oidc: { entrada: true, client: { issuer } },
  }, { db, renderFrame: renderWork("workshop", MATRIX, menus.configure), fetchImpl: async () => { throw new Error("Unexpected external request"); } });
  if (!await server.membershipReady) throw new Error("Could not start the membership directory");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const transport = demoTransport("oiksys-workshop", async person => {
    const { id, name } = person;
    const subject = Object.keys(people).find(key => people[key] === person);
    return (await server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id }, name, mfa: true }, DEMO_SESSION_MS)).cookie;
  });
  await workshopAdmin(server);
  const admin = adminRoutes({ transport, base });
  const problems = helpDesk("workshop", { lucia: people.dueno, mateo: people.empleado });
  const roles = { admin: people.dueno, carpentry: people.empleado, client: people.invitado, pendiente: people.pendiente };
  const work = workRoutes({ company: "workshop", server, base, transport, clients, owner: OWNER, ids: { lucia: OWNER, mateo: ANA } });
  return listenDemo(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (await transport.enter(req, res, url, { roles, signIn: true, plane: false, person: people.dueno }, people)) return;
    if (await work(req, res, url) || await admin(req, res, url)) return;
    const who = () => fetch(base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } }).then((response) => (response.ok ? response.json() : null));
    // The menu each person puts in order: OikSys keeps it only with Plane (profile-data.mjs).
    if (url.pathname.startsWith("/api/views/v1") && await menus.answer(req, res, url, await who())) return;
    // The problems people tell: nothing of OikSys does it yet without Incidencias (help-data.mjs).
    if (url.pathname.startsWith("/api/issues/"))
      return answerHelp(problems, req, res, url, await who());
    const { upstream, headers } = await transport.forward(req, base);
    return respond(req, res, url, upstream, headers);
  }, port, host, closers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const workshop = await startWorkshop({ port: Number(process.env.PORT ?? 4394), host: process.env.HOST });
  console.log(`OikSys is ready: ${workshop.address}/  (example workshop, invented data; stop with Ctrl+C)`);
  const stop = async () => { await workshop.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
