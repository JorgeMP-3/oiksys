// What has the focus is never behind a bar that stays, with the type at 200 % (half the screen) and only the keyboard; and
// Resultados keeps one line for its periods on a phone, so that what is wrong now is seen without moving the page.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

/** What has the focus when a bar is over its middle, or null. */
const covered = (page) => page.evaluate(() => {
  const own = document.activeElement, { left, top, width, height } = own.getBoundingClientRect();
  if (own === document.body || !width || !height) return null;
  const bar = document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".ok-band, .ok-views, .ok-bar, .ok-done-place, .ok-plan-columns, .ok-own-note.is-late");
  return bar && !bar.contains(own) ? `«${(own.ariaLabel || own.innerText).trim().slice(0, 40)}» under ${bar.className}` : null;
});
const PAGES = ["/next/resultados/", "/next/estudio/", "/next/clientes/", "/next/planificador/"];

for (const { name, launch, context } of browsers(["computer"])) {
  // On a Mac, Safari goes through the links with Option and Tab.
  const tab = name.startsWith("webkit") ? "Alt+Tab" : "Tab";
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 3 }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, viewport, path, ready, use) => test(title, (t) => openOn(t, { browser, context: { ...context, viewport }, origin: demo.address, path, ready }, use));
    const walk = async (page, times) => {
      const bad = [];
      for (const key of [tab, `Shift+${tab}`]) for (let i = 0; i < times; i++) { await page.keyboard.press(key); const under = await covered(page); if (under) bad.push(under); }
      return bad;
    };

    for (const [width, height] of [[720, 450], [1440, 700]]) for (const path of PAGES) open(`nothing with the focus is behind a bar: ${path} at ${width} × ${height}`, { width, height }, `${path}?rol=admin`, ".ok-row, .ok-client, .ok-panel", async ({ page }) => {
      await page.waitForTimeout(800); // The blocks that come later move what is under them.
      assert.deepEqual(await walk(page, 45), []);
    });

    open("after «Hecho» with the keyboard, the next rows are not behind the line that says it", { width: 720, height: 450 }, "/next/?rol=admin", ".ok-row", async ({ page }) => {
      await page.locator(".ok-row-do > button", { hasText: "Hecho" }).first().focus();
      await page.keyboard.press("Enter");
      await page.waitForSelector(".ok-done");
      assert.equal(await covered(page), null);
      assert.deepEqual(await walk(page, 12), []);
    });

    open("on a phone the band has the period, it opens the six, and the first thing wrong is above the bar", { width: 390, height: 844 }, "/next/resultados/?rol=admin", ".ok-rs-wrong li", async ({ page }) => {
      const chosen = page.getByRole("button", { name: /^Periodo:/ });
      assert.match(await chosen.innerText(), /30 días/);
      const [wrong, bar] = [await page.locator(".ok-rs-wrong li").first().boundingBox(), await page.locator(".ok-bar").boundingBox()];
      assert.ok(wrong.y + wrong.height <= bar.y, `it ends at ${wrong.y + wrong.height} and the bar begins at ${bar.y}`);
      await chosen.click();
      const list = page.getByRole("dialog", { name: "Periodo" });
      assert.deepEqual(await list.locator("li").evaluateAll((all) => all.map((one) => one.innerText.split("\n")[0])), ["7 días", "30 días", "Este mes", "Mes pasado", "90 días", "Otras fechas"]);
      assert.match(await list.locator("[aria-current]").innerText(), /30 días/);
      await list.getByRole("link", { name: /^7 días/ }).click();
      await page.getByRole("button", { name: "Periodo: 7 días" }).waitFor();
      assert.match(await page.evaluate(() => document.activeElement.className), /ok-rs-switch/, "the focus goes back to what opened it");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await page.getByRole("button", { name: "Periodo: 7 días" }).click();
      await page.getByRole("button", { name: "Otras fechas" }).click();
      await page.getByRole("dialog", { name: /fechas/i }).waitFor();
    });
  });
}
