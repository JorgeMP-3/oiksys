// One isolated --lab host. The owner, member and guest came through the normal invitation flow.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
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
}, { path, options }).catch(error => {
  // Classify failures without logging request or response content.
  const reason = ["Exposed identity", "Failed to fetch", "Execution context was destroyed", "Target page",
    "Failed to parse URL"].find(message => error.message.includes(message));
  console.error("Application request failed", path, reason ?? error.name);
  throw error;
});

function isolation() {
  const inspect = template => docker("inspect", "-f", template, server);
  assert.equal(inspect("{{.Config.User}}"), "1000:1000");
  assert.equal(inspect("{{.HostConfig.ReadonlyRootfs}}"), "true");
  assert.equal(inspect("{{range $network, $_ := .NetworkSettings.Networks}}{{$network}}{{end}}"), "oiksys_app-cuts");
  assert.equal(docker("network", "inspect", "-f", "{{.Internal}}", "oiksys_app-cuts"), "true");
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
  `);
}

export async function applications({ admin, employee, guest, origin, newPage, cli, database, session, step }) {
  step("install cuts");
  // Keep the real browser sessions, but leave the live pages before stopping the proxy.
  // Background requests can otherwise replace the document while the operator holds the terminal.
  const people = [admin, employee, guest];
  async function reconnect(page) {
    // Docker replaces the network during restore and release changes. Chromium may
    // abort the first navigation even after the host has verified the new listener.
    // Retry only this public GET. Never retry a grant, write or access assertion.
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await page.goto(origin + "/auth/metodos");
        assert.equal(response.status(), 200);
        return;
      } catch (error) {
        const failure = error.message.match(/net::ERR_[A-Z_]+/)?.[0];
        if (!failure || attempt >= 5) throw error;
        console.log("Reconnecting to the public listener after", failure);
        await wait(1000);
      }
    }
  }
  const park = () => Promise.all(people.map(reconnect));
  await park();
  cli("add-app", packagePath, "--roles", "admin", "member");
  isolation();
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
    assert.equal((await request(person, list)).status, 403);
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
  const write = { method: "POST", write: true, body: {} };
  assert.equal((await request(admin, list, { method: "POST" })).status, 403);
  assert.equal((await request(employee, list, write)).status, 403);
  assert.deepEqual(await request(admin, list, write), { status: 200, data: [{ id: first, cuts: 1 }] });
  async function verify() {
    assert.deepEqual(await request(admin, list), { status: 200, data: [{ id: first, cuts: 1 }] });
    assert.deepEqual(await request(employee, list), { status: 200, data: [{ id: second, cuts: 0 }] });
    assert.equal((await request(guest, list)).status, 403);
  }
  await verify();
  await grant({ ...person, clients: null });
  assert.equal((await request(employee, list)).status, 403);
  await grant(person);
  await verify();
  step("open the application from the menu");
  await employee.goto(origin + "/next/");
  await employee.locator('a[href="/cortes/"]:visible').first().click();
  await employee.locator("h1").filter({ hasText: "Cortes" }).waitFor();
  console.log("Two sessions saw different clients, and revocation applied to the very next request");

  step("application failure");
  assert.equal((await request(admin, "/api/cortes/broken")).status, 500);
  const delayed = request(admin, "/api/cortes/slow");
  assert.equal((await session(guest)).status, 200);
  assert.ok([502, 504].includes((await delayed).status));
  docker("stop", server);
  assert.ok([502, 503, 504].includes((await request(admin, list)).status));
  assert.equal((await session(guest)).status, 200);
  docker("start", server);
  await park();
  await rehearse(async label => {
    step(label);
    await park();
    for (let retry = 0; retry < 20 && (await request(admin, health)).status !== 200; retry++) await wait(250);
    await verify();
  });

  step("retire cuts");
  cli("remove-app", "cuts", "--keep-data");
  await park();
  await reconnect(anonymous);
  for (const path of [list, health, "/cortes/"]) for (const page of [admin, guest, anonymous])
    assert.equal((await request(page, path)).status, 404);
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
  await admin.goto(origin + "/next/");
  await admin.locator('a[href="/equipo/"]:visible').first().waitFor();
  assert.equal(await admin.locator('a[href="/cortes/"]').count(), 0);
  assert.ok(!(await request(admin, panel)).data.apps.some(app => app.id === "cuts"));
  console.log("Retired cuts, removed grants, services and credentials, retained only its private data and audit");
}
