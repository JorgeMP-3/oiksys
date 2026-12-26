// Closing what is open over a list is going back, in each page where something opens, in Chromium and in WebKit, on a
// computer and on a phone: Back leads to where the person was before the list, and the list is where it was. What the
// history does, step by step: tests/over-list.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const BEFORE = "/next/todo/";
// What says in the address of each page that something is open.
const PAGES = {
  "/next/": "abre=",
  "/next/clientes/": "cliente=",
  "/next/guias/": "abrir=",
  "/next/perfil/": "ver=",
  "/equipo/": "abre=",
  "/next/estudio/": "abre=",
  "/next/planificador/": "#campaign-",
  "/next/webs/": "web=",
};
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const { name, wide, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 4 }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path: "/next/todo/?rol=admin", ready: ".ok-band" }, async ({ page, origin }) => {
    const panel = page.locator(".ok-panel"), shut = page.locator(wide ? ".ok-panel-close button" : "[data-ok-back]").first();
    const quiet = () => page.waitForLoadState("networkidle").catch(() => { /* something is still asked for: what is waited for next says it */ }), at = () => page.evaluate(() => location.pathname + location.search + location.hash);
    /** Straight to an address from the page before, as from a bookmark or a message. */
    const go = async (to) => { await page.goto(origin + BEFORE); await page.goto(new URL(to, origin).href); await quiet(); };
    const closed = async (list) => { await panel.first().waitFor({ state: "detached" }); await page.waitForFunction((to) => location.pathname + location.search + location.hash === to, list); };
    /** Nothing is left between the list and the page before. */
    const left = async (what) => { await page.goBack(); await page.waitForURL(origin + BEFORE, { timeout: 4000 }).catch(() => { /* said below */ }); assert.equal(page.url(), origin + BEFORE, `Back, ${what}, leads to where they were before the list`); };
    await use({ page, panel, shut, quiet, at, go, closed, left, t });
  }));

  for (const [path, mark] of Object.entries(PAGES)) {
    const main = `.ok-list-area .ok-row-main[href*="${mark}"]`;
    /** The row in the middle of the screen or, in a short list, as near as it gets, and how high it is. */
    const reach = (page, i) => page.locator(main).nth(i).evaluate((row) => { row.scrollIntoView({ block: "center" }); const own = row.closest("[data-key]") ?? row; return own.dataset.key; });
    const height = (page, key) => page.evaluate((own) => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(document.querySelector(`.ok-list-area [data-key="${CSS.escape(own)}"]`).getBoundingClientRect().top))))), key);

    open(`${path}: whoever opens something and closes it is as if they had not opened it`, async ({ page, panel, shut, quiet, at, go, closed, left, t }) => {
      await go(path);
      await page.locator(main).first().waitFor();
      const list = await at(), last = await page.locator(main).count() - 1;
      const ways = { closing: () => shut.click(), Back: () => page.goBack(), ...(wide ? { Escape: () => page.keyboard.press("Escape") } : {}),
        "closing after loading the page again": async () => { await page.reload(); await quiet(); await panel.first().waitFor(); await shut.click(); } };
      for (const [way, close] of Object.entries(ways)) {
        const key = await reach(page, last), high = await height(page, key);
        await page.locator(main).nth(last).click();
        await panel.first().waitFor();
        assert.notEqual(await at(), list);
        if (wide && way === "closing") { const now = await height(page, key); if (now < 0 || now > 900) t.diagnostic(`${path}: with it open, its row is out of sight, at ${now} (it was at ${high})`); }
        await close();
        await closed(list);
        const now = await height(page, key);
        assert.ok(Math.abs(now - high) <= 1, `${way}: its row was at ${high} and is at ${now}`);
      }
      await left("after closing four times");
    });

    open(`${path}: several one after another are closed at once, and what came by its own address gives way to the list`, async ({ page, panel, shut, at, go, closed, left }) => {
      await go(path);
      await page.locator(main).first().waitFor();
      const list = await at(), href = await page.locator(main).first().evaluate((link) => link.href), rows = await page.locator(main).count();
      if (wide && rows > 1) {
        await page.locator(main).nth(0).click();
        await panel.first().waitFor();
        const one = await at();
        await page.locator(main).nth(1).click();
        await page.waitForFunction((was) => location.pathname + location.search + location.hash !== was, one);
        await shut.click();
        await closed(list);
        await left("with two opened");
      }
      await go(href);
      await panel.first().waitFor();
      // A place of what is open is a step that only the browser writes.
      await page.evaluate(() => { const link = Object.assign(document.createElement("a"), { href: "#ok-lugar", textContent: "un lugar" }); document.querySelector(".ok-panel").append(link); });
      if (mark !== "#campaign-") await page.getByRole("link", { name: "un lugar" }).click();
      await shut.click();
      await closed(list);
      assert.ok(await page.locator(main).first().isVisible(), "the list is seen, and nobody has gone out");
      await left("from an address of its own");
    });
  }

  open("«Nuevo pendiente» asked from Avisos gives Avisos back", async ({ page, at, go, closed, left }) => {
    await go("/next/");
    const mine = await at();
    await page.locator("[data-ok-view=arrived]").click();
    const list = await at();
    assert.notEqual(list, mine);
    await page.locator("[data-ok-action]").click();
    await page.locator(".ok-new, .ok-panel").first().waitFor();
    assert.match(await at(), /nuevo=1/);
    await page.locator(".ok-panel").getByRole("button", { name: "Cancelar" }).or(page.locator(wide ? ".ok-panel-close button" : "[data-ok-back]")).filter({ visible: true }).first().click();
    await closed(list);
    assert.equal(await page.locator("[data-ok-view=arrived]").getAttribute("aria-current"), "true");
    await page.goBack();
    assert.equal(await at(), mine, "another view is still a step");
    await left("from the first view");
  });

  open("a piece opened from «Aprobar varias» gives it back, and then the list", async ({ page, panel, shut, at, go, closed, left, t }) => {
    await go("/next/estudio/");
    await page.locator(".ok-row").first().waitFor();
    const list = await at(), many = page.locator("[data-ok-action]"), title = page.locator("#pz-sheet-title");
    await many.click();
    await title.waitFor();
    const sheet = await at(), link = page.locator('.ok-list-area a[href*="abre="]').first();
    assert.match(sheet, /aprobar=1/);
    if (await link.count()) {
      await link.click();
      await panel.first().waitFor();
      await shut.click();
      await closed(sheet);
      await title.waitFor();
    } else t.diagnostic("nothing opens from «Aprobar varias»");
    if (wide) await page.locator(".ok-list-area").getByRole("button", { name: /^(Cancelar|Cerrar|Volver)/ }).first().click(); else await page.locator("[data-ok-back]").click();
    await closed(list);
    await left("from the list");
  });
});
