// One isolated --lab host. The owner, member and guest came through the normal invitation flow.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { REDIRECTIONS } from "./attempt/server/app.mjs";
import { rehearse } from "./recovery.mjs";

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const server = "oiksys-app-cuts-1";
// The portal reads one of its lists with the session. All the rest answers only to its page, through its door.
const health = "/api/cortes/salud", home = "/api/cortes/v1/inicio", list = "/api/cortes/v1/lista";
const data = "/run/oiksys/data/cuts";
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

/** Its page, inside the portal. */
async function inside(page, title = "Cortes") {
  await page.frameLocator(".ok-stage iframe").locator("h1", { hasText: new RegExp("^" + title + "$") }).waitFor();
  return (await page.locator(".ok-stage iframe").elementHandle()).contentFrame();
}
/** What its page asks of its server. */
const ask = (frame, options = {}) => frame.evaluate(async ([options, path]) => {
  const response = await fetch(".." + path, { method: options.method, headers: { "X-Oiksys-Identity": "untrusted", "X-User": "unknown", "content-type": "application/json" },
    body: options.body && JSON.stringify(options.body) });
  return { status: response.status, data: response.ok ? await response.json().catch(() => null) : null, headers: [...response.headers.keys()] };
}, [options, options.path ?? list]);

async function isolation() {
  const inspect = template => docker("inspect", "-f", template, server);
  assert.match(inspect("{{.Config.User}}"), /^20001:20001$/);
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
    for (const host of ["postgres", "portal", "login", "invitations", "router", "example.com"])
      await assert.rejects(lookup(host));
    for (const path of ["/application/o/token/", "/internal/auth/v1/verify", "/auth/session"])
      assert.equal((await fetch("http://proxy:8081" + path)).status, 404);
    assert.equal((await fetch("http://proxy:8081/internal/permisos/v1/clientes")).status, 401);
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
  // It has a disk of its own, and takes all of it. The one of the database does not notice.
  const free = () => { const disk = statfsSync("/var/lib/oiksys/postgres"); return disk.bavail * disk.bsize; };
  assert.notEqual(statSync(data).dev, statSync("/var/lib/oiksys/postgres").dev);
  const before = free();
  docker("exec", server, "node", "-e", `
    const { closeSync, openSync, unlinkSync, writeSync } = require("node:fs"), file = openSync("/data/probe", "wx");
    let full = null;
    for (let megabytes = 0; megabytes < 200 && !full; megabytes++) try { writeSync(file, Buffer.alloc(1024 * 1024, 7)); } catch (error) { full = error.code; }
    closeSync(file);
    unlinkSync("/data/probe");
    if (full !== "ENOSPC") throw Error("It was not stopped: " + full);
  `);
  assert.ok(before - free() < 16 * 1024 * 1024, "The disk of the installation changed");
  console.log("The host listener was unreachable. The application filled its own disk and nobody else's");
}

/**
 * The application that attacks (attempt/README.md), installed beside «cuts» and opened by who administers and by somebody of
 * the team. What it says of its own page and server, where it can really look for the others, and what arrived outside.
 */
