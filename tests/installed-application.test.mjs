import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateKeyPairSync } from "node:crypto";
import { cp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { application, availableName, discover } from "../devkit/modules/application.mjs";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const example = JSON.parse(await readFile("deploy/example/roles.json"));
const policy = { roles: ["admin", "paid"], agents: true };
const matrix = { ...example, applications: { cita: policy } };

test("only the installation admits applications, with isolated diagnostics for bad or conflicting files", async t => {
  const dir = await tempDir(t, "applications-"), messages = [];
  const file = await put(dir, "cita", manifest);
  assert.deepEqual(discover(dir, example), []);
  assert.deepEqual(discover(dir, { ...example, applications: [] }, m => messages.push(m)), []);
  assert.ok(messages.at(-1).includes(join(dir, "roles.json") + " field applications"));
  const api = { ...manifest, nombre: "avisador", ruta: "/avisador/", interfaz: { menu: false },
    servidor: { salud: "/api/avisador/salud", protegida: "/api/avisador/v1/estado", timeout_s: 2 } };
  const failed = await put(dir, "avisador", api);
  const read = () => discover(dir, { ...matrix, applications: { cita: policy, avisador: policy } }, m => messages.push(m));
  assert.deepEqual(read().map(m => m.page), [true, false]);
  await writeFile(failed, "{");
  assert.deepEqual(read().map(m => m.id), ["cita"]);
  assert.ok(messages.at(-1).includes(failed + " field JSON"));
  await put(dir, "avisador", { ...api, servidor: { ...api.servidor, salud: "https://example.invalid/" } });
  assert.deepEqual(read().map(m => m.id), ["cita"]);
  assert.ok(messages.at(-1).includes(failed + " field servidor.salud"));
  await put(dir, "avisador", { ...manifest, nombre: "avisador" });
  assert.deepEqual(read().map(m => m.id), ["cita"]);
  assert.ok(messages.at(-1).includes(failed + " field ruta (already claimed by cita)"));
  const reversed = discover(dir, { ...matrix, applications: { avisador: policy, cita: policy } }, m => messages.push(m));
  assert.deepEqual(reversed.map(m => m.id), ["avisador"]);
  assert.ok(messages.at(-1).includes(file + " field ruta (already claimed by avisador)"));
  await put(dir, "avisador", { ...api, ruta: "/cita/", servidor: { ...api.servidor, salud: "/api/cita/salud", protegida: "/api/cita/estado" } });
  assert.deepEqual(read().map(m => m.id), ["cita"]);
  assert.ok(messages.at(-1).includes(failed + " field ruta (already claimed by cita)"));
  await put(dir, "citas", { ...api, nombre: "citas" });
  assert.deepEqual(discover(dir, { ...matrix, applications: { cita: policy, citas: policy } }, m => messages.push(m)).map(m => m.id), ["cita"]);
  assert.ok(messages.at(-1).includes("field nombre (already claimed by cita)"));
  await rm(failed);
  await symlink(file, failed);
  assert.deepEqual(read().map(m => m.id), ["cita"]);
  for (const title of ["CRM", " Plane ", "Administración", "aNuNcIos"]) assert.throws(() => application({ ...manifest, titulo: title }), /titulo/);
  for (const bad of [{ nombre: "crm" }, { nombre: "constructor" }, { ruta: "/api/" }, { ruta: "/next/" },
    { ruta: "/citas/../" }, { roles: ["admin"] }, { interfaz: { menu: true, busqueda: ["editar"] } },
    { acceso: { por_cliente: false, acciones: { constructor: "Texto" } } }, { servidor: { ...manifest.servidor, timeout_s: 0 } }])
    assert.throws(() => application({ ...manifest, ...bad }));
  // What the portal would never ask for is said, with what is missing. The rows of Inicio do not need permissions by client.
  const { inicio, cliente } = manifest.interfaz, plain = { por_cliente: false, acciones: manifest.acceso.acciones }, unread = { por_cliente: true, acciones: { ver: "Ver" } };
  assert.equal(application({ ...manifest, acceso: plain, interfaz: { menu: true, inicio } }).perClient, false);
  for (const [field, missing, bad] of [["inicio", /"menu": true/, { interfaz: { menu: false, inicio } }], ["inicio", /"leer"/, { acceso: unread, interfaz: { menu: true, inicio } }],
    ["cliente", /"menu": true/, { interfaz: { menu: false, cliente } }], ["cliente", /"leer"/, { acceso: unread, interfaz: { menu: true, cliente } }], ["cliente", /"por_cliente": true/, { acceso: plain, interfaz: { menu: true, cliente } }]]) {
    assert.throws(() => application({ ...manifest, ...bad }), error => error.message.startsWith("interfaz." + field) && missing.test(error.message));
  }
  // It leaves the whole application out, so the line names it and says only what is missing.
  for (const [bad, missing] of [[{ interfaz: { menu: false, inicio } }, '"menu": true'], [{ acceso: unread, interfaz: { menu: false, inicio } }, '"menu": true and an action called "leer"'], [{ acceso: plain, interfaz: { menu: true, inicio, cliente } }, '"por_cliente": true']]) {
    await put(dir, "cita", { ...manifest, ...bad });
    assert.deepEqual(discover(dir, matrix, m => messages.push(m)), []);
    assert.equal(messages.at(-1), `The application "cita" is left out. Invalid ${join(dir, "modules/cita/oiksys-modulo.json")} field interfaz.${bad.interfaz.cliente ? "cliente" : "inicio"} (it needs ${missing})`);
  }
  for (const roles of [["client"], ["unknown"], ["admin", "admin"], true])
    assert.deepEqual(discover(dir, { ...matrix, applications: { cita: { roles } } }, m => messages.push(m)), []);
});

test("the simulator keeps directory scopes separate from the actions and roles of a manifest", async t => {
  const dir = await tempDir(t, "simulated-application-");
  await writeFile(join(dir, "roles.json"), JSON.stringify(matrix));
  await put(dir, "cita", manifest);
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  t.after(() => { delete process.env.OIKSYS_INSTALLATION_DIR; });
  const { start } = await import("../devkit/simulator/server.mjs");
  const sim = await start({ port: 0, silent: true });
  t.after(() => sim.close());
  const permissions = async person => {
    const response = await fetch(sim.url + "/api/bff/v1/my-permissions", { headers: { cookie: "oiksys_sim_persona=" + person } });
    assert.equal(response.status, 200);
    return (await response.json()).apps;
  };
  const eligible = await permissions("ana");
  const app = eligible.find(app => app.id === "cita");
  assert.deepEqual(app.action_labels, manifest.acceso.acciones);
  assert.deepEqual(Object.keys(app.actions), ["leer", "confirmar"]);
  const directory = await permissions("ines");
  assert.equal(directory.some(app => app.id === "cita"), false);
  assert.equal(directory.find(app => app.id === "clientes").actions.leer.clients.length, 1);
});

test("one folder adds and removes a real menu entry, scoped grants, health and a signed audience", { timeout: 120000 }, async t => {
  const dir = await tempDir(t, "one-application-");
  await cp("deploy/example", dir, { recursive: true });
  const rolesFile = join(dir, "roles.json");
  await writeFile(rolesFile, JSON.stringify(matrix));
  await put(dir, "cita", manifest);
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  t.after(() => { delete process.env.OIKSYS_INSTALLATION_DIR; });
  const { bff, OWNER, ANA, BEA } = await import("../test-support/tools.mjs");
  const { createIdentitySigner } = await import("../src/identity/jwt.mjs");
  const { ROUTES, RESERVED_NAMES } = await import("../src/modules.mjs");
  const { installedModules } = await import("../devkit/installation.mjs");
  const { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  const { loadInstallation } = await import("../src/installation-roles.mjs");
  const { reportPage } = await import("../src/csp-reports.mjs");
  const { parsePermissions } = await import("../modulos/equipo/web/admin-model.js");
  const { permissionRows } = await import("../public/_frame/v1/profile-model.js");
  assert.equal(reportPage("/citas/una-persona"), "/citas/");
  assert.deepEqual(ROUTES, [{ id: "cita", page: true, path: "citas", health: "/api/citas/salud", protected: "/api/citas/v1/lista", timeout: 5 }]);
  for (const name of ["cita", "citas"]) {
    assert.ok(RESERVED_NAMES.has(name));
    assert.ok(installedModules().reserved.has(name));
  }
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "example" });
  const f = await bff(t, { buildPages: true, views: true, signer });
  const { db, permisosStore: store } = f.server;
  const { APP_OF } = await import("../public/_frame/v1/menu-model.js");
  for (const name of Object.keys(APP_OF)) assert.equal(availableName(name), false, "Menu alias " + name);
  for (const entry of await readdir(f.dist, { withFileTypes: true })) {
    if (entry.isDirectory()) assert.equal(availableName(entry.name), false, "Portal directory /" + entry.name + "/ must be reserved");
  }
  // Removing the policy too must not bring a stale menu entry back from an earlier build.
  assert.equal(JSON.parse(await readFile(join(f.dist, "roles.json"))).sections.some(s => s.id === "cita"), false);
  const clients = ["cl_00000000000000000000000000", "cl_00000000000000000000000001"];
  for (const id of clients) await db.run("INSERT INTO oiksys_clients VALUES ($1,'Cliente','active',1,1,1)", [id]);
  await db.run("UPDATE role_assignments SET role='studio' WHERE user_id=$1", [BEA]);
  const owner = await f.signIn(OWNER), ana = await f.signIn(ANA), bea = await f.signIn(BEA);
  const verify = (cookie, path = manifest.servidor.protegida) => f.request("/internal/auth/v1/verify", cookie, {
    headers: { "x-oiksys-module": "cita", "x-forwarded-uri": path, "x-forwarded-method": "GET" },
  });
  assert.equal((await verify()).status, 401);
  assert.equal((await verify(ana)).status, 403);
  const csrf = (await (await f.request("/auth/session", owner)).json()).csrf_token;
  const panel = async () => (await f.request("/api/admin/permisos", owner)).json();
  const write = async changes => f.request("/api/admin/permisos", owner, { method: "PUT", headers: {
    origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json",
  }, body: JSON.stringify({ version: (await panel()).version, changes }) });
  assert.deepEqual(parsePermissions(await panel()).apps.find(a => a.id === "cita").actions, ["leer", "confirmar"]);
  // Whoever administers is told which roles it admits, and only of an application of the installation.
  assert.deepEqual((await panel()).apps.filter(a => a.roles).map(a => [a.id, a.roles]), [["cita", policy.roles]]);
  const agent = "ag_aaaaaaaaaaaaaaaaaaaa";
  await store.setAgent(agent, "Prueba", "active");
  const grant = { kind: "persona", user_id: ANA, app: "cita", action: "leer", clients: [clients[0]] };
  // Both clients come solely from directory grants. Neither belongs to the application yet.
  assert.equal((await write([{ ...grant, app: "clientes", clients }])).status, 200);
  const directory = async () => (await (await f.request("/api/bff/v1/my-clients", ana)).json()).clients;
  const listed = clients.map(id => ({ id, name: "Cliente", plane_project_id: null, directory_only: true }));
  assert.deepEqual(await directory(), listed);
  assert.equal((await verify(ana)).status, 403);
  assert.equal((await write([{ ...grant, action: "borrar" }])).status, 400);
  assert.equal((await write([grant, { ...grant, user_id: BEA }, { ...grant, user_id: OWNER, action: "confirmar", clients: "*" },
    { kind: "agente", agent_id: agent, app: "cita", action: "leer", clients: [clients[0]] }])).status, 200);
  assert.equal((await store.checkAgent(agent, "cita", "leer", clients[0])).permitido, true);
  assert.equal((await store.check(ANA, "cita", "leer", clients[1])).permitido, false);
  assert.equal((await store.check(ANA, "cita", "confirmar", clients[0])).permitido, false);
  assert.equal((await store.check(BEA, "cita", "leer", clients[0])).permitido, false);
  const own = await (await f.request("/api/bff/v1/my-permissions", ana)).json();
  const excluded = await (await f.request("/api/bff/v1/my-permissions", bea)).json();
  assert.equal(excluded.apps.some(app => app.id === "cita"), false);
  assert.deepEqual(own.apps.find(app => app.id === "cita"), { id: "cita", per_client: true,
    label: manifest.titulo, action_labels: manifest.acceso.acciones,
    actions: { leer: { all: false, clients: [clients[0]] }, confirmar: { all: false, clients: [] } } });
  const row = permissionRows(own).find(r => r.id === "cita");
  assert.deepEqual(row.cells.map(cell => [cell.label, cell.scope]), [["Leer", "some"], ["Confirmar", "none"]]);
  assert.equal((await verify(owner)).status, 204);
  assert.equal((await verify(bea)).status, 403);
  assert.equal((await verify(ana, "/api/cita/otro")).status, 403);
  const allowed = await verify(ana);
  assert.equal(allowed.status, 204);
  let token = allowed.headers.get("x-oiksys-identity");
  assert.equal(signer.verify(token).aud, "cita");
  const me = () => f.request("/internal/identity/v1/me", null, { headers: { "x-oiksys-identity": token } });
  assert.deepEqual((await (await me()).json()).clientes, [{ id: clients[0], nivel: "read" }]);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [cookie, visible] of [[owner, true], [ana, true], [bea, false]]) {
    const page = await browser.newPage();
    await page.context().addCookies([{ name: "__Host-nexo", value: cookie, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true }]);
    // Todo: whatever this person may open, written by the server.
    await page.goto(f.base + "/next/todo/");
    const entry = page.locator('[data-ok-all-group] a[href="/citas/"]');
    assert.equal(await page.locator('[data-ok-all-group] a[href="/next/"]').isVisible(), true);
    assert.equal(await entry.count() === 1 && await entry.isVisible(), visible);
    await page.close();
  }
  // A pass lasts 15 s and the browser may have taken them: the one that has to stop being of use is given just before.
  token = (await verify(ana)).headers.get("x-oiksys-identity");
  assert.equal((await me()).status, 200);
  assert.equal((await write([{ ...grant, clients: [] }])).status, 200);
  assert.equal((await verify(ana)).status, 403);
  assert.equal((await me()).status, 403);
  assert.deepEqual(await directory(), listed);
  const restart = () => promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { APPS, RESERVED_NAMES, ROUTES, IDENTITY_MODULES } from "./src/modules.mjs";
    import { loadIdentityConfig } from "./src/identity/config.mjs";
    import { parseServices } from "./src/permissions.mjs";
    assert.equal(APPS.some(m => m.id === "cita"), false);
    assert.equal(RESERVED_NAMES.has("citas"), false);
    assert.equal(Object.hasOwn(IDENTITY_MODULES, "cita"), false);
    assert.deepEqual(ROUTES, []);
    assert.equal(await loadIdentityConfig({ OIKSYS_IDENTITY_MODULES: '{"cita":["team"]}',
      OIKSYS_IDENTITY_PEERS: '{"proxy":["proxy"],"cita":["cita"]}', OIKSYS_IDENTITY_KEY_FILE: "unused" }), undefined);
    const services = parseServices(JSON.stringify({ reader: { token_sha256: "a".repeat(64), apps: ["crm", "cita"] } }));
    assert.deepEqual(services.get("reader").apps, ["crm"]);
  `]);
  for (const disabled of [example, { ...example, applications: [] }]) {
    await writeFile(rolesFile, JSON.stringify(disabled));
    const { stderr } = await restart();
    assert.match(stderr, /OIKSYS_IDENTITY_MODULES.*cita/);
    assert.match(stderr, /OIKSYS_PERMISOS_SERVICES_FILE.*cita/);
  }
  await writeFile(rolesFile, JSON.stringify(matrix));
  await rm(join(dir, "modules", "cita"), { recursive: true });
  const removed = loadInstallation(rolesFile, () => {});
  assert.deepEqual(removed.applications, []);
  assert.deepEqual(removed.matrix, example);
  const { stderr } = await restart();
  assert.ok(stderr.includes(join(dir, "modules/cita/oiksys-modulo.json") + " field ENOENT"));
});
