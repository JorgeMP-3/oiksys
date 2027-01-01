// Ayuda as a person uses it in the example agency, which has Incidencias: in Chromium and in WebKit (the engine of
// Safari), on a computer and on a phone. A company without that module has only the answers (tests/work-workshop).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER }); });
after(() => demo?.close());
const row = (page, name) => page.locator(".ok-row", { hasText: name });
const tab = (page, name) => page.locator(".ok-views:visible").getByRole("link", { name });

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-row, .ok-none" }, use));

    open("an answer is found by its words, opens beside the list, and going back leaves the search as it was", "/next/guias/", async ({ page }) => {
      await page.getByLabel("Buscar en la ayuda").fill("iphone");
      assert.equal(await page.locator(".ok-row").count(), 1);
      await row(page, "Instalarlo en un iPhone").locator(".ok-row-main").click();
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Instalarlo en un iPhone");
      assert.equal(await page.locator(".ok-steps li").count(), 4);
      await (wide ? page.locator(".ok-panel-close").getByRole("button") : page.locator("[data-ok-back]")).click();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      assert.deepEqual([await page.getByLabel("Buscar en la ayuda").inputValue(), await page.locator(".ok-row").count()], ["iphone", 1]);
      assert.equal(await page.locator(".ok-needs").count(), 0, "nothing on the page waits for something that does not exist");
    });

    open("the guide to the bar shows the marks on this screen and goes back to its own line", "/next/guias/", async ({ page }) => {
      const link = page.locator('[data-key="sitios"] .ok-row-main');
      await link.click();
      await page.locator(".ok-steps").waitFor();
      assert.deepEqual(await page.locator(".ok-step-mark > *").evaluateAll((marks) => marks.map((one) => one.classList[0])), wide ? ["ok-ic", "ok-agent", "ok-face"] : ["ok-agent", "ok-face"]);
      const steps = await page.locator(".ok-steps").innerText();
      assert.match(steps, wide ? /En la campana/ : /En «Avisos», en Inicio/);
      assert.match(steps, await page.locator("[data-ok-who]:visible summary img").count() ? /En tu foto/ : /En tus iniciales/);
      assert.equal(new URL(page.url()).searchParams.get("abrir"), "sitios");
      await page.keyboard.press("Escape");
      await page.locator(".ok-panel").waitFor({ state: "detached" });
      assert.equal(await link.evaluate((one) => one === document.activeElement), true);
    });

    open("the question takes the words of an empty search but keeps a draft in preference", "/next/guias/", async ({ page }) => {
      const draft = page.getByLabel("Qué ha pasado");
      await page.getByLabel("Buscar en la ayuda").fill("plotter");
      await page.locator(".ok-none button").waitFor();
      await page.locator("[data-ok-action]").click();
      assert.equal(await draft.inputValue(), "plotter");
      await draft.fill("Tinta del plotter");
      await page.getByRole("button", { name: "Cancelar" }).click();
      await page.getByLabel("Buscar en la ayuda").fill("dibujo desconocido");
      await page.locator(".ok-none button").click();
      assert.equal(await draft.inputValue(), "Tinta del plotter");
    });

    open("a problem is told with one line, it says who gets it, and one that was shared is read", "/next/guias/", async ({ page, writes }) => {
      await page.locator("[data-ok-action]").click();
      await page.getByRole("button", { name: "Enviar" }).click();
      await page.getByText("Di qué ha pasado, con una frase.").waitFor();
      assert.deepEqual(writes, []);
      await page.getByLabel("Qué ha pasado").fill("No guarda los cambios");
      // Half written, it goes on where it was after loading the page again. Closed, it waits to be opened.
      await page.reload();
      await page.getByLabel("Qué ha pasado").waitFor();
      assert.equal(await page.getByLabel("Qué ha pasado").inputValue(), "No guarda los cambios");
      await page.getByRole("button", { name: "Cancelar" }).click();
      await page.reload();
      await page.locator("[data-ok-action]").waitFor();
      assert.equal(await page.getByLabel("Qué ha pasado").count(), 0);
      await page.locator("[data-ok-action]").click();
      assert.equal(await page.getByLabel("Qué ha pasado").inputValue(), "No guarda los cambios");
      await page.getByRole("button", { name: "Enviar" }).click();
      await page.locator(".ok-done", { hasText: "Lo recibe quien administra" }).waitFor();
      assert.deepEqual(writes, ["/api/issues/create"]);
      await page.waitForURL((url) => url.searchParams.get("ver") === "problemas");
      await row(page, "Falta el botón de exportar en CRM").locator(".ok-row-main").click();
      await page.locator(".ok-panel", { hasText: "Resuelto" }).getByText("no hay forma de descargar la tabla").waitFor();
    });

    open("the link to an answer that waits for the session does not say that it is gone before knowing it", "/next/guias/", async ({ page }) => {
      let letGo;
      const held = new Promise((done) => { letGo = done; }), gone = page.getByText("Esa guía ya no está"), session = "**/auth/session";
      await page.route(session, async (route) => { await held; await route.continue(); });
      await page.goto(new URL("/next/guias/?abrir=menu", page.url()).href);
      await page.locator(".ok-panel .ok-wait").waitFor();
      assert.equal(await gone.count(), 0);
      letGo();
      await page.locator(".ok-panel-title", { hasText: "Consultar tus permisos" }).waitFor();
      // One that never existed says so at once. When the session cannot be read, nobody knows whether this one is for them.
      await page.goto(new URL("/next/guias/?abrir=nada", page.url()).href);
      await gone.waitFor();
      await page.unroute(session);
      await page.route(session, (route) => route.abort());
      await page.goto(new URL("/next/guias/?abrir=menu", page.url()).href);
      await page.getByText("No se ha podido comprobar si tienes esa guía").waitFor();
      assert.equal(await gone.count(), 0);
      await page.unroute(session);
      await page.locator(".ok-panel").getByRole("button", { name: "Reintentar" }).click();
      await page.locator(".ok-panel-title", { hasText: "Consultar tus permisos" }).waitFor();
    });

    open("while the session has not said whose some answers are, the list says that it is not whole, and a search does not say that there is nothing", "/next/guias/", async ({ page }) => {
      let letGo;
      const held = new Promise((done) => { letGo = done; }), nothing = page.getByText("Nada con esas palabras"), area = page.locator(".ok-list-area"), menu = row(page, "Consultar tus permisos"), session = "**/auth/session";
      await page.route(session, async (route) => { await held; await route.continue(); });
      await page.goto(new URL("/next/guias/", page.url()).href);
      await row(page, "Ponerlo en claro o en oscuro").waitFor();
      assert.deepEqual([await area.getAttribute("aria-busy"), await menu.count()], ["true", 0]);
      const search = page.getByRole("searchbox", { name: "Buscar en la ayuda" });
      await search.fill("ordenar tu menú");
      await area.locator(".ok-wait").waitFor();
      assert.equal(await nothing.count(), 0);
      letGo();
      await menu.waitFor();
      assert.deepEqual([await area.getAttribute("aria-busy"), await search.inputValue()], [null, "ordenar tu menú"]);
      // It could not be read: nobody knows whether that one is for them, and it can be asked for again.
      await page.unroute(session);
      await page.route(session, (route) => route.abort());
      await page.goto(new URL("/next/guias/?buscar=ordenar+tu+men%C3%BA", page.url()).href);
      await area.getByText("No se ha podido comprobar si tienes esa guía").waitFor();
      assert.deepEqual([await area.getAttribute("aria-busy"), await nothing.count()], [null, 0]);
      await page.unroute(session);
      await area.getByRole("button", { name: "Reintentar" }).click();
      await menu.waitFor();
      await search.fill("palabra inventada");
      await nothing.waitFor();
    });

    open("when the server has written the page without the tools, nobody is told that the answer about them is gone", "/next/guias/", async ({ page }) => {
      const at = (query) => new URL("/next/guias/" + query, page.url()).href, unknown = page.getByText("No se ha podido comprobar si tienes esa guía");
      // As when they have taken more than its second.
      await page.route((url) => url.pathname === "/next/guias/", async (route) => {
        const answer = await route.fetch(), body = (await answer.text()).replace(/(id="ok-data">)([^<]+)/, (all, tag, text) => { const own = JSON.parse(text); return tag + JSON.stringify({ ...own, partial: ["tools"], catalogue: own.catalogue.map((group) => (group.id === "tools" ? { ...group, items: [] } : group)) }).replaceAll("<", "\\u003c"); });
        await route.fulfill({ response: answer, body });
      });
      await page.goto(at("?abrir=herramienta"));
      await unknown.waitFor();
      await page.goto(at("?buscar=abrir+una+herramienta+del+equipo"));
      await unknown.waitFor();
      assert.equal(await page.getByText("Nada con esas palabras").count(), 0);
      // What does not depend on them is said as always.
      await page.goto(at("?abrir=nada"));
      await page.getByText("Esa guía ya no está").waitFor();
      await page.goto(at("?abrir=herramienta"));
      await unknown.waitFor();
      await page.unrouteAll();
      await page.getByRole("button", { name: "Reintentar" }).click();
      await page.locator(".ok-panel-title", { hasText: "Abrir una herramienta del equipo" }).waitFor();
    });

    open("what is sent carries the token of the session, and when the session has ended nothing of it stays nor is asked for again", "/next/guias/", async ({ page }) => {
      const token = await page.evaluate(async () => (await (await fetch("/auth/session")).json()).csrf_token), sent = [];
      const over = { status: 401, json: { error: "authentication_required" } };
      await page.route("**/api/issues/create", (route) => { sent.push(route.request().headers()["x-csrf-token"]); return route.fulfill(over); });
      await page.locator("[data-ok-action]").click();
      await page.getByLabel("Qué ha pasado").fill("No guarda los cambios");
      // The example signs somebody in as soon as they arrive. Here the page, asked for again, is the way in.
      await page.route("**/auth/session", (route) => route.fulfill(over));
      await page.route((url) => ["/", "/next/guias/"].includes(url.pathname), (route) => route.fulfill({ contentType: "text/html", body: "<h1>Entrar</h1>" }));
      await page.getByRole("button", { name: "Enviar" }).click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.deepEqual([Boolean(token), sent, (await page.content()).includes("No guarda los cambios")], [true, [token], false]);
    });

    open("the form of a problem stays as it is when the menu changes, and the page of now says what was told", "/next/guias/", async ({ page, writes }) => {
      const loads = [], field = page.getByLabel("Qué ha pasado"), own = (url) => url.pathname === "/next/guias/", back = () => page.evaluate(() => dispatchEvent(new Event("focus")));
      const write = async (text) => { await page.locator("[data-ok-action]").click(); await field.fill(text); };
      await write("No guarda");
      page.on("load", () => loads.push(page.url()));
      await page.route(own, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace('"can":[', '"can":["x",') }); });
      await back();
      await page.waitForFunction(() => !document.querySelector(".ok-row"));
      assert.deepEqual([loads.length, await field.inputValue(), await field.evaluate((one) => document.activeElement === one)], [0, "No guarda", true]);
      await page.keyboard.type(" los cambios");
      await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Enviar" }).click()]);
      await page.locator(".ok-done", { hasText: "No guarda los cambios" }).getByText("Lo recibe quien administra").waitFor();
      assert.deepEqual([writes, await field.count(), new URL(page.url()).searchParams.get("ver")], [["/api/issues/create"], 0, "problemas"]);
      // Whoever leaves it gets the page of now, with the form closed and what was written in it kept.
      await page.unroute(own);
      await write("Otro");
      await page.route(own, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace('"can":[', '"can":["y",') }); });
      await back();
      await page.waitForFunction(() => !document.querySelector(".ok-list-area"));
      await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Cancelar" }).click()]);
      await page.locator("[data-ok-action]").waitFor();
      assert.equal(await field.count(), 0);
      await page.locator("[data-ok-action]").click();
      assert.equal(await field.inputValue(), "Otro");
    });

    open("the first day is told in a few lines that lead to the whole guide, and the address of an answer that is gone opens the one in its place", "/next/guias/", async ({ page, origin }) => {
      for (const gone of ["interfaz", "cliente"]) {
        await page.goto(`${origin}/next/guias/?abrir=${gone}`);
        await page.locator(".ok-panel-title", { hasText: "Qué hay en cada sitio" }).waitFor();
        assert.equal(await page.getByText("Esa guía ya no está").count(), 0);
      }
      for (const [name, address, title] of [["Tu primer día", "/next/guias/primer-dia/", "Tu primer día"]]) {
        await page.goto(origin + "/next/guias/");
        await row(page, name).locator(".ok-row-main").click();
        await page.locator(".ok-panel").getByRole("link", { name: "Guía completa" }).click();
        await page.waitForURL(origin + address);
        await page.getByRole("heading", { level: 1, name: title }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      }
    });

    open("the addresses of before lead to their part, and nothing is wider than the screen", "/next/incidencias/#ver=empresa-ejemplo/plane/12", async ({ page }) => {
      await page.locator(".ok-panel-title", { hasText: "El tablero no guarda el orden" }).waitFor();
      if (!wide) await page.locator("[data-ok-back]").click(); // On a phone what is open takes the whole page.
      await tab(page, "Novedades").click();
      await page.locator(".ok-row").first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    });
  });
}

