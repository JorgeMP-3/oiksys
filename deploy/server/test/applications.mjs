// One isolated --lab host. The owner, member and guest came through the normal invitation flow.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { rehearse } from "./recovery.mjs";

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const server = "oiksys-app-cuts-1";
const health = "/api/cortes/salud", list = "/api/cortes/v1/lista";
const packagePath = "deploy/server/test/cuts";
const request = (page, path, options = {}) => page.evaluate(async ({ path, options }) => {
  const headers = { "X-Oiksys-Identity": "untrusted", "X-Oiksys-Module": "unknown", "X-Oiksys-Peer": "unknown",
    "X-Auth-User": "unknown", "X-Forwarded-Method": "GET", "X-User": "unknown", Authorization: "untrusted" };
  if (options.write) {
    headers["x-csrf-token"] = (await (await fetch("/auth/session")).json()).csrf_token;
    headers["content-type"] = "application/json";
  }
  const response = await fetch(path, { headers, method: options.method, body: JSON.stringify(options.body) });
  if (response.headers.has("x-oiksys-identity")) throw Error("Exposed identity");
  return { status: response.status, data: response.ok ? await response.json().catch(() => null) : null };
}, { path, options });

// Docker can change the network after even a successful navigation. Allow
// Chromium to reconnect for post-maintenance GETs that received no response.
// Check the first HTTP response, including errors. Never retry a write or the
// request immediately following a permissions change.
async function afterMaintenance(read) {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (error) {
      const failure = error.message.match(/net::ERR_[A-Z_]+|Failed to fetch/)?.[0];
      if (!failure || attempt >= 5) throw error;
      console.log("Reconnecting to the public listener after", failure);
      await wait(1000);
    }
  }
}
const readAgain = (page, path) => afterMaintenance(() => request(page, path));

async function isolation() {
  const inspect = template => docker("inspect", "-f", template, server);
  assert.equal(inspect("{{.Config.User}}"), "1000:1000");
  assert.equal(inspect("{{.HostConfig.ReadonlyRootfs}}"), "true");
  assert.equal(inspect("{{range $network, $_ := .NetworkSettings.Networks}}{{$network}}{{end}}"), "oiksys_app-cuts");
  assert.equal(docker("network", "inspect", "-f", "{{.Internal}}", "oiksys_app-cuts"), "true");
  const [subnet] = JSON.parse(docker("network", "inspect", "-f", "{{json .IPAM.Config}}", "oiksys_app-cuts"));
  assert.ok(!subnet.Gateway);
  assert.deepEqual(inspect("{{range .Mounts}}{{println .Destination}}{{end}}").split("\n").sort(),
    ["/data", "/run/identity.jwk", "/run/secrets/service", "/server"]);
  docker("exec", server, "node", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { lookup } from "node:dns/promises";
    import { readdirSync } from "node:fs";
    assert.deepEqual(readdirSync("/run/secrets"), ["service"]);
    for (const host of ["postgres", "portal", "login", "invitations", "router"])
      await assert.rejects(lookup(host));
    for (const path of ["/application/o/token/", "/internal/auth/v1/verify", "/auth/session"])
      assert.equal((await fetch("http://proxy:8081" + path)).status, 404);
    assert.equal((await fetch("http://proxy:8081/internal/permisos/v1/clientes")).status, 401);
    assert.equal((await fetch("http://proxy:8081/internal/proposals/v1/mail-gone", { method: "POST" })).status, 401);
    assert.equal((await fetch("http://proxy:8081/internal/proposals/v1/prepare", { method: "POST" })).status, 404);
  `);

  // A normal internal bridge can still reach listeners on its host gateway.
  const listener = createServer((_, res) => res.end("lab"));
  listener.listen(0, "0.0.0.0");
  await once(listener, "listening");
  try {
    const host = docker("network", "inspect", "-f", "{{(index .IPAM.Config 0).Gateway}}", "bridge");
    const url = "http://" + host + ":" + listener.address().port;
    assert.equal(await (await fetch(url)).text(), "lab");
    docker("exec", server, "node", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      await assert.rejects(fetch(process.argv[1], { signal: AbortSignal.timeout(2000) }));
    `, url);
  } finally { listener.close(); }
  // Bound the write. Never exhaust a lab host's real database filesystem.
  const data = "/var/lib/oiksys/applications/cuts/data";
  assert.equal(statSync(data).dev, statSync("/var/lib/oiksys/postgres").dev);
  docker("exec", server, "node", "-e",
    "require('node:fs').writeFileSync('/data/probe', require('node:crypto').randomBytes(4 * 1024 * 1024), { flag: 'wx', flush: true })");
  assert.equal(statSync(data + "/probe").size, 4 * 1024 * 1024);
  docker("exec", server, "node", "-e", "require('node:fs').unlinkSync('/data/probe')");
  console.log("The host listener was unreachable. A bounded application write used the PostgreSQL filesystem");
}

