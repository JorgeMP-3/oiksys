import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateKeyPairSync } from "node:crypto";
import { cp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { application, availableName, discover, outsideAddress } from "../devkit/modules/application.mjs";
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
  for (const roles of [["client"], ["unknown"], ["admin", "admin"], true])
    assert.deepEqual(discover(dir, { ...matrix, applications: { cita: { roles } } }, m => messages.push(m)), []);
});

test("an application only goes out by what it declares, to an address that somebody accepted", async t => {
  const tasks = JSON.parse(await readFile("deploy/plane-tasks/oiksys-modulo.json")), out = tasks.servidor.salida, whole = [], [list] = out.rutas;
  // Without the change that an agent prepares, which needs every route: each case here is of the way out alone.
  const reads = tasks.agent_operations.filter(({ tipo }) => tipo === "lectura"), read = change => application({ ...tasks, agent_operations: reads, servidor: { ...tasks.servidor, salida: { ...out, ...change } } });
  assert.deepEqual([application(tasks).wayOut, application(manifest).wayOut], [out, null]);
  const route = more => ({ rutas: [{ ...list, ...more }] }), key = more => ({ clave: { ...out.clave, ...more } }), who = more => key({ quien: { ...out.clave.quien, ...more } });
  const alternate = { ...list, ruta: "/api/v1.2/{proyecto}/*" };
  assert.equal(read({ rutas: [list, alternate] }).wayOut.rutas.length, 2);
  assert.throws(() => read({ rutas: [alternate] }), /agent_operations/, "the agent read still needs its exact list");
  const silent = Object.fromEntries(Object.entries(out.clave.quien).filter(([name]) => name !== "rechazo"));
  assert.ok(read(key({ quien: silent })), "it does not have to say how the program refuses a key");
  for (const [change, why] of [[{ extra: 1 }, "a field nobody knows"], [{ programa: "" }], [{ programa: "OikSys" }], [{ rutas: [] }], [{ rutas: Array(21).fill(list) }], [{ rutas: [list, list] }, "the same twice"],
    [route({ metodo: "HEAD" })], [route({ metodo: "get" })], [route({ accion: "borrar" }), "an action it does not have"], [route({ accion: undefined })], [route({ campos: { state: "leer" } }), "a GET with fields"],
    ...["", "x", "//x/{proyecto}/", "/x/", "/{proyecto}/{proyecto}/", "/{espacio}/{espacio}/{proyecto}/", "/{otro}/{proyecto}/", "/../{proyecto}/", "/./{proyecto}/", "/%2e/{proyecto}/", "/{proyecto}/?a=b", "/{proyecto}/#a", "/a{proyecto}/", "/**/{proyecto}/", "https://x.test/{proyecto}/"].map(path => [route({ ruta: path }), path]),
    [{ rutas: [{ metodo: "PATCH", ruta: list.ruta }] }, "a change without fields"], [{ rutas: [{ metodo: "PATCH", ruta: list.ruta, campos: {} }] }], [{ rutas: [{ metodo: "PATCH", ruta: list.ruta, campos: { state: "borrar" } }] }], [{ rutas: [{ metodo: "PATCH", ruta: list.ruta, campos: { "a.b": "leer" } }] }], [{ rutas: [{ metodo: "PATCH", ruta: list.ruta, accion: "leer" }] }],
    [key({ de: "empresa" })], [key({ cabecera: "Cookie" })], [key({ cabecera: "Host" })], [key({ cabecera: "X Key" })], [key({ cabecera: "Content-Length" })], [who({ ruta: "/{proyecto}/" })], [who({ ruta: "https://x.test/" })], [who({ id: "a.b" })], [who({ otro: "x" })], ...[null, "x", {}, { detail: "" }, { "a.b": "x" }, { detail: "x", other: "y" }, { detail: 7 }].map(words => [who({ rechazo: words })]), [key({ crear: "//x.test/" })], [key({ crear: "x" })], [key({ pasos: [] })], [key({ pasos: Array(7).fill("x") })], [key({ pasos: ["x\ny"] })]])
    assert.throws(() => read(change), undefined, why ?? JSON.stringify(change));
  assert.throws(() => application({ ...tasks, acceso: { ...tasks.acceso, por_cliente: false } }));
  for (const bad of [{ servidor: { ...manifest.servidor, protegida: "/api/citas/_key/me" } }, { servidor: { ...manifest.servidor, salud: "/api/citas/_key" } }, { interfaz: { menu: true, inicio: "/api/citas/_key/inicio" } }])
    assert.throws(() => application({ ...manifest, ...bad }), undefined, "the addresses of the key are of nobody else");

  for (const good of ["https://plane.example.test/demo", "https://plane.example.test:8443/demo", "http://plane/demo", "https://a-b.example.test/My_space-1"]) assert.equal(outsideAddress(good, out), true, good);
  for (const bad of [undefined, null, 7, "", "plane.example.test/demo", "ftp://plane.example.test/demo", "https://plane.example.test", "https://plane.example.test/", "https://plane.example.test/demo/", "https://plane.example.test/demo/more", "https://plane.example.test/demo?a=b", "https://plane.example.test/demo#a",
    "https://user@plane.example.test/demo", "https://user:pass@plane.example.test/demo", "https://plane.example.test:443/demo", "https://plane.example.test:0/demo", "https://plane.example.test:99999/demo", "https://PLANE.example.test/demo", "https://10.0.0.1/demo", "https://2130706433/demo", "https://[::1]/demo", "https://plane.example.test/../demo",
    "https://plane.example.test/%2e", "https://plane.example.test\\@other.test/demo", "https://plane..test/demo", "https://plane.example.test/demo\n", " https://plane.example.test/demo", "https://plane.example.test/" + "x".repeat(65), "https://pláne.example.test/demo"]) assert.equal(outsideAddress(bad, out), false, String(bad));
  const fixed = { rutas: [{ ruta: "/{proyecto}/" }] };
  assert.deepEqual([outsideAddress("https://plane.example.test", fixed), outsideAddress("https://plane.example.test/demo", fixed)], [true, false]);

  const dir = await tempDir(t, "way-out-application-"), found = applications => discover(dir, { ...example, applications }, m => whole.push(m)).map(({ id, outside }) => [id, outside]);
  await put(dir, "plane-tasks", tasks); await put(dir, "cita", manifest);
  assert.deepEqual(found({ "plane-tasks": { roles: ["admin"], outside: "https://plane.example.test/demo" }, cita: policy }), [["plane-tasks", "https://plane.example.test/demo"], ["cita", null]]);
  assert.deepEqual(found({ "plane-tasks": { roles: ["admin"] }, cita: { ...policy, outside: "https://plane.example.test/demo" } }), [], "one without the address, and one with an address and nothing declared");
  assert.deepEqual(whole.map(text => text.split(" field ")[1]), ["roles.json applications.plane-tasks.outside", "roles.json applications.cita.outside"]);
});

