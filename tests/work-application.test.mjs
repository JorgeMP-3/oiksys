// What an application of the installation puts in Inicio and on the page of a client (oiksys-work.v1, «Installed
// applications»), with the real portal behind: the example workshop with one more folder in its installation. The
// application itself is invented, and answers in the browser.
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const closers = [], dir = await tempDir({ after: (fn) => closers.push(fn) }, "application-");
await cp(fileURLToPath(new URL("../deploy/workshop/", import.meta.url)), dir, { recursive: true });
const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { cita: { roles: ["admin", "carpentry"] } } }));
await put(dir, "cita", manifest);
process.env.OIKSYS_INSTALLATION_DIR = dir;
const { startWorkshop } = await import("../deploy/workshop/server.mjs");
const CLIENT = manifest.interfaz.cliente, schema_version = "oiksys-work.v1";
let demo, granted = false;
before(async () => { demo = await startWorkshop({ port: 0 }); });
after(async () => { await demo?.close(); for (const close of closers) await close(); });

const day = (days) => new Date(Date.now() + days * 86400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const luna = { id: "luna", title: "Luna llega a las 10:30", due: day(0) }, sol = { id: "sol", title: "Sol llega a las 12:00", due: day(0), text: "Trae los planos." };

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => {
    browser = await launch();
    if (granted) return;
    // Who administers gives themselves the permission to read it, as in Administración. The rest of the team has none.
    await openOn({ after: () => {} }, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: ".ok-bar, .ok-topnav" }, async ({ api }) => {
      const { version } = (await api("/api/admin/permisos")).body, answer = await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "rol", role: "admin", app: "cita", action: "leer", clients: "*" }] });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
    });
    granted = true;
  });
  after(() => browser?.close());
  /** Opens the portal with the application behind: `app.items` are its rows, and `app.asked` what has reached it. */
  const open = (t, use, { role = "admin" } = {}) => openOn(t, { browser, context, origin: demo.address, path: "/next/perfil/?rol=" + role, ready: ".ok-bar, .ok-topnav" }, async (tools) => {
    const { page, origin } = tools, app = { items: [], blocks: [], asked: [] }, reply = (route, json) => route.fulfill({ json: { schema_version, ...json } });
    await page.route("**/api/citas/**", (route) => {
      const url = new URL(route.request().url());
      app.asked.push(url.pathname + url.search);
      return url.pathname === CLIENT ? reply(route, { client_id: url.searchParams.get("client"), items: app.blocks, work: app.work }) : reply(route, { items: app.items, incomplete: app.incomplete });
    });
    const go = async (items, where, first = ".ok-row") => { app.items = items; await page.goto(origin + where); await page.waitForSelector(first); await page.waitForLoadState("networkidle"); };
    const clients = (await tools.api("/api/bff/v1/my-clients")).body.clients;
    await use({ ...tools, app, go, clients, visit: (id) => page.locator(`.ok-row[data-key="app:cita:${id}"]`) });
  });

  test("a row of an application opens it, and one answer that cannot be read is said by its name", (t) => open(t, async ({ page, go, visit }) => {
    await go([luna, sol], "/next/");
    await visit("sol").getByText("Sol llega a las 12:00").waitFor();
    await visit("sol").locator(".ok-row-main").press("Enter");
    const panel = page.locator(".ok-lead");
    await panel.getByText("Trae los planos.").waitFor();
    assert.equal(await panel.getByRole("link", { name: "Abrir" }).getAttribute("href"), "/citas/?item=sol");
    assert.equal(await panel.getByRole("button", { name: /Visto|Hecho/ }).count(), 0);
    await go([luna, { id: "sol" }], "/next/", ".ok-problem.is-list");
    assert.deepEqual([await visit("luna").count(), /Citas/.test(await page.locator(".ok-problem.is-list").innerText())], [0, true]);
  }));

  test("an application says what it knows of a client on its page, and a row has the name of the portal", (t) => open(t, async ({ page, app, go, visit, clients }) => {
    const [client] = clients;
    app.blocks = [{ label: "Próxima cita", text: "Lunes a las 10:30" }];
    await go([{ ...luna, due: day(-1), client: { id: client.id } }], "/next/clientes/?cliente=" + client.id, '[data-block="app:cita"] dd');
    const block = page.locator('[data-block="app:cita"]');
    assert.match(await block.innerText(), /Citas[^]*Próxima cita[^]*Lunes a las 10:30/);
    assert.equal(await block.getByRole("link").first().getAttribute("href"), "/citas/?client=" + client.id);
    assert.ok(app.asked.includes(`${CLIENT}?client=${client.id}`));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    app.blocks = [];
    await go(app.items, "/next/clientes/?cliente=" + client.id, "#ok-client-title");
    assert.equal(await block.count(), 0, "what it says nothing of is not there");
    await go(app.items, "/next/?abre=app:cita:luna", ".ok-lead");
    await page.locator(".ok-lead", { hasText: client.name }).waitFor();
    assert.equal(await visit("luna").count(), 1);
  }));

  test("Inicio and Clientes each ask once for the list and the same person in an application and its block", (t) => open(t, async ({ page, app, go, clients }) => {
    const [client] = clients, person = { id: "11111111-1111-4111-8111-111111111111" };
    const rows = [{ ...luna, client: { id: client.id }, person }], asked = [];
    app.blocks = [{ label: "Próxima cita", text: luna.title }];
    app.work = [{ ...luna, person, state: "Pendiente" }];
    page.on("request", (request) => asked.push(new URL(request.url())));
    for (const [where, ready] of [["/next/", '.ok-row[data-key="app:cita:luna"]'], ["/next/clientes/?cliente=" + client.id, "#ok-client-title"]]) {
      asked.length = 0;
      await go(rows, where, ready);
      if (where.includes("clientes")) assert.ok(app.asked.includes(`${CLIENT}?client=${client.id}`));
      assert.equal(asked.filter((url) => url.pathname === "/api/bff/v1/my-clients").length, 1, where);
      assert.equal(asked.filter((url) => url.pathname === "/api/bff/v1/people" && url.searchParams.get("ids").split(",").includes(person.id)).length, 1, where);
      if (process.env.OIKSYS_SHOTS) for (const mode of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: join(process.env.OIKSYS_SHOTS, `${where.includes("clientes") ? "clients" : "home"}-${context.viewport.width}-${mode}.png`) });
      }
    }
  }));

  test("an application whose answer is not whole says it in Inicio, on the page of a client and in the list", (t) => open(t, async ({ page, app, go, visit, clients }) => {
    const [client, other, third] = clients, of = ({ id }, items) => items.map((one) => ({ ...one, client: { id } })), said = page.locator(".ok-problem.is-list", { hasText: "Puede faltar algo de Citas." });
    // More than one screen, of two clients. What the application says for itself is of nobody.
    const rows = [{ id: "why", title: "Faltan citas", due: day(0) }, ...of(client, Array.from({ length: 5 }, (_, i) => ({ ...luna, id: "l" + i }))), ...of(other, Array.from({ length: 5 }, (_, i) => ({ ...sol, id: "s" + i })))];
    await go(rows, "/next/", '.ok-row[data-key="app:cita:s4"]');
    assert.equal(await said.count(), 0, "without the field it is as always");
    app.incomplete = true;
    await go(rows, "/next/", '.ok-row[data-key="app:cita:s4"]');
    await said.waitFor();
    assert.deepEqual([await visit("why").count(), await visit("s0").count()], [1, 1]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await go(rows, "/next/clientes/?cliente=" + third.id, ".ok-now.is-lacking");
    assert.match(await page.locator(".ok-now.is-lacking").innerText(), /Falta por leer: [^.]*Citas/);
    assert.equal(await page.getByText("No tienes nada pendiente de este cliente.").count(), 0);
    await go(rows, "/next/clientes/", ".ok-problem.is-list");
    assert.match(await page.locator(".ok-problem.is-list").innerText(), /Falta por leer: [^.]*Citas\. Puede faltar algo junto a cada nombre\./);
    // Asked again, it has everything.
    await go(rows, "/next/", '.ok-row[data-key="app:cita:s4"]');
    app.incomplete = false;
    await said.getByRole("button", { name: "Reintentar" }).click();
    await said.waitFor({ state: "detached" });
    assert.equal(await visit("why").count(), 1);
  }));

  test("whoever may not read it is not told of it, and nothing is asked for", (t) => open(t, async ({ page, app, go }) => {
    await go([luna], "/next/", "main");
    assert.equal(await page.locator('[data-key^="app:"]').count(), 0);
    await go([luna], "/next/clientes/", ".ok-client");
    await page.locator(".ok-client a").first().press("Enter");
    await page.waitForLoadState("networkidle");
    assert.deepEqual([app.asked, await page.locator('[data-block^="app:"]').count(), await page.locator('a[href^="/citas/"]').count()], [[], 0, 0]);
  }, { role: "carpentry" }));
});