export async function applications({ admin, employee, guest, origin, newPage, cli, database, session, step }) {
  step("install cuts");
  // Keep the real browser sessions, but leave the live pages before stopping the proxy.
  // Background requests can otherwise replace the document while the operator holds the terminal.
  const people = [admin, employee, guest];
  const reconnect = page => afterMaintenance(async () => {
    const response = await page.goto(origin + "/auth/metodos");
    assert.equal(response.status(), 200);
  });
  const park = () => Promise.all(people.map(reconnect));
  await park();
  const digest = cli("review-app", packagePath).match(/^SHA-256 ([0-9a-f]{64})$/m)[1];
  cli("add-app", packagePath, "--digest", digest, "--roles", "admin", "member");
  await isolation();
  step("check anonymous application routes");
  const anonymous = await newPage();
  await reconnect(anonymous);
  assert.equal((await request(anonymous, list)).status, 401);
  assert.equal((await request(anonymous, health)).status, 200);
  assert.equal((await request(anonymous, health + "?status=1")).status, 401);
  assert.equal((await request(anonymous, health, { method: "HEAD" })).status, 401);
  assert.equal((await request(anonymous, "/internal/identity/v1/me")).status, 404);
  const redirect = anonymous.waitForResponse(r => r.url() === origin + "/cortes/");
  await anonymous.goto(origin + "/cortes/");
  assert.equal((await redirect).status(), 302);
  assert.equal(new URL((await redirect).headers().location, origin).searchParams.get("next"), "/cortes/");
  await reconnect(anonymous);
  await park();
  for (const [index, person] of people.entries()) {
    step("check access before grants for browser " + index);
    assert.equal((await readAgain(person, list)).status, 403);
  }
  console.log("The application is isolated, only the health GET is public, and installation granted no access");

  step("grant access to two clients");
  async function client(name) {
    const created = await request(admin, "/api/admin/client-registry", { method: "POST", write: true, body: { name } });
    assert.equal(created.status, 201);
    assert.ok(created.data.id);
    return created.data.id;
  }
  const first = await client("Pino"), second = await client("Roble");
  const user = await employee.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id);
  const panel = "/api/admin/permisos";
  async function grant(...changes) {
    const { version } = (await request(admin, panel)).data;
    const saved = await request(admin, panel, { method: "PUT", write: true, body: { version, changes } });
    assert.equal(saved.status, 200);
  }
  const role = { kind: "rol", role: "admin", app: "cuts", action: "leer", clients: [first] };
  const person = { kind: "persona", user_id: user, app: "cuts", action: "leer", clients: [second] };
  await grant(role, { ...role, action: "editar" }, person);
  assert.equal((await request(employee, list)).status, 403, "an application reaches no client without the list «Clientes»");
  assert.deepEqual(await request(admin, list), { status: 200, data: [{ id: first, cuts: 0 }] });
  await grant({ ...person, app: "clientes" });
  const write = { method: "POST", write: true, body: {} };
  assert.equal((await request(admin, list, { method: "POST" })).status, 403);
  assert.equal((await request(employee, list, write)).status, 403);
  assert.deepEqual(await request(admin, list, write), { status: 200, data: [{ id: first, cuts: 1 }] });
  async function verify(read = request) {
    assert.deepEqual(await read(admin, list), { status: 200, data: [{ id: first, cuts: 1 }] });
    assert.deepEqual(await read(employee, list), { status: 200, data: [{ id: second, cuts: 0 }] });
    assert.equal((await read(guest, list)).status, 403);
  }
  await verify();
  await grant({ ...person, clients: null });
  assert.equal((await request(employee, list)).status, 403);
  await grant(person);
  await verify();
  step("open the application from the menu");
  await employee.goto(origin + "/next/");
  await employee.locator("nav").getByRole("link", { name: "Aplicaciones", exact: true }).click();
  await employee.locator('.ok-all a[href="/cortes/"]').click();
  await employee.locator("h1").filter({ hasText: "Cortes" }).waitFor();
  console.log("Two sessions saw different clients, and revocation applied to the very next request");

  step("application failure");
  assert.equal((await request(admin, "/api/cortes/broken")).status, 500);
  const delayed = request(admin, "/api/cortes/slow");
  assert.equal((await session(guest)).status, 200);
  assert.ok([502, 504].includes((await delayed).status));
  const unavailable = async () => {
    const response = await afterMaintenance(() => employee.goto(origin + "/cortes/"));
    assert.equal(response.status(), 200);
    await employee.locator("h1").filter({ hasText: "Cortes" }).waitFor();
    await employee.locator('a.ok-btn.is-primary[href="/cortes/"]').waitFor();
    await employee.locator('a.ok-btn[href="/next/"]').waitFor();
    assert.ok([502, 503, 504].includes((await readAgain(admin, list)).status));
    assert.equal((await readAgain(guest, list)).status, 403);
    assert.equal((await readAgain(anonymous, list)).status, 401);
    assert.equal((await session(guest)).status, 200);
  };
  docker("stop", server);
  await unavailable();
  const status = cli("status");
  assert.match(status, /Application cuts uses [1-9]\d* KiB.*\n  exited, exit/);
  const gateway = "oiksys-gateway-cuts-1";
  docker("stop", gateway);
  await unavailable();
  docker("start", gateway);
  docker("start", server);
  console.log("Stopped application and gateway showed the shell with retry and home. API errors stayed separate");
  await park();
  step("update cuts and reject a broken replacement");
  const updated = mkdtempSync("/tmp/cuts-update-");
  cpSync(packagePath, updated, { recursive: true });
  const manifest = updated + "/oiksys-modulo.json";
  const original = JSON.parse(readFileSync(manifest, "utf8"));
  const update = version => {
    writeFileSync(manifest, JSON.stringify({ ...original, version }));
    const reviewed = cli("review-app", updated).match(/^SHA-256 ([0-9a-f]{64})$/m)[1];
    return cli("update-app", "cuts", updated, "--digest", reviewed);
  };
  const pageFile = updated + "/server/index.html";
  writeFileSync(pageFile, readFileSync(pageFile, "utf8").replace("Cortes</h1>", "Cortes 2</h1>"));
  const verifyUpdate = async () => {
    for (let retry = 0; retry < 20 && (await readAgain(admin, health)).status !== 200; retry++) await wait(250);
    await verify(readAgain);
    await afterMaintenance(() => employee.goto(origin + "/cortes/"));
    await employee.locator("h1").filter({ hasText: "Cortes 2" }).waitFor();
    await park();
  };
  update("1.0.1");
  await verifyUpdate();
  writeFileSync(updated + "/server/index.mjs", `
    import { writeFileSync } from "node:fs";
    writeFileSync("/data/cuts.db", "failed migration");
    throw new Error("Cannot finish the migration");
  `);
  assert.throws(() => update("1.0.2"), error =>
    error.status === 1 && error.stderr.includes("Restored previous application and data: cuts"));
  await verifyUpdate();
  assert.match(cli("status"), /Application cuts uses .*Version 1\.0\.1\./);
  console.log("Updated code preserved grants and data. A failed migration restored the previous code and database");
  const named = async label => {
    step(label);
    await park();
    for (let retry = 0; retry < 20 && (await readAgain(admin, health)).status !== 200; retry++) await wait(250);
    await verify(readAgain);
    await afterMaintenance(() => admin.goto(origin + "/next/clientes/"));
    await admin.locator("nav").getByRole("link", { name: "Alumnos", exact: true }).waitFor();
    await admin.getByRole("link", { name: /Taller Añil/ }).waitFor();
    await park();
  };
  cli("company", "--name", "Taller Añil", "--client-noun", "alumno", "alumnos", "m");
  await named("changed the name of the company and its word for the clients");
  console.log("The company has another name and another word for its clients, with the same grants and data");
  await rehearse(named);

  step("retire cuts");
  cli("remove-app", "cuts", "--keep-data");
  await park();
  await reconnect(anonymous);
  for (const path of [list, health, "/cortes/"]) for (const page of [admin, guest, anonymous])
    assert.equal((await readAgain(page, path)).status, 404);
  assert.equal((await session(guest)).status, 200);
  for (const name of [server, "oiksys-gateway-cuts-1"]) assert.equal(docker("ps", "-aq", "--filter", "name=^/" + name + "$"), "");
  assert.equal(docker("network", "ls", "-q", "--filter", "name=^oiksys_app-cuts$"), "");
  for (const table of ["permisos_rol", "permisos_persona", "agent_grants"])
    assert.equal(database("SELECT count(*) FROM " + table + " WHERE app='cuts'"), "0");
  assert.equal(database("SELECT count(*) FROM permisos_audit WHERE app='cuts' AND actor_id='host'"), "3");
  for (const path of ["identity", "site/modules/cuts", "applications/cuts", "applications.json", "routes"])
    assert.ok(!existsSync("/var/lib/oiksys/" + path));
  const retired = "/var/lib/oiksys/retired/";
  assert.ok(readdirSync(retired).some(name => name.startsWith("cuts-") && existsSync(retired + name + "/cuts.db")));
  await admin.goto(origin + "/next/todo/");
  await admin.locator("[data-ok-who]:visible summary").click();
  await admin.locator('[data-ok-who][open] a[href="/equipo/"]').waitFor();
  assert.equal(await admin.locator('a[href="/cortes/"]').count(), 0);
  assert.ok(!(await request(admin, panel)).data.apps.some(app => app.id === "cuts"));
  console.log("Retired cuts, removed grants, services and credentials, retained only its private data and audit");
}