test("a change that an agent prepares is declared whole, as the contract prints it, or the application is not admitted", async () => {
  const tasks = JSON.parse(await readFile("deploy/plane-tasks/oiksys-modulo.json"));
  const card = JSON.parse(/```json\n(\{\n {2}"id"[\s\S]*?)\n```/.exec(await readFile("docs/contracts/oiksys-proposals-v1.md", "utf8"))[1]);
  const [mine] = tasks.agent_operations, read = (change, app = tasks) => {
    const op = structuredClone(card);
    return application({ ...app, agent_operations: [...app === tasks ? [mine] : [], change(op) ?? op] });
  };
  assert.equal(read(() => {}).manifest.agent_operations.length, 2);
  const list = op => op.input.copies, out = op => op.salida;
  const refused = {
    "an unknown field": op => { op.confirmed = true; }, "without saying whether it is undone": op => { delete op.undo; }, "undoing, that nobody can do yet": op => { op.undo = "/api/tareas/v1/deshacer"; },
    "a read by the name of a change": op => { op.permisos = ["plane-tasks:leer"]; }, "the permission of another program": op => { op.permisos = ["crm:crear"]; }, "an action that it does not have": op => { op.permisos = ["plane-tasks:borrar"]; },
    "two permissions": op => { op.permisos.push("plane-tasks:pasar"); }, "the address of another": op => { op.do = "/api/citas/v1/hecha"; }, "the same address to prepare and to do": op => { op.do = op.prepare; }, "its health": op => { op.check = "/api/tareas/salud"; },
    "that it stays, with a way out": op => { op.leaves = false; }, "that it leaves, without saying where": op => { delete op.salida; }, "nothing about the title": op => { op.shows = ["who"]; }, "what nobody knows how to show": op => { op.shows.push("price"); },
    "more than one yes can cover": op => { op.maxItems = 41; }, "without any client": op => { op.input = { name: { type: "string", maxLength: 20 } }; }, "a client that may be missing": op => { list(op).fields.client.optional = true; },
    "clients only in a list that may be missing": op => { delete op.input.item; list(op).optional = true; }, "a client without its permission": op => { delete list(op).fields.client.action; }, "a client with the permission of something else": op => { list(op).fields.client.action = "pasar"; },
    "a list without an end": op => { delete list(op).maxItems; }, "a list too deep": op => { list(op).fields.replace.fields.more = structuredClone(list(op)); }, "a text without an end": op => { list(op).fields.title.maxLength = 1e6; }, "an unknown type": op => { op.input.route = { type: "url" }; },
    "somebody with no client beside them": op => { list(op).fields.replace.fields.to = { type: "person" }; }, "somebody who may be missing": op => { list(op).fields.to = { type: "person", optional: true }; }, "somebody with a permission of their own": op => { list(op).fields.to = { type: "person", action: "crear" }; }, "a help that is too long": op => { list(op).fields.title.help = "x".repeat(201); }, "a help with a hidden character": op => { list(op).fields.title.help = "Uno\u0007dos"; },
    "a change while it is prepared": op => { out(op).prepare.push(out(op).do.at(-1)); }, "a route that the program does not declare": op => { out(op).do[0].ruta = "/api/v1/users/me/"; }, "a route with the permission of another": op => { out(op).prepare[0].accion = "terminar"; },
    "a field that the program does not declare": op => { out(op).do.at(-1).campos.push("priority"); }, "a query with something to fill in that nobody knows": op => { out(op).prepare[1].query += "&x={all}"; }, "a query that opens another one": op => { out(op).prepare[2].query += "#x"; },
    "the same route twice": op => { out(op).prepare.push(structuredClone(out(op).prepare[0])); }, "no route at all": op => { out(op).prepare = []; }, "deleting": op => { out(op).do.push({ metodo: "DELETE", ruta: out(op).do[0].ruta, campos: ["name"] }); },
    "the name of a read": op => { op.id = "plane-tasks.mine"; }, "somebody else's name": op => { op.id = "crm.copy"; } };
  for (const [why, change] of Object.entries(refused)) assert.throws(() => read(op => { change(op); }), /agent_operations/, why);
  assert.equal(read(op => { list(op).fields.to = { type: "person", help: "Who receives it" }; }).manifest.agent_operations.length, 2);
  // Outside of a list, without it the change is for whoever asks.
  assert.equal(read(op => { op.input.to = { type: "person", optional: true }; }).manifest.agent_operations.length, 2);
  // One that changes something of its own does not leave.
  const own = { ...card, id: "cita.move", dueno: "cita", permisos: ["cita:confirmar"], prepare: "/api/citas/v1/propuesta", do: "/api/citas/v1/mover", check: "/api/citas/v1/movida", leaves: false, input: { client: { type: "client", action: "confirmar" } } };
  delete own.salida;
  assert.equal(read(() => own, manifest).manifest.agent_operations[0].leaves, false);
  assert.throws(() => read(() => ({ ...own, leaves: true, salida: card.salida }), manifest), /leaves/);
});

