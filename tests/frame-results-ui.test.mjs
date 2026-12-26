// What Resultados and Plan give back of the pages before them, in a browser: for whoever has only one of the
// permissions, with answers that come cut or do not come, and from the old addresses.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { BEA } from "../test-support/tools.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const RESULTS = "/next/resultados/", PLAN = "/next/planificador/", ready = ".ok-work";
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: BEA }); });
after(() => demo?.close());
/** The page as the server writes it for somebody with only these reads. */
const only = (page, reads) => page.route(/\/next\/resultados\//, async (route) => {
  if (route.request().resourceType() !== "document") return route.continue();
  const answer = await route.fetch(), own = (await answer.text()).replace(/("id":"results"[^{}]*?"reads":)\[[^\]]*\]/, `$1${JSON.stringify(reads)}`);
  // The entry of Resumen is of whoever reads the ads: without that permission it is not in the page either.
  const body = reads.includes("paid") ? own : own.replaceAll('"id":"paid"', '"id":"without-paid"');
  await route.fulfill({ response: answer, body });
});
const answer = (page, path, change) => page.route((url) => url.pathname === path, async (route) => {
  const url = new URL(route.request().url()), own = await change(url, async () => (await route.fetch()).json());
  await route.fulfill(own.status ? own : { json: own });
});
const text = (page, of = ".ok-work") => page.locator(of).innerText();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));

  open("Plan narrows by product, says the sum of each client and leads to the alerts", PLAN, async ({ page, origin }) => {
    await page.locator(".ok-plan-row").first().waitFor();
    if (wide) assert.match(await page.locator(".ok-plan-sum").first().innerText(), /€.*leads/);
    assert.match(await text(page, ".ok-list-foot"), /siguen? \d+ de \d+/);
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    assert.match(await page.locator("select[name=show] option[value=alerts]").innerText(), /Con alertas \(\d+\)/);
    await page.locator("select[name=product]").selectOption({ label: "Surna, Mirador" });
    await page.getByText("Aplicar filtros").click();
    await page.getByText("Quitar filtros").waitFor();
    for (const row of await page.locator(".ok-plan-row b").allInnerTexts()) assert.match(row, /Mirador/);
    await page.locator(".ok-plan-row .ok-row-main").first().click();
    assert.match(await text(page, ".ok-panel"), /Producto\s+Surna, Mirador/);
    assert.equal(await fits(page), 0);
    await page.goto(origin + PLAN + "?brand=Nortelia&show=alerts");
    await page.getByText("Quitar filtros").waitFor();
    assert.match(await text(page, ".ok-plan-selected"), /Nortelia · Con alertas/);
  });

  open("whoever has only the ads is told what is wrong and how each client goes, and never waits for the report", PLAN, async ({ page, origin }) => {
    await only(page, ["paid"]);
    await page.goto(origin + RESULTS + "?cliente=todos");
    await page.locator("[data-block=now] li").first().waitFor();
    assert.match(await text(page, "[data-block=now]"), /Cendal/);
    await page.locator("[data-block=ads] a").first().click();
    await page.locator(".ok-rs-verdict").waitFor();
    assert.match(await text(page, ".ok-rs-says"), /Según los anuncios/);
    assert.equal(await page.locator(".ok-block-wait, [data-block=crm]").count(), 0);
    assert.equal(await fits(page), 0);
  });

  open("whoever has only the report and no CRM reads why, without a wait that never ends", PLAN, async ({ page, origin }) => {
    await only(page, ["results"]);
    await answer(page, "/api/sections/results", () => ({ schema_version: "nexo-resultados.v1", report: null }));
    await page.goto(origin + RESULTS + "?cliente=todos");
    await page.getByText("No hay informe de este cliente").waitFor();
    assert.equal(await page.locator(".ok-block-wait, [data-block=ads]").count(), 0);
    assert.doesNotMatch(page.url(), /todos/);
  });

  open("without the list of clients the ads are still read, and trying again brings it", PLAN, async ({ page, origin }) => {
    let down = true;
    await answer(page, "/auth/session", async (_, own) => { const value = await own(); return down ? { ...value, plane_connected: true, user: { ...value.user, plane_role: null, projects: [] } } : { ...value, plane_connected: true }; });
    await page.goto(origin + RESULTS);
    await page.getByText("No se han podido cargar tus clientes").waitFor();
    await page.locator("[data-block=now] li").first().waitFor();
    await page.locator("[data-block=ads] li").first().waitFor();
    assert.equal(await page.locator("[data-block=ads] li a").count(), 0, "no client to open");
    down = false;
    await page.locator(".ok-problem button").first().click();
    await page.locator("[data-block=crm]").waitFor();
  });

  open("a project that is not in the list has its five figures said, with one client and with all of them", PLAN, async ({ page, origin }) => {
    await only(page, ["paid"]);
    let few = 1;
    await answer(page, "/auth/session", async (_, own) => { const value = await own(); return { ...value, plane_connected: true, user: { ...value.user, projects: value.user.projects.slice(0, few) } }; });
    await answer(page, "/api/sections/paid", async (url, own) => {
      const value = await own();
      if (!url.searchParams.has("from")) return value;
      const outside = { id: "00000000-0000-4000-8000-0000000000aa", identifier: "FUERA", name: "Taller Fuera" }, row = { ...value.stats.items[0], project: outside, spend: "120", leads: 10, cpl: "12", impressions: 4321, ctr: "1.5" };
      return { ...value, stats: { items: [...value.stats.items, { ...row, currency: "EUR" }, { ...row, currency: "USD", spend: "90" }] } };
    });
    await page.goto(origin + RESULTS + "?cliente=todos");
    const rows = page.locator(".ok-rs-outside").filter({ hasText: "Taller Fuera" });
    await rows.first().waitFor();
    assert.doesNotMatch(page.url(), /todos/);
    assert.match(await text(page, "[data-block=outside]"), /Anuncios de otros proyectos[\s\S]*No están en tu lista/);
    const said = async () => { for (const row of await rows.all()) { const seen = await row.innerText(); for (const part of [/(120|90),00/, /(^|\D)10(\D|$)/, /12,00/, /Impresiones 4321/, /CTR 1,5 %/]) assert.match(seen, part); } return rows.count(); };
    assert.equal(await said(), 2, "a line for each currency");
    assert.equal(await fits(page), 0);
    few = undefined;
    await page.goto(origin + RESULTS + "?cliente=todos");
    await rows.first().waitFor();
    assert.match(page.url(), /todos/);
    assert.equal(await said(), 2);
    assert.equal(await page.locator("[data-block=outside]").count(), 0, "they are in the table of all");
    assert.equal(await fits(page), 0);
  });

  open("a currency that lacks its period before says it once, and the other one is compared", PLAN, async ({ page, origin }) => {
    await only(page, ["paid"]);
    const recent = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
    let down = true, project;
    await answer(page, "/api/sections/paid", async (url, own) => {
      const value = await own();
      if (!url.searchParams.has("from")) return value;
      const all = value.stats.items, one = all.find((item) => item.project.id === (project ??= all[0].project.id)), dollars = { ...one, currency: "USD", source: "google", spend: "11240.5", leads: 1038, cpl: "10.83" };
      if (url.searchParams.get("to") < recent) return !url.searchParams.has("cursor_stats") ? { ...value, next_cursor: { stats: "next" } } : down ? { status: 503, json: { error: { code: "request_failed" } } } : { ...value, stats: { items: [{ ...dollars, spend: "90", leads: 3 }] } };
      return { ...value, stats: { items: [...all, dollars] } };
    });
    await page.goto(origin + RESULTS + "?cliente=todos");
    // The rows are there before their figures, and it is the figures that say which project it is.
    await page.locator("[data-block=ads] li .is-leads").first().waitFor({ state: "attached" });
    const more = /tiene también cifras en otra moneda, o contadas de otra forma, que no salen aquí/;
    assert.match(await text(page, "[data-block=ads]"), more, "the row says one currency");
    if (!wide) {
      await page.locator(".ok-panel .ok-rs-switch").click();
      assert.match(await text(page, ".ok-rs-pick"), more);
    }
    await page.goto(origin + RESULTS + `?cliente=${project}`);
    const block = page.locator("[data-block=ads]");
    await block.getByText("Las cifras de antes no responden ahora").waitFor();
    assert.equal(await block.locator(".ok-problem").count(), 1);
    assert.equal(await block.locator(".ok-figures").nth(1).locator(".ok-change").count() > 0, true, "the euros keep their comparison");
    assert.doesNotMatch(await block.innerText(), /sin periodo anterior/);
    // With nothing before of the dollars, the first line is of the euros, and says so.
    assert.match(await text(page, ".ok-rs-says"), /Va \S+[^]*Según los anuncios en EUR\. Los de otra moneda van aparte/);
    if (!wide) {
      await page.setViewportSize({ width: 360, height: 800 });
      const over = await block.locator(".ok-figures dd").evaluateAll((all) => { const boxes = all.map((one) => { const range = document.createRange(); range.selectNodeContents(one); return range.getBoundingClientRect(); });
        return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length; });
      assert.equal(over, 0, "no figure is written over another");
      assert.equal(await fits(page), 0);
    }
    down = false;
    await block.locator(".ok-problem button").click();
    await block.getByText("antes 3", { exact: true }).waitFor();
    assert.equal(await block.locator(".ok-problem").count(), 0);
  });

  open("whoever has a client and is in no project is told so, and led to it", PLAN, async ({ page, origin }) => {
    await page.goto(origin + "/next/?rol=sin");
    await page.locator(".ok-band").waitFor();
    await page.goto(origin + RESULTS + "?cliente=todos");
    await page.getByText("No estás en el proyecto de ningún cliente").waitFor();
    assert.doesNotMatch(await text(page, ".ok-panel"), /Todavía no ves|Sin anuncios|Hotel/);
    assert.equal(await fits(page), 0);
    await page.getByRole("link", { name: "Ver tus clientes" }).click();
    await page.locator(".ok-client").filter({ hasText: "Hotel Cala Surna" }).waitFor();
    await page.goto(origin + "/next/?rol=accounts");
    await page.locator(".ok-band").waitFor();
  });

  open("a second page of figures that fails is said, and trying again brings it", PLAN, async ({ page, origin }) => {
    await only(page, ["paid"]);
    let down = true, project;
    await answer(page, "/api/sections/paid", async (url, own) => {
      const value = await own();
      if (!url.searchParams.has("from")) return value;
      const first = value.stats.items.filter((item) => item.project.id !== (project ??= value.stats.items.at(-1).project.id)), rest = value.stats.items.filter((item) => item.project.id === project);
      if (!url.searchParams.has("cursor_stats")) return { ...value, stats: { items: first }, next_cursor: { stats: "next" } };
      return down ? { status: 503, json: { error: { code: "request_failed" } } } : { ...value, stats: { items: rest } };
    });
    await page.goto(origin + RESULTS + `?cliente=todos`);
    // With both dates read: what is missing is said before that there is nothing to compare it with.
    await page.locator("[data-block=ads] li", { hasText: "Sin lectura" }).waitFor();
    assert.match(await text(page, "[data-block=ads] .ok-problem"), /Faltan cifras/);
    assert.equal(await page.locator("[data-block=ads] .ok-problem").count(), 1, "once for the whole table");
    assert.equal(await page.getByText("Ahora no responden").count(), 0, "a part that lacks is not a read that did not come");
    await page.goto(origin + RESULTS + `?cliente=${project}`);
    await page.getByText("Las cifras de los anuncios no responden ahora").waitFor();
    down = false;
    await page.locator("[data-block=ads] .ok-problem button").click();
    await page.locator("[data-block=ads] .ok-figures").first().waitFor();
    assert.equal(await page.locator(".ok-panel .ok-problem").count(), 0);
  });

  open("the period before that does not answer, a unit that could not be read and a long list are said", PLAN, async ({ page, origin }) => {
    let periods = [];
    await answer(page, "/api/sections/paid", async (url, own) => {
      const value = await own(), from = url.searchParams.get("from");
      if (from) { periods = [...new Set([...periods, from])].sort(); if (periods.length > 1 && from === periods[0]) return { status: 503, json: { error: { code: "request_failed" } } }; }
      return from ? value : { ...value, alerts: { items: Array.from({ length: 12 }, (_, i) => ({ ...value.alerts.items[0], ad: { name: `Anuncio ${i + 1}` } })) } };
    });
    await answer(page, "/api/sections/results", async (_, own) => { const value = await own(); for (const segment of value.report?.totals ?? []) if (segment.unit === "opportunity") { delete segment.table; segment.status = "unavailable"; } return value; });
    await page.goto(origin + RESULTS + "?cliente=todos");
    await page.locator(".ok-rs-wrong > li").first().waitFor();
    assert.equal(await page.locator(".ok-rs-wrong > li:visible").count(), 6);
    await page.getByRole("button", { name: /Ver \d+ más/ }).click();
    assert.ok(await page.locator(".ok-rs-wrong > li:visible").count() >= 12);
    await page.locator("[data-block=ads] li a").first().click();
    await page.getByText("No se ha podido leer del CRM: oportunidades.").waitFor();
    await page.getByText("Las cifras de antes no responden ahora").waitFor();
    assert.doesNotMatch(await text(page, "[data-block=ads]"), /sin periodo anterior/);
    await page.locator(".ok-rs-rest summary").first().click();
    assert.match(await text(page, ".ok-rs-rest"), /Por marca[\s\S]*Por producto/);
    assert.equal(await fits(page), 0);
  });

  open("on paper both units come out, with their tables open and the name of the client, whatever is seen on screen", PLAN, async ({ page, origin }) => {
    await page.goto(origin + RESULTS);
    await page.locator("[data-block=when] svg").first().waitFor();
    const seen = (of) => page.locator(of).evaluateAll((all) => all.filter((one) => one.checkVisibility()).map((one) => one.innerText?.trim() ?? "drawing"));
    assert.deepEqual([(await seen(".ok-rs-chart")).length, await seen(".ok-rs-unit")], [1, []]);
    const client = (await page.title()).split(" · ")[0];
    await page.emulateMedia({ media: "print" });
    assert.deepEqual([(await seen(".ok-rs-chart")).length, await seen(".ok-rs-unit")], [2, ["Leads", "Oportunidades"]]);
    assert.equal((await seen("[data-block=crm] dt")).length, 2);
    // Folded on screen, and open on paper in every engine.
    await page.waitForFunction(() => [...document.querySelectorAll(".ok-rs-rest table")].filter((one) => one.checkVisibility()).length > 3);
    assert.match(await text(page, "#ok-client-title"), new RegExp(client));
    assert.deepEqual([(await seen(".ok-rs-seg")).length, (await seen(".ok-rs-daily")).length], [0, 0]);
    // A sheet is as wide as a tablet, and lying down as a small computer: nothing keeps a scroll of its own, or only one page comes out.
    const cut = () => page.evaluate(() => [...document.querySelectorAll(".ok-frame, .ok-page, .ok-stage, .ok-split, .ok-panel")].filter((one) => one.scrollHeight > one.clientHeight + 1 && getComputedStyle(one).overflowY !== "visible").map((one) => one.className));
    if (wide) {
      for (const [width, height] of [[794, 1123], [1123, 794]]) { await page.setViewportSize({ width, height }); assert.deepEqual(await cut(), [], `${width}`); }
      if (name.startsWith("chromium")) assert.ok((await page.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page\b/g).length > 1, "more than one page");
      await page.goto(origin + PLAN);
      await page.setViewportSize({ width: 794, height: 1123 });
      await page.emulateMedia({ media: "screen" });
      await page.locator(".ok-row-main").first().click();
      await page.locator(".ok-panel").waitFor();
      await page.emulateMedia({ media: "print" });
      assert.deepEqual(await cut(), [], "Plan");
      await page.goto(origin + RESULTS);
      await page.locator("[data-block=when] svg").first().waitFor();
    }
    const ids = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((one) => one.id));
    assert.equal(new Set(ids).size, ids.length, "no name is twice in the page");
  });

  open("an account without its link to Plane is told so in Resultados, with the button to connect", PLAN, async ({ page, origin }) => {
    for (const path of ["results", "paid"]) await answer(page, "/api/sections/" + path, () => ({ status: 409, json: { error: { code: "plane_link_required", connect: "/auth/plane/connect" } } }));
    await page.goto(origin + RESULTS);
    await page.getByText("Falta conectar tu cuenta de Plane").waitFor();
    assert.match(await page.getByRole("link", { name: "Conectar" }).getAttribute("href"), /^\/auth\/plane\/connect/);
  });
});