// A fresh disposable lab, accounts.mjs --update-app. Stop immediately before the installer commits.
export async function updateApplication({ admin, employee, origin, cli, database, step }) {
  const name = "appointments", list = "/api/citas/v1/lista", panel = "/api/admin/permisos", state = "/var/lib/oiksys";
  const park = () => Promise.all([admin, employee].map(page => afterMaintenance(() => page.goto(origin + "/auth/metodos"))));
  step("install Citas without rows in Inicio or a block on a client");
  await park();
  const dir = mkdtempSync("/tmp/appointments-"), file = "/oiksys-modulo.json";
  cpSync("deploy/appointments", dir, { recursive: true });
  const before = readFileSync(dir + file, "utf8"), old = JSON.parse(before);
  old.version = "1.0.0";
  old.descripcion = "Las citas del taller.";
  delete old.interfaz.inicio;
  delete old.interfaz.cliente;
  old.agent_operations = old.agent_operations.filter(op => op.tipo !== "inicio");
  writeFileSync(dir + file, JSON.stringify(old));
  const reviewed = () => cli("review-app", dir).match(/^SHA-256 ([0-9a-f]{64})$/m)[1];
  cli("add-app", dir, "--roles", "admin", "member", "--digest", reviewed());
  await park();
  const client = async name => {
    const made = await request(admin, "/api/admin/client-registry", { method: "POST", write: true, body: { name } });
    assert.equal(made.status, 201);
    return made.data.id;
  };
  const first = await client("Pino"), second = await client("Roble");
  const user_id = (await request(employee, "/auth/session")).data.user.id;
  const person = { kind: "persona", user_id, app: name, clients: "*" }, role = { kind: "rol", role: "admin", app: name, clients: "*" };
  const give = async changes => {
    const { version } = (await request(admin, panel)).data;
    assert.equal((await request(admin, panel, { method: "PUT", write: true, body: { version, changes } })).status, 200);
  };
  const all = target => ["leer", "editar", "llegada"].map(action => ({ ...target, action }));
  await give([...all(role), { ...person, app: "clientes", action: "leer", clients: [first] }]);
  assert.equal((await request(employee, list)).status, 403, "seeing the client alone gives no access to Citas");
  const date = (await readAgain(admin, list)).data.today;
  // Home shows today's visit. Pino's card shows the next visit and the last unmarked one, even after 15:00.
  const offset = days => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const yesterday = offset(-1);
  for (const [client, reason, day] of [[first, "Primera visita", offset(1)], [second, "Revisión de Roble", date], [first, "Clase anterior", yesterday]]) {
    const body = { id: crypto.randomUUID(), client, date: day, time: "15:00", reason };
    assert.equal((await request(admin, list, { method: "POST", write: true, body })).status, 201);
  }
  const records = async () => ({
    visits: (await readAgain(admin, list + "?desde=" + yesterday)).data.items,
    grants: (await readAgain(admin, panel)).data,
    audit: database("SELECT row_to_json(p) FROM permisos_audit p WHERE app='appointments' ORDER BY id")
  });
  const original = await records();
  assert.equal(original.visits.length, 3);
  assert.ok(original.audit);
  const places = async (page, visible) => {
    await afterMaintenance(() => page.goto(origin + "/next/"));
    const data = JSON.parse(await page.locator("#ok-data").textContent());
    assert.equal(data.sources.includes("app:appointments"), visible);
    assert.equal(data.blocks.some(block => block.id === "app:appointments"), visible);
    const visit = page.locator("[data-ok-home]").getByText(/Revisión de Roble/);
    if (visible) await visit.filter({ visible: true }).first().waitFor();
    else assert.equal(await visit.count(), 0);
    await page.goto(origin + "/next/clientes/?cliente=" + first);
    await page.locator("#ok-client-title").waitFor();
    const visits = page.locator('.ok-cl-next a[href^="/citas/"]');
    if (visible) {
      await visits.getByText(/Primera visita/).waitFor();
      await visits.getByText(/Clase anterior/).waitFor();
    } else assert.equal(await visits.count(), 0);
  };
  await places(admin, false);
  await places(employee, false);
  await park();
  step("add both places to Citas");
  const update = "deploy/server/oiksys update-app appointments deploy/appointments";
  const accept = command => execFileSync("script", ["-qec", command, "/dev/null"], { input: "sí\n", encoding: "utf8" });
  const placesShown = accept(update).replace(/\r?\n\| /g, "");
  for (const word of ["Inicio", "ficha de cada cliente", old.descripcion, JSON.parse(before).descripcion])
    assert.ok(placesShown.indexOf(word) >= 0 && placesShown.indexOf(word) < placesShown.indexOf("¿Aceptas"));
  await park();
  assert.deepEqual(await records(), original);
  await places(admin, true);
  await places(employee, false);
  for (const path of ["inicio", "cliente?client=" + first])
    assert.equal((await request(employee, "/api/citas/v1/" + path)).status, 403);
  console.log("Only the existing reader saw Citas in Inicio and on the client. History, grants and audit stayed intact");
  await give(all(person));
  const verify = async () => {
    await park();
    for (const [page, allowed] of [[admin, [first, second]], [employee, [first]]]) {
      const { data } = await readAgain(page, list + "?desde=" + date);
      assert.deepEqual(data.items.map(item => item.client).sort(), allowed.toSorted());
      assert.ok(data.items.every(item => item.can.includes("editar")));
    }
  };
  await verify();

  const next = JSON.parse(before);
  next.version = "2.0.0";
  next.acceso.acciones.remind = "Enviar recordatorios";
  next.servidor.salida = { programa: "Agenda", rutas: [{ metodo: "GET", ruta: "/{proyecto}/dates", accion: "remind" }],
    clave: { de: "persona", cabecera: "X-Api-Key", quien: { ruta: "/me", id: "id", nombre: "name", correo: "email" },
      crear: "/settings", pasos: ["Abre Agenda y crea una clave."] } };
  next.agent_operations.find(op => op.tipo === "inicio").salida = [{ ...next.servidor.salida.rutas[0], query: "" }];
  writeFileSync(dir + file, JSON.stringify(next));
  const args = ["update-app", name, dir, "--outside", "https://agenda.example.test", "--digest", reviewed()];
  assert.throws(() => cli(...args), error => error.stderr.includes("Sin confirmación"));
  const cut = dir + "/cut.py";
  writeFileSync(cut, `import os, runpy
ops = runpy.run_path("deploy/server/oiksys")
module = ops["applications"]
store = module.store
def interrupted(path, content, **options):
    if content == b"application-ready":
        os._exit(77)
    store(path, content, **options)
module.store = interrupted
ops["main"]()
`);
  const terminal = command => accept([command, ...args].join(" "));
  step("interrupt after the private probe and restore the old Citas");
  assert.throws(() => terminal("python3 " + cut), error => error.status === 77);
  const installed = state + "/site/modules/appointments" + file;
  assert.equal(JSON.parse(readFileSync(installed)).version, next.version);
  cli("start");
  assert.equal(readFileSync(installed, "utf8"), before);
  assert.ok(!JSON.parse(readFileSync(state + "/applications.json")).services["way-out-appointments"]);
  assert.ok(!existsSync(state + "/way-out/appointments"));
  await verify();
  assert.deepEqual((await records()).visits, original.visits);
  console.log("The cut restored the appointments, their readers and the original manifest without a way out");

  step("accept the new action and address");
  const shown = terminal("deploy/server/oiksys");
  for (const words of ["Enviar recordatorios", "https://agenda.example.test", "GET /{proyecto}/dates", "Administración"]) assert.ok(shown.includes(words));
  await verify();
  const actions = async page => (await readAgain(page, "/api/bff/v1/my-permissions")).data.apps.find(app => app.id === name).actions;
  const none = { all: false, clients: [] };
  for (const page of [admin, employee]) assert.deepEqual((await actions(page)).remind, none);
  assert.equal((await readAgain(admin, "/api/citas/_key/me")).data.program, "Agenda");
  step("grant only Pino to the member role in Administración");
  await admin.goto(origin + "/equipo/?ver=puestos&abre=member");
  await admin.getByRole("button", { name: "Dar otra aplicación", exact: true }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("combobox").selectOption(name);
  await dialog.getByLabel("Enviar recordatorios", { exact: true }).check();
  await dialog.getByLabel("Ver citas", { exact: true }).uncheck();
  await dialog.getByLabel("Pino", { exact: true }).check();
  await dialog.getByRole("button", { name: "Dar un permiso", exact: true }).click();
  await admin.getByText("Permiso dado", { exact: true }).waitFor();
  assert.deepEqual((await request(admin, panel)).data.templates.member[name], { remind: [first] });
  assert.deepEqual((await actions(employee)).remind, { all: false, clients: [first] });
  assert.deepEqual((await actions(admin)).remind, none);
  console.log("Only the explicit grant in Administración enabled reminders, for one client and one role");
}
