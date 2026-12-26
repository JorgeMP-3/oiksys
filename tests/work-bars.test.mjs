// What has the focus is never behind a bar that stays, with the type at 200 % (half the screen) and only the keyboard.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

/** What has the focus when a bar is over its middle, or null. */
const covered = (page) => page.evaluate(() => {
  const own = document.activeElement, { left, top, width, height } = own.getBoundingClientRect();
  if (own === document.body || !width || !height) return null;
  const bar = document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".ok-band, .ok-views, .ok-bar, .ok-done-place, .ok-own-note.is-late");
  return bar && !bar.contains(own) ? `«${(own.ariaLabel || own.innerText).trim().slice(0, 40)}» under ${bar.className}` : null;
});
const PAGES = ["/next/", "/next/estudio/", "/next/clientes/"];

for (const { name, launch, context } of browsers(["computer"])) {
  // On a Mac, Safari goes through the links with Option and Tab.
  const tab = name.startsWith("webkit") ? "Alt+Tab" : "Tab";
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 3 }, () => {
    // An example for each browser: what one marks as seen is not there for the other.
    let browser, demo;
    before(async () => { [browser, demo] = await Promise.all([launch(), startExample({ port: 0, signIn: true })]); });
    after(() => Promise.all([browser?.close(), demo?.close()]));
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

    for (const path of PAGES) open(`with letters twice as big, nothing goes out at the side of a phone: ${path}`, { width: 390, height: 844 }, `${path}?rol=admin`, ".ok-row, .ok-client, .ok-panel", async ({ page }) => {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await page.waitForTimeout(800);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      // Nor is a title cut, or left with a few letters in each line.
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-row-main b")].filter((one) => one.offsetParent && (one.clientWidth < 150 || one.scrollWidth > one.clientWidth + 1)).map((one) => `${one.clientWidth} ${one.textContent.trim()}`)), []);
    });

    open("after «Visto» with the keyboard, the next rows are not behind the line that says it", { width: 720, height: 450 }, "/next/?rol=admin&ver=llegado", ".ok-row", async ({ page }) => {
      await page.locator(".ok-row-do > button", { hasText: "Visto" }).first().focus();
      await page.keyboard.press("Enter");
      await page.waitForSelector(".ok-done");
      assert.equal(await covered(page), null);
      assert.deepEqual(await walk(page, 12), []);
    });
  });
}
