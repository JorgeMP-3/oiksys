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
    // What is said of it ends where the text of the page does.
    await page.locator(".ok-done-why").click();
    const said = await page.locator(".ok-done-needs").boundingBox();
    assert.equal(Math.round(said.x + said.width), PAGE.width - 16);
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
    "a new client": ["/next/clientes/?rol=admin", ".ok-client", (page) => page.getByRole("button", { name: "Nuevo cliente" }).click()],
    "a problem": ["/next/incidencias/?rol=admin", ".ok-band", (page) => page.getByRole("button", { name: "Contar un problema" }).first().click()],
    "an invitation": ["/equipo/?rol=admin", ".adm-row", (page) => page.getByRole("button", { name: "Invitar" }).first().click()],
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

  for (const [where, path] of [["Inicio", "/next/"], ["Piezas", "/next/estudio/"]]) open(`changes are asked for with the field and its buttons in one sight (${where})`, path, ".ok-row", async ({ page }) => {
    await page.locator(".ok-row-main", { hasText: "Carrusel Escapada Salina 239 €" }).first().click();
    await page.evaluate(() => { const { focus } = HTMLElement.prototype; window.focused = []; HTMLElement.prototype.focus = function (how) { window.focused.push([this.tagName, how?.preventScroll ?? false]); focus.call(this, how); }; });
    await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).click();
    const own = page.locator(".ok-writes-in"), [field, send, out] = [await own.locator("textarea").boundingBox(), await own.locator("[type=submit]").boundingBox(), await own.getByRole("button", { name: "Cancelar" }).boundingBox()];
    // Safari puts the middle of the field in the middle of what is seen: what goes with it has to be near.
    const middle = field.y + field.height / 2, half = SEEN / 2;
    for (const [what, box] of Object.entries({ field, send, out })) assert.ok(box.y > middle - half && box.y + box.height < middle + half - ADDRESS, `${what} is seen with the field: ${JSON.stringify(box)}`);
    assert.deepEqual(await page.evaluate(() => window.focused.filter(([tag]) => tag === "TEXTAREA")), [["TEXTAREA", false]], "with preventScroll Safari leaves it under the keyboard");
  });

  open("the last result of a search is reached with the keyboard open, and closing it leaves the results", "/next/?rol=admin", ".ok-row", async ({ page }) => {
    const clients = Array.from({ length: 9 }, (_, i) => ({ tipo: "cliente", id: `c${i}`, titulo: `Cliente inventado ${i + 1}`, url: `/anuncios/?cliente=c${i}` }));
    await page.route("**/api/bff/v1/buscar?*", (route) => route.fulfill({ json: { schema_version: "oiksys-busqueda.v1", fuentes: [{ fuente: "clientes", estado: "ok", resultados: clients }, { fuente: "herramientas", estado: "ok", resultados: [] }] } }));
    await page.locator("[data-ok-search-open]").click();
    const panel = page.locator("[data-ok-search-panel]"), box = page.locator("[data-ok-search-input]"), options = panel.locator(".ok-search-option");
    await box.fill("inventado");
    await options.filter({ hasText: "Cliente inventado 9" }).waitFor({ state: "attached" });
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

  open("in the application installed on a phone, the title does not go under the clock when the page moves", "/next/", ".ok-row", async ({ page }) => {
    if (!name.startsWith("chromium")) return; // Only Chromium can be told how much the camera and the clock take.
    const own = await page.context().newCDPSession(page), CLOCK = 62;
    await own.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: CLOCK, bottom: 34 } });
    const top = () => page.evaluate((middle) => { const { top } = document.querySelector(".ok-band-title").getBoundingClientRect(); return { top, over: document.elementFromPoint(200, middle)?.closest(".pr-strip, .ok-crown, .ok-band")?.classList[0] ?? null }; }, CLOCK / 2);
    assert.ok((await top()).over, "at the start, what goes over the page: the strip of the example or the crown");
    await page.evaluate(() => scrollTo(0, 400));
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
    if (opened) { await page.locator(".ok-row-main").first().click(); await page.waitForSelector(".ok-panel"); await page.evaluate(() => scrollTo(0, 0)); }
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

  open("a long name in the bar stays inside it, no letter of it is left alone, and it is still said whole", "/next/", ".ok-row", async ({ page }) => {
    const link = page.locator(".ok-bar a").nth(1), bar = await page.locator(".ok-bar").boundingBox(), high = () => link.locator("span").evaluate((node) => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)));
    for (const [name, lines] of [["Comercializadoras", 1], ["Comercializadoras de productos médicos", 2]]) {
      await link.locator("span").evaluate((node, text) => { node.textContent = text; }, name);
      assert.equal(await high(), lines, name);
      for (const part of ["svg", "span"]) { const box = await link.locator(part).boundingBox(); assert.ok(box.y >= bar.y && box.y + box.height <= bar.y + bar.height, `${part} of «${name}» is in the bar`); }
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
      const strip = document.querySelector(".pr-strip")?.getBoundingClientRect().bottom ?? 0, { top } = document.querySelector(".ok-crown .ok-brand").getBoundingClientRect();
      return { over: node?.classList[0] ?? null, strip, top };
    }, y);
    const { strip } = await at(0), seen = [];
    for (const y of [0, 10, 26, 40, 52, 60, 90, 300]) {
      const { over, top } = await at(strip + y);
      assert.ok(top >= 0, `the name of the application stays whole: ${top} with ${y}`);
      seen.push(over);
    }
    assert.deepEqual([...new Set(seen)], ["ok-crown", "ok-band"], seen.join());
    // What opens from the first line is over the band.
    await at(0);
    await page.locator(".ok-crown summary").click();
    assert.ok(await page.locator(".ok-crown .ok-who-menu a").evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + width / 2, top + height / 2)); }));
  });

  open("a form opened by its address is seen from its beginning, though Safari moves it while the keyboard comes up", "/next/?nuevo=1", ".ok-new", async ({ page }) => {
    const { own } = form(page), title = own.getByLabel("Qué hay que hacer");
    await title.focus();
    // Safari moves it before the keyboard says that it is open, and again just after.
    const push = (says) => page.evaluate((says) => { const own = document.querySelector(".ok-writes"), move = () => { own.style.paddingBottom = "60rem"; own.scrollTop = 63; return own.scrollTop; }; if (says) visualViewport.addEventListener("resize", () => { window.found = own.scrollTop; move(); }, { once: true }); return move(); }, says);
    assert.equal(await push(true), 63);
    await keyboard(page, SEEN);
    assert.equal(await page.evaluate(() => window.found), 0);
    await page.waitForFunction(() => document.querySelector(".ok-writes").scrollTop === 0, null, { timeout: 5000 });
    // After that, whoever moves it is a person.
    await push(false);
    await page.waitForTimeout(700);
    assert.equal(await own.evaluate((node) => node.scrollTop), 63);
  });

  open("the key of the keyboard does not change the company for everybody", "/next/empresa/?rol=admin", ".ok-company", async ({ page, writes }) => {
    const name = page.locator(".ok-company input[type=text]").first(), save = page.locator("[data-ok-action]");
    await name.click();
    await keyboard(page, SEEN, DRAGGED);
    await name.fill("Otra empresa inventada");
    await seen(page, { save }, DRAGGED);
    await name.press("Enter");
    // How it would be left is asked for with each letter. Nothing else is sent.
    assert.deepEqual([writes.filter((path) => !path.endsWith("/preview")), await name.evaluate((node) => node === document.activeElement)], [[], false]);
  });

  open("in the filters of the pieces everything that is pressed is as high, with the same room between them", "/next/estudio/", ".ok-row", async ({ page }) => {
    await page.getByRole("button", { name: /^Filtrar/ }).click();
    const own = page.getByRole("dialog");
    await own.getByLabel("Periodo").selectOption("own");
    const { heights, gaps, spare, looks } = await own.evaluate((box) => {
      const high = (node) => Math.round(node.getBoundingClientRect().height), form = box.querySelector("form"), of = (node) => node.getBoundingClientRect(), groups = [...box.querySelectorAll("fieldset, label")].filter((one) => !one.closest(".ok-fill-pair") || one.matches(":first-child")).map(of).sort((x, y) => x.top - y.top);
      return { heights: [...box.querySelectorAll("form :is(select, input, .pz-kinds, .ok-btn)")].map((one) => [one.className || one.tagName, high(one)]), gaps: groups.slice(1).map((one, i) => Math.round(one.top - groups[i].bottom)),
        spare: Math.round(of(form).top - of(box.querySelector("h2")).bottom), looks: [...box.querySelectorAll("select, input")].map((one) => getComputedStyle(one).appearance) };
    });
    assert.deepEqual(heights.filter(([, height]) => height !== 44), [], "44 px each");
    assert.equal(new Set(gaps).size, 1, `the same room between them: ${gaps}`);
    assert.ok(spare <= 16, `nothing empty under the title: ${spare}`);
    // With its own look, a list on an iPhone is 29 px high, whatever is said here.
    assert.deepEqual([...new Set(looks)], ["none"]);
  });

  open("no field makes Safari bring the page closer, and what the browser paints is of the mode that was chosen", "/next/?rol=admin", ".ok-row", async ({ page, origin }) => {
    for (const path of ["/next/?nuevo=1", "/next/clientes/", "/next/estudio/", "/next/resultados/", "/next/empresa/", "/next/webs/", "/equipo/"]) {
      await page.goto(origin + path);
      await page.waitForLoadState("networkidle");
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-work :is(input:not([type=checkbox], [type=radio]), select, textarea)")].filter((one) => parseFloat(getComputedStyle(one).fontSize) < 15).map((one) => one.outerHTML.slice(0, 90))), [], path);
    }
    for (const mode of ["light", "dark"]) {
      await page.evaluate((to) => { globalThis.oiksysTheme.set({ mode: to }); document.body.hidden = true; }, mode);
      assert.deepEqual(await page.evaluate(() => { const root = getComputedStyle(document.documentElement); return [root.colorScheme.replace(/ ?only ?/, ""), root.backgroundColor === getComputedStyle(document.body).backgroundColor]; }), [mode, true]);
    }
  });

  open("behind the address of Safari, an open item goes on with its own ground, and the list has the one of the page", "/next/clientes/?rol=admin", ".ok-row", async ({ page }) => {
    // Nothing fixed is at the foot then, so Safari shows there the ground of the document. The strip itself is only seen on an iPhone.
    const grounds = () => page.evaluate(() => {
      const of = (node) => getComputedStyle(node).backgroundColor;
      let seen = document.elementFromPoint(innerWidth / 2, innerHeight - 4);
      while (seen && of(seen) === "rgba(0, 0, 0, 0)") seen = seen.parentElement;
      return { root: of(document.documentElement), body: of(document.body), page: of(document.querySelector(".ok-page")), foot: seen && of(seen) };
    });
    for (const mode of ["light", "dark"]) {
      await page.evaluate((to) => globalThis.oiksysTheme.set({ mode: to }), mode);
      const list = await grounds();
      assert.equal(list.root, list.body, mode);
      assert.notEqual(list.root, list.page, mode);
      await page.locator(".ok-row-main").first().click();
      await page.locator(".ok-panel").waitFor();
      const open = await grounds();
      assert.deepEqual([open.root, open.body, open.foot], [open.page, open.page, open.page], mode);
      await page.locator("[data-ok-back]").first().click();
      await page.locator(".ok-panel").waitFor({ state: "detached" });
      assert.deepEqual(await grounds(), list, mode);
    }
  });

  // The two heights that the keyboard leaves with the phone on its side, in Safari and in the installed application: what
  // the browser says and what there is.
  const SIDE = { width: 874, height: 360 }, STRIPS = [62, 126], FREE = 72, free = (low) => Math.max(low, FREE);
  /** While its keyboard comes up, Safari forgets what a form is scrolled to: here it is never done. */
  const unscrolled = (page) => page.evaluate(() => { const { get, set } = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop"); Object.defineProperty(Element.prototype, "scrollTop", { configurable: true, get, set(to) { if (!this.matches(".ok-writes, .ok-writes-in")) set.call(this, to); } }); });
  /** An iPhone takes the focus from the field with the finger already on the button: the keyboard closes, and only then the press arrives. */
  const pressLate = async (page, button) => {
    await page.evaluate(() => addEventListener("focusout", () => { for (const name of ["height", "offsetTop"]) delete visualViewport[name]; visualViewport.dispatchEvent(new Event("resize")); }));
    const { x, y, width, height } = await button.boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2, { delay: 60 });
  };
  /** Safari cuts what is fixed at the edges of a box with its own scroll, and no engine on Linux does: there must be none around. */
  const cutting = (own) => own.evaluate((node) => { const cut = []; for (let box = node.parentElement; box && box !== document.body; box = box.parentElement) if (getComputedStyle(box).overflow !== "visible") cut.push(box.className); return cut; });
  /** The field and the button that saves, whole in the strip, in one line and with nothing over them. */
  const inOneLine = async (field, save, low, top, what) => {
    const [own, button] = [await field.boundingBox(), await save.boundingBox()];
    for (const box of [own, button]) assert.ok(box.y >= top && box.y + box.height <= top + free(low), `${what}, whole in ${free(low)} px from ${top}: ${JSON.stringify([own, button])}`);
    assert.ok(own.x + own.width < button.x, `${what} is not under the button: ${JSON.stringify([own, button])}`);
    assert.ok(own.width > 120 && button.height >= 44, `${what} and the button have room: ${JSON.stringify([own, button])}`);
    for (const one of [field, save]) assert.ok(await one.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(), over = document.elementFromPoint(left + width / 2, top + height / 2); return node.contains(over); }), `nothing is over ${what}`);
  };

  for (const low of STRIPS) open(`with the phone on its side and ${low} px in sight, whoever writes sees what they write and saves it`, "/next/?nuevo=1", ".ok-new", async ({ page }) => {
    const { own, save } = form(page), title = own.getByLabel("Qué hay que hacer");
    // What arrives late moves the list behind, and it is not what is tried here.
    await page.waitForLoadState("networkidle");
    await unscrolled(page);
    await title.focus();
    await keyboard(page, low);
    await inOneLine(title, save, low, 0, "the title");
    // The arrows of the keyboard only go to a field that is inside the form, which goes on under the keyboard.
    const [whole, next] = [await own.boundingBox(), await own.getByLabel("Cliente").boundingBox()];
    assert.deepEqual([whole.width, whole.height], [SIDE.width, SIDE.height]);
    assert.ok(next.y >= FREE && next.y + next.height <= SIDE.height, `the next field is not seen in half: ${JSON.stringify(next)}`);
    // Just turned, Safari says that less is seen than there is.
    await keyboard(page, 34);
    await inOneLine(title, save, 62, 0, "the title, with 34 px said");
    await keyboard(page, low);
    // The arrows of the keyboard go to the next field, and a finger can have taken the page down.
    for (const [name, top] of [["Cliente", 0], ["Para cuándo", 0], ["Quién lo hace", 120], ["Qué hay que hacer", 120]]) {
      await keyboard(page, low, top);
      await own.getByLabel(name).focus();
      await inOneLine(own.getByLabel(name), save, low, top, name);
    }
    // Turned with the keyboard open, and turned back.
    await page.setViewportSize(PAGE);
    await keyboard(page, SEEN);
    await seen(page, { out: own.getByRole("button", { name: "Inicio" }), save, title });
    await page.setViewportSize(SIDE);
    await keyboard(page, low);
    await inOneLine(title, save, low, 0, "the title, turned again");
    await title.fill("Llamar al rotulista");
    await pressLate(page, save);
    await own.waitFor({ state: "detached" });
    await page.getByText("Llamar al rotulista").first().waitFor({ state: "attached" });
  }, SIDE);

  for (const [what, [path, ready, press]] of Object.entries(DIALOGS)) open(`on its side, each field of ${what} is in one line with its button`, path, ready, async ({ page }) => {
    await press(page);
    const { own, save } = form(page), fields = own.locator("input:not([type=checkbox], [type=radio], [type=file]), select, textarea");
    await own.waitFor();
    for (const low of STRIPS) for (const field of await fields.all()) {
      await field.focus();
      await keyboard(page, low);
      await inOneLine(field, save, low, 0, await field.evaluate((node) => node.outerHTML.slice(0, 60)));
    }
  }, SIDE);

  for (const [where, path] of [["Inicio", "/next/"], ["Piezas", "/next/estudio/"]]) open(`on its side, changes are asked for in one line (${where})`, path, ".ok-row", async ({ page, writes }) => {
    await page.locator(".ok-row-main", { hasText: "Carrusel Escapada Salina 239 €" }).first().click();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).click();
    const own = page.locator(".ok-writes-in"), field = own.locator("textarea");
    await unscrolled(page);
    for (const [low, top] of [[62, 0], [62, 150], [126, 0]]) {
      await keyboard(page, low, top);
      await inOneLine(field, own.locator("[type=submit]"), low, top, "what has to change");
      assert.deepEqual(await cutting(own), []);
      const lines = await field.evaluate((node) => { const own = getComputedStyle(node); return (node.clientHeight - parseFloat(own.paddingTop) * 2) / parseFloat(own.lineHeight); });
      assert.ok(lines >= 2, `two lines of what is written are seen: ${lines}`);
    }
    await keyboard(page);
    assert.equal(await own.evaluate((node) => getComputedStyle(node).position), "static", "without the keyboard it is back in its place");
    const back = await field.boundingBox();
    assert.ok(back.y >= 0 && back.y + back.height <= SIDE.height, `and in sight: ${JSON.stringify(back)}`);
    // Not to the server, where the piece is the same for every test.
    await page.route("**/changes", (route) => route.fulfill({ json: {} }));
    await field.focus();
    await keyboard(page, 62);
    await field.fill("Falta el precio");
    await pressLate(page, own.locator("[type=submit]"));
    await own.waitFor({ state: "detached" });
    assert.equal(writes.length, 1, writes.join());
  }, SIDE);

  // On its side, the camera and the round corners leave 750 px of the 874.
  open("on its side with a piece open, the names of the steps of the pieces are inside their boxes", "/next/estudio/?rol=admin", ".pz-path button", async ({ page }) => {
    await page.locator(".ok-row-main").first().click();
    await page.waitForSelector(".ok-panel");
    const all = await page.locator(".pz-path button").evaluateAll((all) => all.map((one) => { const { width, right } = one.getBoundingClientRect(); return { name: one.textContent, width, over: Math.max(...[...one.children].map((part) => part.getBoundingClientRect().right)) - right }; }));
    assert.deepEqual(all.filter(({ width, over }) => !width || over > -4), []);
  }, { width: 750, height: 360 });

  open("on its side, nothing of the page stays over the name of the company", "/next/empresa/?rol=admin", ".ok-company", async ({ page }) => {
    const name = page.locator(".ok-company input[type=text]").first(), low = 62;
    await page.waitForLoadState("networkidle");
    await name.focus();
    await keyboard(page, low);
    // Safari brings by itself a field of the page: here it is done for it.
    await name.evaluate((node) => scrollBy(0, node.getBoundingClientRect().top - 9));
    const box = await name.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= low, JSON.stringify(box));
    assert.ok(await name.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2) === node; }));
  }, SIDE);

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
  open("on its side, the bar is not over an open client", "/next/clientes/?rol=admin", ".ok-client", async ({ page }) => {
    const look = await placed(page);
    await page.locator(".ok-client", { hasText: "Hotel Cala Surna" }).getByRole("link").first().click();
    assert.equal(await look("a client"), true, "the bar stays");
  }, NARROW);
  open("on its side, a to-do has the place that the bar leaves", "/next/", ".ok-row", async ({ page }) => {
    const look = await placed(page);
    await page.locator(".ok-row-main").first().click();
    assert.equal(await look("a to-do"), false);
  }, NARROW);
  open("on its side, the bar is not over a person nor over a setting", "/equipo/?rol=admin", ".adm-row", async ({ page, origin }) => {
    const look = await placed(page), stays = new Set(), hrefs = () => page.locator(".ok-list-area a[href*='abre=']").evaluateAll((all) => [...new Set(all.map((one) => one.getAttribute("href")))]);
    const some = (await hrefs()).slice(0, 2);
    await page.goto(`${origin}/equipo/?rol=admin&ver=ajustes`);
    await page.locator(".ok-row-main[href*='abre=']").first().waitFor();
    some.push(...await hrefs());
    for (const href of some) { await page.goto(new URL(href, `${origin}/equipo/`).href); stays.add(await look(href)); }
    assert.equal(stays.size, 2, "with something to press at the foot, and without it");
  }, NARROW);

  // The notice of what has just been done reaches the edge: under it there is no piece of the list, and it is beside the bar.
  for (const [what, viewport] of [["standing up", { width: 390, height: 844 }], ["on its side", { width: 844, height: 390 }], ["on its side, a small one", NARROW]])
    open(`${what}, nothing is seen under what has just been done`, "/next/?nuevo=1", ".ok-new", async ({ page }) => {
      const insets = viewport.width < viewport.height ? { bottom: 34 } : { left: 47, right: 47, bottom: 21 };
      if (name.startsWith("chromium")) await (await page.context().newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets });
      const { own, save } = form(page);
      await own.getByLabel("Qué hay que hacer").fill("Llamar al rotulista");
      await save.click();
      await page.waitForSelector(".ok-done");
      const { under, left, bar, words, camera } = await page.evaluate(() => {
        const place = document.querySelector(".ok-done"), box = place.getBoundingClientRect(), side = document.querySelector(".ok-bar").getBoundingClientRect(), beside = side.height > side.width;
        const at = document.elementFromPoint(innerWidth - 60, innerHeight - 2);
        return { under: at?.closest(".ok-done, .ok-bar") ? "" : at?.className, left: box.left, bar: beside ? side.right : 0, words: place.querySelector("b").getBoundingClientRect().left, camera: innerWidth - place.querySelector("div:last-of-type").getBoundingClientRect().right };
      });
      assert.equal(under, "");
      assert.ok(left >= bar, `it begins at ${left}, and the bar ends at ${bar}`);
      assert.ok(words >= bar + 8 && (!name.startsWith("chromium") || camera >= (insets.right ?? 0)), JSON.stringify({ words, bar, camera }));
    }, viewport);

  open("the sentence of the strip is read whole, also with letters twice as big", "/next/", ".ok-row", async ({ page }) => {
    for (const [width, letters] of [[320, "100%"], [390, "100%"], [390, "200%"], [320, "200%"]]) {
      await page.setViewportSize({ width, height: 664 });
      const { cut, above, below } = await page.evaluate((letters) => {
        document.documentElement.style.fontSize = letters;
        const said = document.querySelector(".pr-short"), own = said.getBoundingClientRect(), strip = said.closest(".pr-strip").getBoundingClientRect();
        return { cut: said.scrollWidth - said.clientWidth, above: own.top - strip.top, below: strip.bottom - own.bottom };
      }, letters);
      assert.ok(cut <= 0 && above >= 0 && below >= 0, `${width} px, ${letters}: ${JSON.stringify({ cut, above, below })}`);
    }
  });
});
