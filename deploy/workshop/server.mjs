// A local demo. The portal owns the directory, permissions and sessions. Work stays in memory.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
import { tempDir } from "../../test-support/tmp.mjs";
import { testDb } from "../../test-support/pg.mjs";
import { workshopAdmin } from "../example/admin-data.mjs";
import { bundleDigest, ToolRegistry } from "../../src/tool-registry.mjs";
import { cutLists } from "./cut-lists.mjs";
import { toolManifest, publishTool, OWNER, ANA, BEA, GUEST } from "../../test-support/tools.mjs";

const issuer = INSTALLATION.loginIssuer;
const people = {
  dueno: { id: OWNER, name: "Lucía Roble", membership: "team" },
  empleado: { id: ANA, name: "Mateo Lino", membership: "team" },
  invitado: { id: GUEST, name: "Clara Prado", membership: "client" },
  pendiente: { id: BEA, name: "Bruno Olmo" },
};

// What the team has told so far. The clinic starts with nothing, as a company that has just been installed.
const TOLD = [
  { who: ANA, hours: 5, title: "La lista de cortes no me deja poner 82,25 cm", text: "Con un decimal, sí. Con dos, me pide que lo corrija.", page: "Lista de cortes", device: "Safari 26 en iPhone, 390 × 844" },
  { who: ANA, hours: 100, title: "No veo el Hostal Las Balconadas", text: "En Clientes solo me sale la librería.", page: "Clientes", device: "Chrome 141 en Windows, 1440 × 900", answers: [{ who: OWNER, hours: 98, text: "Es a propósito: ese lo llevo yo.", did: "solved" }] },
];

async function directory(db) {
  const identities = new IdentityMap({ db, now: daysAgo(40) });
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
  const clients = new ClientRegistry(db, daysAgo(39));
  const first = await clients.create(OWNER, { name: "Librería Papel de Río" }, async () => true);
  const second = await clients.create(OWNER, { name: "Café de la Plazuela" }, async () => true);
  const third = await clients.create(OWNER, { name: "Hostal Las Balconadas" }, async () => true);
  for (const [role, scope] of [["admin", "*"], ["carpentry", [first.id]]]) {
    await db.run("INSERT INTO permisos_rol VALUES ($1,'clientes','leer',$2,$3,0)", [role, JSON.stringify(scope), OWNER]);
    await db.run("INSERT INTO permisos_herramientas_rol SELECT $1,id,true,$2,0 FROM tool_registry WHERE name='cortes'", [role, OWNER]);
  }
  return [first, second, third];
}

async function publishCuts(root, db) {
  const file = name => readFile(new URL("./cut/" + name, import.meta.url), "utf8");
  const tool = toolManifest("cortes", {
    titulo: "Lista de cortes", descripcion: "Calcula los metros de listón que necesitas.",
    dueno: { nombre: people.dueno.name, correo: "taller@veta.example" }, capacidades: [], permisos: [],
    tipo: "modulo-completo", servidor: { memoria_mb: 64 },
    datos_propios: { base: "postgres", que: "Lista de cortes", datos_personales: false, retencion_dias: 1, alcance: "persona" },
  });
  const files = { "index.html": await file("index.html") };
  for (const name of ["app.js", "style.css"]) {
    const source = await file(name), hash = createHash("sha256").update(source).digest("hex").slice(0, 8);
    const path = "assets/" + name.replace(".", "-" + hash + ".");
    files[path] = source;
    files["index.html"] = files["index.html"].replace("assets/" + name, path);
  }
  const dir = await publishTool(root, tool, files);
  await new ToolRegistry(db).register({ id: null, name: tool.nombre, title: tool.titulo, version: tool.version, digest: await bundleDigest(dir) });
}

export async function startWorkshop({ port = 4394, host = "127.0.0.1", dist: built = null } = {}) {
  if (SERVICES.plane) throw new Error("Run pnpm start:workshop with the workshop installation");
  const closers = [], t = { after: fn => closers.push(fn) };
  const root = await tempDir(t, "workshop-"), dist = built ?? join(root, "portal"), dir = join(root, "tools");
  if (!built) await build(dist);
  const db = await testDb(t);
  await publishCuts(dir, db);
  const clients = await directory(db);
  const menus = menuDesk((session) => server.pageFor(session));
  const server = createBffServer({
    key: randomBytes(32), dist, ownerIds: [OWNER], matrix: MATRIX, membershipMode: "1", clientsPanel: "1",
    // The local directory accepts an invitation, without delivering mail to the example address.
    accountsGateway: { send: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } },
    search: true, problems: true, tools: { dir, b2: true }, oidc: { signIn: true, client: { issuer } },
  }, { db, renderFrame: companyFrame("workshop", page => company.configure(page)), fetchImpl: async () => { throw new Error("Unexpected external request"); } });
  if (!await server.membershipReady) throw new Error("Could not start the membership directory");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const session = async person => {
    const { id, name } = person;
    const subject = Object.keys(people).find(key => people[key] === person);
    return (await server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id }, name, mfa: true }, DEMO_SESSION_MS)).cookie;
  };
  const transport = demoTransport("oiksys-workshop", session);
  await workshopAdmin(server);
  const problems = problemsRoute({ transport, base, db: server.db, rival: [OWNER, ANA], first: TOLD });
  const desks = localDesks({ transport, base, menus });
  const roles = { admin: people.dueno, carpentry: people.empleado, client: people.invitado, pendiente: people.pendiente };
  const lists = cutLists();
  t.after(() => lists.restart());
  const company = companyDemo({ kind: "workshop", site: SITE, matrix: MATRIX, server, base, transport, accounts: roles, session, configure: menus.configure });
  const work = workRoutes({ company: "workshop", server, base, transport, clients, extra: lists, configure: company.configure, owner: OWNER, ids: { lucia: OWNER, mateo: ANA }, restart: problems.restart });
  return listenDemo(company.around(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (await transport.enter(req, res, url, { roles, signIn: true, plane: false, person: people.dueno }, people)) return;
    if (await work(req, res, url) || await problems(req, res, url) || await desks(req, res, url)) return;
    const { upstream, headers } = await transport.forward(req, base);
    return respond(req, res, url, upstream, headers);
  }), port, host, closers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const workshop = await startWorkshop({ port: Number(process.env.PORT ?? 4394), host: process.env.HOST });
  console.log(`OikSys is ready: ${workshop.address}/  (example workshop, invented data; stop with Ctrl+C)`);
  const stop = async () => { await workshop.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