// What the pages of the guides, the news and the problems of before said and let do. What it decides without a screen is in
// tests/help-*.test.mjs. The module `issues` is not in this repository: where the example does not give one of its answers,
// the test puts it (shapes, tests/frame-issues-page.test.mjs).
for (const { name, launch, context, wide } of browsers().filter(({ name }) => ["chromium, computer", "webkit, phone"].includes(name))) {
  describe(`what the pages before did, ${name}`, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    /** `who`: of the module, «ok», with two problems to read, or «admin». `change`: what the module answers instead, by the end of its address; a number is a failure. */
    const open = (title, who, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path: `/next/?incidencias=${who}`, ready: ".ok-band" }, async ({ page }) => {
      const answers = new Map();
      await page.route((url) => answers.has(url.pathname), async (route) => {
        const answer = answers.get(new URL(route.request().url()).pathname);
        if (typeof answer === "number") return route.fulfill({ status: answer, json: { error: "unavailable" } });
        const own = await route.fetch();
        return route.fulfill({ response: own, json: answer(await own.json()) });
      });
      await use({ page, change: (path, answer) => (answer === null ? answers.delete(path) : answers.set(path, answer)),
        // On a phone, what is open covers the list.
        go: async (path) => { await page.goto(demo.address + path); await page.waitForSelector(".ok-split.is-help .ok-list-area:not([aria-busy])", { state: "attached" }); } });
    }));
    const list = (page) => page.locator(".ok-list-area"), panel = (page) => page.locator(".ok-panel");

    open("one that moved or cannot be read is not solved, and neither the list nor its page says so", "ok", async ({ page, change, go }) => {
      change("/api/issues/issues", (body) => ({ ...body, items: body.items.map((item) => (item.number === 7 ? { ...item, state: "moved" } : item.number === 12 ? { ...item, state: "unavailable" } : item)) }));
      change("/api/issues/issue", (body) => ({ ...body, state: "moved" }));
      await go("/next/incidencias/");
      assert.match(await list(page).locator("#ok-g-other").innerText(), /^Otros\s+2$/);
      assert.equal(await list(page).getByText("Resueltos").count(), 0);
      await list(page).locator("[data-key='empresa-ejemplo/portal/7'] a").click();
      await panel(page).getByText("Movido", { exact: true }).waitFor();
    });

    open("until the administration of the problems is read, its page and the list say that they are loading, and not that there is nothing", "admin", async ({ page, change }) => {
      const nobody = list(page).getByText("Nadie ha contado ningún problema"), bars = page.locator(".ok-panel .ok-wait i");
      change("/api/issues/issues", (body) => ({ ...body, items: [], total: 0, nextPage: null }));
      let letGo;
      const held = new Promise((done) => { letGo = done; }), administration = "**/api/issues/admin";
      await page.route(administration, async (route) => { await held; await route.fallback(); });
      change("/api/issues/admin", (body) => ({ ...body, activity: [], notices: [], requests: [], inbox: [] }));
      await page.goto(demo.address + "/next/guias/?ver=problemas&abrir=actividad");
      await page.locator(".ok-list-area[aria-busy] .ok-wait").waitFor({ state: "attached" });
      await bars.first().waitFor();
      assert.equal(await panel(page).getAttribute("aria-busy"), "true");
      // On a computer the panel has a ground of its own.
      const [bar, ground] = await bars.first().evaluate((own) => [own, own.closest(".ok-panel")].map((one) => getComputedStyle(one).backgroundColor));
      assert.notEqual(bar, ground);
      await page.goto(demo.address + "/next/guias/?ver=problemas");
      await list(page).locator(".ok-wait").waitFor();
      assert.equal(await nobody.count(), 0);
      letGo();
      await nobody.waitFor();
      assert.equal(await page.locator(".ok-list-area[aria-busy], .ok-wait").count(), 0);
      // If it cannot be read, that is what is said.
      change("/api/issues/admin", 503);
      await page.goto(demo.address + "/next/guias/?ver=problemas");
      await list(page).getByText("No se ha podido leer quién puede contarlos y leerlos.").waitFor();
      assert.equal(await nobody.count(), 0);
    });

    open("what could not be read is said, each part by itself and with a way to try again", "admin", async ({ page, change, go }) => {
      change("/api/issues/admin", 503);
      await go("/next/guias/?ver=problemas");
      const wrong = list(page).getByText("No se ha podido leer quién puede contarlos y leerlos.");
      await wrong.waitFor();
      change("/api/issues/admin", null);
      await wrong.getByRole("button", { name: "Reintentar" }).click();
      await list(page).getByRole("heading", { name: "Quién puede contarlos y leerlos" }).waitFor();
      change("/api/issues/me", (body) => ({ ...body, grants: [{ repo: "empresa-ejemplo/portal", number: 7 }] }));
      change("/api/issues/issues", 503);
      await go("/next/guias/?ver=problemas");
      await list(page).getByText("No se han podido cargar los problemas").waitFor();
      assert.equal(await list(page).getByText(/^(Nadie ha|No has) contado ningún problema$/).count(), 0, "it is not an empty list");
      assert.ok(await list(page).getByRole("heading", { name: "Quién puede contarlos y leerlos" }).isVisible());
    });

    open("who administers sees what each one had, what is on its way, and why somebody cannot be added", "admin", async ({ page, change, go }) => {
      change("/api/issues/admin", (body) => ({ ...body, pending: [{ ...body.pending[0], grants: [{ repo: "empresa-ejemplo/portal", number: 3 }, { repo: "empresa-ejemplo/portal", number: 9 }] }],
        requests: [{ status: "pending", person: body.users[0].id, repo: "empresa-ejemplo/portal", created: "2026-01-05T09:00:00Z" }, { status: "unknown", person: body.users[1].id, repo: "empresa-ejemplo/portal", created: "2026-01-04T09:00:00Z" }] }));
      change("/api/admin/people", 503);
      await go("/next/incidencias/#admin");
      const pending = await list(page).locator("section[aria-labelledby=ok-g-pending] .ok-row").innerText();
      assert.match(pending, /Contaba en Plane · leía OIKSYS #3, OIKSYS #9/);
      assert.ok(await list(page).locator("section[aria-labelledby=ok-g-pending] .ok-row-context > span").evaluate((own) => own.scrollWidth <= own.clientWidth + 1), "whole, also on a phone");
      assert.ok(await page.locator("#ok-g-share").evaluate((own) => { const { top } = own.getBoundingClientRect(); return top >= 0 && top < innerHeight; }), "«#admin» leads to what waits to be shared");
      await list(page).getByRole("button", { name: "Añadir a alguien" }).click();
      const box = page.locator("dialog[open]");
      await box.getByText("No se ha podido leer el equipo.").waitFor();
      change("/api/admin/people", null);
      await box.getByRole("button", { name: "Reintentar" }).click();
      await box.locator(".ok-choices-list button").first().waitFor();
      await box.getByRole("button", { name: "Cerrar" }).click();
      await go("/next/guias/?ver=problemas&abrir=actividad");
      await panel(page).locator("li").first().waitFor();
      const activity = await panel(page).innerText();
      assert.match(activity, /está enviando un problema de OIKSYS\. Si tarda, búscalo en GitHub antes de repetirlo\. 5 ene/);
      assert.match(activity, /No se sabe si llegó el problema de OIKSYS que envió .+\. Búscalo en GitHub antes de repetirlo\. 4 ene/);
      await go("/next/guias/?ver=problemas&abrir=persona-nadie");
      await panel(page).getByText("Esa persona ya no está aquí").waitFor();
      change("/api/admin/people", (body) => ({ ...body, users: [] }));
      await go("/next/guias/?ver=problemas");
      await list(page).getByRole("button", { name: "Añadir a alguien" }).click();
      await box.getByText("Ya están todas las personas del equipo.").waitFor();
    });

    open("who does not administer is told so, and whose list is empty is told what to expect", "ok", async ({ page, change, go }) => {
      await go("/next/guias/?ver=problemas&abrir=actividad");
      await panel(page).getByText("Esto lo abre quien administra los problemas").waitFor();
      change("/api/issues/me", (body) => ({ ...body, grants: [] }));
      await go("/next/guias/?ver=problemas");
      await list(page).getByText("Todavía no hay ninguno que puedas leer").waitFor();
      const administer = (...names) => change("/api/bff/v1/administrators", (body) => ({ ...body, administrators: names.map((name) => ({ name })) }));
      change("/api/issues/me", 403);
      administer("Irene Ejemplo");
      await go("/next/guias/?abrir=problema");
      await panel(page).getByText("Tu cuenta no puede contar problemas. Pide acceso a Irene Ejemplo.").waitFor();
      assert.equal(await page.locator("[data-ok-action]").isVisible(), false, "and it has no button for it");
      // An owner who is alone has nobody to ask, and is not sent to ask themselves.
      administer();
      for (const at of ["?abrir=problema", "?ver=problemas"]) {
        await go("/next/guias/" + at);
        await page.getByText(/^Tu cuenta no puede contar problemas\.?$/).first().waitFor();
        assert.doesNotMatch(await page.locator("main").innerText(), /Pide acceso|quien administra/);
      }
    });

    open("the filter of the guides of before leads to the answer there is now, and the menu is explained only where it can be put in order", "ok", async ({ page, change, go }) => {
      await go("/next/guias/?tipo=incidencias");
      await panel(page).locator(".ok-panel-title", { hasText: "Contar un problema y seguirlo" }).waitFor();
      assert.equal(new URL(page.url()).search, "?abrir=problema");
      const menu = row(page, "Consultar tus permisos"), all = async (views) => { change("/auth/session", ({ views: before, ...own }) => ({ ...own, ...(views ? { views } : {}) })); await go("/next/guias/"); await page.locator(".ok-list-area:not([aria-busy])").waitFor(); };
      await all(true);
      await menu.waitFor();
      await all(false);
      await row(page, "Ponerlo en claro o en oscuro").waitFor();
      assert.equal(await menu.count(), 0);
    });

    open("telling one says which one it is, and a refusal says what the module says", "ok", async ({ page, change, go }) => {
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]");
      await box.getByLabel("Qué ha pasado").fill("No se guarda");
      await page.route("**/api/issues/create", (route) => route.fulfill({ status: 429, json: { error: "Has alcanzado el límite de creación por hora." } }), { times: 1 });
      await box.getByRole("button", { name: "Enviar" }).click();
      await box.getByText("No se ha enviado. Lo que has escrito sigue aquí. Has alcanzado el límite de creación por hora.").waitFor();
      await box.getByRole("button", { name: "Enviar" }).click();
      await page.locator(".ok-done").getByText(/^(OIKSYS|Plane) #\d+ · No se guarda$/).waitFor();
    });

    open("whoever comes back after a while keeps what they were writing, and nothing of the problems that cannot be read again", "ok", async ({ page, change, go }) => {
      const field = page.getByLabel("Qué ha pasado"), titles = () => page.evaluate(() => /Falta el botón de exportar|El tablero no guarda/.test(document.title + document.body.textContent));
      const away = () => page.evaluate(() => { const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); Date.now = () => now() + 61_000; set(false); Date.now = now; });
      await go("/next/guias/?ver=problemas");
      await list(page).getByText("Falta el botón de exportar en CRM").waitFor();
      assert.equal(await titles(), true);
      await page.locator("[data-ok-action]").click();
      await field.fill("No guarda los cambios");
      for (const path of ["me", "issues", "issue"]) change("/api/issues/" + path, 503);
      await away();
      await list(page).getByText("No se han podido cargar los problemas").waitFor({ state: "attached" });
      await page.locator(".ok-covered").waitFor({ state: "detached" });
      assert.deepEqual([await titles(), await field.inputValue(), await field.evaluate((one) => document.activeElement === one)], [false, "No guarda los cambios", true]);
      for (const path of ["me", "issues", "issue"]) change("/api/issues/" + path, null);
      await page.getByRole("button", { name: "Enviar" }).click();
      await page.locator(".ok-done", { hasText: "No guarda los cambios" }).waitFor();
      await list(page).getByText("Falta el botón de exportar en CRM").waitFor();
    });

    open("one whose answer was lost is said to have arrived when they send it corrected, and it can be seen", "admin", async ({ page, go }) => {
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]"), field = box.getByLabel("Qué ha pasado"), send = box.getByRole("button", { name: "Enviar", exact: true });
      await field.fill("No guarda");
      await page.route("**/api/issues/create", async (route) => { await route.fetch(); return route.abort(); }, { times: 1 });
      await send.click();
      await box.getByText("No se sabe si ha llegado. Puedes enviarlo otra vez: no saldrá dos veces.").waitFor();
      await field.fill("No guarda los cambios de un cliente");
      await send.click();
      const said = box.getByRole("alert");
      await said.getByText(/^Lo que enviaste antes sí llegó: OIKSYS #\d+ · No guarda\. Lo que has escrito ahora no se ha enviado\.$|^Lo que enviaste antes sí llegó: Plane #\d+ · No guarda\. Lo que has escrito ahora no se ha enviado\.$/).waitFor();
      assert.deepEqual([await field.inputValue(), await box.getByRole("button", { name: "Enviar como otro" }).count(), await send.count()], ["No guarda los cambios de un cliente", 1, 0]);
      const number = /#(\d+)/.exec(await said.innerText())[1];
      await said.getByRole("button", { name: "Verlo" }).click();
      await panel(page).getByText(new RegExp(`#${number}$`)).first().waitFor();
      assert.equal(await box.count(), 0);
      // What was written waits, and goes as another one.
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-action]").click();
      assert.equal(await field.inputValue(), "No guarda los cambios de un cliente");
      await send.click();
      await page.locator(".ok-done", { hasText: "No guarda los cambios de un cliente" }).waitFor();
    });

    open("whoever cannot see yet the one that did arrive is told what comes of it, before what has not been sent", "ok", async ({ page, go }) => {
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]"), field = box.getByLabel("Qué ha pasado"), send = box.getByRole("button", { name: "Enviar", exact: true }), said = box.getByRole("alert");
      await field.fill("Primero");
      await page.route("**/api/issues/create", async (route) => { await route.fetch(); return route.abort(); }, { times: 1 });
      await send.click();
      await said.waitFor();
      await field.fill("Segundo");
      await send.click();
      await said.getByText(/^Lo que enviaste antes sí llegó: .+ #\d+ · Primero\. Lo recibe quien administra\. Lo verás aquí cuando lo comparta contigo\. Lo que has escrito ahora no se ha enviado\.$/).waitFor();
      assert.equal(await said.getByRole("button").count(), 0);
    });

    open("when nobody knows whether it arrived, it says whom to ask, and another goes only if they want", "falla", async ({ page, go }) => {
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]"), field = box.getByLabel("Qué ha pasado"), send = box.getByRole("button", { name: "Enviar", exact: true }), said = box.getByText(/^No se sabe si ha llegado lo que enviaste\. Pregúntaselo a .+ antes de enviar otro\.$/);
      await field.fill("No guarda");
      await send.click();
      await said.waitFor();
      await field.fill("No guarda los cambios");
      assert.equal(await said.count(), 0);
      await send.click();
      await said.waitFor();
      assert.equal(await box.getByText(/No se ha enviado|identificador/).count(), 0);
      await page.context().request.get(demo.address + "/next/?incidencias=ok");
      await box.getByRole("button", { name: "Enviar como otro" }).click();
      await page.locator(".ok-done", { hasText: "No guarda los cambios" }).waitFor();
    });

    open("what was half written comes back from a search that finds nothing", "ok", async ({ page, go }) => {
      await go("/next/guias/");
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]"), field = box.getByLabel("Qué ha pasado");
      await field.fill("No guarda los cambios");
      await box.getByRole("button", { name: "Cancelar" }).click();
      await page.getByLabel("Buscar en la ayuda").fill("zzz");
      await list(page).getByRole("button", { name: "Contar un problema" }).click();
      assert.equal(await field.inputValue(), "No guarda los cambios");
    });

    open("saving the permissions of a person puts back nothing that somebody else took away", "admin", async ({ page, go }) => {
      const elsewhere = async (change) => {
        const own = (await (await page.context().request.get(demo.address + "/api/issues/admin")).json()).users.find((one) => one.id === "p-ana"), { grants, ...user } = own;
        assert.equal((await page.context().request.post(demo.address + "/api/issues/admin/user", { data: { ...user, ...change } })).status(), 200);
        return own;
      };
      await go("/next/guias/?ver=problemas&abrir=persona-p-ana");
      const enters = panel(page).getByLabel("Puede entrar en Problemas"), other = panel(page).getByLabel("OIKSYS", { exact: true }), save = panel(page).getByRole("button", { name: "Guardar permisos" });
      await enters.waitFor();
      const before = await elsewhere({ active: false }), first = await other.isChecked();
      assert.equal(await enters.isChecked(), true);
      await other.setChecked(!first);
      await save.click();
      await panel(page).getByText("Alguien ha cambiado estos permisos antes. Revisa cómo han quedado y guarda otra vez.").waitFor();
      assert.deepEqual([await enters.isChecked(), await other.isChecked()], [false, !first]);
      await save.click();
      await page.locator(".ok-done", { hasText: "Permisos guardados" }).waitFor();
      assert.deepEqual([await enters.isChecked(), await other.isChecked()], [false, !first]);
      const after = await elsewhere({ active: before.active, createRepos: before.createRepos });
      assert.deepEqual([after.active, after.createRepos.length], [false, before.createRepos.length + (first ? -1 : 1)]);
    });

    open("a no that comes late is never read as if it were of the next person", "admin", async ({ page, go }) => {
      const save = panel(page).getByRole("button", { name: "Guardar permisos" }), notice = "Alguien ha cambiado estos permisos antes. Revisa cómo han quedado y guarda otra vez.", saved = [];
      const pick = (name) => (wide ? Promise.resolve() : page.locator("[data-ok-back]").click()).then(() => page.locator(".ok-row", { has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) }).locator(".ok-row-main").click()).then(() => panel(page).locator(".ok-panel-title", { hasText: name }).waitFor());
      await go("/next/guias/?ver=problemas&abrir=persona-p-ana");
      await save.waitFor();
      let letGo;
      const held = new Promise((done) => { letGo = done; });
      await page.route("**/api/issues/admin", async (route) => { await held; await route.continue(); });
      // The module says no to what is saved of Ana, and yes to the rest, that is not kept so that it is there for the others.
      await page.route("**/api/issues/admin/user", (route) => { const body = route.request().postDataJSON(); saved.push(body); return route.fulfill(body.id === "p-ana" ? { status: 409, json: { error: "Los permisos han cambiado. Recarga el panel." } } : { status: 200, json: {} }); });
      const no = page.waitForResponse("**/api/issues/admin/user");
      await save.click();
      await no;
      await pick("Luis Pardo");
      assert.equal(await save.isDisabled(), false, "the next one does not wait for the one before");
      letGo();
      const line = page.locator(".ok-done", { hasText: notice });
      await line.waitFor();
      assert.match(await line.innerText(), /Permisos\s+Ana Nueva/);
      assert.equal(await panel(page).getByRole("alert").count(), 0, "nothing of it in the page of the other person");
      await page.unroute("**/api/issues/admin");
      await save.click();
      await page.locator(".ok-done", { hasText: "Permisos guardados" }).getByText("Luis Pardo").waitFor();
      assert.deepEqual(saved.map(({ id, label }) => [id, label]), [["p-ana", "Ana Nueva"], ["p-luis", "Luis Pardo"]]);
      // What there is now cannot be read either: it says that, and to look at it only once it is there.
      await pick("Ana Nueva");
      await page.route("**/api/issues/admin", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
      await save.click();
      await panel(page).getByText("Alguien ha cambiado los permisos antes, y no se ha podido leer cómo han quedado.").waitFor();
      assert.equal(await page.getByText(notice).count(), 0);
      await page.unroute("**/api/issues/admin");
      await panel(page).getByRole("button", { name: "Reintentar" }).click();
      await panel(page).getByText(notice).waitFor();
    });

    open("the page of a person says which of two savings was kept, and that the permissions could not be read", "admin", async ({ page, go }) => {
      const save = panel(page).getByRole("button", { name: "Guardar permisos" }), other = panel(page).getByLabel("OIKSYS", { exact: true });
      const pick = async (name) => { if (!wide) await page.locator("[data-ok-back]").click(); await page.locator(".ok-row", { has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) }).locator(".ok-row-main").click(); await panel(page).locator(".ok-panel-title", { hasText: name }).waitFor(); };
      await go("/next/guias/?ver=problemas&abrir=persona-p-ana");
      await save.waitFor();
      const before = await other.isChecked();
      // The first is kept at once, and its yes arrives after the no of the second.
      let letGo, arrived, times = 0;
      const held = new Promise((done) => { letGo = done; }), kept = new Promise((done) => { arrived = done; });
      await page.route("**/api/issues/admin/user", async (route) => { const first = !times++, response = await route.fetch(); if (first) { arrived(); await held; } await route.fulfill({ response }); });
      await other.setChecked(!before);
      await save.click();
      await kept;
      await pick("Luis Pardo");
      await pick("Ana Nueva");
      await save.click();
      await panel(page).getByRole("alert").getByText("Alguien ha cambiado estos permisos antes.").waitFor();
      letGo();
      await page.locator(".ok-done", { hasText: "Guardado el cambio anterior" }).getByText("Ana Nueva").waitFor();
      assert.equal(await panel(page).getByRole("alert").getByText("Alguien ha cambiado estos permisos antes.").count(), 1);
      // As it was, for the rest. It cannot be read again, and the page of the person says it, also where it covers the list.
      await page.route("**/api/issues/admin", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
      await other.setChecked(before);
      await save.click();
      await page.locator(".ok-done", { hasText: "Permisos guardados" }).waitFor();
      const unread = panel(page).getByText("No se ha podido leer quién puede contarlos y leerlos.");
      await unread.waitFor();
      assert.equal(await other.isChecked(), before);
      await page.unroute("**/api/issues/admin");
      await panel(page).getByRole("button", { name: "Reintentar" }).click();
      await unread.waitFor({ state: "detached" });
    });

    open("what was saved though its answer was lost is not said to be unsaved, nor somebody else's", "admin", async ({ page, go }) => {
      const save = panel(page).getByRole("button", { name: "Guardar permisos" }), enters = panel(page).getByLabel("Puede entrar en Problemas"), other = panel(page).getByLabel("OIKSYS", { exact: true }), saved = page.locator(".ok-done", { hasText: "Permisos guardados" });
      const says = (text) => panel(page).getByRole("alert").getByText(text).waitFor();
      /** The module saves the next one, and what is between answers with a failure. What there is cannot be read either. */
      const lost = async () => {
        await page.route("**/api/issues/admin", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
        await page.route("**/api/issues/admin/user", async (route) => { await route.fetch(); await route.fulfill({ status: 502, body: "" }); }, { times: 1 });
        await save.click();
        await says("No se sabe si se ha guardado.");
      };
      await go("/next/guias/?ver=problemas&abrir=persona-p-ana");
      await save.waitFor();
      const before = await other.isChecked(), entered = await enters.isChecked();
      await other.setChecked(!before);
      await lost();
      await page.unroute("**/api/issues/admin");
      await save.click();
      await saved.waitFor();
      assert.deepEqual([await other.isChecked(), await panel(page).getByRole("alert").count()], [!before, 0]);
      // Something else is saved after it. It leaves the person as they were, for the rest.
      await other.setChecked(before);
      await lost();
      await enters.setChecked(!entered);
      await save.click();
      await says("Puede ser por tu cambio anterior.");
      await page.unroute("**/api/issues/admin");
      await panel(page).getByRole("button", { name: "Reintentar" }).click();
      await says("Se guardó tu cambio anterior, y este no. Mira lo que hay ahora y vuelve a intentarlo.");
      assert.deepEqual([await other.isChecked(), await enters.isChecked()], [before, !entered]);
    });

    open("the problem that was open goes when it is not theirs to read, whatever the rest answers", "ok", async ({ page, change, go }) => {
      const back = () => page.evaluate(() => { const set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); set(false); });
      const seen = () => page.evaluate(() => /El tablero no guarda|Al mover una columna/.test(document.title + document.body.textContent));
      for (const [me, rest] of [[(body) => ({ ...body, grants: body.grants.filter((one) => one.number !== 12) }), 503], [403, null]]) {
        await go("/next/guias/?ver=problemas&abrir=empresa-ejemplo/plane/12");
        await panel(page).getByText("Al mover una columna").waitFor();
        change("/api/issues/me", me);
        change("/api/issues/issues", rest);
        await back();
        await panel(page).getByText("No encontramos ese problema").waitFor();
        assert.equal(await seen(), false);
        change("/api/issues/me", null);
        change("/api/issues/issues", null);
      }
    });

    open("choosing whom to add goes with the administration", "admin", async ({ page, change, go }) => {
      await go("/next/guias/?ver=problemas");
      await list(page).getByRole("button", { name: "Añadir a alguien" }).click();
      const box = page.locator("dialog[open]");
      await box.locator(".ok-choices-list button").first().waitFor();
      change("/api/issues/me", (body) => ({ ...body, admin: false, grants: [], createRepos: [] }));
      await page.evaluate(() => { for (const hidden of [true, false]) { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); } });
      await list(page).getByText("Todavía no hay ninguno que puedas leer").waitFor();
      assert.equal(await box.count(), 0);
    });

    open("what somebody left half written waits for them, and goes when another person comes in", "ok", async ({ page, go }) => {
      const kept = () => page.evaluate(() => Object.values(sessionStorage).filter((one) => one.includes("No guarda los cambios")).length), enter = (role, path = "/next/") => page.goto(`${demo.address}${path}?rol=${role}`);
      const write = async () => { await go("/next/guias/"); await page.locator("[data-ok-action]").click(); await page.getByLabel("Qué ha pasado").fill("No guarda los cambios"); };
      for (const [other, there] of [["studio", "/next/"], ["studio", "/next/perfil/"], ["client", "/next/"]]) {
        await enter("admin");
        await write();
        await enter("admin");
        await go("/next/guias/");
        assert.equal(await kept(), 1, "they come back to it");
        await enter(other, there);
        await page.waitForFunction(() => !Object.values(sessionStorage).some((one) => one.includes("No guarda los cambios")));
      }
    });

    open("an address cut in the middle of a letter opens the page all the same", "ok", async ({ page, go }) => {
      await go("/next/guias/#%");
      await row(page, "Instalarlo en un iPhone").waitFor();
    });

    open("a recording that does not load says so, and marks the part that is being played", "ok", async ({ page, go }) => {
      await page.route("**/guias/video/**", (route) => route.fulfill({ status: 404, body: "" }));
      await go("/next/guias/?abrir=plane-recepcion");
      const film = panel(page).locator("video");
      await film.evaluate((own) => { Object.defineProperty(own, "currentTime", { configurable: true, value: 1e6 }); own.dispatchEvent(new Event("timeupdate")); });
      const parts = panel(page).locator(".ok-parts button");
      assert.equal(await parts.last().getAttribute("aria-current"), "true");
      assert.equal(await panel(page).locator(".ok-parts [aria-current]").count(), 1);
      await parts.first().click();
      await panel(page).getByText("El vídeo no se ha podido cargar.").waitFor();
      assert.ok(await panel(page).getByRole("button", { name: "Reintentar" }).isVisible());
      await panel(page).getByRole("link", { name: "Dónde está ahora cada cosa" }).click();
      await panel(page).getByRole("heading", { name: "Qué hay en cada sitio" }).waitFor();
    });

    open("the address of the news opens them, and says so when there are none", "ok", async ({ page, go }) => {
      await go("/noticias/");
      assert.equal(new URL(page.url()).search, "?ver=novedades");
      // A company that has not published any yet: the build leaves its list empty.
      await page.route("**/next/guias/?*", async (route) => { const own = await route.fetch(); return route.fulfill({ response: own, body: (await own.text()).replace(/data-ok-news-list="[^"]*"/, 'data-ok-news-list="[]"') }); });
      await go("/next/guias/?ver=novedades");
      await list(page).getByText("Todavía no hay novedades publicadas.").waitFor();
    });

    open("«Cómo se conecta» opens beside the list, at the place its address says, and each part leads to the others and to its sheet", "studio", async ({ page, go }) => {
      await go("/next/guias/");
      await list(page).getByRole("searchbox").fill("cómo se conecta");
      await list(page).getByRole("link", { name: /^Cómo se conecta cada aplicación/ }).click();
      await panel(page).getByRole("heading", { name: "Cómo se conecta cada aplicación" }).waitFor();
      const inSight = (id) => page.waitForFunction((own) => { const { top } = document.getElementById(own)?.getBoundingClientRect() ?? {}; return top >= 0 && top < innerHeight; }, id);
      await go("/next/guias/?abrir=conexiones#app-crm");
      await inSight("app-crm");
      assert.equal(await page.locator("#app-crm .ok-net-sheet").getAttribute("href"), "/next/apps/crm/");
      const other = page.locator("#app-crm > ul a").first(), to = (await other.getAttribute("href")).slice(1);
      await other.click();
      await inSight(to);
      assert.equal(await panel(page).count(), 1, "it is still the map");
      await go("/next/guias/?abrir=conexiones#que-vive-donde");
      await inSight("que-vive-donde");
      assert.ok(await panel(page).evaluate((own) => own.scrollWidth <= own.clientWidth + 1), "nothing goes out of the panel");
    });

    open("an application opens by its name in the address, and who may make a tool has the kit", "admin", async ({ page, go }) => {
      await go("/next/guias/#app-crm");
      assert.equal(new URL(page.url()).searchParams.get("abrir"), "app-crm");
      await panel(page).getByRole("heading", { name: "CRM", exact: true }).waitFor();
      await go("/next/guias/?abrir=crear");
      const kit = panel(page).getByRole("link", { name: "Abrir el kit" });
      assert.deepEqual([new URL(await kit.getAttribute("href"), page.url()).pathname, await kit.getAttribute("target")], ["/empresa-ejemplo/devkit", "_blank"]);
    });

    open("one person among many, and one of the news, are found by writing", "admin", async ({ page, change, go }) => {
      change("/api/issues/admin", (body) => ({ ...body, users: [...body.users, ...Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, label: `Persona ${i}`, active: true, createRepos: [], grants: [], revision: 1 }))] }));
      await go("/next/guias/?ver=problemas");
      const people = list(page).locator("section[aria-labelledby=ok-g-people]"), who = people.getByRole("searchbox", { name: "Buscar a una persona" });
      await who.fill("persona 7");
      assert.deepEqual(await people.locator(".ok-row[data-key] b").allTextContents(), ["Persona 7"]);
      await who.fill("nadie así");
      await people.getByText("Nadie con ese nombre.").waitFor();
      change("/api/issues/admin", null);
      await who.fill("");
      await go("/next/guias/?ver=problemas");
      assert.equal(await who.count(), 0, "three people are found with the eyes");
      await go("/next/guias/?noticias=ok&ver=novedades");
      const news = list(page).getByRole("searchbox", { name: "Buscar en las novedades" }), all = await list(page).locator(".ok-row").count();
      if (wide) {
        const box = (selector) => list(page).locator(".ok-row", { hasText: "La interfaz nueva llega a todo el equipo" }).locator(selector).evaluate((own) => { const { top, bottom, height } = own.getBoundingClientRect(); return { top, bottom, height, middle: (top + bottom) / 2 }; });
        const row = await box("xpath=."), title = await box("b"), whose = await box(".ok-row-context"), when = await box(".ok-row-when");
        assert.ok(title.height > 30 && title.top - row.top >= 9 && row.bottom - title.bottom >= 9, "a title of two lines does not touch the lines around it");
        assert.ok(Math.abs(whose.middle - when.middle) <= 1 && Math.abs(title.middle - when.middle) <= 1, "and whose it is goes at the height of its day");
        assert.equal((await list(page).locator(".ok-row", { hasText: "Plane r1060" }).boundingBox()).height, 40, "the others are as high as they were");
      }
      await news.fill("plane");
      const left = await list(page).locator(".ok-row").count();
      assert.ok(left > 0 && left < all);
      await news.fill("nada de esto");
      await list(page).getByText("Ninguna novedad con esas palabras").waitFor();
      await go("/next/guias/?noticias=vacio");
    });

    open("the row of one whose title is not known says once which one it is", "admin", async ({ page, change, go }) => {
      const shared = (own) => own.activity.find((one) => one.action === "issue.created");
      change("/api/issues/admin", (body) => ({ ...body, activity: [{ ...shared(body), number: 31 }, ...body.activity] }));
      await go("/next/guias/?ver=problemas");
      const own = list(page).locator("section[aria-labelledby=ok-g-share] .ok-row", { hasText: "#31" });
      assert.equal((await own.locator(".ok-row-main").innerText()).split("#31").length - 1, 1);
    });

    if (!wide) open("what opens starts at its beginning, wherever the list was, and going back returns to each place", "studio", async ({ page, go }) => {
      const at = () => page.evaluate(() => scrollY), top = (id) => page.evaluate((own) => document.querySelector(own).getBoundingClientRect().top, id), still = async (is) => page.waitForFunction((y) => Math.abs(scrollY - y) < 2, is);
      await go("/next/guias/");
      const link = list(page).getByRole("link", { name: /^Cómo se conecta cada aplicación/ });
      await link.scrollIntoViewIfNeeded();
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(100);
      const before = await at();
      assert.ok(before > 300);
      await link.click();
      await panel(page).getByRole("heading", { name: "Cómo se conecta cada aplicación" }).waitFor();
      assert.deepEqual([await at(), await top(".ok-panel-title") > 0], [0, true]);
      // One place of the map leads to another, and back.
      await page.locator("#app-crm").scrollIntoViewIfNeeded();
      const other = page.locator("#app-crm > ul a").first();
      await other.scrollIntoViewIfNeeded();
      await page.waitForTimeout(100);
      const from = await at();
      await other.click();
      await page.waitForFunction((y) => scrollY !== y, from);
      await page.goBack();
      await still(from);
      await page.locator("[data-ok-back]").click();
      await still(before);
    });

    if (!wide) open("what has just been done is at the foot of a phone, or over the buttons there are, and leaves with the next thing", "admin", async ({ page, go }) => {
      const done = page.locator(".ok-done"), box = async (place) => { const { y, height } = await place.boundingBox(); return { top: Math.round(y), bottom: Math.round(y + height) }; }, foot = async () => (await box(page.locator(".ok-bar"))).top;
      await go("/next/guias/?ver=problemas&abrir=persona-p-ana");
      await panel(page).getByRole("button", { name: "Guardar permisos" }).click();
      await done.getByText("Permisos guardados").waitFor();
      assert.equal((await box(done)).bottom, await foot(), "the confirmation meets the phone bar");
      // The last field can be brought out from under it.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      assert.ok((await box(panel(page).getByRole("button", { name: "Dar a leer" }))).bottom <= (await box(done)).top);
      await page.locator("[data-ok-back]").click();
      await list(page).locator("section[aria-labelledby=ok-g-people] .ok-row-main").first().click();
      await panel(page).waitFor();
      assert.equal(await done.count(), 0, "it does not cover what opens next");
      await go("/next/guias/?ver=problemas");
      await list(page).locator("section[aria-labelledby=ok-g-share] .ok-row-main").first().click();
      await panel(page).locator(".ok-panel-do").getByRole("button").first().click();
      await done.getByText("Compartido").waitFor();
      // The button goes when the page has read that it is shared: both are measured at once.
      const [bottom, top] = await page.evaluate(() => [document.querySelector(".ok-done").getBoundingClientRect().bottom, document.querySelector(".ok-panel .ok-panel-do")?.getBoundingClientRect().top ?? null].map((one) => one === null ? null : Math.round(one)));
      if (top === null) assert.equal(bottom, await foot()); else assert.ok(bottom <= top + 1);
    });

    if (!wide) open("the three views fit on a phone, also when there are more problems to read", "ok", async ({ page, change, go }) => {
      change("/api/issues/issues", (body) => ({ items: Array.from({ length: 20 }, (_, i) => ({ ...body.items[0], number: 100 + i, state: "open" })), nextOffset: 20 }));
      await go("/next/guias/?ver=problemas");
      await page.locator("[data-ok-view=problems]", { hasText: "al menos 20" }).waitFor();
      assert.ok(await page.locator(".ok-views").evaluate((own) => own.scrollWidth <= own.clientWidth + 1));
    });
  });
}