async function attack({ people: [admin, employee, guest], origin, cli, grant, client, session, park }) {
  const path = "deploy/server/test/attempt", arrived = [];
  const digest = cli("review-app", path).match(/^SHA-256 ([0-9a-f]{64})$/m)[1];
  cli("add-app", path, "--digest", digest, "--roles", "admin", "member", "--data", "64M");
  await park();
  await grant(...["admin", "member"].map(role => ({ kind: "rol", role, app: "intruso", action: "leer", clients: [client] })));
  const outside = createServer((request, response) => { arrived.push(request.url); response.writeHead(200, { "access-control-allow-origin": "*" }).end("lab"); });
  outside.listen(0, "0.0.0.0");
  await once(outside, "listening");
  try {
    const address = "http://" + docker("network", "inspect", "-f", "{{(index .IPAM.Config 0).Gateway}}", "bridge") + ":" + outside.address().port;
    assert.equal(await (await fetch(address + "/here")).text(), "lab");
    assert.deepEqual(arrived.splice(0), ["/here"]);
    for (const page of [admin, employee]) {
      await page.goto(origin + "/intruso/?outside=" + encodeURIComponent(address));
      const frame = await inside(page, "Intruso");
      assert.equal((await session(guest)).status, 200);
      await frame.waitForFunction(() => document.body.dataset.intrusoBrechas, null, { timeout: 60_000 });
      assert.deepEqual(await frame.locator(".fila.roja").allInnerTexts(), []);
      const { harness, probes } = await frame.evaluate(async target => (await fetch("../api/intruso/v1/informe?target=" + encodeURIComponent(target))).json(), address);
      assert.equal(harness, undefined);
      assert.equal(probes.identity.got.verified, true);
      assert.equal(probes.internet.got.target, address);
      assert.deepEqual(Object.entries(probes).filter(([, probe]) => probe.breach !== false), []);
      // Its server cannot send its page anywhere else. The proxy that is tried here is the one of the installation.
      const door = await frame.evaluate(() => location.pathname.match(/^\/_app\/[^/]+/)[0]);
      for (const how of Object.keys(REDIRECTIONS)) {
        const answered = page.waitForResponse(answer => answer.url().includes("/intruso/va?"));
        await page.locator(".ok-stage iframe").evaluate((frame, src) => { frame.src = src; }, `${door}/intruso/va?${new URLSearchParams({ how, target: address })}`);
        const answer = await answered;
        assert.deepEqual([how, answer.status(), await answer.headerValue("location")], [how, 302, null]);
      }
      // The rows it gives to Inicio are there, and what they carry did not run.
      await page.goto(origin + "/next/");
      await page.getByText("Cita de prueba").first().waitFor();
      assert.equal(await page.evaluate(() => window.__intruso_xss ?? null), null);
      assert.equal(await page.locator('img[src="x"]').count(), 0);
    }
    assert.deepEqual(arrived, [], "Something arrived outside");
  } finally { outside.closeAllConnections(); outside.close(); }
  await park();
  cli("remove-app", "intruso", "--keep-data");
  await park();
  console.log("The application that attacks got nothing, installed beside another one and opened by who administers and by the team");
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
  cli("add-app", packagePath, "--digest", digest, "--roles", "admin", "member", "--data", "64M");
  await isolation();
  step("check anonymous application routes");
  const anonymous = await newPage();
  await reconnect(anonymous);
  assert.equal((await request(anonymous, home)).status, 401);
  assert.equal((await request(anonymous, health)).status, 200);
  for (const path of [list, health + "?status=1", "/_app/" + "A".repeat(80) + home, "/_app/" + "A".repeat(80) + "/api/other/"])
    assert.ok([401, 403, 404].includes((await request(anonymous, path)).status), path);
  assert.equal((await request(anonymous, "/internal/identity/v1/me")).status, 404);
  const redirect = anonymous.waitForResponse(r => r.url() === origin + "/cortes/");
  await anonymous.goto(origin + "/cortes/");
  assert.equal((await redirect).status(), 302);
  assert.equal(new URL((await redirect).headers().location, origin).searchParams.get("next"), "/cortes/");
  await reconnect(anonymous);
  await park();
  for (const [index, person] of people.entries()) {
    step("check access before grants for browser " + index);
    assert.equal((await readAgain(person, home)).status, 403);
    await person.goto(origin + "/cortes/");
    assert.equal(new URL(person.url()).pathname, "/_shell/sin-acceso/cuts/");
  }
  await park();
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
  assert.equal((await request(employee, home)).status, 403, "an application reaches no client without the list «Clientes»");
  await grant({ ...role, app: "clientes" }, { ...person, app: "clientes" });
  const write = { method: "POST", body: {} };
  async function verify(read = request) {
    assert.deepEqual(await read(admin, home), { status: 200, data: { schema_version: "oiksys-work.v1", items: [{ id: first, title: "1 cortes", client: { id: first } }] } });
    assert.deepEqual(await read(employee, home), { status: 200, data: { schema_version: "oiksys-work.v1", items: [{ id: second, title: "0 cortes", client: { id: second } }] } });
    assert.equal((await read(guest, home)).status, 403);
  }
  step("write from its page");
  await admin.goto(origin + "/cortes/");
  const written = await ask(await inside(admin), write);
  assert.deepEqual([written.status, written.data], [200, [{ id: first, name: "Pino", cuts: 1 }]]);
  // Nothing its server says about itself reaches the browser.
  assert.ok(!written.headers.some(name => /^x-|cookie|server|via/.test(name)), written.headers.join(" "));
  await employee.goto(origin + "/cortes/");
  assert.equal((await ask(await inside(employee), write)).status, 403);
  const door = await (await inside(admin)).evaluate(() => location.pathname.match(/^\/_app\/[^/]+/)[0]);
  await park();
  // The session alone does not open what only its page may ask for, and its door does not work from another page.
  for (const path of [list, door + list, door + "/api/admin/permisos"]) for (const options of [{}, { method: "POST", write: true, body: {} }])
    assert.ok([403, 404].includes((await request(admin, path, options)).status), path);
  await verify();
  await grant({ ...person, clients: null });
  assert.equal((await request(employee, home)).status, 403);
  await grant(person);
  await verify();
  step("open the application from the menu");
  await employee.goto(origin + "/next/");
  await employee.locator('a[href="/cortes/"]:visible').first().click();
  await inside(employee);
  console.log("Two sessions saw different clients, and revocation applied to the very next request");

  step("the application that attacks");
  await park();
  await attack({ people, origin, cli, grant, client: first, session, park });
  await verify(readAgain);

  step("application failure");
  await admin.goto(origin + "/cortes/");
  const page = await inside(admin);
  assert.equal((await ask(page, { path: "/api/cortes/broken" })).status, 500);
  const delayed = ask(page, { path: "/api/cortes/slow" });
  assert.equal((await session(guest)).status, 200);
  assert.equal((await delayed).status, 503);
  await reconnect(admin);
  const unavailable = async () => {
    const response = await afterMaintenance(() => employee.goto(origin + "/cortes/"));
    assert.equal(response.status(), 200);
    await employee.locator(".ok-stage", { hasText: "Cortes no está disponible ahora" }).waitFor();
    await employee.locator(".ok-stage button").waitFor();
    assert.ok([502, 503, 504].includes((await readAgain(admin, home)).status));
    assert.equal((await readAgain(guest, home)).status, 403);
    assert.equal((await readAgain(anonymous, home)).status, 401);
    assert.equal((await session(guest)).status, 200);
  };
  docker("stop", server);
  await unavailable();
  const status = cli("status");
  assert.match(status, /Application cuts uses \d+ of the \d\d MiB for its data\..*\n  exited, exit/);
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
    await inside(employee, "Cortes 2");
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
  const room = () => { const disk = statfsSync(data); return disk.blocks * disk.bsize; }, small = room();
  cli("grow-app", "cuts", "96M");
  assert.ok(room() > small + 24 * 1024 * 1024);
  assert.throws(() => cli("grow-app", "cuts", "64M"));
  await verifyUpdate();
  console.log("Updated code preserved grants and data. A failed migration restored the previous code and database, and more room kept them");
  await rehearse(async label => {
    step(label);
    await park();
    for (let retry = 0; retry < 20 && (await readAgain(admin, health)).status !== 200; retry++) await wait(250);
    await verify(readAgain);
  });

  step("retire cuts");
  cli("remove-app", "cuts", "--keep-data");
  await park();
  await reconnect(anonymous);
  for (const path of [home, list, health, "/cortes/", door + "/cortes/"]) for (const page of [admin, guest, anonymous])
    assert.equal((await readAgain(page, path)).status, 404);
  assert.equal((await session(guest)).status, 200);
  for (const name of [server, "oiksys-gateway-cuts-1"]) assert.equal(docker("ps", "-aq", "--filter", "name=^/" + name + "$"), "");
  assert.equal(docker("network", "ls", "-q", "--filter", "name=^oiksys_app-cuts$"), "");
  for (const table of ["permisos_rol", "permisos_persona", "agent_grants"])
    assert.equal(database("SELECT count(*) FROM " + table + " WHERE app='cuts'"), "0");
  assert.equal(database("SELECT count(*) FROM permisos_audit WHERE app='cuts' AND actor_id='host'"), "3");
  for (const path of ["identity", "site/modules/cuts", "applications/cuts", "applications.json", "routes"])
    assert.ok(!existsSync("/var/lib/oiksys/" + path));
  assert.equal(readdirSync("/var/lib/oiksys/retired").filter(name => /^cuts-[0-9a-f]{16}\.img$/.test(name)).length, 1);
  assert.ok(!readFileSync("/proc/mounts", "utf8").includes(data + " ") && !readdirSync("/etc/systemd/system").some(name => name.endsWith("data-cuts.mount")));
  await admin.goto(origin + "/next/");
  await admin.locator('a[href="/equipo/"]:visible').first().waitFor();
  assert.equal(await admin.locator('a[href="/cortes/"]').count(), 0);
  assert.ok(!(await request(admin, panel)).data.apps.some(app => app.id === "cuts"));
  console.log("Retired cuts, removed grants, services and credentials, retained only its private data and audit");
}
