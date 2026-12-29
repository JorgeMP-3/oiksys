// Inicio as a person uses it, in Chromium and in WebKit (the engine of Safari), on a computer and on a phone: the checks
// of docs/interface-plan.md. Each test has a server of its own (test-support/work-server.mjs) with the invented rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { workServer } from "../test-support/work-server.mjs";

const PIECE = "pieces:00000000-0000-4000-8000-000000000001", AGENT = "agents:00000000-0000-4000-8000-000000000901", APPROVE = "/api/sections/studio/format-approvals", row = (key) => `[data-key="${key}"]`;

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
      await openOn(t, { browser, context, origin: `http://127.0.0.1:${server.address().port}`, path, ready: ".ok-row, .ok-none, .ok-panel" }, use);
    });

    open("the first row is seen without moving the page, and nothing overflows", "agency", "/next/", async ({ page }) => {
      const box = await (wide ? page.locator(".ok-row-do > :is(a, button)") : page.locator(".ok-row")).first().boundingBox();
      assert.ok(box.y + box.height < 844 - 56, `it ends at ${box.y + box.height}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      if (!wide) assert.ok(box.height >= 44, "a finger needs 44 px");
    });

    open("on a phone the whole row opens, in two lines or three, and only what is done there has a button", "agency", "/next/", async ({ page }) => {
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator(".ok-row-do").count() > 0, wide);
      if (wide) return;
      const high = await page.locator(".ok-row").evaluateAll((all) => all.map((one) => [one.offsetHeight, one.querySelector("b").getClientRects().length && Math.round(one.querySelector("b").offsetHeight / parseFloat(getComputedStyle(one.querySelector("b")).lineHeight))]));
      assert.ok(high.every(([height, lines]) => height >= 44 && height <= (lines > 1 ? 76 : 58)), JSON.stringify(high));
      await page.locator('[data-ok-view="arrived"]:visible').click();
      const seen = page.locator(".ok-row-do").getByRole("button", { name: "Visto" }).first();
      assert.ok((await seen.boundingBox()).height >= 44);
      assert.equal(await page.locator(".ok-row-do a").count(), 0);
    });

    open("with many things of several clients the list can be only of one, and says which of two with the same name", "agency", "/next/", async ({ page }) => {
      const id = (n) => "cl_" + String(n).padStart(26, "0"), items = Array.from({ length: 9 }, (_, i) => ({ id: "t" + i, title: "Tarea " + i, client: { id: id(1 + (i % 2)), name: "Hotel Cala Surna" }, href: "/demo/browse/" + i, source: { section: "hoy" } }));
      let hold = null;
      await nothingBut(page, { plan: () => ({ items }) });
      await page.route("**/api/sections/paid", async (route) => { if (hold) await hold; await route.fulfill({ json: { schema_version: "nexo-paid.v1", alerts: [], offer_alerts: [], ready_to_publish: [] } }); });
      let arrive; hold = new Promise((done) => { arrive = done; });
      await page.reload();
      await page.locator(".ok-whose", { hasText: "Leyendo el resto…" }).waitFor();
      const choice = page.getByRole("combobox", { name: "Ver lo de un cliente" });
      assert.equal(await choice.count(), 0, "until all of it is here nobody knows how many each one has");
      arrive();
      await choice.waitFor();
      assert.deepEqual(await choice.locator("option").allInnerTexts(), ["Todos los clientes", "Hotel Cala Surna · ref. 0001 (5)", "Hotel Cala Surna · ref. 0002 (4)"]);
      await choice.selectOption({ index: 2 });
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length === 4);
      assert.match(await page.locator(".ok-whose").innerText(), /ref\. 0002/);
      assert.match(await page.locator('[data-ok-view="mine"]:visible').innerText(), /4/, "the number of the tab is of what is seen");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await choice.selectOption({ index: 0 });
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length === 9);
    }, { data: { sources: ["tasks", "signals"] } });

    open("the client that was chosen is still there on coming back, also while its things cannot be read, and whoever registers no client is told which of two it is", "agency", "/next/", async ({ page }) => {
      const id = (n) => "cl_" + String(n).padStart(26, "0"), [hotel, shop, twin] = ["Hotel Cala Surna", "Óptica Nortelia", "Óptica Nortelia"].map((name, i) => ({ id: id(i + 1), name }));
      const items = [...Array.from({ length: 9 }, (_, i) => (i % 2 ? shop : hotel)), { name: shop.name }].map((client, i) => ({ id: "t" + i, title: "Tarea " + i, client, href: "/demo/browse/" + i, source: { section: "hoy" } }));
      const choice = page.getByRole("combobox", { name: "Ver lo de un cliente" }), label = page.locator(".ok-whose"), rows = (n) => page.waitForFunction((n) => document.querySelectorAll(".ok-row").length === n, n);
      let down = false;
      await nothingBut(page, { plan: () => (down ? 503 : { items }) });
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill(down ? { status: 503, json: {} } : { json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: [hotel, shop, twin] } }));
      await page.reload();
      await choice.waitFor();
      const [, , one, unsure] = await choice.locator("option").allInnerTexts();
      assert.deepEqual([one, /^Óptica Nortelia · no se sabe .+ \(1\)$/.test(unsure)], ["Óptica Nortelia · ref. 0002 (4)", true], "the other one has nothing here, and what comes with the name may be of it");
      await choice.selectOption(hotel.id);
      await rows(5);
      assert.equal(new URL(page.url()).searchParams.get("cliente"), hotel.id);
      // Into a row and back, and to another page and back. A press just after the list changes is not for what has come under it: with the keyboard.
      await page.locator(`${row("tasks:t0")} .ok-row-main`).press("Enter");
      await page.locator("#ok-panel-title").waitFor();
      await page.goBack();
      await page.locator("#ok-panel-title").waitFor({ state: "detached" });
      await rows(5);
      await page.goto("about:blank");
      await page.goBack();
      await rows(5);
      await label.getByText(hotel.name).first().waitFor();
      // Away for more than a minute, and nothing can be read: it is still of one, and nobody else's things take their place.
      down = true;
      await page.evaluate(() => { const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); Date.now = () => now() + 61_000; set(false); Date.now = now; });
      await label.getByText("El cliente elegido").first().waitFor();
      const line = page.locator(".ok-problem.is-list");
      assert.match(await line.innerText(), /^No se han podido leer tus tareas\./);
      assert.deepEqual([await page.locator(".ok-row").count(), await page.getByText(hotel.name).count(), await page.getByText(NOTHING).count(), await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)], [0, 0, 0, 0]);
      down = false;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await rows(5);
      await label.getByText(hotel.name).first().waitFor();
      await choice.selectOption("");
      await rows(10);
      assert.equal(new URL(page.url()).searchParams.has("cliente"), false);
    }, { data: { sources: ["tasks"], can: ["approve"] } });

    open("a page left open says what somebody else has done, without being touched", "agency", "/next/", async ({ page }) => {
      const task = (id) => ({ id, title: "Tarea " + id, href: "/demo/browse/" + id, source: { section: "hoy" } });
      let items = [task("a"), task("b")];
      await page.clock.install();
      await nothingBut(page, { plan: () => ({ items }) });
      await page.goto(new URL("/next/?abre=tasks:b", page.url()).href);
      await page.locator("#ok-panel-title", { hasText: "Tarea b" }).waitFor();
      items = [task("a"), task("c")];
      await page.clock.runFor(100_000);
      assert.equal(await page.locator("#ok-panel-title").count(), 1, "it is not asked all the time");
      // The clock of the test moves the time limit of a read too: no further than what a read may take.
      await page.clock.runFor(25_000);
      await page.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.").waitFor();
      assert.deepEqual(await page.locator(".ok-row b").allInnerTexts(), ["Tarea a", "Tarea c"]);
    }, { data: { sources: ["tasks"] } });

    open("what has just been seen is said with its whole subject, however long it is", "agency", "/next/?ver=llegado", async ({ page }) => {
      const title = "Informe semanal de la escapada Salina con las cifras de los tres formatos y lo que conviene cambiar antes del puente de enero";
      await page.route("**/api/agentes/v2/notices*", async (route) => { const answer = await route.fetch(), body = await answer.json(), [first] = Object.values(body).find(Array.isArray); first.title = title; await route.fulfill({ response: answer, json: body }); });
      await page.reload();
      await page.locator(".ok-row", { hasText: title }).getByRole("button", { name: "Visto" }).click();
      const said = page.locator(".ok-done p span").first();
      await said.waitFor();
      assert.equal(await said.innerText(), title);
      assert.ok(await said.evaluate((one) => one.scrollWidth <= one.clientWidth + 1 && one.scrollHeight <= one.clientHeight + 1), "nothing of it is cut");
      const line = await page.locator(".ok-done").boundingBox();
      assert.ok(line.y > 0 && line.x + line.width <= page.viewportSize().width);
    });

    open("the arrows walk the rows, Enter opens one and Escape goes back to it", "agency", "/next/", async ({ page, focused }) => {
      await page.locator(`${row("tasks:t1")} .ok-row-main`).focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("j");
      assert.equal(await focused(), PIECE);
      await page.keyboard.press("Enter");
      await page.waitForSelector("#ok-panel-title");
      assert.match(page.url(), /abre=pieces/);
      await page.keyboard.press("Escape");
      await page.waitForSelector(".ok-panel", { state: "detached" });
      assert.equal(await focused(), PIECE);
    });

    open("Back closes what was open, and the address opens it again", "agency", "/next/", async ({ page }) => {
      await page.locator(`${row(PIECE)} .ok-row-main`).click();
      await page.waitForSelector("#ok-panel-title");
      await page.goBack();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      await page.goForward();
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Escapada Salina 239\u00a0€");
      await page.reload();
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Escapada Salina 239\u00a0€");
    });

    open("on a phone, what opens starts at its beginning, and the list comes back where it was", "agency", "/next/", async ({ page }) => {
      if (wide) return; // There the list and what it opens are side by side.
      const height = () => page.evaluate(() => scrollY), low = await page.evaluate(() => { scrollTo(0, 400); return scrollY; });
      assert.ok(low > 100, `the list is long enough to go down: ${low}`);
      // A row that is whole on screen: to press it, the page does not have to move.
      const key = await page.evaluate(() => [...document.querySelectorAll("[data-key]")].find((one) => one.getBoundingClientRect().top > innerHeight / 3).dataset.key);
      for (const back of [() => page.goBack(), () => page.locator("[data-ok-back]").click()]) {
        await page.locator(`${row(key)} .ok-row-main`).click();
        await page.waitForSelector("#ok-panel-title");
        assert.equal(await height(), 0);
        await back();
        await page.waitForSelector(".ok-panel", { state: "detached" });
        assert.equal(await height(), low);
      }
    });

    open("approving asks first, and then the piece leaves", "agency", "/next/", async ({ page, writes, focused }) => {
      await (wide ? page.locator(`${row(PIECE)} .ok-row-do`).getByRole("button", { name: "Revisar" }) : page.locator(`${row(PIECE)} .ok-row-main`)).click();
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      const ask = page.getByRole("dialog");
      await ask.waitFor();
      assert.deepEqual(writes, [], "nothing is sent before the yes");
      await ask.getByRole("button", { name: "Aprobar" }).click();
      await page.waitForSelector(row(PIECE), { state: "detached" });
      assert.deepEqual(writes, ["/api/sections/studio/format-approvals"]);
      assert.match(await page.locator(".ok-done").innerText(), /Aprobada/);
      assert.equal(await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).count(), 0, "an approval is not taken back");
      assert.equal(await focused(), "pieces:00000000-0000-4000-8000-000000000002");
    });

    open("a yes to a piece that could not be read on coming back says so, and it can be tried again", "agency", `/next/?abre=${PIECE}`, async ({ page, writes }) => {
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      const ask = page.getByRole("dialog"), yes = ask.getByRole("button", { name: "Aprobar" }), studio = "**/api/sections/studio";
      await yes.waitFor();
      await page.route(studio, (route) => route.fulfill({ status: 503, json: {} }));
      // Away for more than a minute.
      await page.evaluate(() => { const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); Date.now = () => now() + 61_000; set(false); Date.now = now; });
      await page.waitForSelector(row(PIECE), { state: "detached" });
      await page.locator(".ok-covered").waitFor({ state: "detached" });
      await yes.click();
      await ask.getByText("Ahora no se puede leer esta pieza, y no se ha aprobado.").waitFor();
      assert.deepEqual([writes, await ask.isVisible()], [[], true]);
      await page.unroute(studio);
      await yes.click();
      await page.locator(".ok-done").getByText("Aprobada").waitFor();
      assert.deepEqual([writes, await ask.count()], [["/api/sections/studio/format-approvals"], 0]);
    });

    open("a link to something already resolved opens the list as always, with one line that says it", "agency", "/next/?abre=tasks:t99", async ({ page }) => {
      const line = page.getByText("Esto ya no está pendiente.");
      await line.waitFor();
      assert.equal(await page.locator(".ok-panel").count(), 0);
      assert.ok(await page.locator(row("tasks:t1")).isVisible());
      assert.ok(await page.getByRole("link", { name: /Te toca/ }).isVisible());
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

    open("a yes to a piece that somebody else has approved meanwhile is answered in sight, also far down the list", "agency", "/next/", async ({ page }) => {
      let approved = false;
      await page.route("**/api/sections/studio", async (route) => { const answer = await route.fetch(), body = await answer.json(); if (approved) body.to_review = body.to_review.filter(({ approval }) => !PIECE.endsWith(approval?.execution_id)); await route.fulfill({ response: answer, json: body }); });
      await page.route("**/format-approvals", (route) => route.fulfill({ status: 409, json: {} }));
      await moved(page);
      await page.locator(`${row(PIECE)} .ok-row-main`).click();
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      approved = true;
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
      await inSight(page);
      assert.deepEqual([await page.getByRole("dialog").count(), await page.locator(".ok-panel").count(), await page.locator(row(PIECE)).count()], [0, 0, 0]);
      if (!wide) assert.ok(await page.evaluate(() => scrollY) > 100, "the list stays where it was");
    });

    open("what closes by itself while it is being read is said in sight, also far down the list", "agency", "/next/", async ({ page }) => {
      let items = Array.from({ length: 20 }, (_, i) => ({ id: "t" + i, title: "Tarea " + i, href: "/demo/browse/" + i, source: { section: "hoy" } }));
      await page.clock.install();
      await nothingBut(page, { plan: () => ({ items }) });
      await page.reload();
      await page.locator(row("tasks:t9")).waitFor();
      await moved(page);
      await page.locator(`${row("tasks:t9")} .ok-row-main`).click();
      await page.locator("#ok-panel-title", { hasText: "Tarea 9" }).waitFor();
      items = items.filter(({ id }) => id !== "t9");
      await page.clock.runFor(100_000);
      await page.clock.runFor(25_000);
      await inSight(page);
      assert.equal(await page.locator(".ok-panel").count(), 0);
    }, { data: { sources: ["tasks"] } });

    open("«Visto» waits for the server and takes the notice to «Vistos», with the focus in its place", "agency", "/next/?ver=llegado", async ({ page, writes }) => {
      const own = page.locator(row(AGENT)), others = await page.locator(".ok-row").count();
      let answer; const held = new Promise((done) => { answer = done; });
      await page.route("**/notices/*/read", async (route) => { await held; await route.continue(); }, { times: 1 });
      await own.getByRole("button", { name: "Visto" }).click();
      await page.waitForSelector(`${row(AGENT)}[data-busy]`);
      answer();
      await own.waitFor({ state: "detached" });
      assert.equal(await page.locator(".ok-row").count(), others - 1);
      assert.equal(writes.length, 1);
      await page.getByRole("button", { name: /^Vistos/ }).click();
      await own.waitFor();
      assert.equal(await own.getByRole("button", { name: "Visto" }).count(), 0);
      assert.match(await page.getByRole("link", { name: "Ver todos en Plane" }).getAttribute("href"), /\/notifications\/$/);
    });

    open("the second of two quick presses does not reach the row that comes up", "agency", "/next/?ver=llegado", async ({ page }) => {
      const box = await page.locator(row(AGENT)).getByRole("button", { name: "Visto" }).boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2];
      const opened = []; page.context().on("page", (one) => opened.push(one.url()));
      await page.mouse.click(...at);
      await page.waitForSelector(row(AGENT), { state: "detached" });
      await page.mouse.click(...at);
      await page.waitForTimeout(600);
      assert.deepEqual([opened, await page.locator(".ok-panel").count()], [[], 0]);
    });

    open("once it can be seen that a row has left, a press on another one opens it, also when the server was slow", "agency", "/next/?ver=llegado", async ({ page }) => {
      await page.route("**/api/**", async (route) => { if (route.request().method() !== "GET") await new Promise((done) => setTimeout(done, 700)); await route.continue(); });
      await page.locator(row(AGENT)).getByRole("button", { name: "Visto" }).click();
      await page.waitForSelector(row(AGENT), { state: "detached" });
      await page.waitForTimeout(280);
      // Beside the list or in its own page, as each notice does.
      await Promise.all([Promise.any([page.locator(".ok-panel").waitFor({ timeout: 5000 }), page.context().waitForEvent("page", { timeout: 5000 })]), page.locator(".ok-row-main").first().click()]);
    });

    for (const [how, text, way] of [["503", "No se ha guardado.", "Reintentar"], ["perdido", "No se sabe si se ha guardado.", "Comprobar"], ["409", "Alguien lo ha cambiado antes.", null], ["403", "Ya no tienes permiso para esto.", null]]) {
      open(`when it is not saved (${how}), the row stays with the reason beside it`, "agency", `/next/?ver=llegado&guardar=${how}`, async ({ page, writes, origin }) => {
        const own = page.locator(row(AGENT));
        await own.getByRole("button", { name: "Visto" }).click();
        assert.match(await own.getByRole("alert").innerText(), new RegExp(text.replace(".", "\\.")));
        assert.equal(writes.length, 1, "it is sent once");
        await page.evaluate((url) => fetch(url), `${origin}/next/?guardar=ok`);
        if (!way) return;
        await own.getByRole("button", { name: way }).click();
        if (way === "Reintentar") return own.waitFor({ state: "detached" });
        await own.getByText("No se guardó.").waitFor();
        assert.equal(writes.length, 1, "checking does not send it again");
        await own.getByRole("button", { name: "Reintentar" }).click();
        await own.waitFor({ state: "detached" });
      });
    }

    open("whoever made a piece is not offered to approve it again, once the server has said so", "agency", `/next/?abre=${PIECE}`, async ({ page, writes }) => {
      await page.route("**" + APPROVE, (route) => route.fulfill({ json: { schema_version: "nexo-format-approvals.v1", request_id: route.request().postDataJSON().request_id, results: [{ status: "failed", error: { code: "author_cannot_approve" } }] } }));
      const panel = page.locator(".ok-panel"), approve = panel.getByRole("button", { name: "Aprobar" });
      await approve.click();
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
      await panel.getByRole("alert").waitFor();
      const offered = async () => [await approve.count(), await page.locator(row(PIECE)).getByRole("button", { name: "Revisar" }).count(), await panel.getByText("Es tuya: la tiene que aprobar otra persona.").count()];
      assert.deepEqual(await offered(), [0, 0, 1], "and it is said once");
      assert.ok(await page.evaluate(() => document.querySelector(".ok-panel").contains(document.activeElement)), "the focus stays in what is open");
      const again = page.waitForResponse("**/api/sections/studio");
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await again;
      await page.waitForLoadState("networkidle");
      assert.deepEqual([await offered(), writes.length], [[0, 0, 1], 1]);
    });

    open("when the session has ended, nothing that was read stays", "agency", `/next/?abre=${PIECE}`, async ({ page, origin }) => {
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=fin`);
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.doesNotMatch(await page.content(), /Salina|Surna|Ejemplo|ok-data/);
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=si`);
      await page.reload();
      await page.waitForSelector("#ok-panel-title");
    });

    open("a module that says 401 with the session open fails alone", "agency", "/next/", async ({ page }) => {
      await page.route("**/api/sections/plan", (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      await page.reload();
      await page.waitForSelector(row(PIECE));
      await page.getByRole("button", { name: "Reintentar" }).waitFor();
      assert.equal(await page.locator(row("tasks:t1")).count(), 0);
    });

    open("a conversation opens in its application, and what lives in Plane opens beside the portal", "agency", "/next/", async ({ page }) => {
      const talk = page.locator(".ok-row", { hasText: "¿Quedan plazas para la escapada Salina?" }), task = page.locator(row("tasks:t1")), seen = [];
      // On a phone the way there is in what the row opens.
      for (const one of [talk, task]) {
        if (!wide) await one.locator(".ok-row-main").click();
        const link = wide ? one.locator(".ok-row-do a") : page.locator(".ok-panel-do a").first();
        seen.push([await link.getAttribute("href"), await link.getAttribute("target")]);
        if (!wide) { await page.goBack(); await page.locator(".ok-panel").waitFor({ state: "detached" }); }
      }
      assert.match(seen[0][0], /^\/reception\/#rcp_a{26}$/);
      assert.deepEqual([seen[0][1], seen[1][1]], [null, "_blank"]);
      assert.equal(await page.getByRole("button", { name: /Más tarde|Hecho|Asignar|Pedir cambios|Nuevo pendiente/ }).count(), 0, "what does not exist yet is not offered");
    });

    open("a signal says whose it is, and leads to that client and to its list in Resumen", "agency", "/next/", async ({ page }) => {
      const links = () => page.locator(".ok-panel-do").getByRole("link").evaluateAll((all) => all.map((link) => [link.textContent.trim(), link.getAttribute("href").replace(/cl_\w+/, "cl_")]));
      await page.locator(`${row("offers:o1")} .ok-row-main`).click();
      assert.deepEqual(await links(), [["Abrir el cliente", "/next/clientes/?cliente=cl_"], ["Ver en Resumen", "/next/paid-media/#ok-b-offer_alerts"]]);
      // Several clients in one row: it leads to the list, and not to one of them.
      await page.keyboard.press("Escape");
      await page.locator(`${row("ads:alerts")} .ok-row-main`).click();
      assert.deepEqual(await links(), [["Ver en Resumen", "/next/paid-media/#ok-b-alerts"]]);
    });

    // Every source answers that there is nothing, but for what is given here.
    const nothingBut = (page, own) => page.route(/\/api\/(sections\/(plan|studio|paid)|reception\/v1\/summary)(\?|$)/, (route) => {
      const name = /plan|studio|paid|summary/.exec(route.request().url())[0], none = { plan: { schema_version: "nexo-plan.v1", state: "available", sources: {}, more: false, items: [] }, studio: { schema_version: "nexo-estudio.v1", pending: [], to_review: [] },
        paid: { schema_version: "nexo-paid.v1", ready_to_publish: [], alerts: [], offer_alerts: [] }, summary: { schema_version: "oiksys.reception.summary.v1", next_cursor: null, items: [] } };
      const said = own[name]?.(new URL(route.request().url())) ?? {};
      return route.fulfill(typeof said === "number" ? { status: said, json: {} } : { json: { ...none[name], ...said } });
    });
    const NOTHING = "No tienes nada pendiente", talk = (id) => ({ id, title: "Pregunta " + id, channel: "email", unassigned: true, last_message_at: new Date().toISOString() });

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

    // Only with tasks: the mark does not come with the pieces.
    open("what cannot wait goes first and says why, in words too", "agency", "/next/", async ({ page }) => {
      const on = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }), client = { id: "cl_00000000000000000000000001", name: "Hotel Cala Surna" };
      await nothingBut(page, { plan: () => ({ day: on(0), timezone: "Europe/Madrid", items: [["a", "Tarde", -2], ["b", "Hoy mismo", 0], ["c", "Tranquila", 0]].map(([id, title, days]) => ({ id, title, date: on(days), client, href: "/demo/browse/" + id, urgent: id !== "c", source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:c"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context`).evaluate((one) => [...one.children].filter((part) => !part.matches(".ok-row-when-in")).map((part) => part.textContent));
      assert.deepEqual([await said("a"), await said("b"), await said("c")], [["Con retraso", "Hotel Cala Surna"], ["Urgente", "Hotel Cala Surna"], ["Hotel Cala Surna"]]);
      assert.deepEqual(await page.locator(".ok-group").evaluateAll((all) => all.map((one) => [one.innerText.replace(/\s+/g, " "), one.hasAttribute("data-late")])), [["Lo primero 2", true], ["Hoy 1", false]]);
      const [mark, whose] = await page.locator(`${row("tasks:b")} .ok-row-context`).evaluate((one) => [...one.children].map((part) => ({ top: part.getBoundingClientRect().top, color: getComputedStyle(part).color })));
      assert.notEqual(mark.color, whose.color);
      assert.equal(mark.top, whose.top, "in one line");
    }, { data: { sources: ["tasks"] } });

    open("a task that is not only of this person says whose it is behind its client, whole", "agency", "/next/", async ({ page }) => {
      const client = { id: "cl_00000000000000000000000001", name: "Escuela de danza contemporánea Salto de Hilo y de la Rueda" }, people = [{ id: "u2", display_name: "Marta Gil" }];
      await nothingBut(page, { plan: () => ({ items: [["a", "shared", client], ["b", "personal", client, people], ["c", "shared", null], ["d", "shared", client, people], ["e", "shared", client, people, true]].map(([id, scope, of, assignees, urgent]) => ({ id, title: "Tarea " + id, scope, urgent, client: of, assignees, href: "/demo/browse/" + id, source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:e"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context`).evaluate((one) => [...one.children].map((part) => part.textContent));
      assert.deepEqual([await said("a"), await said("b"), await said("c"), await said("d")], [[client.name, "Del equipo"], [client.name], ["Del equipo"], [client.name, "Del equipo"]]);
      await page.waitForLoadState("networkidle");
      assert.ok(await page.locator(`${row("tasks:a")} .ok-row-context`).evaluate((one) => { const [, whose] = one.children, { right } = whose.getBoundingClientRect(); return whose.scrollWidth <= whose.clientWidth && right <= one.closest(".ok-row-main").getBoundingClientRect().right + 1; }), "a long client leaves it its room");
      assert.deepEqual(await page.locator(".ok-row-whose").evaluateAll((all) => all.filter((one) => one.previousElementSibling && one.getClientRects()[0].left < one.parentElement.getBoundingClientRect().left + 8).length), 0, "no line begins with its dot");
      assert.match(await page.locator(`${row("tasks:e")} .ok-row-main`).ariaSnapshot(), /Tarea e Urgente ·? ?Escuela de danza .* Rueda\s?· ?Del equipo/, "each word apart, also when it is read aloud");
      const who = async (id) => { await page.locator(`${row("tasks:" + id)} .ok-row-main`).click(); const fact = page.locator(".ok-panel .ok-about > div", { hasText: "Lleva" }); await page.waitForFunction((title) => document.querySelector("#ok-panel-title")?.textContent === title, "Tarea " + id); const said = await fact.locator("dd").textContent(); if (!wide) { await page.goBack(); await page.waitForSelector(".ok-panel", { state: "detached" }); } return said; };
      assert.deepEqual([await who("a"), await who("d")], ["El equipo", "Marta Gil"]);
    });

    open("the line of what comes late moves nothing and covers no notice", "agency", "/next/", async ({ page }) => {
      await page.removeLocatorHandler(page.locator(".is-late button")); // Here nobody asks to see them.
      let arrive; const slow = new Promise((done) => { arrive = done; });
      await nothingBut(page, { plan: () => ({ items: [{ title: "Subir el banner", href: "/demo/browse/1", source: { section: "hoy" } }], more: true }), paid: () => 503 });
      await page.route("**/api/reception/v1/summary", async (route) => { await slow; await route.fulfill({ json: { schema_version: "oiksys.reception.summary.v1", next_cursor: null, items: [talk("uno")] } }); });
      await page.reload();
      await page.waitForSelector(".ok-row");
      const first = () => page.locator(".ok-row").first().boundingBox(), before = await first();
      arrive();
      await page.waitForSelector(".is-late");
      assert.equal((await first()).y, before.y);
      const line = await page.locator(".is-late").boundingBox();
      assert.ok(line.y + line.height <= before.y + 1, `it lies over the name of the group and not over a row: ${JSON.stringify(line)} and ${JSON.stringify(before)}`);
      // Each notice, where its text begins and in its button or its link: what is seen there is the notice itself.
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-list-area > :is(.ok-problem, .ok-own-note):not(.is-late)")].map((one) => [one.innerText.slice(0, 24),
        ...[one.querySelector("span"), one.querySelector("button, a")].map((part) => { const { left, top, height } = part.getBoundingClientRect(); return one.contains(document.elementFromPoint(left + 8, top + height / 2)); })])),
      [["No se ha podido leer Anu", true, true], ["Hay más tareas que no sa", true, true]]);
    });

    open("what comes late and is already late says so in its line, and only then", "agency", "/next/", async ({ page }) => {
      await page.removeLocatorHandler(page.locator(".is-late button"));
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
      // And with nobody there yet, it is the first thing they see.
      items = [task("t0", -3), task("t1", 2)];
      await page.reload();
      await page.waitForSelector(".ok-row");
      arrive();
      await page.locator(row("tasks:t0")).waitFor();
      assert.deepEqual([await page.locator(".ok-row b").first().innerText(), await line.count()], ["Tarea t0", 0]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    open("an offer that is late in the plan and that Anuncios brings afterwards is not counted among what comes late", "agency", "/next/", async ({ page }) => {
      await page.removeLocatorHandler(page.locator(".is-late button"));
      let arrive;
      const day = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), offer = "/demo/browse/oferta";
      await nothingBut(page, { plan: () => ({ items: [{ id: "o1", title: "Oferta de otoño", date: day, href: offer, source: { section: "paid" } }] }) });
      await page.route("**/api/sections/paid", async (route) => { await new Promise((done) => { arrive = done; }); await route.fulfill({ json: { schema_version: "nexo-paid.v1", alerts: [], offer_alerts: [{ state: "vencida", since: day, active_ads: 2, href: offer, work_item: { id: "o1", name: "Oferta de otoño" } }], ready_to_publish: [{ work_item: { name: "Cartel" } }] } }); });
      await page.reload();
      await page.waitForSelector(".ok-row");
      assert.match(await page.locator(".ok-group").first().innerText(), /Lo primero/i);
      arrive();
      const line = page.locator(".is-late span");
      await line.waitFor();
      assert.equal(await line.innerText(), "Hay 1 pendiente más");
    });

    open("where the rows have no groups, that line is at the foot, and the first row is seen and pressed", "agency", "/next/", async ({ page }) => {
      await page.removeLocatorHandler(page.locator(".is-late button"));
      let arrive; const slow = new Promise((done) => { arrive = done; });
      await page.route("**/api/agentes/v2/notices*", async (route) => { await slow; await route.continue(); });
      await page.goto(new URL("/next/?ver=llegado", page.url()).href);
      await page.waitForSelector(".ok-row");
      const places = () => page.locator(".ok-row").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top)), before = await places();
      arrive();
      const line = page.locator(".is-late");
      await line.waitFor();
      assert.deepEqual(await places(), before);
      // Over the title of the first row there is only its link, and over its button and the two parts of the line, nothing.
      assert.deepEqual(await page.evaluate((wide) => [[".ok-row b", ".ok-row-main"], [wide ? ".ok-row-do > .ok-btn" : ".ok-row-main"], [".is-late span"], [".is-late button"]].map(([which, own = which]) => { const part = document.querySelector(which), { left, top, height } = part.getBoundingClientRect(); return document.elementFromPoint(left + 8, top + height / 2)?.closest(own) === part.closest(own); }), wide), [true, true, true, true]);
      await line.getByRole("button").click();
      await line.waitFor({ state: "detached" });
      assert.ok((await places()).length > before.length);
    });

    open("the address of the conversations without a client leads to the first one", "agency", "/next/#por-clasificar", async ({ page, focused }) => {
      await page.waitForFunction(() => document.activeElement?.closest("[data-key^='reception:']"));
      assert.match(await page.locator(row(await focused())).textContent(), /Sin cliente/);
      assert.equal(await page.locator(".ok-panel").count(), 0);
    });

    open("a conversation opens where it is, says who sent it on, and the button of the older ones says how many wait", "agency", "/next/", async ({ page }) => {
      const id = "rcp_0123456789abcdefghjkmnpqrs", talk = { id, title: "Pregunta de la web", channel: "mail", unassigned: true, href: "/reception/#" + id, forwarded: true, last_message_at: new Date().toISOString() };
      await nothingBut(page, { summary: () => ({ items: [talk], next_cursor: "c", pending_total: 13 }) });
      await page.reload();
      await page.getByRole("button", { name: "Ver 12 conversaciones más antiguas" }).waitFor();
      assert.match(await page.locator("[data-ok-view=mine]").innerText(), /13/);
      await page.locator(`${row("reception:" + id)} .ok-row-main`).click();
      const panel = page.locator(".ok-panel");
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
      assert.ok(await page.evaluate(() => document.activeElement.matches(".ok-band-title")));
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
      await page.locator(".ok-client", { hasText: "Café de la Plazuela" }).waitFor();
      assert.equal(await line.count(), 0);
    });

    open("clients that are no longer theirs leave Inicio, also when nobody can say how many there are", "workshop", "/next/", async ({ page }) => {
      await page.locator(".ok-client", { hasText: "Café de la Plazuela" }).waitFor();
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: [] } }));
      await page.route("**/api/admin/client-registry", (route) => route.fulfill({ status: 503, json: {} }));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.getByText("No se han podido leer tus clientes.").waitFor();
      assert.equal(await page.locator(".ok-client").count(), 0);
    });

    open("a company with none of the applications sees its clients, and the word Plane nowhere", "workshop", "/next/", async ({ page }) => {
      const none = async () => assert.equal(await page.evaluate(() => /plane/i.test(document.title + document.body.innerText + [...document.querySelectorAll("a, [aria-label], [title]")].map((one) => [one.href, one.title, one.ariaLabel]).join())), false, "the word Plane");
      await page.getByRole("heading", { name: /^Tus clientes/ }).waitFor();
      assert.deepEqual(await page.locator(".ok-client b").allInnerTexts(), ["Librería Papel de Río", "Café de la Plazuela", "Hostal Las Balconadas"]);
      assert.match(await page.locator(".ok-client a").first().getAttribute("href"), /clientes\/\?cliente=cl_/);
      await none();
      await page.getByRole("link", { name: /Avisos/ }).click();
      assert.match(await page.locator(".ok-none").innerText(), /No ha llegado nada nuevo/);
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
