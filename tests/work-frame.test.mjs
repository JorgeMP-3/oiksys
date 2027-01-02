// The frame of the application, the same around every page: what the plan asks of each one (docs/interface-plan.md,
// «Checks that are the same for every piece»), in the example agency and in both engines.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

const PAGES = ["/next/", "/next/clientes/", "/next/todo/", "/next/perfil/", "/next/guias/"], WIDTHS = [1440, 1024, 768, 390];
const PHONE = {
  "/next/todo/": { title: "Aplicaciones" },
  "/next/clientes/": { title: "Clientes" },
  "/next/perfil/": { title: "inset(50%)" },
  "/next/guias/": { title: "inset(50%)", heading: "Ayuda" },
};
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

const connected = { id: "00000000-0000-4000-8000-000000000001", program: "Assistant", verified: false, goes_to: null,
  areas: { mcp: "read" }, allow_delete: false, created_at: 1800000000, last_used_at: null, connected: true, ended_at: null, ended_by: null };
const withAgents = (page, agents) => page.route("**/api/bff/v1/agents", route => route.fulfill({ json: {
  schema_version: "oiksys.bff-agents.v1", address: "https://agentes.example/mcp", may_connect: true, agents } }));

/** How well the names of the bar are read: their colour against the one most seen around their letters. Taken from a picture, because what is behind them is drawn by another part of the page. */
async function readInBar(page, blank) {
  const { box, names } = await page.evaluate(() => {
    const bar = document.querySelector(".ok-topbar"), { x, y, width, height } = bar.getBoundingClientRect();
    return { box: { x, y, width, height }, names: [...bar.querySelectorAll(".ok-topnav > ul > li > a, .ok-brand-company")].filter((one) => one.checkVisibility() && one.getBoundingClientRect().width > 1)
      .map((one) => { const at = one.getBoundingClientRect(); return { name: one.textContent.trim(), colour: getComputedStyle(one).color, at: [at.x - x, at.y - y, at.width, at.height] }; }) };
  });
  return blank.evaluate(async ({ picture, wide, names }) => {
    const image = new Image(), canvas = document.createElement("canvas");
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    Object.assign(canvas, { width: image.width, height: image.height });
    const pen = canvas.getContext("2d", { willReadFrequently: true }), scale = image.width / wide;
    const light = (rgb) => { const [r, g, b] = rgb.map((one) => one / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    pen.drawImage(image, 0, 0);
    return names.map(({ name, colour, at }) => {
      const seen = new Map(), { data } = pen.getImageData(...at.map((one) => Math.round(one * scale)));
      for (let i = 0; i < data.length; i += 4) { const key = [data[i], data[i + 1], data[i + 2]].join(); seen.set(key, (seen.get(key) ?? 0) + 1); }
      const ground = [...seen].sort((one, other) => other[1] - one[1])[0][0].split(",").map(Number), ink = document.createElement("canvas").getContext("2d");
      ink.fillStyle = colour;
      ink.fillRect(0, 0, 1, 1);
      const [more, less] = [light(ground), light([...ink.getImageData(0, 0, 1, 1).data].slice(0, 3))].sort((one, other) => other - one);
      return { name, contrast: Math.round((more + 0.05) / (less + 0.05) * 10) / 10 };
    });
  }, { picture: (await page.screenshot({ clip: box })).toString("base64"), wide: box.width, names });
}

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name.split(",")[0], { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-band" }, use));

    open("resizing an open search keeps its words, keyboard and way back to the button", "/equipo/", async ({ page }) => {
      const button = page.locator("[data-ok-search-open]"), field = page.locator("[data-ok-search-input]");
      await button.press("Enter");
      await field.fill("nortelia");
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await page.locator((width < 960 ? ".ok-bar" : ".ok-topbar") + " [data-ok-search-open]").waitFor();
        assert.deepEqual(await field.evaluate(node => [node.closest("dialog").matches(":modal"), document.activeElement === node, node.value]), [true, true, "nortelia"]);
      }
      await page.keyboard.press("Escape");
      await field.waitFor({ state: "hidden" });
      assert.ok(await button.evaluate(node => document.activeElement === node));
    });

    open("the title and the search are in the same place in every page and width, and nothing overflows", "/next/", async ({ page, origin }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const seen = [];
        for (const path of PAGES) {
          await page.goto(origin + path, { waitUntil: "load" });
          seen.push(await page.evaluate(() => {
            const box = (node) => { const { x, y } = node.getBoundingClientRect(); return [Math.round(x), Math.round(y)]; }, shown = document.querySelector("[data-ok-search-open]");
            const bar = Boolean(document.querySelector(".ok-topbar")) && innerWidth >= 960;
            // On a phone the names of Aplicaciones and Clientes are in their tabs, without an extra title below the brand.
            const tab = !bar && document.querySelector("[data-ok-applications], [data-ok-clients]");
            const profile = !bar && document.querySelector("[data-ok-profile]");
            const help = !bar && document.querySelector(".ok-help-lead h2");
            const clipped = bar && [...document.querySelectorAll(".ok-topnav a")].some(link => link.scrollWidth > link.clientWidth);
            const title = document.querySelector(bar ? ".ok-topnav a" : tab ? ".ok-bar [aria-current]" : ".ok-band-title");
            // The fourth name has to fit in the blue column of the directory, next to the brand.
            const compact = innerWidth === 1440 && document.querySelector("[data-ok-clients]") && document.querySelector(".ok-topnav li:nth-child(4)");
            if (compact) {
              let end = document.querySelector(".ok-topbar-main > .ok-brand").getBoundingClientRect().right;
              const gaps = [...document.querySelectorAll(".ok-topnav a")].map((link) => {
                const box = link.getBoundingClientRect(), style = getComputedStyle(link), gap = box.left + parseFloat(style.paddingLeft) - end;
                end = box.right - parseFloat(style.paddingRight);
                return Math.round(gap);
              });
              return { bar, clipped, title: { gaps, inside: end <= 652 }, search: Math.round(shown.getBoundingClientRect().y), wide: document.documentElement.scrollWidth - innerWidth };
            }
            // Ayuda puts its heading above the guides. Its duplicate in the band stays available to screen readers.
            const heading = help && help.getBoundingClientRect();
            const visible = heading && heading.top >= 0 && heading.bottom <= innerHeight && heading.height > 0;
            const label = profile || help ? getComputedStyle(title.closest(".ok-band")).clipPath : tab ? title.innerText : box(title);
            return { bar, clipped, title: label, ...(help && { heading: visible && help.innerText }), search: Math.round(shown.getBoundingClientRect().y), wide: document.documentElement.scrollWidth - innerWidth };
          }));
        }
        // The pages with the bar at the top are the same among them, and so are the ones with the menu at the side.
        for (const [i, one] of seen.entries()) {
          const first = seen.find(({ bar }) => bar === one.bar);
          const compact = width === 1440 && PAGES[i] === "/next/clientes/" && { title: { gaps: [24, 20, 20, 20], inside: true } };
          assert.deepEqual(one, { ...first, ...compact, ...(!one.bar && PHONE[PAGES[i]]), wide: 0, clipped: false }, `${PAGES[i]} at ${width}`);
        }
      }
    });

    open("a writing dialog keeps the page type, the whole title and the draft across widths", "/next/guias/?rol=admin#crear", async ({ page }) => {
      const dialog = page.getByRole("dialog", { name: "Contar un problema" }), field = dialog.getByLabel("Qué ha pasado");
      await field.fill("No me deja guardar");
      for (const [width, height, size, title, body] of [[3440, 1409, 1080, 66, 23], [1440, 900, 720, 38, 17], [390, 844, 390, 27, 17]]) {
        await page.setViewportSize({ width, height });
        assert.deepEqual(await dialog.evaluate((node) => {
          const head = node.querySelector("h2"), style = getComputedStyle(head), input = node.querySelector("textarea");
          return [node.offsetWidth, parseFloat(style.fontSize), parseFloat(getComputedStyle(input).fontSize), Number(style.fontWeight) >= 800, node.scrollWidth - node.clientWidth, getComputedStyle(node).borderRadius];
        }), [size, title, body, true, 0, "0px"], String(width));
        assert.equal(await field.inputValue(), "No me deja guardar");
      }
      await dialog.getByRole("button", { name: "Cancelar" }).click();
      await dialog.waitFor({ state: "detached" });
    });

    open("the bar starts at the tabs and only opening the agent asks for its last three activities", "/next/todo/", async ({ page, origin }) => {
      const agent = { id: "a", program: "Assistant" }, day = "2026-12-30";
      const lines = ["Uno", "Dos", "Tres", "Cuatro"].map((name, i) => ({
        day, agent, client: { id: name, name }, known: 1, questions: 0, last_at: day + "T0" + i + ":00:00Z",
      }));
      let asked = 0;
      await withAgents(page, [connected]);
      await page.route("**/api/bff/v1/agent-reads", route => {
        asked++;
        return route.fulfill({ json: { schema_version: "oiksys.agent-reads.v1", lines, total: lines.length } });
      });
      for (const width of [1280, 1440, 3440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(origin + "/equipo/?rol=admin");
        const start = node => Math.round(node.getBoundingClientRect().x + parseFloat(getComputedStyle(node).paddingLeft));
        assert.equal(await page.locator(".ok-topnav a").first().evaluate(start), await page.locator(".ok-views a").first().evaluate(start));
      }
      await page.locator(".ok-topbar-own[data-ok-view=arrived]").click();
      await page.waitForURL(origin + "/next/?ver=llegado");
      await page.goto(origin + "/next/todo/");
      const menu = page.locator(".ok-topbar .ok-agent-menu"), row = menu.locator("li"), mark = menu.locator(".is-agent");
      const colour = () => mark.evaluate(el => getComputedStyle(el).backgroundColor);
      const before = await colour();
      await mark.hover();
      assert.equal(await colour(), before);
      assert.equal(asked, 0);
      await mark.click();
      await row.nth(2).waitFor();
      assert.equal(asked, 1);
      assert.deepEqual((await row.allTextContents()).map(text => text.split(" ").at(-1)), ["Cuatro.", "Tres.", "Dos."]);
      assert.equal(await colour(), before);
      assert.equal(await menu.getByRole("link", { name: "Lo que ha hecho y lo que le dejas" }).getAttribute("href"), "/next/perfil/?ver=agente");
      await page.keyboard.press("Escape");
      await row.first().waitFor({ state: "detached" });
    });

    open("the phone agent and the company stay visible on the blue header", "/next/clientes/", async ({ page, origin }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator(".is-directory").waitFor();
      const colours = () => page.locator(".ok-crown").evaluate(header => {
        const company = getComputedStyle(header.querySelector(".ok-brand-company")), mark = getComputedStyle(header.querySelector(".is-agent"));
        return { bar: getComputedStyle(header).backgroundColor, name: company.color, piece: mark.color, square: mark.backgroundColor };
      });
      await withAgents(page, [connected]);
      const light = await colours();
      assert.equal(light.bar, light.piece);
      assert.equal(light.square, light.name);
      assert.notEqual(light.square, light.bar);
      await page.locator(".ok-crown .ok-agent-menu summary").click();
      assert.deepEqual(await colours(), light);
      await page.evaluate(() => { document.documentElement.dataset.okMode = "dark"; });
      const dark = await colours();
      assert.notEqual(dark.bar, dark.square);
      assert.notEqual(dark.piece, dark.square);
      await withAgents(page, []);
      await page.goto(origin + "/next/perfil/?rol=admin");
      await page.locator(".ok-crown .ok-agent-menu[data-ok-unconnected]").waitFor();
      const empty = await colours();
      assert.equal(empty.piece, empty.name);
      assert.equal(empty.square, "rgba(0, 0, 0, 0)");
    });

    open("enlarged phone text leaves the company and both menus in reach", "/next/clientes/", async ({ page }) => {
      await page.locator(".is-directory").waitFor();
      const crown = page.locator(".ok-crown");
      await page.evaluate(async () => { document.documentElement.style.fontSize = "200%"; await document.fonts.ready; });
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const fit = await crown.evaluate(header => {
          const box = selector => header.querySelector(selector).getBoundingClientRect();
          const company = header.querySelector(".ok-brand-company"), style = getComputedStyle(company);
          const name = company.getBoundingClientRect(), agent = box(".ok-agent-menu summary"), face = box(".ok-who summary");
          return {
            lines: Math.round(name.height / parseFloat(style.lineHeight)),
            clear: Math.max(name.right, box(".ok-brand-name").right) <= agent.left && agent.right <= face.left && face.right <= innerWidth,
            touch: Math.min(agent.width, agent.height, face.width, face.height),
          };
        });
        assert.ok(fit.clear && fit.touch >= 44 && fit.lines > 0 && fit.lines <= 3, JSON.stringify({ width, fit }));
        for (const selector of [".ok-agent-menu", ".ok-who"]) {
          await crown.locator(selector + " summary").click();
          const panel = crown.locator(selector + " .ok-who-menu");
          assert.ok(await panel.evaluate(node => node.getBoundingClientRect().left >= 0 && node.getBoundingClientRect().right <= innerWidth && node.scrollWidth <= node.clientWidth));
          await page.keyboard.press("Escape");
        }
      }
    });

    open("the agent mark follows the connections read on that page, which a page asks for once when its menu is opened", "/next/todo/", async ({ page, origin, quiet }) => {
      let asked = 0, agents = [], may = true;
      await page.route("**/api/bff/v1/agents", route => {
        asked++;
        return route.fulfill({ json: { schema_version: "oiksys.bff-agents.v1", address: "https://agentes.example/mcp", may_connect: may, agents } });
      });
      const mark = page.locator(".ok-topbar .ok-agent-menu"), outlined = mark.locator(".is-agent");
      await page.reload();
      await quiet();
      assert.equal(asked, 0, "a page that nobody has opened the menu of asks for nothing");
      await mark.locator("summary").click();
      await mark.getByRole("link", { name: "Conecta tu agente" }).waitFor();
      for (let n = 0; n < 2; n++) await mark.locator("summary").click();
      await quiet();
      assert.equal(asked, 1, "once for each page");
      asked = 0;
      await page.goto(origin + "/next/perfil/?ver=agente");
      await page.locator(".ok-topbar .ok-agent-menu[data-ok-unconnected]").waitFor();
      await mark.locator("summary").click();
      await mark.getByRole("link", { name: "Conecta tu agente" }).waitFor();
      assert.equal(await outlined.evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
      assert.equal(asked, 1);
      for (const [list, allowed, bare] of [[[connected], true, false], [[], false, true], [null, true, false]]) {
        agents = list;
        may = allowed;
        await page.reload();
        await quiet();
        assert.equal(await mark.evaluate(el => el.hasAttribute("data-ok-unconnected")), bare);
        assert.equal(await mark.locator("a").textContent(), "Lo que ha hecho y lo que le dejas");
      }
      assert.equal(asked, 4);
    });

    open("where you are is marked once in the menu, and the title says the same", "/next/", async ({ page, origin }) => {
      for (const path of PAGES) {
        await page.goto(origin + path);
        const [marked, title, h1] = await page.evaluate(() => [[...document.querySelectorAll(".ok-topnav > ul > li > [aria-current]")].map((one) => one.textContent), document.querySelector(".ok-band-title").textContent, document.querySelectorAll("h1").length]);
        assert.deepEqual(marked, ["/next/perfil/", "/next/guias/"].includes(path) ? [] : [title], `${path} has its own name lit in the bar`);
        assert.equal(h1, 1, `${path} has one title`);
      }
    });

    open("the names of the bar are read over what each page puts behind them, in light and in dark", "/next/", async ({ page, origin }) => {
      const blank = await page.context().newPage(), faint = [];
      let read = 0;
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        for (const path of [...PAGES, "/next/clientes/?cliente=cl_sur", "/equipo/?rol=admin"]) {
          await page.goto(origin + path);
          await page.locator(".ok-topnav > ul > li > a:visible").first().waitFor();
          for (const { name, contrast } of await readInBar(page, blank)) if (++read && contrast < 4.5) faint.push(`${path} ${colorScheme}: ${name} ${contrast}`);
        }
      }
      assert.deepEqual(faint, []);
      assert.ok(read >= 2 * 7 * 3, `it read ${read} names`);
    });

    open("the search finds a page of the whole list, a client, and a page by its former name", "/next/", async ({ page }) => {
      await page.waitForSelector(".ok-row");
      await page.keyboard.press("/");
      await page.keyboard.type("perfil");
      // Inicio has the names of its clients too, in the choice of one of them.
      const found = page.getByRole("listbox");
      await found.getByRole("option", { name: /Mi perfil/ }).waitFor();
      await page.locator("[data-ok-search-input]").fill("calamiga");
      await found.getByRole("option", { name: /^Panadería Calamiga/ }).first().click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title")?.textContent === "Panadería Calamiga");
      // A page found by the name it had before says the one of today, and opens.
      await page.keyboard.press("/");
      await page.keyboard.type("noticias");
      await page.getByRole("option", { name: /^Novedades/ }).click();
      await page.waitForURL(/\/next\/guias\/\?ver=novedades$/);
      await page.locator(".ok-list-area[aria-label=Novedades]").waitFor();
    });

    open("the old full menu address opens applications with the links the server gives", "/next/todo/", async ({ page }) => {
      await page.locator(".ok-applications").waitFor();
      const missing = await page.evaluate(() => {
        const { catalogue } = JSON.parse(document.querySelector("#ok-data").textContent);
        const links = [...document.querySelectorAll("a[href]")].map((link) => link.getAttribute("href"));
        return catalogue.flatMap(({ items }) => items).filter((entry) => !links.includes(entry.href)).map((entry) => entry.id);
      });
      assert.deepEqual(missing, []);
    });

    open("light and dark are chosen in the menu of the person and stay", "/next/todo/", async ({ page }) => {
      await page.locator(".ok-who.is-bar summary").click();
      await page.getByRole("button", { name: "Oscuro" }).click();
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.okMode), "dark");
    });

    open("the profile keeps the two modes of OikSys", "/next/perfil/", async ({ page }) => {
      const me = page.locator(".ok-profile-me");
      await me.getByRole("button", { name: "Oscuro" }).click();
      await me.getByRole("button", { name: "Oscuro", pressed: true }).waitFor();
      assert.equal(await me.locator("[data-ok-theme-set]").count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.okMode), "dark");
    });

    open("signing out in Mi perfil is asked once, and when it fails it says so and can be tried again", "/next/perfil/", async ({ page, writes }) => {
      await page.route("**/auth/logout", (route) => route.fulfill({ status: 503, json: { error: "iam_unavailable" } }));
      const out = page.locator("main [data-ok-logout]");
      await out.click();
      await page.getByText("No se pudo salir. Reintenta").waitFor();
      assert.deepEqual([writes.filter((path) => path === "/auth/logout").length, await out.isEnabled()], [1, true]);
    });

    test("an older page can be retried if the frame fails to load", async (t) => {
      // Interrupt the first import, before the browser has a copy of the versioned module.
      const page = await browser.newPage(context), errors = [];
      t.after(() => page.close());
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route((url) => url.pathname === "/_frame/v1/work-frame.js", (route) => route.abort(), { times: 1 });
      await page.goto(demo.address + "/next/conexiones/");
      const retry = page.getByRole("alert").getByRole("link", { name: "Reintentar" });
      await retry.waitFor();
      assert.doesNotMatch(await page.getByRole("alert").innerText(), /Sigues dentro/);
      const session = page.waitForResponse("**/auth/session");
      await retry.click();
      assert.equal((await session).status(), 200);
      await page.locator("#ok-main h1").waitFor();
      assert.deepEqual(errors, []);
    });

    open("an older page of the frame keeps nothing when the session has ended", "/next/conexiones/", async ({ page }) => {
      await page.route("**/auth/session", (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      // The page as it was once more, and then what the server answers to who has no session.
      let asked = 0;
      await page.route(/\/next\/conexiones\//, (route) => (asked++ ? route.fulfill({ contentType: "text/html", body: "<h1>Entrar</h1>" }) : route.fallback()));
      await page.reload();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.equal(await page.locator(".ok-who-name").count(), 0);
    });

    open("nothing of a person is seen by the next one, going back included", "/next/", async ({ page, origin }) => {
      await page.waitForSelector(".ok-row");
      for (const path of ["/next/perfil/", "/next/"]) await page.goto(origin + path);
      await page.goto(origin + "/next/todo/?rol=accounts");
      for (const _ of [1, 2, 3]) {
        await page.goBack();
        await page.waitForLoadState();
        await page.waitForFunction(() => !document.body.hidden);
        assert.equal(await page.locator(".ok-who.is-bar .ok-who-name b").textContent(), "Bea Ejemplo", page.url());
        assert.equal(await page.locator("[data-key='tasks:t1']").count(), 0, "a row of the one before");
      }
      await page.goto(origin + "/next/?rol=admin");
    });

    // The server does not answer who is signed in: nothing of the one before may be waiting for it.
    for (const told of [true, false]) open(`when another person signs in, the pages that were open are emptied before the server answers${told ? "" : ", also in one that was not told"}`, "/next/", async ({ page, origin }) => {
      const mine = [page, await page.context().newPage(), await page.context().newPage(), await page.context().newPage()], paths = ["/next/", "/next/clientes/", "/next/todo/", "/next/conexiones/"], other = await page.context().newPage();
      for (const [i, one] of mine.entries()) {
        if (!told) await one.addInitScript(() => addEventListener("storage", (event) => event.stopImmediatePropagation(), true));
        await one.goto(origin + paths[i]);
        await one.route("**/auth/session", () => {});
      }
      await other.goto(origin + "/next/todo/?rol=accounts");
      for (const [i, one] of mine.entries()) {
        if (!told) assert.equal(await one.evaluate(() => { dispatchEvent(new Event("focus")); return document.body.hidden; }), true, paths[i]);
        await one.waitForFunction(() => document.querySelector(".ok-who.is-bar .ok-who-name b")?.textContent === "Bea Ejemplo", undefined, { timeout: 8000 }).catch(() => assert.fail(paths[i]));
      }
      await other.goto(origin + "/next/?rol=admin");
    });

    // The server takes its time to answer, and a read that was under way writes the title once more. The page notes it itself.
    open("the name of what was open leaves the tab too when somebody signs out in another one", "/next/clientes/", async ({ page, origin }) => {
      await page.locator("[data-visit]").click();
      await page.waitForFunction(() => document.title.split(" · ").length === 3);
      const name = await page.title(), other = await page.context().newPage();
      await page.evaluate((title) => {
        const note = (key) => sessionStorage.setItem(key, `${document.body.hidden} ${document.title}`);
        new MutationObserver((_, own) => { if (!document.body.hidden) return; own.disconnect(); note("emptied"); document.title = title; setTimeout(() => note("written")); }).observe(document.querySelector("title"), { childList: true });
      }, name);
      await page.route(page.url(), async (route) => { await new Promise((done) => { setTimeout(done, 500); }); await route.continue(); });
      await other.goto(origin + "/next/perfil/");
      // Its sections push the button down as they come, and a press that begins on it and ends beside it is none.
      await other.waitForLoadState("networkidle");
      const loaded = page.waitForEvent("load");
      await other.locator("main [data-ok-logout]").click();
      await loaded;
      assert.deepEqual(await page.evaluate(() => [sessionStorage.getItem("emptied"), sessionStorage.getItem("written")]), ["true OikSys", "true OikSys"]);
      assert.notEqual(await page.title(), name);
    });

    open("after more than a minute out of sight, nothing is seen until it has been read again", "/next/", async ({ page }) => {
      await page.waitForSelector(".ok-row");
      const session = "**/auth/session", row = page.locator(".ok-row").first();
      const back = (ms) => page.evaluate((away) => {
        const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); };
        set(true); Date.now = () => now() + away; set(false); Date.now = now;
        return [getComputedStyle(document.querySelector(".ok-row b")).visibility, getComputedStyle(document.querySelector(".ok-band-title")).visibility, document.title === "OikSys"];
      }, ms);
      let answer; const held = new Promise((done) => { answer = done; }), title = await page.title();
      await page.route(session, async (route) => { await held; await route.continue(); });
      assert.deepEqual(await back(30_000), ["visible", "visible", false], "a moment away changes nothing");
      assert.deepEqual(await back(61_000), ["hidden", "visible", true], "the frame stays");
      answer();
      await row.waitFor();
      assert.equal(await page.title(), title);
      await page.unroute(session);
      // Nobody answers: it says so, and it can be asked again.
      await page.route(session, (route) => route.abort());
      await back(61_000);
      await page.getByText("No se ha podido volver a leer esta pantalla.").waitFor();
      assert.equal(await row.isVisible(), false);
      await page.unroute(session);
      await page.getByRole("button", { name: "Reintentar" }).click();
      await row.waitFor();
      assert.equal(await page.locator(".ok-covered").count(), 0);
    });

    open("a page that was taken from somebody leaves their menu when they come back to the tab", "/next/", async ({ page }) => {
      const loads = []; page.on("load", () => loads.push(page.url()));
      const back = () => page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.waitForSelector(".ok-row");
      await Promise.all([page.waitForResponse((one) => one.request().resourceType() === "fetch" && new URL(one.url()).pathname === "/next/"), back()]);
      await page.waitForTimeout(300);
      assert.equal(loads.length, 0, "nothing has changed");
      const less = (text) => text.replace(/<li>(?:(?!<\/li>).)*Clientes(?:(?!<\/li>).)*<\/li>/gs, "").replace('"can":[', '"can":["x",');
      await page.route((url) => url.pathname === "/next/", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: less(await answer.text()) }); });
      await Promise.all([page.waitForEvent("load"), back()]);
      assert.equal(await page.locator(".ok-topnav").getByRole("link", { name: "Clientes" }).count(), 0);
    });

    // Somebody takes something from them while they write: with the menu, what the page and the search had read goes too.
    open("what is being written stays when the menu changes, and nothing else of before does", "/next/clientes/", async ({ page, api }) => {
      const client = "Taller en " + name, loads = [], back = () => page.evaluate(() => dispatchEvent(new Event("focus"))), field = page.getByLabel("Nombre del cliente"), own = (url) => url.pathname === "/next/clientes/";
      const taken = async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace(/<li>(?:(?!<\/li>).)*Inicio(?:(?!<\/li>).)*<\/li>/gs, "").replace('"can":[', '"can":["x",') }); };
      const write = async (text) => { await page.locator(".ok-client").first().waitFor(); await page.getByRole("button", { name: "Nuevo cliente" }).click(); await field.fill(text); };
      const gone = () => page.locator(".ok-topnav").getByRole("link", { name: "Inicio", exact: true, includeHidden: true }).waitFor({ state: "detached" });
      await page.locator(".ok-row-main", { hasText: "Panadería Calamiga" }).press("Enter");
      await page.locator("#ok-client-title").waitFor();
      await page.goBack();
      await page.locator("[data-ok-search-open]").click();
      await page.locator("[data-ok-search-input]").fill("nortelia");
      await page.getByRole("option", { name: /^Óptica Nortelia/ }).first().waitFor();
      await page.keyboard.press("Escape");
      await write("Taller");
      page.on("load", () => loads.push(page.url()));
      await page.route(own, taken);
      // This form is inline. The new frame replaces the last one and picks the draft up again in this tab.
      await Promise.all([page.waitForEvent("load"), back()]);
      await gone();
      await field.waitFor();
      assert.deepEqual([loads.length, await field.count()], [1, 1]);
      assert.deepEqual([await field.inputValue(), await field.evaluate((one) => document.activeElement === one)], ["Taller", true]);
      assert.doesNotMatch(await page.evaluate(() => document.title + document.body.textContent), /Calamiga|Nortelia/, "neither the rows, nor the open client, nor what the search had found");
      assert.equal(await page.locator(".ok-topnav").getByRole("link", { name: "Clientes" }).count(), 1, "the menu they have now");
      // It goes on being the same form, also when they come back once more.
      await back();
      await page.keyboard.type(" en " + name);
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await page.waitForFunction((one) => document.querySelector("#ok-client-title")?.textContent === one, client);
      await page.locator(".ok-done").getByText("Cliente creado").waitFor();
      const { clients } = (await api("/api/admin/client-registry")).body, made = clients.filter((one) => one.name === client);
      assert.equal(made.length, 1);
      await api("/api/admin/client-registry/" + made[0].id, "PATCH", { version: made[0].version, state: "archived" });

      // Whoever leaves it gets the page of now, and a page that is not theirs any more does not wait.
      await page.unroute(own);
      await page.goto(page.url().replace(/\?.*/, ""));
      await write("Otro");
      await page.route(own, taken);
      // After more than a minute too, when nothing is seen until it has been read again.
      await page.evaluate(() => { const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); Date.now = () => now() + 61_000; set(false); Date.now = now; });
      await gone();
      await page.locator(".ok-covered").waitFor({ state: "detached" });
      await field.waitFor();
      assert.deepEqual([await field.inputValue(), await field.evaluate((one) => document.activeElement === one)], ["Otro", true]);
      loads.length = 0;
      await page.getByRole("button", { name: "Dejarlo" }).click();
      await write("Otro");
      await page.unroute(own);
      await page.route(own, (route) => route.fulfill({ status: 403, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>OikSys</title><h1>No tienes permiso para entrar aquí</h1>" }));
      await Promise.all([page.waitForEvent("load"), back()]);
      assert.equal(await field.count(), 0);
    });

    open("a page that is not for somebody any more is not seen again, and one that fails stays", "/next/clientes/", async ({ page }) => {
      const back = () => page.evaluate(() => dispatchEvent(new Event("focus"))), rows = page.locator(".ok-client"), loads = []; page.on("load", () => loads.push(page.url()));
      const own = (url) => url.pathname === "/next/clientes/";
      const gives = async (status, body) => { await page.unrouteAll(); await page.goto(page.url()); await rows.first().waitFor(); loads.length = 0; await page.route(own, (route) => route.fulfill({ status, contentType: "text/html; charset=utf-8", body: `<!doctype html><meta charset="utf-8"><title>OikSys</title><h1>${body}</h1>` })); };
      await gives(503, "Fuera de servicio");
      await Promise.all([page.waitForResponse((one) => one.request().resourceType() === "fetch" && own(new URL(one.url()))), back()]);
      await page.waitForTimeout(300);
      assert.deepEqual([loads.length, await rows.first().isVisible()], [0, true]);
      for (const [status, words] of [[403, "No tienes permiso para entrar aquí"], [404, "Esta página no existe"], [200, "Lo que han compartido contigo"]]) {
        await gives(status, words);
        await Promise.all([page.waitForEvent("load"), back()]);
        await page.getByRole("heading", { name: words }).waitFor();
        assert.equal(await rows.count(), 0);
      }
    });

    open("an offline menu tap explains why the current page stays open", "/next/todo/", async ({ page }) => {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const link = page.locator((width < 960 ? ".ok-bar" : ".ok-topnav") + ' a[href="/next/"]').first();
        await page.context().setOffline(true);
        await link.click();
        await page.getByText("Necesitas conexión para abrir esta página.").waitFor();
        assert.equal(new URL(page.url()).pathname, "/next/todo/");
        await page.context().setOffline(false);
        await page.getByText("Necesitas conexión para abrir esta página.").waitFor({ state: "hidden" });
      }
      await page.locator('.ok-topnav a[href="/next/"]').click();
      await page.waitForURL(/\/next\/$/);
    });

    open("a browser that wrongly says it is offline does not close the menu", "/next/todo/", async ({ page }) => {
      await page.evaluate(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
      await page.locator("[data-ok-who]:visible summary").click();
      await page.getByRole("link", { name: /^Contar un problema/ }).click();
      await page.locator("dialog[open]").getByLabel("Qué ha pasado").waitFor();
    });

    open("going to another page before this one has read everything raises no alarm", "/next/todo/", async ({ page, origin }) => {
      let cut, arrive, ask, there = false;
      const pressed = new Promise((done) => { cut = done; }), held = new Promise((done) => { arrive = done; }), asked = new Promise((done) => { ask = done; });
      await page.route((url) => url.pathname.startsWith("/api/"), async (route) => { if (!there) { ask(); await pressed; return route.abort(); } return route.continue(); });
      await page.route((url) => url.pathname === "/next/clientes/", async (route) => { await held; there = true; return route.continue(); });
      await page.goto(origin + "/next/", { waitUntil: "commit" });
      const link = page.locator('.ok-topnav a[href="/next/clientes/"]');
      await link.waitFor();
      await page.evaluate(() => { new MutationObserver(() => { if (/No se han? podido leer/.test(document.body.innerText)) sessionStorage.setItem("alarm", "1"); }).observe(document.body, { childList: true, subtree: true }); });
      // The link is there before the page has asked for anything. What is cut is what it was reading, and the next page takes
      // longer than Inicio waits to show what it has (`TOGETHER`).
      await asked;
      await link.click({ noWaitAfter: true });
      cut();
      setTimeout(arrive, 2_600);
      await page.waitForURL(/\/next\/clientes\/$/);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("alarm")), null);
    });

    open("Clientes has the look of its list before its script arrives, and the one of a client when the address names one", "/next/todo/", async ({ page, origin }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const at = () => page.evaluate(() => [document.querySelector(".ok-stage").getBoundingClientRect().top, document.querySelector(".ok-band").getBoundingClientRect().height > 1, getComputedStyle(document.querySelector(".ok-crown")).backgroundColor]);
      for (const [address, band] of [["/next/clientes/", false], ["/next/clientes/?cliente=cl_0000000000000000000000000q", true]]) {
        let arrive;
        const held = new Promise((done) => { arrive = done; }), late = async (route) => { await held; await route.continue(); };
        await page.route("**/_frame/v1/clients.js*", late);
        await page.goto(origin + address, { waitUntil: "commit" });
        await page.locator("[data-ok-clients]").waitFor({ state: "attached" });
        // The stylesheets are there: the mark has its size.
        await page.waitForFunction(() => getComputedStyle(document.querySelector(".ok-stage")).display === "flex");
        const before = await at();
        assert.equal(before[1], band, address);
        arrive();
        await page.locator("[data-ok-clients] .ok-split").waitFor({ state: "attached" });
        assert.deepEqual(await at(), before, address);
        assert.equal(await page.locator("[data-ok-clients] > *").count(), 1, address);
        await page.unroute("**/_frame/v1/clients.js*", late);
      }
    });

    open("the page does not move while it loads", "/next/todo/", async ({ page, origin }) => {
      if (name.startsWith("webkit")) return; // It does not measure it.
      await page.addInitScript(() => {
        globalThis.moved = { all: 0, what: [] };
        const nameOf = (node) => node?.className ? `${node.localName}.${String(node.className).split(" ").join(".")}` : node?.nodeName ?? "gone";
        new PerformanceObserver((list) => { for (const one of list.getEntries()) if (!one.hadRecentInput) {
          globalThis.moved.all += one.value;
          globalThis.moved.what.push(`${one.value.toFixed(3)} ${one.sources.map(({ node, previousRect: from, currentRect: to }) => `${nameOf(node)} ${from.y}+${from.height} to ${to.y}+${to.height}`).join(", ")}`);
        } }).observe({ type: "layout-shift", buffered: true });
      });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ["/next/", "/next/clientes/", "/next/todo/"]) {
          await page.goto(origin + path, { waitUntil: "networkidle" });
          const { all, what } = await page.evaluate(() => globalThis.moved);
          assert.ok(all <= 0.1, `${path} at ${width}: ${all}\n${what.join("\n")}`);
        }
      }
    });
  });
}
