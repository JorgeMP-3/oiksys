// Administración, «Ajustes»: each of its rows opens its panel, touched in the list and loaded with its own address, which is
// what a phone does when it had put the tab away.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());

  test("every setting opens, touched and loaded again", (t) => openOn(t, { browser, context, origin: demo.address, path: "/equipo/?rol=admin&ver=ajustes", ready: ".ok-row-main" }, async ({ page }) => {
    // «Tu empresa» is a page of its own.
    const rows = page.locator(".ok-list-area .ok-row-main[href*='abre=']"), list = page.url(), title = page.locator(".ok-panel #ok-admin-title");
    const settings = await rows.evaluateAll((all) => all.map((row) => ({ name: row.querySelector("b").textContent.trim(), to: row.getAttribute("href") })));
    assert.equal(settings.length, 8, "the settings of a company with Plane and with agents");
    for (const { name: setting, to } of settings) {
      await page.locator(`.ok-row-main[href="${to}"]`).click();
      await title.filter({ hasText: setting }).waitFor();
      await page.reload();
      await title.filter({ hasText: setting }).waitFor();
      await page.locator(".ok-list-area:not([aria-busy])").waitFor({ state: "attached" });
      await page.goto(list);
      await rows.first().waitFor();
    }
  }));
});
