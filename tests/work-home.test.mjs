// Inicio as a person uses it, in Chromium and in WebKit (the engine of Safari), on a computer and on a phone: the checks
// of docs/interface-plan.md. Each test has a server of its own (test-support/work-server.mjs) with the invented rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { away, browsers, openOn } from "../test-support/work-browser.mjs";
import { workServer } from "../test-support/work-server.mjs";

const PIECE = "pieces:00000000-0000-4000-8000-000000000001", row = (key) => `[data-key="${key}"]`;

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

    open("the first row and its button are seen without moving the page, and nothing overflows", "agency", "/next/", async ({ page }) => {
      const box = await page.locator(".ok-row-do > :is(a, button)").first().boundingBox();
      assert.ok(box.y + box.height < 844 - 56, `the button ends at ${box.y + box.height}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      if (!wide) assert.ok(box.height >= 44, "a finger needs 44 px");
    });

    open("the arrows walk the rows, Enter opens one and Escape goes back to it", "agency", "/next/", async ({ page, focused }) => {
      await page.locator(`${row("tasks:t1")} .ok-row-main`).focus();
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
      const key = await page.evaluate(() => document.elementFromPoint(120, innerHeight / 2).closest("[data-key]").dataset.key);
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
      await page.locator(`${row(PIECE)} .ok-row-do`).getByRole("button", { name: "Revisar" }).click();
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      const ask = page.getByRole("dialog");
      await ask.waitFor();
      assert.deepEqual(writes, [], "nothing is sent before the yes");
      await ask.getByRole("button", { name: "Aprobar la versión 1" }).click();
      await page.waitForSelector(row(PIECE), { state: "detached" });
      assert.deepEqual(writes, ["/api/sections/studio/format-approvals"]);
      assert.match(await page.locator(".ok-done").innerText(), /Aprobada/);
      assert.equal(await focused(), "pieces:00000000-0000-4000-8000-000000000002");
      // It is approved: what does not exist is taking it back, and it says so once it is done and only when it is asked.
      assert.doesNotMatch(await page.locator(".ok-done").innerText(), /Necesita|Aún no existe/);
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      await page.waitForSelector(row(PIECE));
      assert.match(await page.locator(".ok-done").innerText(), /^De vuelta en revisión/);
      assert.equal(await focused(), PIECE);
      await page.locator(".ok-done").getByRole("button", { name: "qué necesita" }).click();
      assert.match(await page.locator(".ok-done").innerText(), /Necesita que el servidor deje retirar una aprobación/);
    });

    open("what nobody has answered is above the buttons, also when it came before the version, and a newer version is offered", "agency", "/next/", async ({ page }) => {
      const panel = page.locator(".ok-panel"), other = "pieces:00000000-0000-4000-8000-000000000002", back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      const answers = (version) => page.route("**/api/sections/studio", async (route) => { const answer = await route.fetch(), body = await answer.json(); for (const one of body.to_review) if (other.endsWith(one.approval?.execution_id)) one.version = version; await route.fulfill({ response: answer, json: body }); });
      await answers({ n: 2, at: new Date().toISOString() });
      await page.reload();
      await page.locator(row(other), { hasText: "Mensaje sin contestar" }).locator(".ok-row-main").click();
      assert.match(await panel.innerText(), /versión 2[\s\S]*Sin contestar[\s\S]*antes de la versión 2[\s\S]*música del cierre/);
      assert.ok(await page.evaluate(() => document.querySelector(".pz-news").compareDocumentPosition(document.querySelector(".ok-panel-do")) & Node.DOCUMENT_POSITION_FOLLOWING));
      await answers({ n: 3, at: new Date().toISOString() });
      await back();
      await panel.getByText("Ha llegado la versión 3").waitFor();
      assert.match(await panel.locator(".ok-panel-kind").innerText(), /versión 2/);
      assert.equal(await panel.getByRole("button", { name: "Aprobar" }).isDisabled(), true);
      await panel.getByRole("button", { name: "Ver la versión 3" }).click();
      assert.match(await panel.locator(".ok-panel-kind").innerText(), /versión 3/);
      assert.equal(await panel.getByRole("button", { name: "Aprobar" }).isDisabled(), false);
    });

    // Every source answers that there is nothing, but for what is given here.
    const nothingBut = (page, own) => page.route(/\/api\/(sections\/(plan|studio|paid)|work\/v1\/todos|reception\/v1\/summary)(\?|$)/, (route) => {
      const name = /plan|studio|paid|todos|summary/.exec(route.request().url())[0], none = { plan: { schema_version: "nexo-plan.v1", state: "available", sources: {}, more: false, items: [] }, studio: { schema_version: "nexo-estudio.v1", pending: [], to_review: [] },
        paid: { schema_version: "nexo-paid.v1", ready_to_publish: [], alerts: [], offer_alerts: [] }, todos: { schema_version: "oiksys-work.v1", items: [] }, summary: { schema_version: "oiksys.reception.summary.v1", next_cursor: null, items: [] } };
      const said = own[name]?.(new URL(route.request().url())) ?? {};
      return route.fulfill(typeof said === "number" ? { status: said, json: {} } : { json: { ...none[name], ...said } });
    });
    const NOTHING = "No tienes nada pendiente";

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
      const talk = (id) => ({ id, title: "Pregunta " + id, channel: "email", unassigned: true, last_message_at: new Date().toISOString() });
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
    open("what cannot wait says it over its client, and not in what is already late", "agency", "/next/", async ({ page }) => {
      const on = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }), client = { id: "cl_00000000000000000000000001", name: "Hotel Cala Surna" };
      await nothingBut(page, { plan: () => ({ day: on(0), timezone: "Europe/Madrid", items: [["a", "Tarde", -2], ["b", "Hoy mismo", 0], ["c", "Tranquila", 0]].map(([id, title, days]) => ({ id, title, date: on(days), client, href: "/demo/browse/" + id, urgent: id !== "c", source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:c"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context`).evaluate((one) => [...one.children].filter((part) => !part.matches(".ok-row-when-in")).map((part) => part.textContent));
      assert.deepEqual([await said("a"), await said("b"), await said("c")], [["Hotel Cala Surna"], ["Urgente", "Hotel Cala Surna"], ["Hotel Cala Surna"]]);
      const [mark, whose] = await page.locator(`${row("tasks:b")} .ok-row-context`).evaluate((one) => [...one.children].map((part) => ({ top: part.getBoundingClientRect().top, color: getComputedStyle(part).color })));
      assert.notEqual(mark.color, whose.color);
      assert.equal(mark.top < whose.top, !wide, "on a phone it has its own line");
    }, { data: { sources: ["tasks"] } });

    open("a task that is not only of this person says whose it is behind its client, whole", "agency", "/next/", async ({ page }) => {
      const client = { id: "cl_00000000000000000000000001", name: "Escuela de danza contemporánea Salto de Hilo y de la Rueda" }, people = [{ id: "u2", display_name: "Marta Gil" }];
      await nothingBut(page, { plan: () => ({ items: [["a", "shared", client], ["b", "personal", client, people], ["c", "shared", null], ["d", "shared", client, people], ["e", "shared", client, people, true]].map(([id, scope, of, assignees, urgent]) => ({ id, title: "Tarea " + id, scope, urgent, client: of, assignees, href: "/demo/browse/" + id, source: { section: "hoy" } })) }) });
      await page.reload();
      await page.waitForSelector(row("tasks:e"));
      const said = (id) => page.locator(`${row("tasks:" + id)} .ok-row-context`).evaluate((one) => [...one.children].map((part) => part.textContent));
      assert.deepEqual([await said("a"), await said("b"), await said("c"), await said("d")], [[client.name, "Del equipo"], [client.name], ["Del equipo"], [client.name, "Del equipo"]]);
      assert.ok(await page.locator(`${row("tasks:a")} .ok-row-context`).evaluate((one) => { const [, whose] = one.children, { right } = whose.getBoundingClientRect(); return whose.scrollWidth <= whose.clientWidth && right <= one.closest(".ok-row-main").getBoundingClientRect().right + 1; }), "a long client leaves it its room");
      assert.deepEqual(await page.locator(".ok-row-whose").evaluateAll((all) => all.filter((one) => one.previousElementSibling && one.getClientRects()[0].left < one.parentElement.getBoundingClientRect().left + 8).length), 0, "no line begins with its dot");
      assert.match(await page.locator(`${row("tasks:e")} .ok-row-main`).ariaSnapshot(), /Tarea e Urgente Escuela de danza .* Rueda\s?· ?Del equipo/, "each word apart, also when it is read aloud");
      const who = async (id) => { await page.locator(`${row("tasks:" + id)} .ok-row-main`).click(); const fact = page.locator(".ok-panel .ok-about > div", { hasText: "Lleva" }); await page.waitForFunction((title) => document.querySelector("#ok-panel-title")?.textContent === title, "Tarea " + id); const said = await fact.locator("dd").textContent(); if (!wide) { await page.goBack(); await page.waitForSelector(".ok-panel", { state: "detached" }); } return said; };
      assert.deepEqual([await who("a"), await who("d")], ["El equipo", "Marta Gil"]);
    });

    open("the line of what comes late moves nothing and covers no notice", "agency", "/next/", async ({ page }) => {
      await page.removeLocatorHandler(page.locator(".is-late button")); // Here nobody asks to see them.
      let arrive; const slow = new Promise((done) => { arrive = done; });
      await nothingBut(page, { plan: () => ({ items: [{ title: "Subir el banner", href: "/demo/browse/1", source: { section: "hoy" } }], more: true }), paid: () => 503 });
      await page.route("**/api/work/v1/todos", async (route) => { await slow; await route.fulfill({ json: { schema_version: "oiksys-work.v1", items: [{ id: "d1", title: "Llamar a la imprenta" }] } }); });
      await page.reload();
      await page.waitForSelector(".ok-row");
      const first = () => page.locator(".ok-row").first().boundingBox(), before = await first();
      arrive();
      await page.waitForSelector(".is-late");
      assert.equal((await first()).y, before.y);
      // Each notice, where its text begins and in its button or its link: what is seen there is the notice itself.
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".ok-list-area > :is(.ok-problem, .ok-own-note):not(.is-late)")].map((one) => [one.innerText.slice(0, 24),
        ...[one.querySelector("span"), one.querySelector("button, a")].map((part) => { const { left, top, height } = part.getBoundingClientRect(); return one.contains(document.elementFromPoint(left + 8, top + height / 2)); })])),
      [["No se ha podido leer Anu", true, true], ["Hay más tareas que no sa", true, true]]);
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
      assert.deepEqual(await page.evaluate(() => [[".ok-row b", ".ok-row-main"], [".ok-row-do > .ok-btn"], [".is-late span"], [".is-late button"]].map(([which, own = which]) => { const part = document.querySelector(which), { left, top, height } = part.getBoundingClientRect(); return document.elementFromPoint(left + 8, top + height / 2)?.closest(own) === part.closest(own); })), [true, true, true, true]);
      await line.getByRole("button").click();
      await line.waitFor({ state: "detached" });
      assert.equal((await places()).length, before.length + 1);
    });

    open("whoever made a piece is not offered to approve it again, once the server has said so", "agency", "/next/", async ({ page, writes }) => {
      await page.route("**/api/sections/studio/format-approvals", (route) => route.fulfill({ json: { schema_version: "nexo-format-approvals.v1", request_id: route.request().postDataJSON().request_id, results: [{ status: "error", error: { code: "author_cannot_approve" } }] } }));
      await page.locator(`${row(PIECE)} .ok-row-main`).click();
      const panel = page.locator(".ok-panel"), approve = panel.getByRole("button", { name: "Aprobar" });
      await approve.click();
      await page.getByRole("dialog").getByRole("button", { name: /^Aprobar/ }).click();
      await panel.getByText("Es tuya: la tiene que aprobar otra persona.").waitFor();
      const offered = async () => [await approve.count(), await panel.getByRole("button", { name: "Pedir cambios" }).count(), await panel.getByText(/aprueba otra persona/).count()];
      assert.deepEqual(await offered(), [0, 0, 0], "and it is said once");
      assert.ok(await page.evaluate(() => document.querySelector(".ok-panel").contains(document.activeElement)), "the focus stays in what is open");
      const again = page.waitForResponse("**/api/sections/studio");
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await again;
      await page.waitForLoadState("networkidle");
      assert.deepEqual([await offered(), writes.length], [[0, 0, 0], 1]);
      assert.match(await page.locator(row(PIECE)).textContent(), /Hecha por ti/);
    });

    open("the address of the conversations without a client leads to the first one", "agency", "/next/#por-clasificar", async ({ page, focused }) => {
      await page.waitForFunction(() => document.activeElement?.closest("[data-key^='reception:']"));
      assert.match(await page.locator(row(await focused())).textContent(), /Sin cliente/);
      assert.equal(await page.locator(".ok-panel").count(), 0);
    });

    open("the addresses of Bandeja open here what they opened there, with what was already seen", "agency", "/next/?ver=todo#avisos", async ({ page }) => {
      await page.waitForSelector(row("notifications:n3"));
      assert.deepEqual([new URL(page.url()).search, new URL(page.url()).hash], ["?ver=llegado", ""]);
      await page.goto(new URL("/next/?ver=todo#ha-entrado", page.url()).href);
      await page.waitForFunction(() => document.activeElement?.closest("[data-key^='reception:']"));
    });

    open("a conversation opens where it is, says who sent it on, and the button of the older ones says how many wait", "agency", "/next/", async ({ page }) => {
      const id = "rcp_0123456789abcdefghjkmnpqrs", talk = { id, title: "Pregunta de la web", channel: "mail", unassigned: true, can: ["classify"], href: "/reception/#" + id, forwarded: true, last_message_at: new Date().toISOString() };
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
      await page.waitForSelector(row("reception:rcp_1"));
      await page.getByText("faltan tus tareas y tus avisos. Pídeselo a Irene Ejemplo.").waitFor();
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
    }, { data: { sources: [] } });

    open("a company without pieces asks for nothing of them", "workshop", "/next/", async ({ page }) => {
      await page.waitForLoadState("networkidle");
      assert.deepEqual(await page.evaluate(() => performance.getEntriesByType("resource").map((one) => one.name).filter((name) => /piece|studio/.test(name))), []);
    });

    open("«Hecho» waits for the server, moves the focus to the next row and can be undone", "agency", "/next/", async ({ page, focused }) => {
      let answer; const held = new Promise((done) => { answer = done; });
      await page.route("**/tasks/t1/done", async (route) => { await held; await route.continue(); }, { times: 1 });
      await page.locator(row("tasks:t1")).getByRole("button", { name: "Hecho" }).click();
      await page.waitForSelector(`${row("tasks:t1")}[data-busy]`);
      answer();
      await page.waitForSelector(row("tasks:t1"), { state: "detached" });
      assert.equal(await focused(), "tasks:t2");
      const said = page.locator(".ok-done"), why = said.getByRole("button", { name: "Hecho: qué necesita" });
      assert.doesNotMatch(await said.innerText(), /Necesita/);
      await why.click();
      assert.match(await said.innerText(), /Necesita que OikSys pueda escribir en Plane/);
      await why.click();
      assert.doesNotMatch(await said.innerText(), /Necesita/);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await page.waitForSelector(row("tasks:t1"));
      assert.equal(await focused(), "tasks:t1");
      await page.reload();
      await page.waitForSelector(row("tasks:t1"));
    });

    open("what was put off stays put off when the first read of it comes later, and an address of before offers to bring it back", "agency", "/next/", async ({ page }) => {
      const later = "**/api/work/v1/later*", panel = page.locator(".ok-panel"), week = async () => { await panel.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" }).click(); await page.getByRole(wide ? "menuitem" : "button", { name: /En una semana/ }).click(); };
      let let_, held = new Promise((done) => { let_ = done; });
      await page.route(later, async (route) => { const answer = await route.fetch(); await held; await route.fulfill({ response: answer }); });
      const asked = page.waitForRequest(later);
      await page.goto(new URL("/next/?abre=tasks:t1", page.url()).href);
      await asked;
      await panel.locator(".ok-panel-do").waitFor();
      await week();
      await page.waitForSelector(row("tasks:t1"), { state: "detached" });
      const read = page.waitForResponse(later);
      let_();
      await read;
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator(row("tasks:t1")).count(), 0, "a read asked for before does not bring it back");
      // Saved, and nobody hears it.
      await page.route("**/tasks/t2/later", async (route) => { await route.fetch(); await route.abort(); });
      await page.goto(new URL("/next/?abre=tasks:t2", page.url()).href);
      await panel.locator(".ok-panel-do").waitFor();
      await week();
      await panel.getByRole("button", { name: "Comprobar" }).click();
      await page.locator(".ok-done").waitFor();
      assert.deepEqual([await panel.getByRole("button", { name: "Más tarde" }).count(), await panel.getByRole("button", { name: "Traer ahora" }).count()], [0, 1]);
      await page.goto(new URL("/next/?abre=tasks:t1", page.url()).href);
      const back = panel.locator(".ok-panel-do").getByRole("button", { name: "Traer ahora" });
      await back.waitFor();
      await back.press("Enter");
      await page.waitForFunction(() => document.activeElement?.closest("[data-key='tasks:t1']"));
    });

    open("«Más tarde» opens with the keyboard, takes the row away and it can be brought back", "agency", "/next/?abre=tasks:t1", async ({ page, focused }) => {
      const button = page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" });
      await button.focus();
      await page.keyboard.press("Enter");
      const choice = page.getByRole(wide ? "menuitem" : "button", { name: /En una semana/ });
      await choice.waitFor();
      const box = await choice.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, "the list fits in the screen");
      await page.keyboard.press("Escape");
      await choice.waitFor({ state: "hidden" });
      assert.ok(await button.evaluate((node) => node === document.activeElement), "without choosing, the focus is back in the button");
      await page.keyboard.press("Enter");
      await choice.click();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      await page.waitForFunction(() => document.activeElement?.closest("[data-key]"));
      assert.equal(await focused(), "tasks:t2");
      await page.getByRole("link", { name: /Más tarde/ }).click();
      await page.waitForSelector(row("tasks:t1"));
      await page.locator(row("tasks:t1")).getByRole("button", { name: "Traer ahora" }).click();
      await page.waitForSelector(".ok-none");
      await page.getByRole("link", { name: /Te toca/ }).click();
      await page.waitForSelector(row("tasks:t1"));
    });

    open("the second of two quick presses does not reach the row that comes up", "agency", "/next/", async ({ page, writes }) => {
      const box = await page.locator(row("tasks:t1")).getByRole("button", { name: "Hecho" }).boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.click(...at);
      await page.waitForSelector(row("tasks:t1"), { state: "detached" });
      await page.mouse.click(...at);
      await page.waitForTimeout(600);
      assert.deepEqual(writes, ["/api/work/v1/tasks/t1/done"]);
      await page.locator(row("tasks:t2")).getByRole("button", { name: "Hecho" }).click();
      await page.waitForSelector(row("tasks:t2"), { state: "detached" });
    });

    open("once it can be seen that a row has left, a press on another one opens it, also when the server was slow", "agency", "/next/", async ({ page }) => {
      await page.route("**/tasks/t1/done", async (route) => { await new Promise((done) => setTimeout(done, 700)); await route.continue(); });
      await page.locator(row("tasks:t1")).getByRole("button", { name: "Hecho" }).click();
      await page.waitForSelector(row("tasks:t1"), { state: "detached" });
      await page.waitForTimeout(280);
      await page.locator(`${row("tasks:t2")} .ok-row-main`).click();
      await page.locator(".ok-panel").waitFor();
    });

    open("a link to something already resolved opens the list as always, with one line that says it", "agency", "/next/?abre=tasks:t99", async ({ page }) => {
      const line = page.getByText("Esto ya no está pendiente.");
      await line.waitFor();
      assert.equal(await page.locator(".ok-panel").count(), 0);
      assert.ok(await page.locator(row("tasks:t1")).isVisible());
      assert.ok(await page.getByRole("link", { name: /Te toca/ }).isVisible());
      assert.doesNotMatch(page.url(), /abre=/);
      await page.locator(".ok-note-close").click();
      await line.waitFor({ state: "detached" });
    });

    open("a to-do that was written wrong is put right, and one that was not needed goes and comes back", "workshop", "/next/", async ({ page }) => {
      const first = page.locator(".ok-row").first(), choose = async (name) => { await page.getByRole("button", { name: "Más acciones" }).click(); await page.getByRole(wide ? "menuitem" : "button", { name }).click(); };
      await first.locator(".ok-row-main").click();
      await choose("Editar");
      const box = page.getByRole("dialog"), title = box.getByLabel("Qué hay que hacer");
      await title.fill("Hacer 4 patas");
      await box.getByLabel("Cliente").selectOption({ label: "Librería Papel de Río" });
      await box.getByLabel("Quién lo hace").selectOption({ label: "Lucía Roble" });
      await box.getByRole("button", { name: "Guardar" }).click();
      await box.waitFor({ state: "detached" });
      const row = page.locator(".ok-row", { hasText: "Hacer 4 patas" });
      assert.match(await row.innerText(), /Librería Papel de Río/);
      await choose("Borrar");
      await row.waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Deshacer" }).click();
      await row.waitFor();
    });

    open("a correction that is refused keeps what was written, and is not offered again", "workshop", "/next/", async ({ page }) => {
      await page.route("**/api/work/v1/todos/*/edit", (route) => route.fulfill({ status: 403, json: { error: "forbidden" } }));
      await page.locator(".ok-row-main").first().click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: "Editar" }).click();
      const box = page.getByRole("dialog"), title = box.getByLabel("Qué hay que hacer");
      await title.fill("Hacer 5 patas");
      await box.getByRole("button", { name: "Guardar" }).click();
      await box.getByText("Ya no tienes permiso para esto.").waitFor();
      assert.deepEqual([await title.inputValue(), await title.isEditable(), await box.getByRole("button", { name: "Guardar" }).count()], ["Hacer 5 patas", false, 0]);
    });

    open("what is given to another person leaves the list, and can be taken back", "workshop", "/next/", async ({ page }) => {
      const first = page.locator(".ok-row").first(), key = await first.getAttribute("data-key");
      await first.locator(".ok-row-main").click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: "Asignar a Mateo Lino" }).click();
      await page.waitForSelector(row(key), { state: "detached" });
      assert.match(await page.locator(".ok-done").innerText(), /Se lo has pasado a Mateo Lino/);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await page.waitForSelector(row(key));
      await page.reload();
      await page.waitForSelector(row(key));
    });

    open("two rows at the same time do not get in each other's way", "agency", "/next/", async ({ page }) => {
      await page.evaluate((rows) => { for (const one of rows) document.querySelector(`${one} .ok-row-do > button`).click(); }, ["tasks:t1", "tasks:t2"].map(row));
      for (const key of ["tasks:t1", "tasks:t2"]) await page.waitForSelector(row(key), { state: "detached" });
      await page.waitForSelector(row("tasks:t3"));
    });

    for (const [how, text, way] of [["503", "No se ha guardado.", "Reintentar"], ["perdido", "No se sabe si se ha guardado.", "Comprobar"], ["409", "Alguien lo ha cambiado antes.", null], ["403", "Ya no tienes permiso para esto.", null]]) {
      open(`when it is not saved (${how}), the row stays with the reason beside it`, "agency", `/next/?guardar=${how}`, async ({ page, writes, origin }) => {
        const own = page.locator(row("tasks:t1"));
        await own.getByRole("button", { name: "Hecho" }).click();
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

    open("what is to be changed is written where the person is looking, also from the end of the piece", "agency", `/next/?abre=${PIECE}`, async ({ page }) => {
      await page.locator(".ok-shot img").evaluate((image) => image.decode());
      await page.evaluate(() => { for (const one of [document.scrollingElement, document.querySelector(".ok-panel")]) one.scrollTop = 9999; });
      await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).evaluate((button) => button.click());
      const field = page.getByLabel("Qué hay que cambiar"), box = await field.boundingBox(), bar = await page.locator(".ok-panel-do").boundingBox();
      assert.ok(await field.evaluate((node) => node === document.activeElement));
      assert.ok(box.y >= 0 && box.y + box.height <= (wide ? viewport.height : bar.y), `the field is at ${box.y}`);
    });

    open("what is half written survives an answer, a change of row and a refresh", "agency", `/next/?abre=${PIECE}`, async ({ page, origin }) => {
      await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).click();
      const field = page.getByLabel("Qué hay que cambiar");
      await field.fill("Falta el logotipo");
      await page.reload();
      assert.equal(await field.inputValue(), "Falta el logotipo");
      await page.evaluate((url) => fetch(url), `${origin}/next/?guardar=403`);
      await page.locator(".ok-fill").getByRole("button", { name: "Pedir cambios" }).click();
      await page.getByRole("alert").waitFor();
      assert.equal(await field.inputValue(), "Falta el logotipo", "and a no");
      assert.equal(await field.evaluate((node) => node.readOnly), true, "which leaves it there to be copied");
      await page.evaluate((url) => fetch(url), `${origin}/next/?guardar=ok`);
      await page.reload();
      await page.locator(".ok-fill").getByRole("button", { name: "Pedir cambios" }).click();
      await page.waitForSelector(row(PIECE), { state: "detached" });
    });

    open("when the session has ended, nothing that was read stays, and what was half written waits for this person", "agency", `/next/?abre=${PIECE}`, async ({ page, origin }) => {
      await page.locator(".ok-panel-do").getByRole("button", { name: "Pedir cambios" }).click();
      const field = page.getByLabel("Qué hay que cambiar");
      await field.fill("Falta el logotipo");
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=fin`);
      await page.locator(".ok-fill").getByRole("button", { name: "Pedir cambios" }).click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.doesNotMatch(await page.content(), /Salina|Surna|Ejemplo|ok-data/);
      await page.evaluate((url) => fetch(url), `${origin}/next/?sesion=si`);
      await page.reload();
      assert.equal(await field.inputValue(), "Falta el logotipo");
    });

    open("a module that says 401 with the session open fails alone", "agency", "/next/", async ({ page }) => {
      await page.route("**/api/sections/plan", (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      await page.reload();
      await page.waitForSelector(row(PIECE));
      await page.getByRole("button", { name: "Reintentar" }).waitFor();
      assert.equal(await page.locator(row("tasks:t1")).count(), 0);
    });

    open("a conversation is given to a client", "agency", "/next/", async ({ page }) => {
      await page.locator(row("reception:rcp_1")).getByRole("button", { name: "Clasificar" }).click();
      const give = page.locator(".ok-panel-do").getByRole("button", { name: "Clasificar" });
      await give.click();
      assert.match(await page.getByRole("alert").innerText(), /Elige de qué cliente es/);
      await page.getByLabel("Hotel Cala Surna").check();
      await give.click();
      await page.waitForSelector(row("reception:rcp_1"), { state: "detached" });
      assert.match(await page.locator(".ok-done").innerText(), /Clasificada en Hotel Cala Surna/);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await page.waitForSelector(row("reception:rcp_1"));
    });

    open("a signal says whose it is and leads to that client, and it can wait", "agency", "/next/", async ({ page }) => {
      await page.locator(row("offers:o1")).getByRole("button", { name: "Ver" }).click();
      assert.match(await page.locator(".ok-panel-do").getByRole("link", { name: "Abrir el cliente" }).getAttribute("href"), /clientes\/\?cliente=cl_/);
      await page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: /Mañana/ }).click();
      await page.waitForSelector(row("offers:o1"), { state: "detached" });
      await page.reload();
      await page.waitForSelector(".ok-row");
      assert.equal(await page.locator(row("offers:o1")).count(), 0);
    });

    open("what has arrived is seen, and stays in «Vistos»", "agency", "/next/?ver=llegado", async ({ page }) => {
      await page.locator(row("notifications:n1")).getByRole("button", { name: "Visto" }).click();
      await page.waitForSelector(row("notifications:n1"), { state: "detached" });
      await page.getByRole("button", { name: /^Vistos/ }).click();
      await page.waitForSelector(row("notifications:n1"));
      await page.waitForSelector(row("notifications:n3"));
      assert.match(await page.getByRole("link", { name: "Ver todos en Plane" }).getAttribute("href"), /\/notifications\/$/);
    });

    open("whoever does not see the client stays chosen, it is said, and it is not saved for nobody", "workshop", "/next/?nuevo=1", async ({ page, writes }) => {
      const who = page.getByLabel("Quién lo hace"), client = page.locator(".ok-fill").getByLabel("Cliente"), chosen = () => who.evaluate((node) => node.selectedOptions[0].textContent), save = page.getByRole("button", { name: "Guardar pendiente" });
      await who.locator("option", { hasText: "Mateo" }).waitFor({ state: "attached" });
      await page.getByLabel("Qué hay que hacer").fill("Medir la balda");
      await who.selectOption({ label: "Mateo Lino" });
      await client.selectOption({ label: "Librería Papel de Río" });
      assert.match(await page.getByRole("alert").innerText(), /Mateo Lino no puede ver este cliente/);
      assert.equal(await chosen(), "Mateo Lino");
      await save.click();
      assert.deepEqual([writes, await chosen()], [[], "Mateo Lino"]);
      await client.selectOption({ label: "Café de la Plazuela" });
      assert.equal(await page.getByRole("alert").count(), 0);
      await save.click();
      await page.getByText("Se lo has pasado a Mateo Lino").waitFor();
    });

    open("until it is known who there is, a new to-do is for whoever writes it", "workshop", "/next/", async ({ page }) => {
      await page.route("**/api/work/v1/people", (route) => route.fulfill({ status: 503, json: {} }));
      await page.goto(page.url() + "?nuevo=1");
      const client = page.locator(".ok-fill").getByLabel("Cliente");
      await client.locator("option", { hasText: "Café" }).waitFor({ state: "attached" });
      await client.selectOption({ label: "Café de la Plazuela" });
      assert.equal(await page.getByLabel("Quién lo hace").evaluate((node) => node.selectedOptions[0].textContent), "Lucía Roble");
    });

    open("whoever was chosen before a refresh is not lost when it cannot be read who there is", "workshop", "/next/?nuevo=1", async ({ page, writes }) => {
      const who = page.getByLabel("Quién lo hace"), save = page.getByRole("button", { name: "Guardar pendiente" }), chosen = () => who.evaluate((node) => node.selectedOptions[0].textContent);
      await who.locator("option", { hasText: "Mateo" }).waitFor({ state: "attached" });
      await page.getByLabel("Qué hay que hacer").fill("Medir la balda");
      await who.selectOption({ label: "Mateo Lino" });
      let down = true;
      await page.route("**/api/work/v1/people", (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.fallback()));
      await page.reload();
      await save.click();
      await page.getByText("No se ha podido leer a quién se lo puedes dar.").waitFor();
      assert.deepEqual([writes, await chosen()], [[], "Quien elegiste"]);
      down = false;
      await save.click();
      await page.getByText("Se lo has pasado a Mateo Lino").waitFor();
    });

    open("pressing again after a lost answer leaves one to-do", "workshop", "/next/?nuevo=1", async ({ page, api }) => {
      // The server saves it, and the answer never arrives.
      await page.route("**/api/work/v1/todos", async (route) => { if (route.request().method() !== "POST") return route.fallback(); await route.fetch(); await route.abort(); }, { times: 1 });
      await page.getByLabel("Qué hay que hacer").fill("Medir la balda");
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      await page.getByText("No se sabe si se ha guardado.").waitFor();
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      const { body } = await api("/api/work/v1/todos");
      assert.equal(body.items.filter((one) => one.title === "Medir la balda").length, 1);
    });

    for (const [company, path] of [["agency", "/next/"], ["workshop", "/next/"]]) open(`what was done is found again after its line has gone, and it can be reopened (${company})`, company, path, async ({ page, focused }) => {
      const first = page.locator(".ok-row", { has: page.locator(".ok-row-do").getByRole("button", { name: "Hecho" }) }).first(), key = await first.getAttribute("data-key"), title = await first.locator("b").first().textContent();
      await first.locator(".ok-row-do").getByRole("button", { name: "Hecho" }).click();
      await page.waitForSelector(row(key), { state: "detached" });
      await page.reload();
      await page.waitForSelector(".ok-row, .ok-none");
      assert.equal(await page.locator(row(key)).count(), 0);
      await page.getByRole("button", { name: "Ver lo hecho" }).click();
      const done = page.getByRole("list", { name: "Hecho" }).locator("li", { hasText: title });
      await done.getByRole("button", { name: /^Reabrir/ }).click();
      await page.waitForSelector(row(key));
      await done.waitFor({ state: "detached" });
      assert.equal(await focused(), key);
      assert.match(await page.locator(".ok-done").innerText(), /Reabierto/);
    });

    open("something is written down from the start page where the tasks are in another tool, and left with nobody it says who sees it", "agency", "/next/", async ({ page, focused }) => {
      const note = async (what, client) => {
        await page.getByRole("button", { name: "Nuevo pendiente" }).click();
        await page.getByLabel("Qué hay que hacer").fill(what);
        assert.match(await page.locator(".ok-fill").innerText(), /Se guarda en OikSys, no en Plane/);
        if (client) await page.locator(".ok-fill").getByLabel("Cliente").selectOption({ label: client });
        await page.locator(".ok-fill").getByLabel("Quién lo hace").selectOption({ label: "Nadie" });
        await page.getByRole("button", { name: "Guardar pendiente" }).click();
        await page.waitForSelector(".ok-panel", { state: "detached" });
        return page.locator(".ok-done").innerText();
      };
      assert.match(await note("Pedir las fotos"), /Sin nadie: solo lo ves tú/);
      assert.match(await focused(), /^todos:/, "the focus is in what was written");
      assert.match(await note("Llamar por el cartel", "Panadería Calamiga"), /Sin nadie: se ve en Panadería Calamiga/);
    });

    open("a link to something already resolved says who decided it, what and when", "agency", `/next/?abre=${encodeURIComponent(PIECE)}`, async ({ page }) => {
      await page.getByRole("button", { name: "Aprobar" }).first().click();
      const sure = page.getByRole("dialog").getByRole("button", { name: /Aprobar/ });
      await Promise.race([sure.click().catch(() => {}), page.waitForSelector(".ok-done")]);
      await page.waitForSelector(".ok-done");
      await page.goto(page.url().split("?")[0] + `?abre=${encodeURIComponent(PIECE)}`);
      await page.getByText(/^Aprobaste «Carrusel Escapada Salina 239 €», hoy, \d+:\d\d\.$/).waitFor();
      assert.equal(await page.locator(".ok-panel").count(), 0);
      // They are away, and meanwhile they may not see it any more: neither its title nor who decided it comes back.
      await page.route("**/api/work/v1/outcome?*", (route) => route.fulfill({ status: 404, json: { error: { code: "not_found" } } }));
      await Promise.all([page.waitForEvent("load"), away(page, 65_000)]);
      await page.locator(".ok-row").first().waitFor();
      await page.waitForTimeout(300);
      assert.deepEqual([await page.getByText("Carrusel Escapada Salina 239 €").count(), await page.getByText("Aprobaste").count()], [0, 0]);
    });

    open("where the only thing to do was behind «…», it is the button", "agency", "/next/", async ({ page }) => {
      await page.locator('[data-key^="pieces:?"] .ok-row-main').first().click();
      const does = page.locator(".ok-panel-do");
      await does.waitFor();
      assert.deepEqual(await does.locator("a, button").evaluateAll((all) => all.filter((one) => one.getClientRects().length).map((one) => one.innerText.trim())), ["Abrir en Plane"]);
    });

    open("in the workshop, a new to-do, and the word Plane nowhere", "workshop", "/next/", async ({ page, focused }) => {
      const none = async () => assert.equal(await page.evaluate(() => /plane/i.test(document.title + document.body.innerText + [...document.querySelectorAll("a, [aria-label], [title]")].map((one) => [one.href, one.title, one.ariaLabel]).join())), false, "the word Plane");
      await none();
      await page.getByRole("button", { name: "Nuevo pendiente" }).click();
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      assert.match(await page.getByRole("alert").innerText(), /Escribe qué hay que hacer/);
      await page.getByLabel("Qué hay que hacer").fill("Barnizar la mesa");
      await page.locator(".ok-fill").getByLabel("Cliente").selectOption({ label: "Café de la Plazuela" });
      await none();
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      await page.getByText("Barnizar la mesa").first().waitFor();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      assert.match(await focused(), /^todos:/);
      await page.getByRole("link", { name: /Avisos/ }).click();
      assert.match(await page.locator(".ok-none").innerText(), /No ha llegado nada nuevo/);
      await none();
    });
  });
}
