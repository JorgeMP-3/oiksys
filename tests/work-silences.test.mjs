// When several things do not answer at once, each page says it once and with one button: a notice for each of them would
// fill the screen of a phone before the first row.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, path, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-work" }, use));
  /** Nothing of `paths` answers until it is let go. */
  const silence = async (page, paths) => {
    const is = (url) => paths.some((path) => url.pathname.startsWith(path)), answer = (route) => route.fulfill({ status: 503, json: { error: { code: "unavailable" } } });
    await page.route(is, answer);
    await page.reload();
    return () => page.unroute(is, answer);
  };
  const seen = (page, of = ".ok-problem") => page.locator(`${of}:visible`);
  const once = async (page, says, back, answers) => {
    await page.locator(".ok-problem:visible", { hasText: says }).waitFor();
    assert.equal(await seen(page).count(), 1, "one notice for all of it");
    assert.equal(await page.getByRole("button", { name: "Reintentar" }).count(), 1, "and one button");
    await answers();
    await page.getByRole("button", { name: "Reintentar" }).click();
    await back();
    // One part can come back before the others: the notice goes when all of them have.
    await seen(page).waitFor({ state: "detached" });
  };

  open("Clientes: the figures and the work", "/next/clientes/?rol=admin", async ({ page }) => {
    const answers = await silence(page, ["/api/anuncios/v1", "/api/sections/plan", "/api/sections/studio", "/api/work/v1/todos"]);
    await once(page, /Anuncios no responde.*Puede faltar/s, () => page.waitForSelector(".ok-client-n"), answers);
  });

  open("Resultados, one client: the report, the alerts and the ads", "/next/resultados/?rol=admin", async ({ page }) => {
    const answers = await silence(page, ["/api/sections/paid", "/api/sections/results"]);
    await once(page, "Ahora no responden el informe, las alertas ni los anuncios.", () => page.waitForSelector("[data-block=ads]"), answers);
  });

  open("Resultados, all the clients: each row says that it has no figures, and not why", "/next/resultados/?rol=admin&cliente=todos", async ({ page }) => {
    const answers = await silence(page, ["/api/sections/paid"]);
    await page.locator("[data-block=ads] li", { hasText: "Sin lectura" }).first().waitFor();
    await once(page, "Ahora no responden las alertas ni los anuncios.", () => page.waitForSelector("[data-block=ads] .ok-client-n"), answers);
  });

  open("Inicio: there is more of several things", "/next/?rol=admin", async ({ page }) => {
    await page.route("**/api/sections/plan*", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: { ...await answer.json(), more: true } }); });
    await page.route("**/api/sections/studio*", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: { ...await answer.json(), next_cursor: { to_review: "c" } } }); });
    await page.reload();
    const line = page.locator(".ok-own-note", { hasText: "que no salen aquí." });
    await line.waitFor();
    await page.getByText("Hay más tareas y piezas que no salen aquí.").waitFor();
    assert.equal(await line.count(), 1);
    assert.deepEqual(await line.getByRole("link").allInnerTexts(), ["Abrir Plane", "Abrir Piezas"]);
  });
});
