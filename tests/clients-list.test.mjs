// The list «Clientes» is the limit of every application by client (docs/contracts/oiksys-permisos-v1.md): one change takes a
// client away everywhere, and a company that already gave permissions reaches after the update what it reached before.
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { after } from "node:test";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";

// The agency, with two applications of its own: one by client that only admits a role, and one that is not by client.
const closers = [], dir = await tempDir({ after: close => closers.push(close) }, "clients-list-");
after(async () => { for (const close of closers) await close(); });
await cp(fileURLToPath(new URL("../deploy/example/", import.meta.url)), dir, { recursive: true });
const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { cita: { roles: ["paid"] }, notes: { roles: ["admin", "paid"] } } }));
await put(dir, "cita", manifest);
await put(dir, "notes", { ...manifest, nombre: "notes", ruta: "/notes/", titulo: "Notas", interfaz: { menu: false }, acceso: { por_cliente: false, acciones: { leer: "Leer" } },
  servidor: { ...manifest.servidor, salud: "/api/notes/salud", protegida: "/api/notes/v1/estado" } });
process.env.OIKSYS_INSTALLATION_DIR = dir;
const { MATRIX } = await import("../src/installation-roles.mjs"), { INSTALLED } = await import("../src/modules.mjs");
const { APPS, MAX_CLIENTS, MAX_LISTED, PermissionsStore, TEAM_DEFAULT, actionsFor } = await import("../src/permissions.mjs");
const { ClientRegistry, allowedClients, clientAllowed, registryIndex } = await import("../src/clients.mjs");
const { RoleStore } = await import("../src/roles.mjs"), { Membership } = await import("../src/membership.mjs"), { myClients } = await import("../src/my-clients.mjs");
const { createBffServer } = await import("../src/server.mjs"), { migrate } = await import("../src/db.mjs"), { testDb } = await import("../test-support/pg.mjs");

const person = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, project = n => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const [LUIS, OTHER] = [person(1), person(2)], ok = async () => true;
const count = async (db, table) => (await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;

/** Luis owns the company and the other one works in it («paid»), with two clients. */
async function company(t) {
  const db = await testDb(t), store = open(db), registry = new ClientRegistry(db);
  for (const id of [LUIS, OTHER]) await store.roles.seen({ id, display_name: "Persona", is_guest: false });
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [OTHER, LUIS]);
  const [bakery, workshop] = [(await registry.create(LUIS, { name: "Panadería Calamiga" }, ok)).id, (await registry.create(LUIS, { name: "Taller Roble" }, ok)).id];
  const actor = async tx => ({ id: LUIS, ...await store.roles.effective({ id: LUIS, is_guest: false }, tx) });
  const save = async changes => store.update(await actor(), { version: await store.version(), changes }, actor);
  const own = (app, action, clients) => ({ kind: "persona", user_id: OTHER, app, action, clients }), role = (app, clients, action = "leer") => ({ kind: "rol", role: "paid", app, action, clients });
  const listed = async () => (await myClients(store, { id: OTHER, projects: [] }, false)).clients.map(client => client.id);
  const may = async (app, action, client) => (await store.check(OTHER, app, action, client)).permitido;
  return { db, store, save, own, role, listed, may, bakery, workshop };
}
function open(db) {
  const roleStore = new RoleStore(db, MATRIX, [LUIS]);
  roleStore.membership = new Membership(db, "0", undefined, [LUIS]);
  return new PermissionsStore(db, MATRIX, roleStore);
}

test("a client taken from the list of a person is taken from every application", async t => {
  const { store, save, own, listed, may, bakery, workshop } = await company(t);
  const places = APPS.filter(app => app.por_cliente).flatMap(app => actionsFor(app.id).map(action => [app.id, action]));
  assert.equal((await save(places.map(([app, action]) => own(app, action, [bakery, workshop])))).status, 200);
  for (const [app, action] of places) assert.equal(await may(app, action, bakery), true, `${app}:${action}`);
  assert.equal((await save([own("clientes", "leer", [workshop])])).status, 200);
  const left = [];
  if ((await listed()).includes(bakery)) left.push("the list «Clientes»");
  for (const [app, action] of places) {
    if (await may(app, action, bakery)) left.push(`${app}:${action}`);
    if ((await store.clients(OTHER, app, action)).clientes.includes(bakery)) left.push(`${app}:${action}, listed`);
    assert.equal(await may(app, action, workshop), true, `${app}:${action} keeps the other client`);
  }
  assert.deepEqual(left, []);
  assert.equal((await save([own("clientes", "leer", [])])).status, 200);
  assert.deepEqual((await store.person(OTHER)).permisos, { mcp: { leer: "*" } }, "without the list there is nothing by client");
});