test("the company reader refuses a private route even in a hand-written installation policy", async t => {
  const dir = await tempDir(t, "company-policy-"), messages = [];
  await put(dir, "adverts", JSON.parse(await readFile("deploy/adverts/oiksys-modulo.json")));
  const read = extra => discover(dir, { ...example, applications: {
    adverts: { roles: ["admin"], outside: "https://graph.example.test", ...extra },
  } }, message => messages.push(message));
  assert.deepEqual(read({}).map(app => app.id), ["adverts"]);
  assert.deepEqual(read({ private_outside: true }).map(app => app.id), []);
  assert.match(messages.at(-1), /applications\.adverts\.private_outside/);
});

test("the company reader declares the entire query, the network and the one picture origin", async () => {
  const panel = JSON.parse(await readFile("deploy/adverts/oiksys-modulo.json"));
  const declared = application(panel).wayOut;
  const previous = structuredClone(panel);
  previous.version = "2.0.2";
  previous.servidor.salida.rutas.length = 3;
  assert.equal(application(previous).wayOut.rutas.length, 3);
  assert.equal(declared.clave.de, "empresa");
  assert.ok(outsideAddress("https://graph.example.test", declared));
  assert.ok(!outsideAddress("https://graph.example.org", declared));
  for (const change of [
    out => { out.rutas[0].query += ",business{adaccounts}"; },
    out => { out.rutas[1].metodo = "POST"; },
    out => { out.rutas[1].ruta = "/act_101/ads"; },
    out => { out.rutas[2].query += "&after=relative"; },
    out => { out.rutas[2].query += "&fields=business"; },
    out => { out.rutas[3].query += "&after=relative"; },
    out => { out.rutas[4].query += "&fields=business"; },
    out => out.rutas.pop(),
    out => { out.clave.cabecera = "Cookie"; },
    out => { out.clave.imagenes = "https://other.example.test/"; },
    out => { out.clave.red = "Another"; },
    out => out.rutas.push(out.rutas[0]),
  ]) {
    const candidate = structuredClone(panel);
    change(candidate.servidor.salida);
    assert.throws(() => application(candidate), /salida/);
  }
  assert.throws(() => application({ ...panel, nombre: "another" }), /salida/);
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
  const { permitsOf } = await import("../public/_frame/v1/admin-model.js");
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
  const { RETIRED } = await import("../public/_frame/v1/pages.js");
  for (const [id, path] of Object.entries(RETIRED)) {
    assert.equal(availableName(id), false, id);
    assert.equal(availableName(path.split("/").at(-2)), false, path);
  }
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
  assert.deepEqual(permitsOf(await panel()).apps.find(a => a.id === "cita").actions, ["leer", "confirmar"]);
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
  assert.equal((await write([grant, { ...grant, user_id: BEA }, { ...grant, user_id: OWNER, action: "confirmar", clients: "*" }, { ...grant, user_id: OWNER, app: "clientes", clients: "*" },
    { kind: "agente", agent_id: agent, app: "cita", action: "leer", clients: [clients[0]] }])).status, 200);
  assert.equal((await store.checkAgent(agent, "cita", "leer", clients[0])).permitido, true);
  assert.equal((await write([{ kind: "agente", agent_id: agent, app: "cita", action: "leer", clients: "*" }])).status, 200);
  for (const id of clients) {
    assert.equal((await store.checkAgent(agent, "cita", "leer", id)).permitido, true);
    assert.equal((await store.checkAgent(agent, "cita", "confirmar", id)).permitido, false);
  }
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
    // The application is offered only to the person with a grant.
    await page.goto(f.base + "/next/todo/");
    const entry = page.locator('[data-ok-all-group] a[href="/citas/"]');
    assert.equal(await page.locator('.ok-topnav a[href="/next/"]').isVisible(), true);
    await page.locator(".ok-applications").waitFor();
    assert.equal(await entry.count() === 1 && await entry.isVisible(), visible);
    assert.equal((await page.locator(".ok-applications").innerText()).includes("Según su archivo, responde «Persona»"), visible);
    assert.doesNotMatch(await page.content(), /persona@example.invalid/);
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

test("an application says where the search of an agent looks, only at the address where a person already searches in it", async () => {
  const campaigns = JSON.parse(await readFile("deploy/campaigns/oiksys-modulo.json")), change = (work) => { const card = structuredClone(campaigns); work(card.agent_operations.find(({ tipo }) => tipo === "busqueda"), card); return card; };
  assert.equal(application(campaigns).manifest.agent_operations.length, 3);
  for (const wrong of [(op) => { op.id = "campaigns.look"; }, (op) => { op.path = "/api/campanas/v1/lista"; }, (op) => { op.path = "/api/citas/v1/buscar"; }, (op) => { op.method = "POST"; }, (op) => { op.permisos = ["campaigns:editar"]; },
    (op) => { op.por_cliente = false; }, (op) => { op.input = {}; }, (op) => { op.output = {}; }, (op) => { op.tipo = "buscar"; }, (op) => { delete op.datos_personales; }, (op, card) => { card.agent_operations.push({ ...op, version: "2" }); },
    (op, card) => { delete card.interfaz.busqueda; }, (op, card) => { card.interfaz.busqueda = ["aprobar"]; }])
    assert.throws(() => application(change(wrong)), /agent_operations|interfaz/, String(wrong));
});

test("an application says what an agent reads in Inicio, only at the address where its page asks for it, and one with the key of each person, with what leaves", async () => {
  const read = async (name) => JSON.parse(await readFile(`deploy/${name}/oiksys-modulo.json`)), campaigns = await read("campaigns"), tasks = await read("plane-tasks");
  const change = (own, work) => { const card = structuredClone(own); work(card.agent_operations.find(({ tipo }) => tipo === "inicio"), card); return card; };
  for (const own of [campaigns, tasks, await read("appointments")]) assert.equal(application(own).manifest.agent_operations.filter(({ tipo }) => tipo === "inicio").length, 1, own.nombre);
  for (const wrong of [(op) => { op.id = "campaigns.start"; }, (op) => { op.path = "/api/campanas/v1/lista"; }, (op) => { op.path = "/api/citas/v1/inicio"; }, (op) => { op.method = "POST"; }, (op) => { op.permisos = ["campaigns:editar"]; },
    (op) => { op.por_cliente = false; }, (op) => { op.input = {}; }, (op) => { op.output = {}; }, (op) => { op.salida = []; }, (op) => { delete op.datos_personales; }, (op, card) => { card.agent_operations.push({ ...op, version: "2" }); }, (op, card) => { delete card.interfaz.inicio; }])
    assert.throws(() => application(change(campaigns, wrong)), /agent_operations|interfaz/, String(wrong));
  // What leaves with the key of a person is written whole, it is of what the application may ask, and it only reads.
  for (const wrong of [(op) => { delete op.salida; }, (op) => { op.salida = []; }, (op) => { op.salida = { prepare: op.salida, do: op.salida }; }, (op) => { op.salida[0].metodo = "PATCH"; }, (op) => { delete op.salida[0].query; }, (op) => { op.salida[0].query = "a=<b>"; },
    (op) => { op.salida[0].ruta = "/api/v1/users/"; }, (op) => { op.salida.push(op.salida[0]); }])
    assert.throws(() => application(change(tasks, wrong)), /agent_operations/, String(wrong));
});
