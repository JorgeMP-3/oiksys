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
const { startWorkshop } = await import("../deploy/workshop/server.mjs"), { MOST } = await import("../public/_frame/v1/home-model.js");
const HOME = manifest.interfaz.inicio, CLIENT = manifest.interfaz.cliente, schema_version = "oiksys-work.v1";
let demo, granted = false;
before(async () => { demo = await startWorkshop({ port: 0 }); });
after(async () => { await demo?.close(); for (const close of closers) await close(); });

const day = (days) => new Date(Date.now() + days * 86400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const completion = { label: "Ha llegado", past: "Luna ha llegado" }, luna = { id: "luna", title: "Luna llega a las 10:30", due: day(0), revision: 0, completion }, sol = { id: "sol", title: "Sol llega a las 12:00", due: day(0), text: "Trae los planos." };

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => {
    browser = await launch();
    if (granted) return;
    // Who administers gives themselves the permission to read it, as in Administración. The rest of the team has none.
    await openOn({ after: () => {} }, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: ".ok-bar, .ok-side" }, async ({ api }) => {
      const { version } = (await api("/api/admin/permisos")).body, answer = await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "rol", role: "admin", app: "cita", action: "leer", clients: "*" }] });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
    });
    granted = true;
  });
  after(() => browser?.close());
  /** Opens the portal with the application behind: `app.items` are its rows, and `app.asked` what has reached it. */
  const open = (t, use, { role = "admin" } = {}) => openOn(t, { browser, context, origin: demo.address, path: "/next/perfil/?rol=" + role, ready: ".ok-bar, .ok-side" }, async (tools) => {
    const { page, origin } = tools, app = { items: [], blocks: [], asked: [], answer: null }, reply = (route, json) => route.fulfill({ json: { schema_version, ...json } });
    await page.route("**/api/citas/**", (route) => {
      const url = new URL(route.request().url()), body = route.request().postDataJSON();
      app.asked.push([route.request().method(), url.pathname + url.search, body]);
      if (url.pathname === CLIENT) return reply(route, { client_id: url.searchParams.get("client"), items: app.blocks });
      if (route.request().method() === "GET") return reply(route, { items: app.items });
      if (app.answer) return route.fulfill({ json: app.answer });
      const revision = body.revision + 1;
      app.items = body.done ? app.items.filter((item) => item.id !== body.id) : [{ ...luna, revision }, ...app.items];
      return reply(route, { revision, done: body.done });
    });
    const go = async (items, where, first = ".ok-row") => { app.items = items; await page.goto(origin + where); await page.waitForSelector(first); await page.waitForLoadState("networkidle"); };
    const clients = (await tools.api("/api/bff/v1/my-clients")).body.clients;
    await use({ ...tools, app, go, clients, visit: (id) => page.locator(`.ok-row[data-key="app:cita:${id}"]`), visits: page.locator('.ok-row[data-key^="app:cita:"]'),
      above: async () => (await page.locator(".ok-list-area > .ok-own-note").allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim()) });
  });

  test("a row of an application opens it, or does there and then what the application says, and it can be taken back", (t) => open(t, async ({ page, app, go, visit, focused }) => {
    await go([luna, sol], "/next/");
    await visit("sol").getByText("Sol llega a las 12:00").waitFor();
    await visit("sol").locator(".ok-row-main").press("Enter");
    const panel = page.locator(".ok-panel");
    await panel.getByText("Trae los planos.").waitFor();
    assert.equal(await panel.getByRole("link", { name: "Abrir" }).getAttribute("href"), "/citas/?item=sol");
    assert.equal(await panel.getByRole("button", { name: /Más tarde|Visto|Hecho/ }).count(), 0);
    await page.keyboard.press("Escape");
    await visit("luna").getByRole("button", { name: "Ha llegado" }).press("Enter");
    await visit("luna").waitFor({ state: "detached" });
    const done = page.locator(".ok-done");
    assert.match(await done.innerText(), /Luna ha llegado/);
    await done.getByRole("button", { name: "Deshacer" }).press("Enter");
    await visit("luna").waitFor();
    await page.waitForFunction(() => document.activeElement?.closest("[data-key='app:cita:luna']"));
    assert.equal(await focused(), "app:cita:luna");
    assert.deepEqual(app.asked.filter(([method]) => method === "POST"), [["POST", HOME, { revision: 0, id: "luna", done: true }], ["POST", HOME, { revision: 1, id: "luna", done: false }]]);
    // It is believed only when it says that it did it.
    for (const [answer, said] of [[{ schema_version, revision: 3, done: false }, "No se ha guardado."], [{}, "No se sabe si se ha guardado."]]) {
      app.answer = answer;
      await go([luna], "/next/?abre=app:cita:luna", ".ok-panel");
      await panel.getByRole("button", { name: "Ha llegado" }).press("Enter");
      await panel.getByText(said).waitFor();
      assert.equal(await visit("luna").count(), 1);
    }
  }));

  test("what does not fit and what came badly is said above the list, with the way to what is for today", (t) => open(t, async ({ page, go, visits, above, origin }) => {
    const late = Array.from({ length: MOST + 50 }, (_, i) => ({ id: "v" + i, title: "Visita " + i, due: day(-3) })), today = Array.from({ length: 5 }, (_, i) => ({ id: "h" + i, title: "Montaje " + i, due: day(0) }));
    await go([...late, ...today], "/next/");
    assert.deepEqual([await visits.count(), await visits.filter({ hasText: "Montaje" }).count()], [MOST, 5]);
    const [over, jump] = await above();
    assert.equal(over, "En Citas hay 55 más que no caben aquí. Abrir Citas");
    assert.match(jump, /^Para hoy hay \d+, después de lo que va con retraso\. Ir a lo de hoy$/);
    // The heading counts what is not drawn too, with the late rows of the other sources.
    const others = await page.locator('section[aria-labelledby="ok-g-late"] .ok-row:not([data-key^="app:"])').count();
    assert.match(await page.locator("#ok-g-late").innerText(), new RegExp(`\\s${MOST + 50 + others}$`));
    assert.equal(await page.locator("section[aria-labelledby='ok-g-late'] a.ok-older").innerText(), "Hay 55 más en Citas");
    assert.ok(await page.locator(".ok-own-note").first().evaluate((one) => one.getBoundingClientRect().bottom < innerHeight), "it is seen without going down");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator('a[href="#ok-g-today"]').press("Enter");
    assert.ok(await page.evaluate(() => { const row = document.activeElement.closest(".ok-row"), { top, bottom } = row.getBoundingClientRect(); return row.closest("section").getAttribute("aria-labelledby") === "ok-g-today" && top >= 0 && bottom <= innerHeight; }));
    // Without their titles they cannot be drawn: whether it is one or all of them, it is said.
    await go([...today.slice(0, 4), { id: "h4", due: day(0) }], "/next/");
    assert.deepEqual([await visits.count(), await above()], [4, ["Una cosa de Citas ha llegado mal y no sale aquí. Abrir Citas"]]);
    const bad = today.map(({ id, due }) => ({ id, due })), said = ["5 cosas de Citas han llegado mal y no salen aquí. Abrir Citas"];
    await go(bad, "/next/?abre=app:cita:h4", ".ok-own-note");
    assert.deepEqual([await visits.count(), await page.locator(".ok-panel").count(), await above()], [0, 0, said], "it is not said to be solved");
    // With nothing else in the list, it is not said that there is nothing to do.
    await page.route(/\/api\/work\/v1\/todos/, (route) => route.fulfill({ json: { schema_version, items: [], notices: [] } }));
    await go(bad, "/next/", ".ok-own-note");
    assert.deepEqual([await page.locator(".ok-row").count(), await page.locator(".ok-none").count()], [0, 0]);
    await go(bad, "/next/clientes/", ".ok-client");
    assert.match(await page.locator(".ok-problem.is-list").innerText(), /^Algo de lo que te toca ha llegado mal/);
    assert.equal(new URL(page.url()).origin, origin);
  }));

  test("an application says what it knows of a client on its page, and a row has the name of the portal", (t) => open(t, async ({ page, app, go, visit, clients }) => {
    const [client] = clients;
    app.blocks = [{ label: "Próxima cita", text: "Lunes a las 10:30" }];
    // Late, it is the first thing of that client: beside the name goes only one.
    await go([{ ...luna, due: day(-1), client: { id: client.id } }], "/next/clientes/", ".ok-client");
    assert.match(await page.locator(`.ok-client[data-key="${client.id}"] .is-work`).innerText(), /Luna\s+llega/);
    await go(app.items, "/next/clientes/?cliente=" + client.id, '[data-block="app:cita"] dd');
    const block = page.locator('[data-block="app:cita"]');
    assert.match(await block.innerText(), /Citas[^]*Próxima cita[^]*Lunes a las 10:30/);
    assert.equal(await block.getByRole("link").first().getAttribute("href"), "/citas/?client=" + client.id);
    assert.ok(app.asked.some(([, url]) => url === `${CLIENT}?client=${client.id}`));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    app.blocks = [];
    await go(app.items, "/next/clientes/?cliente=" + client.id, '[data-block="todos"]');
    assert.equal(await block.count(), 0, "what it says nothing of is not there");
    await go(app.items, "/next/?abre=app:cita:luna", ".ok-panel");
    await page.locator(".ok-panel a", { hasText: client.name }).waitFor();
    assert.equal(await visit("luna").count(), 1);
  }));

  test("whoever may not read it is not told of it, and nothing is asked for", (t) => open(t, async ({ page, app, go }) => {
    await go([luna], "/next/");
    assert.equal(await page.locator('[data-key^="app:"]').count(), 0);
    await go([luna], "/next/clientes/", ".ok-client");
    await page.locator(".ok-client a").first().press("Enter");
    await page.waitForSelector('[data-block="todos"]');
    assert.deepEqual([app.asked, await page.locator('[data-block^="app:"]').count(), await page.locator('a[href^="/citas/"]').count()], [[], 0, 0]);
  }, { role: "carpentry" }));
});
