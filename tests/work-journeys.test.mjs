// Where Inicio and a client lead, in the whole example agency: a person follows each link and finds what it said. In
// Chromium and in WebKit (the engine of Safari), on a computer and on a phone.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));

    open("every link of Inicio, in its two views, opens a page that is there", "/next/?rol=admin", ".ok-row", async ({ page, origin }) => {
      const found = new Map();
      for (const view of ["", "?ver=llegado"]) {
        await page.goto(`${origin}/next/${view}`);
        await page.waitForSelector(".ok-row");
        await page.waitForLoadState("networkidle");
        for (const [text, href] of await page.locator("#ok-main a[href]").evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.href]))) if (href.startsWith(origin)) found.set(href.split("#")[0], text);
      }
      const answers = await page.evaluate((links) => Promise.all(links.map(async (href) => [href, (await fetch(href)).status])), [...found.keys()]);
      assert.ok(answers.some(([href]) => href.endsWith("/reception/")), "a conversation is one of them");
      assert.deepEqual(answers.filter(([, status]) => status !== 200), []);
    });

    open("a signal of Paid Media leads to its list in Resumen, the second entry of their menu", "/next/?rol=paid", ".ok-row", async ({ page }) => {
      assert.deepEqual(await page.locator(wide ? ".ok-side nav a" : ".ok-bar a").evaluateAll((links) => links.slice(0, 2).map((link) => link.getAttribute("href"))), ["/next/", "/next/paid-media/"]);
      const signal = page.locator('[data-key="ready:pieces"]');
      await signal.getByRole("button", { name: "Ver" }).click();
      const names = await page.locator(".ok-panel li").allInnerTexts();
      await page.locator(".ok-panel-do").getByRole("link", { name: "Ver en Resumen" }).click();
      await page.waitForURL(/\/next\/paid-media\/#ok-b-ready$/);
      const list = page.locator("section", { has: page.locator("#ok-b-ready") }).last();
      await list.locator("table, li, article").first().waitFor();
      const said = await list.innerText();
      for (const text of names) assert.ok(said.includes(text.split("\n")[0]), `${text} is not in the list: ${said}`);
    });

    open("Mi organización is in Piezas: who has what, and each name opens their pieces", "/next/estudio/?rol=admin", "[data-ok-view=team]", async ({ page }) => {
      await page.getByRole("link", { name: "Mi organización" }).click();
      await page.waitForURL(/\?vista=equipo$/);
      const table = page.locator("[data-ok-org] table");
      await table.waitFor();
      assert.equal(await page.locator("[data-ok-board], .ok-board").filter({ visible: true }).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const person = table.getByRole("link").first(), who = await person.innerText();
      await person.click();
      await page.waitForURL(/\?persona=/);
      await page.getByText(who).filter({ visible: true }).first().waitFor();
    });

    open("a client says which figures are invented, and leads to its own plan", "/next/clientes/?rol=admin", ".ok-client", async ({ page }) => {
      await page.locator(".ok-client", { hasText: "Hotel Cala Surna" }).getByRole("link").click();
      for (const block of ["ads", "crm"]) {
        await page.locator(`[data-block="${block}"]`).locator(".ok-figures, table").first().waitFor();
        assert.match(await page.locator(`[data-block="${block}"]`).innerText(), /Datos de ejemplo/, block);
      }
      assert.match(await page.locator('.ok-panel a[href*="/next/planificador/"]').first().getAttribute("href"), /[?&]dealer=/);
    });
  });
}

test("what is approved in Inicio is then ready to be published in Resumen", { skip: browsers().every(({ launch }) => !launch) && "no engine is installed" }, async (t) => {
  const { launch, context } = browsers(["computer"]).find((one) => one.launch), browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: '[data-key^="pieces:"]' }, async ({ page, origin }) => {
    const piece = page.locator('[data-key^="pieces:"]').first();
    await piece.getByRole("button", { name: "Revisar" }).click();
    const title = await page.locator("#ok-panel-title").innerText(), ready = page.locator("section", { has: page.locator("#ok-b-ready") }).last();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
    await page.locator(".ok-panel").waitFor({ state: "detached" });
    await page.goto(origin + "/next/paid-media/");
    await ready.getByText(title).first().waitFor();
  });
});
