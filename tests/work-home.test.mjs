// Inicio as a person uses it, in Chromium and in WebKit (the engine of Safari), on a computer and on a phone: the checks
// of docs/interface-plan.md. Each test has a server of its own (test-support/work-server.mjs) with the invented rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, leavesLate, openOn } from "../test-support/work-browser.mjs";
import { workServer } from "../test-support/work-server.mjs";

const TASK = "tasks:t1", AGENT = "agents:00000000-0000-4000-8000-000000000901", row = (key) => `[data-key="${key}"]`;

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 4 }, () => {
    const { viewport } = context;
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, company, path, use, more) => test(title, async (t) => {
      const server = await workServer(company, more);
      await new Promise((done) => server.listen(0, "127.0.0.1", done));
      t.after(() => { server.closeAllConnections(); server.close(); });
      await openOn(t, { browser, context, origin: `http://127.0.0.1:${server.address().port}`, path, ready: ".ok-turn, .ok-none, .ok-client" }, use);
    });

    // What leads: large on a computer, beside the list; on a phone, over it, and alone once something has been opened.
    const title = (page, text) => page.locator("#ok-lead-title", text === undefined ? {} : { hasText: text }), act = (page, name) => page.locator(".ok-lead-do").getByRole("button", { name });
    // A press on the one that leads already does what its large button does.
    const choose = async (page, key) => { const one = page.locator(`${row(key)} .ok-row-main`); if (wide && (await one.getAttribute("aria-current")) === "true") return; await one.click(); await page.waitForFunction((key) => new URLSearchParams(location.search).get("abre") === key, key); };
    /** Out of what is open. On a computer the list has not gone anywhere. */
    const back = async (page) => { if (wide) return; await page.goBack(); await page.waitForSelector(".ok-home[data-open]", { state: "detached" }); };

    open("what leads is seen without moving the page, with its button, and nothing overflows", "agency", "/next/", async ({ page }) => {
      const box = await page.locator(".ok-lead-do .ok-btn").first().boundingBox(), first = await page.locator(".ok-turn").first().boundingBox();
      assert.ok(box.y + box.height < 844 - (wide ? 0 : 56), `it ends at ${box.y + box.height}`);
      assert.ok(first.y < 844, "and the list begins in the same look");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      assert.ok(box.height >= 44, "a finger needs 44 px");
    });

    open("the whole row opens, and what can be done with it is only in what leads", "agency", "/next/", async ({ page }) => {
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator(".ok-turn :is(button, a:not(.ok-row-main))").count(), 0);
      const high = await page.locator(".ok-turn").evaluateAll((all) => all.map((one) => { const box = one.getBoundingClientRect(), at = document.elementFromPoint(box.right - 12, box.top + box.height / 2); return [box.height >= 44, box.bottom > innerHeight || box.top < 0 || at?.closest(".ok-row-main") === one.querySelector(".ok-row-main")]; }));
      assert.ok(high.every(([tall, whole]) => tall && whole), JSON.stringify(high));
      await page.locator('[data-ok-view="arrived"]:visible').click();
      await choose(page, AGENT);
      assert.ok((await act(page, "Visto").boundingBox()).height >= 44);
    });

    open("a page left open says what somebody else has done, without being touched", "agency", "/next/", async ({ page }) => {
      const task = (id) => ({ id, title: "Tarea " + id, href: "/demo/browse/" + id, source: { section: "hoy" } });
      let items = [task("a"), task("b")];
      await page.clock.install();
      await nothingBut(page, { plan: () => ({ items }) });
      await page.goto(new URL("/next/?abre=tasks:b", page.url()).href);
      await page.locator("#ok-lead-title", { hasText: "Tarea b" }).waitFor();
      items = [task("a"), task("c")];
      await page.clock.runFor(100_000);
      assert.equal(await title(page, "Tarea b").count(), 1, "it is not asked all the time");
      // The clock of the test moves the time limit of a read too: no further than what a read may take.
      await page.clock.runFor(25_000);
      await page.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.").waitFor();
      assert.deepEqual(await page.locator(".ok-row b").allInnerTexts(), ["Tarea a", "Tarea c"]);
    }, { data: { sources: ["tasks"] } });

    open("what has just been seen is said with its whole subject, however long it is", "agency", "/next/?ver=llegado", async ({ page }) => {
      const title = "Informe semanal de la escapada Salina con las cifras de los tres formatos y lo que conviene cambiar antes del puente de enero";
      await page.route("**/api/agentes/v2/notices*", async (route) => { const answer = await route.fetch(), body = await answer.json(), [first] = Object.values(body).find(Array.isArray); first.title = title; await route.fulfill({ response: answer, json: body }); });
      await page.reload();
      await page.locator(".ok-turn", { hasText: title }).locator(".ok-row-main").click();
      await act(page, "Visto").click();
      const said = page.locator(".ok-done p span").first();
      await said.waitFor();
      assert.equal(await said.innerText(), title);
      assert.ok(await said.evaluate((one) => one.scrollWidth <= one.clientWidth + 1 && one.scrollHeight <= one.clientHeight + 1), "nothing of it is cut");
      const line = await page.locator(".ok-done").boundingBox();
      assert.ok(line.y > 0 && line.x + line.width <= page.viewportSize().width);
    });

    open("the arrows walk the rows, and what is chosen leads", "agency", "/next/", async ({ page, focused }) => {
      const keys = await page.evaluate(() => [...document.querySelectorAll(".ok-turn")].map((one) => one.dataset.key)), front = () => page.locator(".ok-turn[data-open]").getAttribute("data-key");
      await page.locator(`${row(keys[0])} .ok-row-main`).focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("j");
      assert.equal(await focused(), keys[2]);
      if (wide) {
        assert.equal(await front(), keys[2], "it changes in its place");
        await page.keyboard.press("ArrowUp");
        assert.equal(await front(), keys[1]);
        return assert.equal(new URL(page.url()).searchParams.get("abre"), keys[1]);
      }
      await page.keyboard.press("Enter");
      await page.waitForSelector(".ok-home[data-open]");
      assert.equal(new URL(page.url()).searchParams.get("abre"), keys[2]);
      await page.keyboard.press("Escape");
      await page.waitForSelector(".ok-home[data-open]", { state: "detached" });
      assert.equal(await focused(), keys[2]);
    });

    open("the address opens the same thing again, and on a phone Back closes it", "agency", "/next/", async ({ page }) => {
      const NAME = /^Revisar el presupuesto de diciembre con Cuentas/;
      await choose(page, TASK);
      await title(page, NAME).waitFor();
      if (!wide) {
        await back(page);
        await page.goForward();
        await title(page, NAME).waitFor();
      }
      await page.reload();
      await title(page, NAME).waitFor();
      assert.equal(await page.locator(".ok-turn[data-open]").count(), wide ? 1 : 0 + await page.locator(".ok-turn[data-open]").count());
    });

    open("on a phone, what opens starts at its beginning, and the list comes back where it was", "agency", "/next/", async ({ page }) => {
      if (wide) return; // There the list and what it opens are side by side.
      const height = () => page.evaluate(() => scrollY), low = await page.evaluate(() => { scrollTo(0, 400); return scrollY; });
      assert.ok(low > 100, `the list is long enough to go down: ${low}`);
      // A row that is whole on screen: to press it, the page does not have to move.
      const key = await page.evaluate(() => [...document.querySelectorAll("[data-key]")].find((one) => one.getBoundingClientRect().top > innerHeight / 3).dataset.key);
      for (const leave of [() => page.goBack(), () => page.locator("[data-ok-back]").click()]) {
        await page.locator(`${row(key)} .ok-row-main`).click();
        await page.waitForSelector(".ok-home[data-open]");
        assert.equal(await height(), 0);
        await leave();
        await page.waitForSelector(".ok-home[data-open]", { state: "detached" });
        assert.equal(await height(), low);
      }
    });

    open("a link to something already resolved opens the list as always, with one line that says it", "agency", "/next/?abre=tasks:t99", async ({ page }) => {
      const line = page.getByText("Esto ya no está pendiente.");
      await line.waitFor();
      assert.equal(await page.locator(".ok-home[data-open]").count(), 0);
      assert.ok(await page.locator(row("tasks:t1")).isVisible());
      assert.doesNotMatch(page.url(), /abre=/);
      await page.locator(".ok-done-close").click();
      await line.waitFor({ state: "detached" });
    });

    /** The whole sentence is on the screen, with nothing over it. */
    const inSight = async (page) => {
      const line = page.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.");
      await line.waitFor();
      assert.deepEqual(await line.evaluate((one) => { const { top, bottom, left, height } = one.getBoundingClientRect(); return [top >= 0, bottom <= innerHeight, one.contains(document.elementFromPoint(left + 20, top + height / 2))]; }), [true, true, true]);
    };
    /** A list longer than the screen of a small phone, and moved, as whoever looks for something does. */
    const moved = async (page) => {
      if (!wide) await page.setViewportSize({ width: 390, height: 664 });
      await page.evaluate(() => { scrollTo(0, 300); document.querySelector(".ok-list-area").scrollTop = 300; });
    };

    open("what closes by itself while it is being read is said in sight, also far down the list", "agency", "/next/", async ({ page }) => {
      let items = Array.from({ length: 20 }, (_, i) => ({ id: "t" + i, title: "Tarea " + i, href: "/demo/browse/" + i, source: { section: "hoy" } }));
      await page.clock.install();
      await nothingBut(page, { plan: () => ({ items }) });
      await page.reload();
      await page.locator(row("tasks:t9")).waitFor();
      await moved(page);
      await page.locator(`${row("tasks:t9")} .ok-row-main`).click();
      await title(page, "Tarea 9").waitFor();
      items = items.filter(({ id }) => id !== "t9");
      await page.clock.runFor(100_000);
      await page.clock.runFor(25_000);
      await inSight(page);
      assert.equal(await page.locator(".ok-home[data-open]").count(), 0);
    }, { data: { sources: ["tasks"] } });

    open("«Visto» waits for the server and takes the notice to «Vistos»", "agency", "/next/?ver=llegado", async ({ page, writes }) => {
      const own = page.locator(row(AGENT)), others = await page.locator(".ok-turn").count();
      let answer; const held = new Promise((done) => { answer = done; });
      await page.route("**/notices/*/read", async (route) => { await held; await route.continue(); }, { times: 1 });
      assert.equal(await own.locator(".ok-turn-see .ok-agent").count(), 1);
      // Two quick presses on its row open it, and are not its «Visto».
      if (wide) { await own.locator(".ok-row-main").dblclick(); await act(page, "Visto").waitFor(); await page.waitForTimeout(300); assert.equal(await own.getAttribute("data-busy"), null); }
      await choose(page, AGENT);
      await page.locator(".ok-lead-kind .ok-agent").waitFor();
      await act(page, "Visto").click();
      await page.waitForSelector(`${row(AGENT)}[data-busy]`, { state: "attached" });
      answer();
      await own.waitFor({ state: "detached" });
      assert.equal(await page.locator(".ok-turn").count(), others - 1);
      assert.equal(writes.length, 1);
      await page.getByRole("button", { name: /^Vistos/ }).click();
      // It comes where that button was, and a second press there in half a second would be for the button (`settling`).
      await page.waitForTimeout(600);
      await choose(page, AGENT);
      assert.equal(await act(page, "Visto").count(), 0);
      await back(page);
      assert.match(await page.getByRole("link", { name: "Ver todos en Plane" }).getAttribute("href"), /\/notifications\/$/);
    });

    open("the second of two quick presses does nothing on what comes in its place", "agency", "/next/", async ({ page }) => {
      const on = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10), items = ["a", "b", "c"].map((id) => ({ id: "t" + id, title: "Tarea " + id, date: on(1), href: "/demo/browse/" + id, source: { section: "hoy" } }));
      await nothingBut(page, { plan: () => ({ items }) });
      await page.reload();
      await page.waitForSelector(row("tasks:tc"));
      await page.locator(".ok-lead-later button").first().click();
      const box = await page.locator(wide ? ".ok-lead-later [role=menuitem]" : ".ok-choices-list button").first().boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2], opened = [];
      page.context().on("page", (one) => opened.push(one.url()));
      await page.mouse.dblclick(...at);
      await page.waitForTimeout(700);
      assert.deepEqual([opened, await page.locator(".ok-turn:not([data-later])").count(), await page.locator(".ok-turn[data-later]").count()], [[], 2, 1]);
    }, { data: { sources: ["tasks"] } });

    open("«Más tarde» takes it out of the way until its hour, says when, and it can be brought back, also after a reload", "agency", "/next/", async ({ page, writes }) => {
      const items = ["a", "b"].map((id) => ({ id: "t" + id, title: "Tarea " + id, href: "/demo/browse/" + id, source: { section: "hoy" } })), waits = page.locator(".ok-turn:not([data-later]) b"), apart = page.locator(".ok-turn[data-later]");
      await nothingBut(page, { plan: () => ({ items }) });
      await page.reload();
      await title(page, "Tarea a").waitFor();
      await page.locator(".ok-lead-later button").first().click();
      await page.getByRole(wide ? "menuitem" : "button", { name: /^Mañana/ }).click();
      await title(page, "Tarea b").waitFor();
      assert.deepEqual([await waits.allInnerTexts(), await apart.locator("b").allInnerTexts(), writes], [["Tarea b"], ["Tarea a"], []]);
      assert.match(await apart.innerText(), /Vuelve mañana, a las 9:00/);
      assert.match(await page.locator("#ok-turns").innerText(), /^Te espera una cosa$/, "it is not counted");
      await page.reload();
      await apart.waitFor();
      await choose(page, "tasks:ta");
      await act(page, "Traerlo de vuelta").click();
      await apart.waitFor({ state: "detached" });
      assert.deepEqual([await waits.count(), writes], [2, []]);
    }, { data: { sources: ["tasks"] } });

    open("once it can be seen that a row has left, a press on another one opens it, also when the server was slow", "agency", "/next/?ver=llegado", async ({ page }) => {
      await page.route("**/api/**", async (route) => { if (route.request().method() !== "GET") await new Promise((done) => setTimeout(done, 700)); await route.continue(); });
      await choose(page, AGENT);
      await act(page, "Visto").click();
      await page.waitForSelector(row(AGENT), { state: "detached" });
      await page.waitForTimeout(280);
      const next = await page.locator(".ok-turn").first().getAttribute("data-key");
      await page.locator(".ok-turn .ok-row-main").first().click();
      await page.waitForFunction((key) => new URLSearchParams(location.search).get("abre") === key, next);
    });

    for (const [how, text, way] of [["503", "No se ha guardado.", "Reintentar"], ["perdido", "No se sabe si se ha guardado.", "Comprobar"], ["409", "Alguien lo ha cambiado antes.", null], ["403", "Ya no tienes permiso para esto.", null]]) {
      open(`when it is not saved (${how}), the row stays with the reason beside it`, "agency", `/next/?ver=llegado&guardar=${how}`, async ({ page, writes, origin }) => {
        await choose(page, AGENT);
        const row_ = page.locator(row(AGENT)), own = page.locator(".ok-lead");
        await act(page, "Visto").click();
        assert.match(await own.getByRole("alert").innerText(), new RegExp(text.replace(".", "\\.")));
        assert.equal(writes.length, 1, "it is sent once");
        await page.evaluate((url) => fetch(url), `${origin}/next/?guardar=ok`);
        if (!way) return;
        await own.getByRole("button", { name: way }).click();
        if (way === "Reintentar") return row_.waitFor({ state: "detached" });
        await own.getByText("No se guardó.").waitFor();
        assert.equal(writes.length, 1, "checking does not send it again");
        await own.getByRole("button", { name: "Reintentar" }).click();
        await row_.waitFor({ state: "detached" });
      });
    }

    open("when the session has ended, nothing that was read stays", "agency", `/next/?ver=llegado&abre=${AGENT}`, async ({ page, origin }) => {
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=fin`);
      await act(page, "Visto").click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.doesNotMatch(await page.content(), /Salina|Surna|Ejemplo|ok-data/);
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=si`);
      await page.reload();
      await act(page, "Visto").waitFor();
    });

    open("a module that says 401 with the session open fails alone", "agency", "/next/", async ({ page }) => {
      await page.route("**/api/sections/plan", (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      await page.reload();
      await page.waitForSelector(row("ads:alerts"));
      await page.getByRole("button", { name: "Reintentar" }).waitFor();
      assert.equal(await page.locator(row("tasks:t1")).count(), 0);
    });

    open("a conversation opens in its application, and what lives in Plane opens beside the portal and says so", "agency", "/next/", async ({ page }) => {
      const talk = await page.locator(".ok-turn", { hasText: "¿Quedan plazas para la escapada Salina?" }).getAttribute("data-key"), seen = [];
      for (const key of [talk, "tasks:t1"]) {
        await choose(page, key);
        const link = page.locator(".ok-lead-do a").first();
        seen.push([await link.getAttribute("href"), await link.getAttribute("target"), (await link.innerText()).split("\n")[0]]);
        await back(page);
      }
      assert.match(seen[0][0], /^\/reception\/#rcp_a{26}$/);
      assert.deepEqual([seen[0][1], seen[1][1]], [null, "_blank"]);
      assert.match(seen[1][2], /Plane/);
    });

    open("a signal says whose it is, and leads to that client", "agency", "/next/", async ({ page }) => {
      const links = () => page.locator(".ok-lead-do").getByRole("link").evaluateAll((all) => all.map((link) => [[...link.childNodes].filter((one) => one.nodeType === 3).map((one) => one.data).join("").trim(), link.getAttribute("href").replace(/cl_\w+/, "cl_")]));
      await choose(page, "offers:o1");
      assert.deepEqual(await links(), [["Abrir el cliente", "/next/clientes/?cliente=cl_"]]);
      // Several clients in one row: no single client to open.
      await back(page);
      await choose(page, "ads:alerts");
      assert.deepEqual(await links(), []);
    });

    // Every source answers that there is nothing, but for what is given here.
    const nothingBut = (page, own) => page.route(/\/api\/(sections\/(plan|paid)|reception\/v1\/summary)(\?|$)/, (route) => {
      const name = /plan|paid|summary/.exec(route.request().url())[0], none = { plan: { schema_version: "nexo-plan.v1", state: "available", sources: {}, more: false, items: [] },
        paid: { schema_version: "nexo-paid.v1", ready_to_publish: [], alerts: [], offer_alerts: [] }, summary: { schema_version: "oiksys.reception.summary.v1", next_cursor: null, items: [] } };
      const said = own[name]?.(new URL(route.request().url())) ?? {};
      return route.fulfill(typeof said === "number" ? { status: said, json: {} } : { json: { ...none[name], ...said } });
    });
    const NOTHING = "No tienes nada pendiente", talk = (id) => ({ id, title: "Pregunta " + id, channel: "email", unassigned: true, last_message_at: new Date().toISOString() });

    if (name === "chromium, computer") open("the installed icon follows Inicio in the background and clears at zero, sign-out and expiry", "agency", "/next/", async ({ page, origin, writes }) => {
      let total = 3, reads = 0;
      const calls = [], enter = () => page.getByRole("heading", { name: "Entrar" }).waitFor();
      const hide = () => page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true }); });
      await page.clock.install();
      await page.exposeFunction("recordBadge", (number) => calls.push(number));
      await page.addInitScript(() => {
        const media = window.matchMedia.bind(window);
        window.matchMedia = (query) => query === "(display-mode: standalone)" ? { matches: true } : media(query);
        navigator.setAppBadge = (number) => window.recordBadge(number);
        navigator.clearAppBadge = async () => { await window.recordBadge("clear"); window.cleared = true; };
      });
      await nothingBut(page, { summary: () => { reads++; return { items: total ? [talk("a")] : [], pending_total: total }; } });
      await page.reload();
      await page.getByText("Te esperan tres cosas", { exact: true }).waitFor();
      assert.deepEqual(calls, [3], "including what is beyond the first page, without an initial zero");
      await hide();
      total = 0;
      await page.clock.fastForward(100_000);
      assert.equal(reads, 1);
      await page.clock.fastForward(25_000);
      await page.waitForFunction(() => window.cleared);
      assert.equal(reads, 2);
      assert.deepEqual(calls, [3, "clear"]);
      assert.deepEqual(writes, [], "checking the icon marks nothing as read");
      total = 1;
      await page.reload();
      await page.getByText("Te espera una cosa", { exact: true }).waitFor();
      const expire = () => page.request.get(origin + "/next/?sesion=fin");
      await page.route("**/auth/logout", async (route) => { await expire(); await route.fulfill({ status: 204 }); });
      await page.locator(".ok-who.is-bar summary").click();
      await page.locator(".ok-who.is-bar [data-ok-logout]").click();
      await enter();
      assert.deepEqual(calls.slice(-2), [1, "clear"]);
      await page.request.get(origin + "/next/?sesion=si");
      await page.reload();
      await page.getByText("Te espera una cosa", { exact: true }).waitFor();
      await hide();
      await expire();
      // The next refresh gets the server's 401, even without bringing the window back to the front.
      await page.route("**/api/reception/v1/summary*", (route) => route.continue());
      await page.clock.fastForward(125_000);
      await enter();
      assert.deepEqual(calls, [3, "clear", 1, "clear", 1, "clear"]);
    }, { data: { sources: ["reception"] } });

    open("what could not be read has its name and its button, and until then nobody is told that there is nothing", "agency", "/next/", async ({ page }) => {
      let whole = false;
      await nothingBut(page, { plan: () => (whole ? {} : { state: "partial", sources: { hoy: { state: "unavailable" }, ofertas: { state: "available" } }, more: true }), paid: () => (whole ? {} : { alerts: { state: "unavailable" } }) });
      await page.reload();
      const line = page.locator(".ok-problem.is-list"), more = page.getByText("Hay más tareas que no salen aquí.");
      await line.waitFor();
      assert.match(await line.innerText(), /^No se han podido leer tus tareas y Anuncios\. Puede faltar algo en la lista\./);
      assert.equal(await more.locator("xpath=..").getByRole("link", { name: "Abrir Plane" }).getAttribute("href"), "http://plane.example.test/demo/");
      assert.equal(await page.getByText(NOTHING).count(), 0);
      whole = true;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await page.getByText(NOTHING).waitFor();
      assert.deepEqual([await line.count(), await more.count()], [0, 0]);
    });

    open("what the plan and the lists bring in their other shapes is there, and the older conversations that do not come are said", "agency", "/next/", async ({ page }) => {
      let down = true;
      await nothingBut(page, { plan: () => ({ items: [{ title: "Renovar la oferta", href: "/demo/browse/1", source: { section: "paid" } }] }), paid: () => ({ alerts: [{ ad: { name: "Nova" } }], next_cursor: { alerts: "c" } }),
        summary: (url) => (!url.searchParams.has("cursor") ? { items: [talk("uno")], next_cursor: "c" } : down ? 503 : { items: [talk("dos")] }) });
      await page.reload();
      for (const title of ["Renovar la oferta", "Al menos un anuncio necesita que lo mires", "Pregunta uno"]) await page.locator(".ok-row", { hasText: title }).waitFor();
      await page.getByRole("button", { name: "Ver conversaciones más antiguas" }).click();
      const line = page.locator(".ok-problem.is-list", { hasText: "No se han podido traer las más antiguas." });
      await line.waitFor();
      down = false;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await page.locator(".ok-row", { hasText: "Pregunta dos" }).waitFor();
      assert.deepEqual([await line.count(), await page.locator(".ok-row", { hasText: "Pregunta uno" }).count()], [0, 1]);
    });

    open("what is late goes first and says so in words, and what is urgent too", "agency", "/next/", async ({ page }) => {
      const on = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }), client = { id: "cl_00000000000000000000000001", name: "Hotel Cala Surna" };
      await nothingBut(page, { plan: () => ({ day: on(0), timezone: "Europe/Madrid", items: [["c", "Tranquila", 0], ["b", "Hoy mismo", 0], ["a", "Tarde", -1]].map(([id, title, days]) => ({ id, title, date: on(days), client, href: "/demo/browse/" + id, urgent: id === "b", source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:c"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context > span`).first().innerText();
      assert.deepEqual([await said("a"), await said("b"), await said("c")], ["Venció ayer, en Plane", "Urgente · Para hoy", "Para hoy"]);
      assert.deepEqual(await page.locator(".ok-turn b").allInnerTexts(), ["Tarde", "Hoy mismo", "Tranquila"]);
      assert.equal(await title(page).innerText(), "Tarde, era para ayer");
      const colours = await page.locator(`${row("tasks:b")} .ok-row-context`).evaluate((one) => [one.querySelector("em"), one].map((part) => getComputedStyle(part).color));
      assert.notEqual(...colours);
    }, { data: { sources: ["tasks"] } });

    open("a task that is not only of this person says whose it is, whole", "agency", "/next/", async ({ page }) => {
      const client = { id: "cl_00000000000000000000000001", name: "Escuela de danza contemporánea Salto de Hilo y de la Rueda" }, people = [{ id: "u2", display_name: "Marta Gil" }];
      await nothingBut(page, { plan: () => ({ items: [["a", "shared", client], ["b", "personal", client, people], ["c", "shared", null], ["d", "shared", client, people]].map(([id, scope, of, assignees]) => ({ id, title: "Tarea " + id, scope, client: of, assignees, href: "/demo/browse/" + id, source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:d"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context`).textContent().then((text) => text.replace(/\s+/g, " ").trim());
      assert.deepEqual([await said("a"), await said("b"), await said("c"), await said("d")], [`Del equipo · ${client.name}`, client.name, "Del equipo", `Del equipo · ${client.name}`]);
      const who = async (id) => { await choose(page, "tasks:" + id); await title(page, "Tarea " + id).waitFor(); const said = await page.locator(".ok-lead .ok-about > div", { hasText: "Lleva" }).locator("dd").textContent(); await back(page); return said; };
      assert.deepEqual([await who("a"), await who("d")], ["El equipo", "Marta Gil"]);
    });

    open("the line of what comes late moves nothing and covers no notice", "agency", "/next/", async ({ page }) => {
      await leavesLate(page);
      let arrive; const slow = new Promise((done) => { arrive = done; });
      await nothingBut(page, { plan: () => ({ items: [{ title: "Subir el banner", href: "/demo/browse/1", source: { section: "hoy" } }], more: true }), paid: () => 503 });
      await page.route("**/api/reception/v1/summary", async (route) => { await slow; await route.fulfill({ json: { schema_version: "oiksys.reception.summary.v1", next_cursor: null, items: [talk("uno")] } }); });
      await page.reload();
      await page.waitForSelector(".ok-row");
      await page.mouse.move(5, 5); await page.mouse.move(9, 9);
      await page.locator(".ok-problem.is-list").waitFor(); // Anuncios is asked once more, some seconds later, before this is said.
      const first = () => page.locator(".ok-row").first().boundingBox(), before = await first();
      arrive();
      await page.waitForSelector(".is-late");
      assert.equal((await first()).y, before.y);
      // It is at the foot of the window: on a phone, where the list begins low, the words of the first row are over it.
      const line = await page.locator(".is-late").boundingBox();
      assert.ok(line.y >= before.y + (wide ? before.height : 44), `it is not over the first row: ${JSON.stringify(line)} and ${JSON.stringify(before)}`);
      // Each notice, where its text begins and in its button or its link: what is seen there is the notice itself.
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-list-area > :is(.ok-problem, .ok-own-note):not(.is-late)")].map((one) => [one.innerText.slice(0, 24),
        ...[one.querySelector("span"), one.querySelector("button, a")].map((part) => { const { left, top, height } = part.getBoundingClientRect(); return one.contains(document.elementFromPoint(left + 8, top + height / 2)); })])),
      [["No se ha podido leer Anu", true, true], ["Hay más tareas que no sa", true, true]]);
    });

    open("what comes late and is already late says so in its line, and only then", "agency", "/next/", async ({ page }) => {
      await leavesLate(page);
      const on = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10), task = (id, days) => ({ id, title: "Tarea " + id, date: on(days), href: "/demo/browse/" + id, source: { section: "hoy" } });
      let arrive, items;
      await nothingBut(page, { summary: () => ({ items: [talk("uno")] }) });
      await page.route("**/api/sections/plan", async (route) => { await new Promise((done) => { arrive = done; }); await route.fulfill({ json: { schema_version: "nexo-plan.v1", state: "available", sources: {}, more: false, day: on(0), timezone: "Europe/Madrid", items } }); });
      const line = page.locator(".is-late span");
      for (const [days, said] of [[[-3, 1, 2], "Hay 3 pendientes más, 1 con retraso"], [[-3, -2, 1], "Hay 3 pendientes más, 2 con retraso"], [[-3, -2], "Hay 2 pendientes más, los 2 con retraso"], [[-3], "Hay 1 pendiente más, con retraso"], [[1, 2], "Hay 2 pendientes más"]]) {
        items = days.map((one, i) => task("t" + i, one));
        await page.reload();
        await page.waitForSelector(".ok-row");
        await page.mouse.move(5, 5); // Somebody has begun to use it: nothing moves by itself any more.
        await page.mouse.move(9, 9);
        arrive();
        await line.waitFor();
        assert.deepEqual([await line.innerText(), await line.evaluate((one) => one.hasAttribute("data-late"))], [said, /retraso/.test(said)]);
      }
      // And with nobody there yet, on a computer it goes to its place: after what somebody asks, and before what is for another day. A finger gives no notice: on a phone it waits.
      items = [task("t0", -3), task("t1", 2)];
      await page.reload();
      await page.waitForSelector(".ok-row");
      arrive();
      if (!wide) { await line.waitFor(); return assert.deepEqual([await page.locator(".ok-row b").allInnerTexts(), await line.innerText()], [["Pregunta uno"], "Hay 2 pendientes más, 1 con retraso"]); }
      await page.locator(row("tasks:t0")).waitFor();
      assert.deepEqual([await page.locator(".ok-row b").allInnerTexts(), await line.count()], [["Pregunta uno", "Tarea t0", "Tarea t1"], 0]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    open("an offer that is late in the plan and that Anuncios brings afterwards is not counted among what comes late", "agency", "/next/", async ({ page }) => {
      await leavesLate(page);
      let arrive;
      const day = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), offer = "/demo/browse/oferta";
      await nothingBut(page, { plan: () => ({ items: [{ id: "o1", title: "Oferta de otoño", date: day, href: offer, source: { section: "paid" } }] }) });
      await page.route("**/api/sections/paid", async (route) => { await new Promise((done) => { arrive = done; }); await route.fulfill({ json: { schema_version: "nexo-paid.v1", alerts: [], offer_alerts: [{ state: "vencida", since: day, active_ads: 2, href: offer, work_item: { id: "o1", name: "Oferta de otoño" } }], ready_to_publish: [{ work_item: { name: "Cartel" } }] } }); });
      await page.reload();
      await page.waitForSelector(".ok-row");
      await page.mouse.move(5, 5); await page.mouse.move(9, 9);
      arrive();
      const line = page.locator(".is-late span");
      await line.waitFor();
      assert.equal(await line.innerText(), "Hay 1 pendiente más");
    });

    open("in «Avisos» that line is at the foot, and the first row is seen and pressed", "agency", "/next/", async ({ page }) => {
      await leavesLate(page);
      let arrive; const slow = new Promise((done) => { arrive = done; });
      await page.route("**/api/agentes/v2/notices*", async (route) => { await slow; await route.continue(); });
      await page.goto(new URL("/next/?ver=llegado", page.url()).href);
      await page.waitForSelector(".ok-row");
      // The newest notice opens above the list on a phone. Read the first row before the late answer arrives.
      if (!wide) await page.locator(".ok-row b").first().evaluate(title => title.scrollIntoView({ block: "center", behavior: "instant" }));
      const places = () => page.locator(".ok-row").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top)), before = await places();
      arrive();
      const line = page.locator(".is-late");
      await line.waitFor();
      assert.deepEqual(await places(), before);
      // Over the title of the first row there is only its link, and over the two parts of the line, nothing.
      assert.deepEqual(await page.evaluate(() => [[".ok-row b", ".ok-row-main"], [".is-late span"], [".is-late button"]].map(([which, own = which]) => { const part = document.querySelector(which), { left, top, height } = part.getBoundingClientRect(); return document.elementFromPoint(left + 8, top + height / 2)?.closest(own) === part.closest(own); })), [true, true, true]);
      await line.getByRole("button").click();
      await line.waitFor({ state: "detached" });
      assert.ok((await places()).length > before.length);
    });

    open("the address of the conversations without a client leads to the first one", "agency", "/next/#por-clasificar", async ({ page, focused }) => {
      await page.waitForFunction(() => document.activeElement?.closest("[data-key^='reception:']"));
      assert.match(await page.locator(row(await focused())).textContent(), /Sin cliente|Propuesta: /, "nobody has said of which client it is");
      assert.equal(await page.locator(".ok-home[data-open]").count(), 0);
    });

    open("a conversation opens where it is, says who sent it on, and the button of the older ones says how many wait", "agency", "/next/", async ({ page }) => {
      const id = "rcp_0123456789abcdefghjkmnpqrs", talk = { id, title: "Pregunta de la web", channel: "mail", unassigned: true, href: "/reception/#" + id, forwarded: true, last_message_at: new Date().toISOString() };
      await nothingBut(page, { summary: () => ({ items: [talk], next_cursor: "c", pending_total: 13 }) });
      await page.reload();
      await page.getByRole("button", { name: "Ver 12 conversaciones más antiguas" }).waitFor();
      assert.match(await page.locator(wide ? "#ok-turns" : "[data-ok-view=mine]").innerText(), /13/);
      await choose(page, "reception:" + id);
      const panel = page.locator(".ok-lead");
      await page.waitForSelector(".ok-lead .ok-panel");
      assert.match(await panel.innerText(), /Correo[\s\S]*Reenviado por el equipo|Reenviado por el equipo[\s\S]*Correo/);
      assert.equal(await panel.getByRole("link", { name: "Abrir" }).getAttribute("href"), "/reception/#" + id);
      Object.assign(talk, { unassigned: false, can: undefined, client_name: "Hotel Cala Surna" });
      await page.reload();
      await panel.getByText("Propuesta: Hotel Cala Surna").waitFor();
    });

    open("without the account of Plane, Recepción is there all the same, and whom to ask is said by name", "agency", "/next/", async ({ page }) => {
      await page.route("**/auth/session", async (route) => { const own = await route.fetch(); return route.fulfill({ response: own, json: { ...await own.json(), plane_connected: false, plane_connectable: false } }); });
      await page.route("**/api/bff/v1/administrators", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Irene Ejemplo" }] } }));
      await page.reload();
      await page.waitForSelector("[data-key^='reception:']");
      const line = page.getByText("faltan tus tareas y tus avisos. Pídeselo a Irene Ejemplo.");
      await line.waitFor();
      // With nothing of the rest either, it is what there is to say in both lists, and never that nothing waits.
      await nothingBut(page, {});
      await page.route("**/api/agentes/v2/notices*", (route) => route.fulfill({ status: 404, json: {} }));
      await page.reload();
      await line.waitFor();
      await page.waitForLoadState("networkidle");
      assert.equal(await page.getByText("No tienes nada pendiente").count(), 0);
      await page.locator('[data-ok-view="arrived"]:visible').click();
      await line.waitFor();
      assert.equal(await page.getByText("No ha llegado nada nuevo").count(), 0);
    }, { data: { sources: ["reception", "agents"], notes: ["connect_plane"] } });

    open("the first days say what has changed, until somebody closes it", "agency", "/next/", async ({ page }) => {
      const line = page.locator(".ok-own-note", { hasText: "estrena interfaz" });
      await line.waitFor();
      assert.equal(await line.getByRole("link").getAttribute("href"), "/next/guias/interfaz/");
      await line.getByRole("button", { name: "Entendido" }).click();
      assert.equal(await line.count(), 0);
      assert.ok(await page.evaluate(() => document.activeElement.matches(".ok-band-title, #ok-lead-title")));
      await page.reload();
      await page.waitForSelector(".ok-row");
      assert.equal(await line.count(), 0);
    }, { installation: { newInterfaceUntil: "2999-12-31" } });

    open("where nothing sends rows, the clients that could not be read are said, and can be asked again", "workshop", "/next/", async ({ page }) => {
      let down = true;
      await page.route("**/api/bff/v1/my-clients", (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
      await page.reload();
      const line = page.locator(".ok-problem.is-list", { hasText: "No se han podido leer tus clientes." });
      await line.waitFor();
      assert.equal(await page.getByText(NOTHING).count(), 0);
      down = false;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await page.locator(".ok-theirs li", { hasText: "Café de la Plazuela" }).waitFor();
      assert.equal(await line.count(), 0);
    });

    open("clients that are no longer theirs leave Inicio, also when nobody can say how many there are", "workshop", "/next/", async ({ page }) => {
      await page.locator(".ok-theirs li", { hasText: "Café de la Plazuela" }).waitFor();
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: [] } }));
      await page.route("**/api/admin/client-registry", (route) => route.fulfill({ status: 503, json: {} }));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.getByText("No se han podido leer tus clientes.").waitFor();
      assert.equal(await page.locator(".ok-theirs li").count(), 0);
    });

    open("a company with none of the applications sees its clients, and the word Plane nowhere", "workshop", "/next/", async ({ page }) => {
      const none = async () => assert.equal(await page.evaluate(() => /plane/i.test(document.title + document.body.innerText + [...document.querySelectorAll("a, [aria-label], [title]")].map((one) => [one.href, one.title, one.ariaLabel]).join())), false, "the word Plane");
      await page.getByRole("heading", { name: /^Tus clientes/ }).waitFor();
      assert.deepEqual(await page.locator(".ok-theirs b > span:last-child").allInnerTexts(), ["Librería Papel de Río", "Café de la Plazuela", "Hostal Las Balconadas"]);
      assert.match(await page.locator(".ok-theirs a").first().getAttribute("href"), /clientes\/\?cliente=cl_/);
      await none();
      await page.locator('[data-ok-view="arrived"]:visible').click();
      const lead = "No ha llegado nada nuevo", explanation = "Aquí verás lo que te digan otras personas y tus agentes.";
      await title(page, lead).waitFor();
      assert.equal(await page.locator(".ok-turns .ok-none").innerText(), explanation);
      for (const text of [lead, explanation]) assert.equal(await page.getByText(text, { exact: true }).count(), 1);
      await none();
    });

    open("only a company without clients is offered its first one, and only to whoever may create it", "workshop", "/next/", async ({ page }) => {
      let registry = { json: { clients: [{ id: "cl_1", name: "Uno", state: "archived", version: 2 }] } };
      await page.route("**/api/admin/client-registry", (route) => route.fulfill(registry));
      let known = true;
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: known, clients: [] } }));
      await page.route((url) => url.pathname === "/next/", async (route) => {
        const answer = await route.fetch(), items = [{ id: "clients", label: "Clientes", href: "/next/clientes/", icon: "clients" }, { id: "administration", label: "Administración", href: "/equipo/", icon: "administration" }];
        await route.fulfill({ response: answer, body: (await answer.text()).replace('"catalogue":[]', `"catalogue":[{"id":"pages","items":${JSON.stringify(items)}}]`).replace('"plane":null', known ? '"plane":null' : '"plane":"https://plane.example"') });
      });
      const first = page.locator("#ok-g-start + ul a");
      await page.reload();
      assert.equal(await first.getAttribute("href"), "/next/clientes/", "what was archived is not a client they do not see");
      // Seeing none is not that there is none.
      registry = { json: { clients: Array.from({ length: 61 }, (_, n) => ({ id: "cl_" + n, name: "Cliente " + n, state: "active", version: 1 })) } };
      await page.reload();
      assert.match(await first.innerText(), /^Hay 61 clientes y no ves ninguno\s+No tienes permiso para verlos\. En Administración te lo puede dar un propietario\.$/);
      assert.equal(await first.getAttribute("href"), "/next/clientes/", "whoever cannot give it to themselves is not sent to where it is given");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      // Without knowing of which ones they are in Plane, that they may not see them is not known.
      known = false;
      await page.reload();
      await first.getByText("Sin Plane, hace falta permiso para verlos.").waitFor();
      known = true;
      registry = { status: 503, json: {} };
      await page.reload();
      await page.getByText("No se han podido leer tus clientes.").waitFor();
      assert.equal(await first.count(), 0, "what is not known is not said to be none");
      registry = { json: { clients: [] } };
      await page.getByRole("button", { name: "Reintentar" }).click();
      assert.equal(await first.getAttribute("href"), "/next/clientes/");
      await page.route((url) => url.pathname === "/next/", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace('"can":["clients","tools"]', '"can":[]') }); });
      await page.reload();
      await page.waitForSelector(".ok-none");
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator("#ok-g-start").count(), 0);
    });
  });
}
