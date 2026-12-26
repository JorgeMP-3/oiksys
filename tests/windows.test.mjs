// The windows that ask something (`ask()` in work-controls.js): what is written in one is not lost by touching beside a
// field, by selecting it with the mouse as far as outside, nor by closing it without having been asked.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

const WRITTEN = "Panadería inventada";
// Each with the button that opens it, and whether it keeps what is written in it.
const WINDOWS = {
  "Nuevo cliente": ["/next/clientes/?rol=admin", ".ok-client", false],
  Invitar: ["/equipo/?rol=admin", ".adm-row", false],
  "Contar un problema": ["/next/guias/?rol=admin&ver=problemas", ".ok-row", true],
};

for (const { name, wide, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 2 }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));
  /** A point of the window with nothing of it there. */
  const gap = (page) => page.evaluate(() => {
    const box = document.querySelector(".ok-ask[open]"), { left, right, top, bottom } = box.getBoundingClientRect();
    for (let y = Math.min(bottom, innerHeight) - 4; y > top; y -= 4) for (let x = left + 4; x < right; x += 8) if (document.elementFromPoint(x, y) === box) return [x, y];
    return null;
  });

  for (const [what, [path, ready, keeps]] of Object.entries(WINDOWS)) open(`«${what}» does not lose what is written in it`, path, ready, async ({ page }) => {
    const box = page.locator(".ok-ask"), field = box.locator("input[type=text]").first(), asks = box.locator(".ok-problem", { hasText: "pierdes lo que has escrito" });
    const start = async () => { await page.getByRole("button", { name: what }).first().click(); await field.waitFor(); };
    const stays = async (how) => { assert.equal(await field.inputValue(), WRITTEN, how); assert.equal(await asks.count(), 0, how); };
    await start();
    if (!wide) {
      // Nothing written, and under the form with the keyboard open: what is seen there is still the window.
      await keyboard(page, 419);
      await page.touchscreen.tap(200, 800);
      assert.equal(await box.count(), 1, "under the form");
      await keyboard(page);
    } else {
      // Nothing written: the ground closes it, and a touch that ends in the window does not.
      const empty = await gap(page);
      await page.mouse.move(8, 8); await page.mouse.down(); await page.mouse.move(...empty); await page.mouse.up();
      assert.equal(await box.count(), 1, "it started outside and ended in the window");
      await page.mouse.click(8, 8);
      await box.waitFor({ state: "detached" });
      await start();
    }
    await field.fill(WRITTEN);
    const empty = await gap(page);
    assert.ok(empty, "it has empty space to touch");
    if (wide) await page.mouse.click(...empty); else await page.touchscreen.tap(...empty);
    await stays("its own empty space");
    if (wide) {
      const { x, y, width, height } = await field.boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2); await page.mouse.down(); await page.mouse.move(8, 8, { steps: 4 }); await page.mouse.up();
      await stays("selected with the mouse as far as outside");
      await page.mouse.click(8, 8);
    } else await page.keyboard.press("Escape");
    if (keeps) {
      await box.waitFor({ state: "detached" });
      await start();
      return stays("it was kept");
    }
    await asks.waitFor();
    for (let i = 0; i < 2; i++) await page.keyboard.press("Escape");
    assert.equal(await field.inputValue(), WRITTEN, "and no key takes it away");
    await field.pressSequentially("s");
    await asks.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await asks.getByRole("button", { name: "Cerrar de todos modos" }).click();
    await box.waitFor({ state: "detached" });
  });

  open("a note written in several lines is read in several lines", "/next/", ".ok-row", async ({ page, api }) => {
    const { status, body } = await api("/api/work/v1/todos", "POST", { title: "Llevar las muestras", note: "Dos cajas\nUna de repuesto" });
    assert.equal(status, 201);
    await page.goto(`${demo.address}/next/?abre=todos:${body.item.id}`);
    assert.match(await page.locator(".ok-panel-text", { hasText: "Dos cajas" }).innerText(), /Dos cajas\nUna de repuesto/);
  });

  open("what is said of a solved problem stays until it has arrived", "/next/guias/?rol=admin&ver=problemas&tipo=incidencias", "[aria-labelledby=ok-g-open] .ok-row", async ({ page }) => {
    await page.locator("[aria-labelledby=ok-g-open] .ok-row-main").first().click();
    await page.getByRole("button", { name: "Marcar como resuelto" }).click();
    const box = page.locator(".ok-ask"), field = box.locator("textarea");
    await page.route(/\/close$/, (route) => route.abort());
    await field.fill(WRITTEN);
    await box.locator("[type=submit]").click();
    await box.locator(".ok-problem").waitFor();
    assert.equal(await field.inputValue(), WRITTEN);
    // It is only said that it has arrived: the problems of the example are the same for every browser.
    await page.unroute(/\/close$/);
    await page.route(/\/close$/, (route) => route.fulfill({ status: 200, json: {} }));
    await box.locator("[type=submit]").click();
    await box.waitFor({ state: "detached" });
  });
});