test("a client taken away does not come back when the role is given something else", async t => {
  const { save, own, role, listed, may, bakery, workshop } = await company(t);
  assert.equal((await save([role("clientes", "*"), role("anuncios", "*")])).status, 200);
  assert.equal((await save([own("clientes", "leer", [workshop])])).status, 200);
  assert.deepEqual([await listed(), await may("anuncios", "leer", bakery)], [[workshop], false]);
  assert.equal((await save([role("crm", "*"), role("cita", "*")])).status, 200);
  for (const app of ["crm", "cita"]) assert.deepEqual([await may(app, "leer", bakery), await may(app, "leer", workshop)], [false, true], app);
});

test("the project of a client counts as that client, and one of nobody goes on only where it was given by itself", async t => {
  const { db, save, own, may, bakery, workshop } = await company(t), registry = new ClientRegistry(db);
  await registry.update(LUIS, bakery, { version: 1, plane_project_id: project(1) }, ok);
  await registry.update(LUIS, bakery, { version: 2, plane_project_id: project(2) }, ok);
  await save([own("clientes", "leer", [bakery]), own("plane", "leer", [project(1), project(9)]), own("crm", "leer", "*")]);
  const each = async app => [bakery, project(1), project(2), project(9), workshop].reduce(async (all, client) => [...await all, await may(app, "leer", client)], []);
  assert.deepEqual([await each("plane"), await each("crm")], [[true, true, true, true, false], [true, true, true, false, false]]);
  await save([own("clientes", "leer", [workshop])]);
  assert.deepEqual([await each("plane"), await each("crm")], [[false, false, false, true, false], [false, false, false, false, true]]);
});

test("a list holds a thousand clients, and one that is longer is refused by its name", async t => {
  const { store, save, own, may } = await company(t);
  const many = n => Array.from({ length: n }, (_, i) => "cl_" + String(i).padStart(26, "0"));
  assert.equal((await save([own("clientes", "leer", many(MAX_LISTED)), own("anuncios", "leer", "*"), own("crm", "leer", many(MAX_CLIENTS))])).status, 200);
  const { permisos } = await store.person(OTHER);
  assert.deepEqual([permisos.anuncios.leer.length, permisos.crm.leer.length], [MAX_LISTED, MAX_CLIENTS]);
  assert.deepEqual(await save([own("clientes", "leer", many(MAX_LISTED + 1))]), { status: 400, body: { error: "too_many_clients", max: MAX_LISTED } });
  assert.deepEqual(await save([own("crm", "leer", many(MAX_CLIENTS + 1))]), { status: 400, body: { error: "too_many_clients", max: MAX_CLIENTS } });
  assert.equal(await may("mcp", "leer", null), true);
});

// ---- The update of a company that is already working ----

// Numbers that look random and are always the same, so that a failure can be looked at again.
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };

