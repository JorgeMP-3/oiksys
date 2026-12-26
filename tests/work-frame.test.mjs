// The frame of the application, the same around every page: what the plan asks of each one (docs/interface-plan.md,
// «Checks that are the same for every piece»), in the example agency and in both engines.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import EVERY from "../public/_frame/v1/pages.js";
import { away, browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

const PAGES = ["/next/", "/next/clientes/", "/next/todo/", "/next/planificador/", "/next/perfil/", "/next/guias/"], WIDTHS = [1440, 1024, 768, 390];
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name.split(",")[0], { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-band" }, use));

    open("the title and the search are in the same place in every page and width, and nothing overflows", "/next/", async ({ page, origin }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const seen = [];
        for (const path of PAGES) {
          await page.goto(origin + path, { waitUntil: "load" });
          seen.push(await page.evaluate(() => {
            const box = (node) => { const { x, y } = node.getBoundingClientRect(); return [Math.round(x), Math.round(y)]; }, shown = [...document.querySelectorAll("[data-ok-search-input], [data-ok-search-open]")].find((one) => one.offsetParent);
            return { title: box(document.querySelector(".ok-band-title")), search: Math.round(shown.getBoundingClientRect().y), wide: document.documentElement.scrollWidth - innerWidth };
          }));
        }
        for (const [i, one] of seen.entries()) assert.deepEqual(one, { ...seen[0], wide: 0 }, `${PAGES[i]} at ${width}`);
      }
    });

    open("where you are is marked once in the menu, and the title says the same", "/next/", async ({ page, origin }) => {
      for (const path of PAGES) {
        await page.goto(origin + path);
        const [marked, title, h1] = await page.evaluate(() => [[...document.querySelectorAll(".ok-side [aria-current]")].map((one) => one.textContent), document.querySelector(".ok-band-title").textContent, document.querySelectorAll("h1").length]);
        assert.ok(marked.length <= 1, path);
        // A page that is in no list of the menu is under «Menú completo».
        if (marked.length && path !== "/next/guias/") assert.ok([title, "Menú completo"].includes(marked[0]), path);
        assert.equal(h1, 1, `${path} has one title`);
      }
    });

    open("the search finds a page of the whole list, a client, and a page by its former name", "/next/", async ({ page }) => {
      await page.waitForSelector(".ok-row");
      await page.keyboard.press("/");
      await page.keyboard.type("ayuda");
      await page.getByRole("option", { name: /Ayuda/ }).waitFor();
      await page.locator("[data-ok-search-input]").fill("calamiga");
      // The client, and not a piece of theirs: what the search before found stays until the new answer comes.
      await page.getByRole("option", { name: "Panadería Calamiga", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title")?.textContent === "Panadería Calamiga");
      // A page found by the name it had before says the one of today, and opens.
      await page.keyboard.press("/");
      await page.keyboard.type("noticias");
      await page.getByRole("option", { name: /^Novedades/ }).click();
      await page.waitForURL(/\/next\/guias\/\?ver=novedades$/);
      await page.locator(".ok-list-area[aria-label=Novedades]").waitFor();
    });

    open("Todo leaves what is written in its filter, and Enter opens the first", "/next/todo/", async ({ page }) => {
      const input = page.getByRole("searchbox", { name: "Filtrar" });
      await input.fill("zzz");
      await page.getByText("Nada con ese nombre").waitFor();
      await input.fill("ayuda");
      assert.ok(await page.locator(".ok-all li:visible").count() < 5);
      await input.fill("clientes pendientes");
      await input.press("Enter");
      await page.waitForURL(/\/next\/clientes\/$/);
    });

    open("light and dark are chosen in the menu of the person and stay", "/next/todo/", async ({ page }) => {
      await page.locator(".ok-who.is-side summary").click();
      await page.getByRole("button", { name: "Oscuro" }).click();
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.okMode), "dark");
    });

    open("the look of the company is chosen in Mi perfil, and it is marked", "/next/perfil/", async ({ page }) => {
      const company = page.locator('main [data-ok-theme-set="company"]');
      if (!await company.count()) return; // An installation without a look of its own.
      await company.click();
      assert.deepEqual([await page.evaluate(() => document.documentElement.dataset.okTheme), await company.getAttribute("aria-pressed")], ["company", "true"]);
    });

    open("signing out in Mi perfil is asked once, and when it fails it says so and can be tried again", "/next/perfil/", async ({ page, writes }) => {
      await page.route("**/auth/logout", (route) => route.fulfill({ status: 503, json: { error: "iam_unavailable" } }));
      const out = page.locator("main [data-ok-logout]");
      await out.click();
      await page.getByText("No se pudo salir. Reintenta").waitFor();
      assert.deepEqual([writes.filter((path) => path === "/auth/logout").length, await out.isEnabled()], [1, true]);
    });

    open("an older page of the frame keeps nothing when the session has ended", "/next/conectar/", async ({ page }) => {
      await page.route("**/auth/session", (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      // The page as it was once more, and then what the server answers to who has no session.
      let asked = 0;
      await page.route(/\/next\/conectar\//, (route) => (asked++ ? route.fulfill({ contentType: "text/html", body: "<h1>Entrar</h1>" }) : route.fallback()));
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
        assert.equal(await page.locator(".ok-who.is-side .ok-who-name b").textContent(), "Bea Ejemplo", page.url());
        assert.equal(await page.locator("[data-key='tasks:t1']").count(), 0, "a row of the one before");
      }
      await page.goto(origin + "/next/?rol=admin");
    });

    // The server does not answer who is signed in: nothing of the one before may be waiting for it.
    for (const told of [true, false]) open(`when another person signs in, the pages that were open are emptied before the server answers${told ? "" : ", also in one that was not told"}`, "/next/", async ({ page, origin }) => {
      const mine = [page, await page.context().newPage(), await page.context().newPage(), await page.context().newPage()], paths = ["/next/", "/next/clientes/", "/next/todo/", "/next/planificador/"], other = await page.context().newPage();
      for (const [i, one] of mine.entries()) {
        if (!told) await one.addInitScript(() => addEventListener("storage", (event) => event.stopImmediatePropagation(), true));
        await one.goto(origin + paths[i]);
        await one.route("**/auth/session", () => {});
      }
      await other.goto(origin + "/next/todo/?rol=accounts");
      for (const [i, one] of mine.entries()) {
        if (!told) assert.equal(await one.evaluate(() => { dispatchEvent(new Event("focus")); return document.body.hidden; }), true, paths[i]);
        await one.waitForFunction(() => document.querySelector(".ok-who.is-side .ok-who-name b")?.textContent === "Bea Ejemplo", undefined, { timeout: 8000 }).catch(() => assert.fail(paths[i]));
      }
      await other.goto(origin + "/next/?rol=admin");
    });

    // The server takes its time to answer, and a read that was under way writes the title once more. The page notes it itself.
    open("the name of what was open leaves the tab too when somebody signs out in another one", "/next/clientes/", async ({ page, origin }) => {
      await page.locator(".ok-row-main").first().click();
      await page.waitForFunction(() => document.title.split(" · ").length === 3);
      const name = await page.title(), other = await page.context().newPage();
      await page.evaluate((title) => {
        const note = (key) => sessionStorage.setItem(key, `${document.body.hidden} ${document.title}`);
        new MutationObserver((_, own) => { if (!document.body.hidden) return; own.disconnect(); note("emptied"); document.title = title; setTimeout(() => note("written")); }).observe(document.querySelector("title"), { childList: true });
      }, name);
      await page.route(page.url(), async (route) => { await new Promise((done) => { setTimeout(done, 500); }); await route.continue(); });
      await other.goto(origin + "/next/perfil/");
      const loaded = page.waitForEvent("load");
      await other.locator("main [data-ok-logout]").click();
      await loaded;
      assert.deepEqual(await page.evaluate(() => [sessionStorage.getItem("emptied"), sessionStorage.getItem("written")]), ["true OikSys", "true OikSys"]);
      assert.notEqual(await page.title(), name);
    });

    open("after more than a minute out of sight, any page is loaded again and nothing of before is seen", "/next/", async ({ page, origin }) => {
      let answer, loads = 0, tried = 0;
      page.on("load", () => { loads++; });
      for (const path of new Set(Object.values(EVERY))) {
        const there = await page.goto(origin + path, { waitUntil: "load" });
        // A page of a tool keeps its own work, and one that this person does not have is another page.
        if (!there.ok() || new URL(page.url()).pathname !== path || await page.locator("html[data-ok-frame]").count() || !await page.locator(".ok-stage").count()) continue;
        const held = new Promise((done) => { answer = done; });
        await page.waitForFunction(() => document.readyState === "complete" && document.querySelector(".ok-band-title"));
        await page.route("**/auth/session", async (route) => { await held; await route.continue(); });
        loads = 0;
        assert.deepEqual(await away(page, 30_000), { stage: "visible", band: "visible", untitled: false }, `${path}: a moment away changes nothing`);
        assert.deepEqual(await away(page, 61_000), { stage: "hidden", band: "visible", untitled: true }, `${path}: only the frame stays`);
        assert.equal(loads, 0, `${path}: nothing is loaded before knowing that it is still theirs`);
        const again = page.waitForEvent("load");
        answer();
        await again;
        await page.unroute("**/auth/session");
        await page.waitForFunction(() => !document.body.hasAttribute("data-ok-covered") && document.title !== "OikSys");
        tried++;
      }
      assert.ok(tried > 12, `${tried} pages`);
    });

    open("back after more than a minute, it says when nobody answers, and what does not answer covers nothing else", "/next/", async ({ page }) => {
      const session = "**/auth/session", row = page.locator('[data-key^="pieces:"]').first();
      await row.waitFor();
      await page.route(session, (route) => route.abort());
      await away(page, 61_000);
      await page.getByText("No se ha podido volver a leer esta pantalla.").waitFor();
      assert.equal(await row.isVisible(), false);
      await page.unroute(session);
      // The notices never answer: the rest is there as when the page is opened.
      await page.route("**/api/sections/notifications", () => {});
      await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Reintentar" }).click()]);
      await row.waitFor({ timeout: 6000 });
      assert.equal(await page.locator(".ok-covered").count(), 0);
    });

    open("back after more than a minute, what is half written stays alone until it is saved or left", "/next/", async ({ page, api }) => {
      const me = await page.evaluate(() => JSON.parse(document.querySelector("#ok-data").textContent).person.id);
      const { body } = await api("/api/work/v1/todos", "POST", { title: "Una frase", client_id: null, due: null, assignee_id: me, request_id: crypto.randomUUID() });
      const item = page.locator(`[data-key="todos:${body.item.id}"]`), box = page.getByRole("dialog"), says = page.getByText("Lo demás se vuelve a leer cuando termines esto."), written = () => box.getByLabel("Qué hay que hacer");
      await page.reload();
      const write = async (text) => {
        if (!await page.locator(".ok-panel").count()) await item.locator(".ok-row-main").click();
        await page.getByRole("button", { name: "Más acciones" }).click();
        await page.getByRole("menuitem", { name: "Editar" }).click();
        await written().fill(text);
        await away(page, 61_000);
        await says.waitFor();
        await page.waitForTimeout(1200);
        assert.deepEqual([await written().inputValue(), await written().isEditable(), await item.isVisible()], [text, true, false]);
      };
      await write("Una frase a medias");
      await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Dejarlo sin guardar" }).click()]);
      await item.waitFor();
      assert.equal(await page.getByText("Una frase a medias").count(), 0);
      await write("Una frase entera");
      await Promise.all([page.waitForEvent("load"), box.getByRole("button", { name: "Guardar", exact: true }).click()]);
      await page.getByText("Una frase entera").first().waitFor();
    });

    open("back after more than a minute, the page is where it was", "/next/", async ({ page }) => {
      const back = async (...parts) => {
        const was = await page.evaluate((all) => all.map((one) => { const part = document.querySelector(one); part.scrollTop = 160; return part.scrollTop; }), parts);
        assert.ok(was.every((y) => y > 100), `they can be scrolled: ${was}`);
        await Promise.all([page.waitForEvent("load"), away(page, 61_000)]);
        await page.waitForFunction(([all, tops]) => all.every((one, i) => Math.abs((document.querySelector(one)?.scrollTop ?? 0) - tops[i]) < 2), [parts, was]);
      };
      await page.setViewportSize({ width: 390, height: 500 });
      await page.waitForSelector(".ok-row");
      await back("html");
      await page.setViewportSize({ width: 1024, height: 360 });
      await page.waitForSelector(".ok-row");
      await back(".ok-stage");
      await page.locator('[data-key^="pieces:"] .ok-row-main').first().click();
      await page.locator(".ok-panel").waitFor();
      await back(".ok-split > .ok-list-area", ".ok-split > .ok-panel");
    });

    open("«Lo ve» as somebody else tells no page that another person has signed in", "/next/empresa/", async ({ page, origin }) => {
      const loads = [], person = () => page.evaluate(() => localStorage.getItem("ok:person")), signed = await person();
      const other = await page.context().newPage();
      await other.goto(origin + "/next/?nuevo=1");
      await other.locator(".ok-panel textarea, .ok-panel input[type=text]").first().fill("Revisar el catálogo");
      for (const one of [page, other]) one.on("load", () => loads.push(one.url()));
      const name = page.locator(".ok-stage input").first(), as = page.locator(".ok-look-top select");
      await name.fill("Mesa sin guardar");
      for (const role of (await as.locator("option").evaluateAll((all) => all.map((one) => one.value))).slice(1, 4)) {
        await as.selectOption(role);
        const frame = page.frameLocator(`.ok-look iframe:not([data-next])[src*="${role}"]`);
        await frame.locator(".ok-band-title").waitFor();
        await page.waitForTimeout(300);
        assert.deepEqual([loads, await as.inputValue(), await name.inputValue(), await person()], [[], role, "Mesa sin guardar", signed]);
      }
      assert.equal(await other.locator(".ok-panel textarea, .ok-panel input[type=text]").first().inputValue(), "Revisar el catálogo");
      assert.equal(await other.evaluate(() => document.body.hidden), false);
    });

    open("whoever signs in again is back where they were, with their filter", "/next/clientes/?buscar=cala", async ({ page }) => {
      const address = page.url(), rows = page.locator(".ok-client");
      await rows.first().waitFor();
      await page.context().request.get(new URL("/__salir", address).href);
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.getByText("Tu sesión ha terminado. Al entrar vuelves a esta página").waitFor();
      await page.locator("[data-ok-login]").click();
      await page.waitForURL(address);
      await rows.first().waitFor();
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
      assert.equal(await page.locator(".ok-side").getByRole("link", { name: "Clientes" }).count(), 0);
    });

    open("a page that is not for somebody any more is not seen again, and one that fails stays", "/next/clientes/", async ({ page }) => {
      const back = () => page.evaluate(() => dispatchEvent(new Event("focus"))), rows = page.locator(".ok-client"), loads = []; page.on("load", () => loads.push(page.url()));
      const own = (url) => url.pathname === "/next/clientes/";
      const gives = async (status, body) => { await page.unrouteAll(); await page.goto(page.url()); await rows.first().waitFor(); loads.length = 0; await page.route(own, (route) => route.fulfill({ status, contentType: "text/html", body: `<!doctype html><title>OikSys</title><h1>${body}</h1>` })); };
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
        const link = page.locator((width < 960 ? ".ok-bar" : ".ok-side") + ' a[href="/next/"]').first();
        await page.context().setOffline(true);
        await link.click();
        await page.getByText("Necesitas conexión para abrir esta página.").waitFor();
        assert.equal(new URL(page.url()).pathname, "/next/todo/");
        await page.context().setOffline(false);
        await page.getByText("Necesitas conexión para abrir esta página.").waitFor({ state: "hidden" });
      }
      await page.locator('.ok-side .ok-menu a[href="/next/"]').click();
      await page.waitForURL(/\/next\/$/);
    });

    open("going to another page before this one has read everything raises no alarm", "/next/todo/", async ({ page, origin }) => {
      let cut, arrive, there = false;
      const pressed = new Promise((done) => { cut = done; }), held = new Promise((done) => { arrive = done; });
      await page.route((url) => url.pathname.startsWith("/api/"), async (route) => { if (!there) { await pressed; return route.abort(); } return route.continue(); });
      await page.route((url) => url.pathname === "/next/clientes/", async (route) => { await held; there = true; return route.continue(); });
      await page.goto(origin + "/next/", { waitUntil: "commit" });
      const link = page.locator('.ok-side .ok-menu a[href="/next/clientes/"]');
      await link.waitFor();
      await page.evaluate(() => { new MutationObserver(() => { if (/No se han? podido leer/.test(document.body.innerText)) sessionStorage.setItem("alarm", "1"); }).observe(document.body, { childList: true, subtree: true }); });
      await link.click({ noWaitAfter: true });
      cut();
      setTimeout(arrive, 700);
      await page.waitForURL(/\/next\/clientes\/$/);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("alarm")), null);
    });

    open("the page does not move while it loads", "/next/todo/", async ({ page, origin }) => {
      if (name.startsWith("webkit")) return; // It does not measure it.
      await page.addInitScript(() => { globalThis.moved = 0; new PerformanceObserver((list) => { for (const one of list.getEntries()) if (!one.hadRecentInput) globalThis.moved += one.value; }).observe({ type: "layout-shift", buffered: true }); });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ["/next/", "/next/clientes/", "/next/todo/"]) {
          await page.goto(origin + path, { waitUntil: "networkidle" });
          const moved = await page.evaluate(() => globalThis.moved);
          assert.ok(moved <= 0.1, `${path} at ${width}: ${moved}`);
        }
      }
    });
  });
}
