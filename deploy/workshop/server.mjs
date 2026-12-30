// A local demo. Only the identity provider and the initial directory are simulated.
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DEMO_SESSION_MS, demoTransport, listenDemo, respond } from "../demo.mjs";
import { build } from "../../src/build.mjs";
import { createBffServer } from "../../src/server.mjs";
import { ClientRegistry } from "../../src/clients.mjs";
import { IdentityMap } from "../../src/auth-oidc/identity-map.mjs";
import { installOwner } from "../../src/auth-oidc/first-owner.mjs";
import { INSTALLATION, SERVICES } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { tempDir } from "../../test-support/tmp.mjs";
import { testDb } from "../../test-support/pg.mjs";
import { workshopAdmin } from "../example/admin-data.mjs";
import { attachToolFixtures, toolManifest, publishTool, OWNER, ANA, BEA, GUEST } from "../../test-support/tools.mjs";

const issuer = INSTALLATION.loginIssuer;
const workshopPeople = {
  dueno: { id: OWNER, name: "Lucía Roble", membership: "team" },
  empleado: { id: ANA, name: "Mateo Lino", membership: "team" },
  invitado: { id: GUEST, name: "Clara Prado", membership: "client" },
  pendiente: { id: BEA, name: "Bruno Olmo" },
};

/** `justInstalled`: the installer's roles and first owner, with no client or tool yet. */
async function directory(db, justInstalled, people) {
  const identities = new IdentityMap({ db });
  for (const [subject, { id, name, membership }] of Object.entries(people)) {
    if (id === OWNER && justInstalled) await installOwner(db, issuer, subject, id);
    else if (id === OWNER) await identities.firstOwner(issuer, subject, id);
    else {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
      await identities.bind(db, issuer, subject, id, OWNER);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
    if (membership && id !== OWNER) {
      await db.run("INSERT INTO local_membership VALUES ($1,$2)", [id, membership]);
      if (membership === "team") await db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [id, justInstalled ? "member" : "carpentry", OWNER]);
    }
  }
  if (justInstalled) return;
  const clients = new ClientRegistry(db);
  const first = await clients.create(OWNER, { name: "Librería Papel de Río" }, async () => true);
  await clients.create(OWNER, { name: "Café de la Plazuela" }, async () => true);
  await clients.create(OWNER, { name: "Hostal Las Balconadas" }, async () => true);
  for (const [role, scope] of [["admin", "*"], ["carpentry", [first.id]]]) {
    await db.run("INSERT INTO permisos_rol VALUES ($1,'clientes','leer',$2,$3,0)", [role, JSON.stringify(scope), OWNER]);
    await db.run("INSERT INTO permisos_herramientas_rol SELECT $1,id,true,$2,0 FROM tool_registry WHERE name='cortes'", [role, OWNER]);
  }
}

async function publishCuts(root) {
  const file = name => readFile(new URL("./cut/" + name, import.meta.url), "utf8");
  await publishTool(root, toolManifest("cortes", {
    titulo: "Lista de cortes", descripcion: "Calcula los metros de listón que necesitas.",
    dueno: { nombre: workshopPeople.dueno.name, correo: "taller@veta.example" }, capacidades: [], permisos: [],
  }), { "index.html": await file("index.html"), "assets/app-AbCd1234.js": await file("app.js"),
    "assets/cuts-CmMe1234.css": await file("style.css") });
}

/** `config`: more settings of the portal. `fetchImpl`: what the portal asks to others. `serve`: what answers before it, for what lives beside it, as the gateway does with an application. */
export async function startWorkshop({ port = 4394, host = "127.0.0.1", dist: built = null, justInstalled = false, config = {}, serve = null, entry = null,
  fetchImpl = async () => { throw new Error("Unexpected external request"); } } = {}) {
  if (SERVICES.plane) throw new Error("Run pnpm start:workshop with the workshop installation");
  const closers = [], t = { after: fn => closers.push(fn) };
  const root = await tempDir(t, "workshop-"), dist = built ?? join(root, "portal"), dir = join(root, "tools");
  if (!built) await build(dist);
  const db = await testDb(t);
  attachToolFixtures(t, dir, db);
  if (!justInstalled) await publishCuts(dir);
  const people = entry?.people ?? workshopPeople;
  await directory(db, justInstalled, people);
  const server = createBffServer({
    key: randomBytes(32), dist, ownerIds: [OWNER], matrix: MATRIX, membershipMode: "1", clientsPanel: "1",
    // The local directory accepts an invitation, without delivering mail to the example address.
    accountsGateway: { send: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } },
    search: true, views: true, ...(justInstalled ? {} : { tools: { dir } }), oidc: { signIn: true, client: { issuer } }, ...config,
  }, { db, fetchImpl });
  if (!await server.membershipReady) throw new Error("Could not start the membership directory");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  if (!justInstalled) await workshopAdmin(server);
  const { enter, forward, upstreamCookie, cookieOf } = demoTransport("oiksys-workshop", async person => {
    const { id, name } = person;
    const subject = Object.keys(people).find(key => people[key] === person);
    return (await server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id }, name, mfa: true }, DEMO_SESSION_MS)).cookie;
  });
  const roles = entry?.roles ?? { admin: people.dueno, [justInstalled ? "member" : "carpentry"]: people.empleado, client: people.invitado, pendiente: people.pendiente };
  const front = await listenDemo(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (entry && await entry.choose(req, res, url, () => server.sessionStore.get(cookieOf(req.headers.cookie)))) return;
    if (await enter(req, res, url, { roles, signIn: !entry, plane: false, person: people.dueno }, people)) return;
    if (serve && await serve(req, res, { url, base, cookie: upstreamCookie(req.headers.cookie) })) return;
    const { upstream, headers } = await forward(req, base);
    return respond(req, res, url, upstream, headers);
  }, port, host, closers);
  return { ...front, db };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const workshop = await startWorkshop({ port: Number(process.env.PORT ?? 4394), host: process.env.HOST });
  console.log(`OikSys is ready: ${workshop.address}/  (example workshop, invented data; stop with Ctrl+C)`);
  const stop = async () => { await workshop.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
