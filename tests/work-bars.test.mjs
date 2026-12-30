// What has the focus is never behind a bar that stays, with the type at 200 % (half the screen) and only the keyboard.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

/** What has the focus when a bar is over its middle, or null. */
const covered = (page) => page.evaluate(() => {
  const own = document.activeElement, { left, top, width, height } = own.getBoundingClientRect();
  if (own === document.body || !width || !height) return null;
  const bar = document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".ok-band, .ok-views, .ok-bar, .ok-topbar, .ok-done-place, .ok-own-note.is-late");
  return bar && !bar.contains(own) ? `«${(own.ariaLabel || own.innerText).trim().slice(0, 40)}» under ${bar.className}` : null;
});
const PAGES = ["/next/", "/next/clientes/"];
// Every page that says what has just been done, with its list and with something open. In Inicio the first row leads already, and a press on it opens it where it is. `do`: with buttons at the foot of a phone.
const SAY = [["/next/"], ["/next/", ".ok-turn:nth-child(2) .ok-row-main"], ["/next/clientes/"], ["/next/clientes/", ".ok-client a"], ["/next/guias/?ver=problemas"], ["/next/guias/?ver=problemas", ".ok-row-main"]];
const LONG = "¿Les podemos ofrecer un 10 % de descuento si adelantan el pago de los tres primeros meses, o eso lo tiene que decidir antes la gerencia, co…";
/** With that line on the page, how much of the end of each part stays under it when somebody goes to the end. */
const under = (page, title) => page.evaluate(async (title) => {
  const [{ render }, { doneLine }] = await Promise.all([import("/_frame/v1/lib/lit-html.js"), import("/_frame/v1/work-controls.js")]), own = document.createElement("div");
  render(doneLine({ done: { title }, name: "Preguntado", undo: () => {}, dismiss: () => {} }), own);
  document.querySelector(":is(.ok-split, .ok-home) > .ok-done-place").append(own.querySelector(".ok-done"));
  const line = document.querySelector(".ok-done"), over = [];
  for (const area of document.querySelectorAll(".ok-split > :is(.ok-list-area, .ok-panel), .ok-home > :is(.ok-list-area, .ok-home-lead, .ok-home-under), .ok-cl > :is(.ok-cl-who, .ok-cl-main), .ok-cl > .ok-cl-known > *")) {
    if (!area.checkVisibility()) continue;
    for (let box = area; box; box = box.parentElement) box.scrollTop = box.scrollHeight;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const said = [...area.querySelectorAll("*")].filter((one) => !one.closest(".ok-panel-do") && one.checkVisibility() && one.getClientRects().length && (one.matches("a, button, input, select, textarea") || [...one.childNodes].some((node) => node.nodeType === 3 && node.data.trim())));
    // What is beside it is not under it.
    const { top, left, right } = line.getBoundingClientRect(), by = Math.max(...said.map((one) => one.getBoundingClientRect()).filter((one) => one.left < right && one.right > left).map((one) => one.bottom)) - top;
    if (by > 0) over.push(`${area.className}: ${Math.round(by)} px`);
  }
  const acts = document.querySelector(".ok-panel .ok-panel-do")?.getBoundingClientRect(), { top, bottom } = line.getBoundingClientRect();
  if (acts && acts.top < bottom - 1 && acts.bottom > top + 1) over.push("its buttons");
  return { over, acts: Boolean(acts) };
}, title);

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

    for (const [width, height] of [[320, 568], [1024, 700]]) open(`what has just been done stays until it is closed, and the end of no page is left under it at ${width} × ${height}`, { width, height }, `${SAY[0][0]}?rol=admin`, ".ok-row", async ({ page, origin }) => {
      for (const [path, item, acts] of SAY) {
        await page.goto(origin + path);
        if (item) await page.locator(item).first().click();
        await page.locator(item ? ".ok-panel, .ok-lead, .ok-cl-do" : ".ok-row, .ok-client").first().waitFor();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(800); // What was opened without leaving the page brings its blocks later, and the end moves.
        assert.deepEqual(await under(page, LONG), { over: [], acts: Boolean(acts) }, `${path} ${item ?? ""}`);
      }
    });

    open("after «Visto» with the keyboard, the next rows are not behind the line that says it", { width: 720, height: 450 }, "/next/?rol=admin&ver=llegado", ".ok-row", async ({ page }) => {
      // What an agent tells is what is seen here.
      await page.locator('.ok-turn[data-key^="agents:"] .ok-row-main').first().press("Enter");
      await page.locator(".ok-lead-do button", { hasText: "Visto" }).first().focus();
      await page.keyboard.press("Enter");
      await page.waitForSelector(".ok-done");
      assert.equal(await covered(page), null);
      assert.deepEqual(await walk(page, 12), []);
    });
  });
}