/** A company as they are today, with the awkward cases inside, and what could be asked of it. */
async function oldCompany(db, seed) {
  const next = random(seed), some = list => list[Math.floor(next() * list.length)], registry = new ClientRegistry(db);
  const active = [], linked = [project(1), project(2), project(3)];
  for (const [i, name] of ["Panadería", "Taller", "Hostal", "Academia", "Archivado"].entries())
    active.push((await registry.create(LUIS, { name, ...(i < 2 ? { plane_project_id: linked[i] } : {}) }, ok)).id);
  await registry.update(LUIS, active[1], { version: 1, plane_project_id: linked[2] }, ok);
  await registry.update(LUIS, active[4], { version: 1, state: "archived" }, ok);
  const missing = "cl_" + "z".repeat(26), nobody = project(9), all = [...active, missing, ...linked, nobody];
  const scope = app => {
    const list = all.filter(() => next() < .3).filter(one => app !== "clientes" || one.startsWith("cl_"));
    return some([...Array(3).fill('"*"'), "[]", ...Array(8).fill(JSON.stringify(list)), JSON.stringify([active[0], "nobody"]), JSON.stringify([active[0], app === "clientes" ? linked[0] : active[0]]), JSON.stringify(Array.from({ length: MAX_CLIENTS + 1 }, (_, i) => i ? "cl_" + String(i).padStart(26, "0") : active[0]))]);
  };
  const people = Array.from({ length: 14 }, (_, i) => person(i + 1)), names = MATRIX.roles.filter(role => role.id !== "client").map(role => role.id);
  // Half of them have little: whoever already has nearly every client would hide a name that opens and should not.
  for (const role of [...names, "gone"]) { const often = some([.06, .06, .3, .3]); for (const app of APPS) for (const action of actionsFor(app.id)) if (next() < often)
    await db.run("INSERT INTO permisos_rol VALUES ($1,$2,$3,$4,$5,0)", [role, app.id, action, app.por_cliente ? scope(app.id) : some(['"*"', "[]"]), LUIS]); }
  for (const [i, id] of people.entries()) {
    // The last three: somebody who left, a guest, and somebody who has not signed in yet.
    if (i < 13) await db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1, 'Persona', $2)", [id, i === 12]);
    if (i === 11) await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'disabled',0)", [id]);
    if (i && next() < .8) await db.run("INSERT INTO role_assignments VALUES ($1,$2,$3,0)", [id, some(names), LUIS]);
    // Two in three have something of their own, and often only one thing.
    if (next() < .67) { const often = some([.04, .1, .4]); for (const app of [...APPS, { id: "uninstalled" }]) for (const action of actionsFor(app.id)) if (next() < often)
      await db.run("INSERT INTO permisos_persona VALUES ($1,$2,$3,$4,$5,0)", [id, app.id, action, app.por_cliente ? scope(app.id) : some(['"*"', "[]"]), LUIS]); }
  }
  return { people, asked: [null, ...all] };
}

