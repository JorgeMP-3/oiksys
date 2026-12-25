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
    const open = (title, company, path, use) => test(title, async (t) => {
      const server = await workServer(company);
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
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Escapada Salina 239 €");
      await page.reload();
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Escapada Salina 239 €");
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
      await page.locator(`${row(PIECE)} .ok-row-do`).getByRole("button", { name: "Revisar" }).click();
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

    open("an approval that Plane refuses leaves the piece where it was, and it is not offered again", "agency", `/next/?abre=${PIECE}`, async ({ page }) => {
      await page.route("**" + APPROVE, (route) => route.fulfill({ json: { schema_version: "nexo-format-approvals.v1", request_id: route.request().postDataJSON().request_id, results: [{ status: "failed", error: { code: "author_cannot_approve" } }] } }));
      await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
      await page.locator(".ok-panel").getByRole("alert").waitFor();
      assert.ok(await page.locator("#ok-panel-title").isVisible());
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
      const talk = page.locator(".ok-row", { hasText: "¿Quedan plazas para la escapada Salina?" }).locator(".ok-row-do a"), task = page.locator(row("tasks:t1")).locator(".ok-row-do a");
      assert.match(await talk.getAttribute("href"), /^\/reception\/#rcp_a{26}$/);
      assert.deepEqual([await talk.getAttribute("target"), await task.getAttribute("target")], [null, "_blank"]);
      assert.equal(await page.getByRole("button", { name: /Más tarde|Hecho|Asignar|Pedir cambios|Nuevo pendiente/ }).count(), 0, "what does not exist yet is not offered");
    });

    open("a signal says whose it is and leads to that client", "agency", "/next/", async ({ page }) => {
      await page.locator(row("offers:o1")).getByRole("button", { name: "Ver" }).click();
      assert.match(await page.locator(".ok-panel-do").getByRole("link", { name: "Abrir el cliente" }).getAttribute("href"), /clientes\/\?cliente=cl_/);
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

    open("a company with nothing yet is offered its first client, and whoever may not create it is not", "workshop", "/next/", async ({ page }) => {
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: [] } }));
      await page.route((url) => url.pathname === "/next/", async (route) => {
        const answer = await route.fetch(), item = { id: "clients", label: "Clientes", href: "/next/clientes/", icon: "clients" };
        await route.fulfill({ response: answer, body: (await answer.text()).replace('"catalogue":[]', `"catalogue":[{"id":"pages","items":[${JSON.stringify(item)}]}]`) });
      });
      await page.reload();
      assert.equal(await page.locator("#ok-g-start + ul a").getAttribute("href"), "/next/clientes/");
      await page.route((url) => url.pathname === "/next/", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace('"can":["clients","tools"]', '"can":[]') }); });
      await page.reload();
      await page.waitForSelector(".ok-none");
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator("#ok-g-start").count(), 0);
    });
  });
}
