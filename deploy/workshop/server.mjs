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
import { INSTALLATION, SERVICES } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { workDay } from "../../src/work.mjs";
import { tempDir } from "../../test-support/tmp.mjs";
import { testDb } from "../../test-support/pg.mjs";
import { attachToolFixtures, toolManifest, publishTool, OWNER, ANA, BEA, GUEST } from "../../test-support/tools.mjs";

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
  await firstWork(db, [first, second, third]);
}

/** What the workshop already had to do. From here on, the portal keeps it as in any installation. */
async function firstWork(db, [bookshop, cafe, hostel]) {
  const inDays = n => workDay(Date.now() + n * 86400_000);
  for (const [title, note, client, due, who] of [
    ["Llamar al proveedor de herrajes", "Faltan las bisagras de las puertas del aparador.", null, inDays(-1), OWNER],
    ["Entregar la barra", "Llevar también los dos soportes y el aceite.", cafe, inDays(0), OWNER],
    ["Pedir el listón de roble", "Doce metros, de 40 × 20.", bookshop, inDays(2), ANA],
    ["Medir las balconeras", "Son seis. La última hace esquina.", hostel, null, OWNER],
  ]) await db.run(`INSERT INTO work_todos (id,title,note,client_id,due,assignee_id,created_by,changed_by,assigned_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$7)`, [randomUUID(), title, note, client?.id ?? null, due, who, OWNER]);
}

async function publishCuts(root) {
  const file = name => readFile(new URL("./cut/" + name, import.meta.url), "utf8");
  await publishTool(root, toolManifest("cortes", {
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
  await publishCuts(dir);
  await directory(db);
  const server = createBffServer({
    key: randomBytes(32), dist, ownerIds: [OWNER], matrix: MATRIX, membershipMode: "1", clientsPanel: "1",
    // The local directory accepts an invitation, without delivering mail to the example address.
    accountsGateway: { send: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } },
    search: true, tools: { dir }, oidc: { signIn: true, client: { issuer } },
  }, { db, fetchImpl: async () => { throw new Error("Unexpected external request"); } });
  if (!await server.membershipReady) throw new Error("Could not start the membership directory");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = "http://127.0.0.1:" + server.address().port;
  const { enter, forward } = demoTransport("oiksys-workshop", async person => {
    const { id, name } = person;
    const subject = Object.keys(people).find(key => people[key] === person);
    return (await server.sessionStore.create({ provider: "oidc", issuer, subject, user: { id }, name, mfa: true }, DEMO_SESSION_MS)).cookie;
  });
  const roles = { admin: people.dueno, carpentry: people.empleado, client: people.invitado, pendiente: people.pendiente };
  return listenDemo(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (await enter(req, res, url, { roles, signIn: true, plane: false, person: people.dueno }, people)) return;
    const { upstream, headers } = await forward(req, base);
    return respond(req, res, url, upstream, headers);
  }, port, host, closers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const workshop = await startWorkshop({ port: Number(process.env.PORT ?? 4394), host: process.env.HOST });
  console.log(`OikSys is ready: ${workshop.address}/  (example workshop, invented data; stop with Ctrl+C)`);
  const stop = async () => { await workshop.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