/** What the version before answered, written apart from the product: the row of the person, or else the one of the role, and nothing limits it. */
async function before(db) {
  const rows = { role: await db.query("SELECT * FROM permisos_rol"), own: await db.query("SELECT * FROM permisos_persona") };
  const assigned = new Map((await db.query("SELECT user_id, role FROM role_assignments")).map(row => [row.user_id, row.role]));
  const team = new Set((await db.query("SELECT user_id FROM identities WHERE NOT is_guest AND user_id NOT IN (SELECT id FROM oiksys_users WHERE status='disabled')")).map(row => row.user_id));
  const registry = await db.query("SELECT c.id, c.state, ARRAY(SELECT o.project_id::text FROM oiksys_plane_owners o WHERE o.client_id = c.id) AS plane_history FROM oiksys_clients c"), index = registryIndex(registry);
  // One thing that cannot be read spoils the whole row: more than 500, repeated, or something that is not a client there.
  const read = (text, app) => { const value = JSON.parse(text), valid = app === "clientes" ? /^cl_/ : /^(cl_|1111)/; return value === "*" || value.length <= 500 && new Set(value).size === value.length && value.every(one => valid.test(one)) ? value : []; };
  const given = (id, app, action) => {
    const role = assigned.get(id) ?? (id === LUIS ? "admin" : null);
    if (!team.has(id) || INSTALLED.has(app) && !INSTALLED.get(app).roles.includes(role)) return [];
    const row = rows.own.find(one => one.user_id === id && one.app === app && one.action === action) ?? rows.role.find(one => role && one.role === role && one.app === app && one.action === action);
    return row ? read(row.clients, app) : TEAM_DEFAULT[app]?.[action] ?? [];
  };
  return {
    check(id, app, action, client) {
      const value = given(id, app, action);
      if (app === "context" && !(client && this.check(id, "clientes", "leer", client))) return false;
      return client === null ? value === "*" : app === "clientes" ? allowedClients(value, registry).clientes.includes(client) : clientAllowed(value, client, index);
    },
    list(id, app, action) {
      const listed = allowedClients(given(id, app, action), registry).clientes;
      return app === "context" ? listed.filter(client => this.list(id, "clientes", "leer").includes(client)) : listed;
    },
  };
}
/** The company goes from the version before to this one, up to the moment when the portal starts. */
async function update(db) {
  await db.run("ALTER TABLE oiksys_identity_audit DROP COLUMN departure");
  for (const table of ["oiksys_proposal_log", "oiksys_proposal_parts", "oiksys_proposals", "oiksys_client_cards", "oiksys_client_contacts", "oiksys_client_contacts_removed", "oiksys_photos", "plane_confirmations", "project_departures", "departure_checks", "departure_programs", "tool_connection_audit", "oiksys_tool_returns", "oiksys_handover_attempts", "oiksys_task_proposals", "oiksys_task_proposal_log", "oiksys_app_read_grants", "oiksys_app_reads", "problem_deletions", "problem_receipts", "problem_pictures", "problem_messages", "problems", "oiksys_request_log", "oiksys_requests", "oiksys_clients_list"]) await db.run("DROP TABLE " + table);
  await db.run("ALTER TABLE tool_registry DROP COLUMN repository, DROP COLUMN withdrawn_at, DROP COLUMN withdrawn_by");
  await db.run("ALTER TABLE tool_bundles DROP COLUMN source_commit, DROP COLUMN published_by, DROP COLUMN published_at");
  await db.run("DELETE FROM schema_migrations WHERE version >= 40");
  assert.deepEqual(await migrate(db), [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
}

test("the update does not open what is known of a client to whoever only reached that client in another application", async t => {
  const { db, store, may, bakery, workshop } = await company(t), row = (app, action, clients) => db.run("INSERT INTO permisos_persona VALUES ($1,$2,$3,$4,$5,0)", [OTHER, app, action, JSON.stringify(clients), LUIS]);
  for (const [app, action, clients] of [["clientes", "leer", [bakery]], ["context", "leer", "*"], ["context", "editar", [project(1), workshop]], ["crm", "leer", [workshop]]]) await row(app, action, clients);
  // The bakery by its project of Plane, as an older list may name it. The role gives the third one for all, with a list of its own.
  await new ClientRegistry(db).update(LUIS, bakery, { version: 1, plane_project_id: project(1) }, ok);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','context','confirmar','\"*\"',$1,0), ('paid','crm','leer','\"*\"',$1,0)", [LUIS]);
  await update(db);
  assert.equal(await store.prepareList(), true);
  for (const action of actionsFor("context")) assert.deepEqual([await may("context", action, bakery), await may("context", action, workshop)], [true, false], action);
  assert.deepEqual([await may("clientes", "leer", workshop), await may("crm", "leer", workshop)], [true, true]);
});

test("an application taken away from a person does not count for their list, though their role has it", async t => {
  const { db, store, listed, may, bakery, workshop } = await company(t), text = clients => JSON.stringify(clients);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','crm','leer',$1,$2,0)", [text([bakery]), LUIS]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'crm','leer','[]',$2,0), ($1,'anuncios','leer',$3,$2,0)", [OTHER, LUIS, text([workshop])]);
  await update(db);
  assert.equal(await store.prepareList(), true);
  assert.deepEqual([await listed(), await may("crm", "leer", bakery), await may("anuncios", "leer", workshop)], [[workshop], false, true]);
});

for (const seed of [1, 2, 3, 4, 6, 7]) test(`the update changes nothing that somebody reaches: every person, application, action and client (company ${seed})`, async t => {
  const db = await testDb(t), { people, asked } = await oldCompany(db, seed), old = await before(db), store = open(db);
  await update(db);
  assert.equal(await store.prepareList(), true);
  // The same person is asked many things: once from the database is enough.
  const found = new Map(), real = store.person.bind(store);
  store.person = async (id, tx) => found.get(id) ?? found.set(id, await real(id, tx)).get(id);
  const wrong = []; let compared = 0, allowed = 0;
  await store.snapshot(async tx => {
    for (const id of people) for (const { id: app, por_cliente } of APPS) {
      for (const action of actionsFor(app)) {
        for (const client of por_cliente ? asked : [null]) {
          const was = old.check(id, app, action, client);
          // What is known of a client always asked for the list too, as ContextStore.access does, and always about one client.
          const is = (await store.check(id, app, action, client, tx)).permitido && (app !== "context" || client !== null && (await store.check(id, "clientes", "leer", client, tx)).permitido);
          compared++; allowed += was;
          // The list itself may only grow, and only with what the person reached in some application: below.
          if (app === "clientes" ? was && !is : was !== is) wrong.push([id, app, action, client, was, is].join(" "));
        }
        if (por_cliente && app !== "clientes") assert.deepEqual((await store.clients(id, app, action, tx)).clientes, old.list(id, app, action));
      }
      if (app !== "clientes") continue;
      const reached = APPS.filter(one => one.por_cliente && one.id !== "context").flatMap(one => actionsFor(one.id).flatMap(action => old.list(id, one.id, action)));
      assert.deepEqual((await store.clients(id, "clientes", "leer", tx)).clientes, [...new Set(reached)].sort(), "the names that open");
    }
  });
  assert.deepEqual(wrong, []);
  assert.ok(compared > 2000 && allowed > 100 && allowed < compared / 1.5, `${compared} questions, ${allowed} of them allowed`);
  t.diagnostic(`${compared} questions, ${allowed} of them allowed`);
});

test("a list that was too long to be read stays closed after the update", async t => {
  const { db, store, listed, bakery } = await company(t), long = [bakery, ...Array.from({ length: MAX_CLIENTS }, (_, i) => "cl_" + String(i).padStart(26, "0"))];
  await db.run("INSERT INTO permisos_persona VALUES ($1,'clientes','leer',$2,$1,0)", [OTHER, JSON.stringify(long)]);
  await update(db);
  assert.equal(await store.prepareList(), true);
  assert.deepEqual(await listed(), []);
});

test("the lists are written once: cut half way nothing is kept, and what is taken away later does not come back", async t => {
  const db = await testDb(t); await oldCompany(db, 4);
  const bakery = (await db.query("SELECT id FROM oiksys_clients WHERE name='Panadería'"))[0].id;
  await db.run("DELETE FROM permisos_persona WHERE user_id=$1", [OTHER]);
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0) ON CONFLICT (user_id) DO UPDATE SET role='paid'", [OTHER, LUIS]);
  await db.run("DELETE FROM permisos_rol WHERE role='paid'");
  await db.run("INSERT INTO permisos_rol VALUES ('paid','crm','leer','\"*\"',$1,0)", [LUIS]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'crm','leer',$2,$3,0)", [OTHER, JSON.stringify([bakery]), LUIS]);
  await update(db);
  const rows = async () => JSON.stringify([await db.query("SELECT * FROM permisos_rol ORDER BY role, app, action"), await db.query("SELECT * FROM permisos_persona ORDER BY user_id, app, action"),
    await count(db, "permisos_audit"), await db.query("SELECT * FROM oiksys_clients_list")]), untouched = await rows();
  await db.query(`CREATE FUNCTION cut() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'cut'; END; $$ LANGUAGE plpgsql`);
  await db.query("CREATE TRIGGER cut BEFORE INSERT ON permisos_persona FOR EACH ROW EXECUTE FUNCTION cut()");
  const start = async () => {
    const server = createBffServer({ key: randomBytes(32), secret: "s".repeat(40), dist: dir, ownerIds: [LUIS], matrix: MATRIX, workspace: "demo" }, { db, fetchImpl: async () => { throw new Error("external request"); } });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    return { ready: await server.membershipReady, status: (await fetch(`http://127.0.0.1:${server.address().port}/auth/session`)).status, store: server.permisosStore };
  };
  const failed = await start();
  assert.deepEqual([failed.ready, failed.status], [false, 503], "a portal that could not write them answers nobody");
  assert.equal(await rows(), untouched);
  await db.query("DROP TRIGGER cut ON permisos_persona");
  const first = await start();
  assert.deepEqual([first.ready, first.status, (await first.store.clients(OTHER, "clientes", "leer")).clientes], [true, 401, [bakery]]);
  const written = await db.query("SELECT DISTINCT actor_id FROM permisos_audit");
  assert.deepEqual(written, [{ actor_id: "bff:clients-list" }]);

  await db.run("UPDATE permisos_persona SET clients='[]' WHERE user_id=$1 AND app='clientes'", [OTHER]);
  const taken = await rows(), again = await start();
  assert.deepEqual([again.ready, await rows(), (await again.store.check(OTHER, "crm", "leer", bakery)).permitido], [true, taken, false]);
});

test("a company without permissions has nothing to write, and two portals that start at once write them once", async t => {
  const fresh = await testDb(t);
  assert.equal(await open(fresh).prepareList(), false);
  const db = await testDb(t); await oldCompany(db, 5); await update(db);
  assert.deepEqual((await Promise.all([open(db).prepareList(), open(db).prepareList()])).sort(), [false, true]);
  const rows = await count(db, "permisos_audit");
  assert.equal(await open(db).prepareList(), false);
  assert.equal(await count(db, "permisos_audit"), rows);
  await db.run("DELETE FROM oiksys_clients_list");
  await assert.rejects(open(db).prepareList(), /clients_list_missing/);
});
