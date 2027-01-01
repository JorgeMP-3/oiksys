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
        // All of it has answered. What came when the list was already on screen, as on a busy machine, waits to be asked for.
        await page.locator('.ok-list-area[aria-busy="false"] .ok-row').first().waitFor();
        await page.locator(".is-late button").evaluateAll((all) => all.forEach((button) => button.click()));
        await page.locator(".is-late").waitFor({ state: "detached" });
        for (const [text, href] of await page.locator("#ok-main a[href]").evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.href]))) if (href.startsWith(origin)) found.set(href.split("#")[0], text);
      }
      const answers = await page.evaluate((links) => Promise.all(links.map(async (href) => [href, (await fetch(href)).status])), [...found.keys()]);
      if (wide) assert.ok(answers.some(([href]) => href.endsWith("/reception/")), "a conversation is one of them");
      assert.deepEqual(answers.filter(([, status]) => status !== 200), []);
    });

    open("ready pieces are listed in the signal itself", "/next/?rol=paid", ".ok-row", async ({ page }) => {
      const signal = page.locator('[data-key="ready:pieces"]');
      await signal.locator(".ok-row-main").click();
      await page.locator(".ok-panel li").first().waitFor();
      assert.equal(await page.locator('a[href*="/next/paid-media/"]').count(), 0);
    });

    open("a client says which figures are invented", "/next/clientes/?rol=admin", ".ok-client", async ({ page }) => {
      await page.locator(".ok-client", { hasText: "Hotel Cala Surna" }).getByRole("link").press("Enter");
      for (const block of ["ads", "crm"]) {
        await page.locator(`[data-block="${block}"]`).locator(".ok-figures, table").first().waitFor();
        assert.match(await page.locator(`[data-block="${block}"]`).innerText(), /Datos de ejemplo/, block);
      }
    });
  });
}
