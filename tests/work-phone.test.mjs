// Writing on an iPhone. Its keyboard covers the lower half of the page without making it shorter, and Safari floats its
// address over the last line that is left: no engine on Linux does either, so the sizes measured on an iPhone 17 with
// iOS 26.4 are given to the page here. What Safari itself draws is only seen on a phone.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";
import { inLines } from "../src/frame-person.mjs";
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

  open("a new client can be written with the phone keyboard open", "/next/clientes/?rol=admin", ".ok-client", async ({ page }) => {
    await page.getByRole("button", { name: "Nuevo cliente" }).click();
    const field = page.getByLabel("Nombre del cliente");
    await field.fill("Taller Luz");
    await keyboard(page, SEEN, 0);
    await seen(page, { field }, 0);
    await page.getByLabel("Qué es").fill("Taller");
    await keyboard(page);
    assert.equal(await field.inputValue(), "Taller Luz");
    await page.getByRole("button", { name: "Dejarlo" }).click();
  });

  const DIALOGS = {
    "an invitation": ["/equipo/?rol=admin", ".adm-row", (page) => page.getByRole("button", { name: "Invitar" }).first().click()],
    "a problem": ["/next/incidencias/?rol=admin", ".ok-band", (page) => page.getByRole("button", { name: "Contar un problema" }).first().click()],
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
    // Under the form and through the edges of the keyboard, its own ground is seen and not the page behind.
    await keyboard(page, SEEN);
    const under = () => page.screenshot({ clip: { x: 0, y: SEEN, width: PAGE.width, height: PAGE.height - SEEN }, animations: "disabled" }), behind = await under();
    await page.evaluate(() => { document.querySelector(".ok-frame").style.visibility = "hidden"; });
    assert.ok(behind.equals(await under()), "the page behind is not seen");
    await out.click();
    await own.waitFor({ state: "detached" });
  });

  open("the search takes the whole phone, its last result is reached with the keyboard open, and closing the keyboard leaves it there", "/next/?rol=admin", ".ok-row", async ({ page, quiet }) => {
    const clients = Array.from({ length: 6 }, (_, i) => ({ tipo: "cliente", id: `c${i}`, titulo: `Cliente inventado ${i + 1}`, url: `/anuncios/?cliente=c${i}` }));
    await page.route("**/api/bff/v1/buscar?*", (route) => route.fulfill({ json: { schema_version: "oiksys-busqueda.v1", fuentes: [{ fuente: "clientes", estado: "ok", resultados: clients }, { fuente: "herramientas", estado: "ok", resultados: [] }] } }));
    await page.locator("[data-ok-search-open]").click();
    const panel = page.locator("[data-ok-search-panel]"), box = page.locator("[data-ok-search-input]"), options = panel.locator(".ok-search-option");
    await box.fill("inventado");
    await options.filter({ hasText: "Cliente inventado 6" }).waitFor({ state: "attached" });
    // The help and the clients answer later, and what comes with them moves the list after it has been taken to its end.
    await quiet();
    for (const top of [0, DRAGGED]) {
      await keyboard(page, SEEN, top);
      await options.last().evaluate((node) => node.closest("[data-ok-search-panel]").scrollTo(0, 99_999));
      await seen(page, { box, last: options.last() }, top);
    }
    await keyboard(page);
    await box.evaluate((node) => node.blur());
    assert.equal(await panel.isVisible(), true, "the keyboard has gone and the results are still there");
    const { x, y, width, height } = await page.locator("[data-ok-search-layer]").boundingBox(), screen = page.viewportSize();
    assert.deepEqual([x, y, width, height], [0, 0, screen.width, screen.height]);
    await page.locator("[data-ok-search-close]").click();
    assert.equal(await panel.isVisible(), false, "its button closes it");
  });

  open("in the application installed on a phone, the title does not go under the clock when the page moves", "/next/", ".ok-row", async ({ page }) => {
    if (!name.startsWith("chromium")) return; // Only Chromium can be told how much the camera and the clock take.
    const own = await page.context().newCDPSession(page), CLOCK = 62;
    await own.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: CLOCK, bottom: 34 } });
    const top = () => page.evaluate((middle) => { const { top } = document.querySelector(".ok-band-title").getBoundingClientRect(); return { top, over: document.elementFromPoint(200, middle)?.closest(".ok-crown, .ok-band")?.classList[0] ?? null }; }, CLOCK / 2);
    assert.ok((await top()).over, "at the start, the crown goes over the page");
    // As long as it takes to move: how many rows Inicio has depends on what has answered by now.
    await page.evaluate(() => { document.querySelector("#ok-main").style.minHeight = "2000px"; scrollTo(0, 400); });
    assert.equal(await page.evaluate(() => scrollY), 400);
    const moved = await top();
    assert.ok(moved.top >= CLOCK, `the title is at ${moved.top}`);
    assert.match(moved.over ?? "", /^ok-(crown|band)$/, "no row is seen behind the clock");
  });

  // Upright, the clock and the camera take the top and the line of the system the bottom; on its side, both edges.
  const UPRIGHT = { top: 62, bottom: 34 }, TURNED = { left: 62, right: 62, bottom: 20 };
  for (const [how, viewport, insets, opened] of [["upright", PAGE, UPRIGHT], ["on its side", { width: 874, height: 402 }, TURNED], ["on its side with something open", { width: 874, height: 402 }, TURNED, true]]) open(`in the application installed on a phone, the logo, the name, the company and the account are seen from the start (${how})`, "/next/", ".ok-row", async ({ page }) => {
    if (!name.startsWith("chromium")) return; // Only Chromium can be told how much the camera and the clock take.
    const own = await page.context().newCDPSession(page), { top: clock = 0, left = 0, right = 0 } = insets;
    await own.send("Emulation.setSafeAreaInsetsOverride", { insets });
    // A press just as the list moves does nothing (`settling`): it is given once everything is in its place.
    if (opened) { await page.waitForLoadState("networkidle"); await page.waitForTimeout(400); await page.locator(".ok-row-main").first().click(); await page.waitForSelector("[data-ok-open] .ok-lead"); await page.evaluate(() => scrollTo(0, 0)); }
    const parts = { logo: ".ok-brand-mark", name: ".ok-brandset", company: ".ok-brand-company", account: ".ok-avatar" };
    const look = (y) => page.evaluate(([y, parts, clock]) => {
      scrollTo(0, y);
      const at = (x, y) => document.elementFromPoint(x, y), whole = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(), over = at((left + right) / 2, (top + bottom) / 2); return { left, top, right, seen: Boolean(over && (node.contains(over) || over.contains(node)) && over.closest(".ok-crown")) }; };
      const bare = []; for (let high = 4; high < clock; high += 8) for (const x of [20, 130, 200, 380]) if (!at(x, high)?.closest(".pr-strip, .ok-crown, .ok-band")) bare.push([x, high]);
      return { bare, parts: Object.fromEntries(Object.entries(parts).map(([what, one]) => [what, whole(document.querySelector(`.ok-crown ${one}`))])) };
    }, [y, parts, clock]);
    const start = await look(0);
    for (const [what, { left: from, right: to, seen }] of Object.entries(start.parts)) assert.ok(seen && from >= left && to <= viewport.width - right, `${what} is seen: ${JSON.stringify(start.parts[what])}`);
    if (!clock) return;
    for (const y of [0, 20, 44, 60, 80, 96, 140, 400]) {
      const { bare, parts } = await look(y);
      assert.deepEqual(bare, [], `with ${y}, nothing of the page is seen under the clock`);
      for (const [what, { top }] of Object.entries(parts)) assert.ok(top >= clock, `with ${y}, the clock is not over ${what}: ${top}`);
    }
  }, viewport);

  open("a long name in the bar stays inside it, no word of it is broken, each line that does not fit ends in «…», and it is still said whole", "/next/", ".ok-row", async ({ page }) => {
    const link = page.locator(".ok-bar a").nth(1), bar = await page.locator(".ok-bar").boundingBox(), one = await link.locator("> span").boundingBox();
    for (const [name, lines, cut] of [["Reservas", 1, [false]], ["Comercializadoras", 1, [true]], ["Explotaciones agrarias", 2, [false, false]], ["Comercializadoras de productos médicos", 2, [true, true]]]) {
      await link.locator("> span").evaluate((node, inside) => { node.innerHTML = inside; }, inLines(name));
      const seen = await link.locator("> span > span").evaluateAll((all) => all.map((node) => { const { textOverflow, whiteSpace } = getComputedStyle(node), { top } = node.getBoundingClientRect(); return { top, cut: node.scrollWidth > node.clientWidth, dots: textOverflow === "ellipsis" && whiteSpace === "nowrap" }; }));
      assert.equal(new Set(seen.map(({ top }) => top)).size, lines, `the lines of «${name}»`);
      assert.deepEqual(seen.map(({ cut }) => cut), cut, `what is cut of «${name}»`);
      assert.ok(seen.every(({ dots }) => dots), name);
      assert.ok(Math.abs((await link.locator("> span").boundingBox()).height - lines * one.height) <= 1, `how high «${name}» is`);
      for (const part of ["svg", "> span"]) { const box = await link.locator(part).boundingBox(); assert.ok(box.y >= bar.y && box.y + box.height <= bar.y + bar.height, `${part} of «${name}» is in the bar`); }
      assert.equal(await page.locator(".ok-bar").getByRole("link", { name, exact: true }).count(), 1);
    }
  });

  open("what goes up never passes under the clock: Safari covers that only over something wide that stays at the top", "/next/", ".ok-row", async ({ page }) => {
    // Safari looks at the middle of the first line of the page for something fixed or sticky with its own ground.
    const at = (y) => page.evaluate((y) => {
      scrollTo(0, y);
      const wide = (node) => { const { position, backgroundColor } = getComputedStyle(node); return /fixed|sticky/.test(position) && node.getBoundingClientRect().width >= innerWidth * 0.9 && backgroundColor !== "rgba(0, 0, 0, 0)"; };
      let node = document.elementFromPoint(innerWidth / 2, 4);
      while (node && !wide(node)) node = node.parentElement;
      const { top } = document.querySelector(".ok-crown .ok-brand").getBoundingClientRect();
      return { over: node?.classList[0] ?? null, top };
    }, y);
    await page.evaluate(() => { document.querySelector("#ok-main").style.minHeight = "2000px"; });
    const seen = [];
    for (const y of [0, 10, 26, 40, 52, 60, 90, 300]) {
      const { over, top } = await at(y);
      assert.ok(top >= 0, `the name of the application stays whole: ${top} with ${y}`);
      seen.push(over);
    }
    assert.deepEqual([...new Set(seen)], ["ok-crown", "ok-band"], seen.join());
    // What opens from the first line is over the band.
    await at(0);
    await page.locator(".ok-crown summary").click();
    assert.ok(await page.locator(".ok-crown .ok-who-menu a").evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + width / 2, top + height / 2)); }));
  });

  open("a form is seen from its beginning, though Safari moves it while the keyboard comes up", ...DIALOGS["a new client"].slice(0, 2), async ({ page }) => {
    await DIALOGS["a new client"][2](page);
    const { own } = form(page);
    await own.locator("input").first().focus();
    // Safari moves it before the keyboard says that it is open, and again just after.
    const push = (says) => page.evaluate((says) => { const own = document.querySelector(".ok-writes"), move = () => { own.style.paddingBottom = "60rem"; own.scrollTop = 63; return own.scrollTop; }; if (says) visualViewport.addEventListener("resize", () => { window.found = own.scrollTop; move(); }, { once: true }); return move(); }, says);
    assert.equal(await push(true), 63);
    await keyboard(page, SEEN);
    assert.equal(await page.evaluate(() => window.found), 0);
    await page.waitForFunction(() => document.querySelector(".ok-writes").scrollTop === 0);
    // After that, whoever moves it is a person.
    await push(false);
    await page.waitForTimeout(700);
    assert.equal(await own.evaluate((node) => node.scrollTop), 63);
  });

  open("no field makes Safari bring the page closer, and what the browser paints is of the mode that was chosen", "/next/?rol=admin", ".ok-row", async ({ page, origin }) => {
    for (const path of ["/next/", "/next/clientes/", "/next/guias/", "/next/perfil/", "/equipo/"]) {
      await page.goto(origin + path);
      await page.waitForLoadState("networkidle");
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-work :is(input:not([type=checkbox], [type=radio]), select, textarea)")].filter((one) => parseFloat(getComputedStyle(one).fontSize) < 15).map((one) => one.outerHTML.slice(0, 90))), [], path);
    }
    for (const mode of ["light", "dark"]) {
      await page.evaluate((to) => { globalThis.oiksysTheme.set({ mode: to }); document.body.hidden = true; }, mode);
      assert.deepEqual(await page.evaluate(() => { const root = getComputedStyle(document.documentElement); return [root.colorScheme.replace(/ ?only ?/, ""), root.backgroundColor === getComputedStyle(document.body).backgroundColor]; }), [mode, true]);
    }
  });

  // Under 720 px what is open takes the whole page. The bar goes, or stays where there is nothing to press at the foot:
  // then it has its own place at the left, and is not over the way back nor over what is read.
  const NARROW = { width: 664, height: 390 };
  /** @returns where the bar ends (0 when there is none) and where what is open begins, from the camera. */
  const placed = async (page) => {
    const edge = name.startsWith("chromium") ? 47 : 0; // Only Chromium can be told how much the camera takes.
    if (edge) await (await page.context().newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: { left: edge, right: edge, bottom: 21 } });
    return async (what) => {
      await page.waitForSelector(".ok-panel-title");
      const { bar, from, back, wide } = await page.evaluate(() => {
        const box = (one) => document.querySelector(one).getBoundingClientRect(), way = box("[data-ok-back]"), over = document.elementFromPoint((way.left + way.right) / 2, (way.top + way.bottom) / 2);
        return { bar: box(".ok-bar").right, from: Math.min(way.left, box(".ok-panel-title").left), back: Boolean(over?.closest("[data-ok-back]")), wide: document.documentElement.scrollWidth - innerWidth };
      });
      assert.ok(back, `${what}: nothing is over the way back`);
      assert.ok(from >= (bar || edge) && from <= (bar || edge) + 24, `${what}: it begins at ${from}, and the bar ends at ${bar}`);
      assert.ok(wide <= 0, `${what}: nothing goes out at the side`);
      return bar > 0;
    };
  };
  open("on its side, the bar is not over a person nor over a setting", "/equipo/?rol=admin", ".adm-row", async ({ page, origin }) => {
    const look = await placed(page), stays = new Set(), hrefs = () => page.locator(".ok-list-area a[href*='abre=']").evaluateAll((all) => [...new Set(all.map((one) => one.getAttribute("href")))]);
    const some = (await hrefs()).slice(0, 2);
    await page.goto(`${origin}/equipo/?rol=admin&ver=ajustes`);
    await page.locator(".ok-row-main[href*='abre=']").first().waitFor();
    some.push(...await hrefs());
    for (const href of some) { await page.goto(new URL(href, `${origin}/equipo/`).href); stays.add(await look(href)); }
    assert.equal(stays.size, 2, "with something to press at the foot, and without it");
  }, NARROW);

  // The two heights that the keyboard leaves with the phone on its side, in Safari and in the installed application: what
  // the browser says and what there is.
  const SIDE = { width: 874, height: 360 }, STRIPS = [62, 126], FREE = 72, free = (low) => Math.max(low, FREE);
  /** An iPhone takes the focus from the field with the finger already on the button: the keyboard closes, and only then the press arrives. */
  const pressLate = async (page, button) => {
    await page.evaluate(() => addEventListener("focusout", () => { for (const name of ["height", "offsetTop"]) delete visualViewport[name]; visualViewport.dispatchEvent(new Event("resize")); }));
    const { x, y, width, height } = await button.boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2, { delay: 60 });
  };
  /** The field and the button that saves, whole in the strip, in one line and with nothing over them. */
  const inOneLine = async (field, save, low, top, what) => {
    const [own, button] = [await field.boundingBox(), await save.boundingBox()];
    for (const box of [own, button]) assert.ok(box.y >= top && box.y + box.height <= top + free(low), `${what}, whole in ${free(low)} px from ${top}: ${JSON.stringify([own, button])}`);
    assert.ok(own.x + own.width < button.x, `${what} is not under the button: ${JSON.stringify([own, button])}`);
    assert.ok(own.width > 120 && button.height >= 44, `${what} and the button have room: ${JSON.stringify([own, button])}`);
    for (const one of [field, save]) assert.ok(await one.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(), over = document.elementFromPoint(left + width / 2, top + height / 2); return node.contains(over); }), `nothing is over ${what}`);
  };

  for (const [what, [path, ready, press]] of Object.entries(DIALOGS)) open(`on its side, each field of ${what} is in one line with its button, and it is sent though the keyboard closes under the finger`, path, ready, async ({ page, writes }) => {
    await press(page);
    const { own, save } = form(page), fields = own.locator("input:not([type=checkbox], [type=radio]), select, textarea");
    await own.waitFor();
    for (const low of STRIPS) for (const field of await fields.all()) {
      await field.focus();
      await keyboard(page, low);
      await inOneLine(field, save, low, 0, await field.evaluate((node) => node.outerHTML.slice(0, 60)));
    }
    // It is only seen that it goes: nothing is kept in the example, which is the same for every test.
    await page.route("**/api/**", (route) => (route.request().method() === "GET" ? route.fallback() : route.abort()));
    const address = own.locator("input[type=email]");
    if (await address.count()) { await address.fill("inventado@ejemplo.example"); await own.locator("select").selectOption({ index: 1 }); }
    await fields.first().fill("Inventado");
    await fields.first().focus();
    await keyboard(page, STRIPS[0]);
    // It falls almost where the press that opened the form did, and in the half second that follows it would be the second one of that press (twice.js).
    await page.waitForTimeout(600);
    // Until it has been cut: a page that is closed before lets it go, and the next browser finds that client already there.
    await Promise.all([page.waitForEvent("requestfailed", (one) => one.method() === "POST"), pressLate(page, save)]);
    assert.equal(writes.length, 1, writes.join());
  }, SIDE);
});
