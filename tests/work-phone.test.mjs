// Writing on an iPhone. Its keyboard covers the lower half of the page without making it shorter, and Safari floats its
// address over the last line that is left: no engine on Linux does either, so the sizes measured on an iPhone 17 with
// iOS 26.4 are given to the page here. What Safari itself draws is only seen on a phone.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

const PAGE = { width: 402, height: 718 }, SEEN = 419, ADDRESS = 42, DRAGGED = PAGE.height - SEEN;
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers(["phone"])) describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 3 }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, path, ready, use, viewport = PAGE) => test(title, (t) => openOn(t, { browser, context: { ...context, viewport }, origin: demo.address, path, ready }, use));

  /** Each of them whole in the part that is seen, and nothing over its middle. */
  const seen = async (page, fields, top = 0) => {
    for (const [what, field] of Object.entries(fields)) {
      const box = await field.boundingBox();
      assert.ok(box && box.y >= top && box.y + box.height <= top + SEEN - ADDRESS, `${what} is seen: ${JSON.stringify(box)} from ${top}`);
      assert.ok(await field.evaluate((node) => { const { left, top: high, width, height } = node.getBoundingClientRect(), over = document.elementFromPoint(left + width / 2, high + height / 2); return node.contains(over) || over?.contains(node); }), `nothing is over ${what}`);
    }
  };
  const form = (page) => { const own = page.locator(".ok-writes"); return { own, save: own.locator("[type=submit]") }; };

  open("a new to-do is written and saved with the keyboard open, without looking for the button", "/next/?nuevo=1", ".ok-new", async ({ page }) => {
    const { own, save } = form(page), title = own.getByLabel("Qué hay que hacer"), client = own.getByLabel("Cliente"), due = own.getByLabel("Para cuándo"), who = own.getByLabel("Quién lo hace"), out = own.getByRole("button", { name: "Inicio" });
    const [day, person] = [await due.boundingBox(), await who.boundingBox()];
    assert.ok(day.x + day.width < person.x, "the day does not go over who does it");
    assert.deepEqual([day.y, day.height], [person.y, person.height]);
    assert.ok(day.height >= 44, `a finger needs 44 px: ${day.height}`);
    await keyboard(page, SEEN);
    await seen(page, { out, save, title, client, due, who });
    // A finger takes what is seen to the end of the page: the form goes with it, and nothing is left blank.
    await keyboard(page, SEEN, DRAGGED);
    await seen(page, { out, save, title }, DRAGGED);
    assert.deepEqual(await page.evaluate(([from, to]) => { const bare = []; for (let y = from + 1; y < to; y += 20) if (!document.elementFromPoint(200, y)?.closest(".ok-writes")) bare.push(y); return bare; }, [DRAGGED, PAGE.height]), []);
    // One pixel more than fits, so that the finger moves the form and not the page.
    assert.ok(await own.evaluate((node) => node.scrollHeight > node.clientHeight));
    await title.fill("Llamar al rotulista");
    await save.click();
    await page.waitForSelector(".ok-writes", { state: "detached" });
    await page.getByText("Llamar al rotulista").first().waitFor();
    await keyboard(page);
    assert.deepEqual(await page.evaluate(() => { const { documentElement: root } = document; return [root.hasAttribute("data-ok-keyboard"), root.style.length]; }), [false, 0]);
  });

  open("the way out of a new to-do keeps what was written, and «Cancelar» does not", "/next/?nuevo=1", ".ok-new", async ({ page }) => {
    const { own } = form(page), title = own.getByLabel("Qué hay que hacer"), again = () => page.getByRole("button", { name: "Nuevo pendiente" }).click();
    await title.fill("A medias");
    await own.getByRole("button", { name: "Inicio" }).click();
    await own.waitFor({ state: "detached" });
    await again();
    assert.equal(await title.inputValue(), "A medias");
    await own.getByRole("button", { name: "Cancelar" }).click();
    await own.waitFor({ state: "detached" });
    await again();
    assert.equal(await title.inputValue(), "");
  });

  const DIALOGS = {
    "a new client": ["/next/clientes/", ".ok-client", (page) => page.getByRole("button", { name: "Nuevo cliente" }).click()],
    "a problem": ["/next/incidencias/", ".ok-band", (page) => page.getByRole("button", { name: "Contar un problema" }).first().click()],
    "an invitation": ["/equipo/", ".ok-row", (page) => page.getByRole("button", { name: "Invitar" }).first().click()],
  };
  for (const [what, [path, ready, press]] of Object.entries(DIALOGS)) open(`${what} is sent with the keyboard open, wherever the form is`, path, ready, async ({ page }) => {
    await press(page);
    const { own, save } = form(page), out = own.getByRole("button", { name: "Cancelar" }), field = own.locator("input, textarea").first();
    await own.waitFor();
    for (const top of [0, DRAGGED]) {
      await keyboard(page, SEEN, top);
      await seen(page, { out, save, field }, top);
      await own.evaluate((node) => { node.scrollTop = node.scrollHeight; });
      await seen(page, { out, save }, top);
      await own.evaluate((node) => { node.scrollTop = 0; });
    }
    await out.click();
    await own.waitFor({ state: "detached" });
  });

  for (const [where, path] of [["Inicio", "/next/"], ["Piezas", "/next/estudio/"]]) open(`changes are asked for with the field and its buttons in one sight (${where})`, path, ".ok-row", async ({ page }) => {
    await page.locator(".ok-row-main", { hasText: "Carrusel Brisa Line 239 €" }).first().click();
    await page.evaluate(() => { const { focus } = HTMLElement.prototype; window.focused = []; HTMLElement.prototype.focus = function (how) { window.focused.push([this.tagName, how?.preventScroll ?? false]); focus.call(this, how); }; });
    await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).click();
    const own = page.locator(".ok-writes-in"), [field, send, out] = [await own.locator("textarea").boundingBox(), await own.locator("[type=submit]").boundingBox(), await own.getByRole("button", { name: "Cancelar" }).boundingBox()];
    // Safari puts the middle of the field in the middle of what is seen: what goes with it has to be near.
    const middle = field.y + field.height / 2, half = SEEN / 2;
    for (const [what, box] of Object.entries({ field, send, out })) assert.ok(box.y > middle - half && box.y + box.height < middle + half - ADDRESS, `${what} is seen with the field: ${JSON.stringify(box)}`);
    assert.deepEqual(await page.evaluate(() => window.focused.filter(([tag]) => tag === "TEXTAREA")), [["TEXTAREA", false]], "with preventScroll Safari leaves it under the keyboard");
  });

  open("the last result of a search is reached with the keyboard open, and closing it leaves the results", "/next/", ".ok-row", async ({ page }) => {
    await page.locator("[data-ok-search-open]").click();
    const panel = page.locator("[data-ok-search-panel]"), box = page.locator("[data-ok-search-input]"), options = panel.locator(".ok-search-option");
    await box.fill("a");
    await box.fill("mo");
    await options.first().waitFor();
    for (const top of [0, DRAGGED]) {
      await keyboard(page, SEEN, top);
      await options.last().evaluate((node) => node.closest("[data-ok-search-panel]").scrollTo(0, 99_999));
      await seen(page, { box, last: options.last() }, top);
    }
    await keyboard(page);
    await box.evaluate((node) => node.blur());
    assert.equal(await panel.isVisible(), true, "the keyboard has gone and the results are still there");
    await page.locator(".ok-crown").dispatchEvent("pointerdown");
    assert.equal(await panel.isVisible(), false, "a finger outside closes them");
  });

  open("on its side, with a hand of height, there is still the field and its button", "/next/?nuevo=1", ".ok-new", async ({ page }) => {
    const { own, save } = form(page), title = own.getByLabel("Qué hay que hacer"), low = 150;
    await title.focus();
    await keyboard(page, low);
    for (const one of [save, title]) { const box = await one.boundingBox(); assert.ok(box.y >= 0 && box.y + box.height <= low, JSON.stringify(box)); }
    assert.equal((await own.boundingBox()).width, 874);
  }, { width: 874, height: 360 });
});
