// Inicio as a person uses it, in Chromium and in WebKit (the engine of Safari), on a computer and on a phone: the checks
// of docs/interface-plan.md. Each test has a server of its own (test-support/work-server.mjs) with the invented rows.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { chromium, webkit } from "playwright-core";
import { buildInterface } from "../src/build-interface.mjs";
import { workServer } from "../test-support/work-server.mjs";

const SIZES = { computer: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };
const PIECE = "pieces:00000000-0000-4000-8000-000000000001", row = (key) => `[data-key="${key}"]`;
before(() => buildInterface());

for (const engine of [chromium, webkit]) for (const [size, options] of Object.entries(SIZES)) {
  describe(`${engine.name()}, ${size}`, { skip: !existsSync(engine.executablePath()) && `${engine.name()} is not installed`, concurrency: 4 }, () => {
    let browser;
    before(async () => { browser = await engine.launch(); });
    after(() => browser?.close());
    /** Opens a page of a company, and fails if the page says any error by itself. */
    const open = (name, company, path, use) => test(name, async (t) => {
      const server = await workServer(company), said = [], writes = [];
      await new Promise((done) => server.listen(0, "127.0.0.1", done));
      const context = await browser.newContext({ ...options, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" }), page = await context.newPage(), origin = `http://127.0.0.1:${server.address().port}`;
      t.after(async () => { await context.close(); server.closeAllConnections(); server.close(); });
      page.setDefaultTimeout(6000);
      page.on("pageerror", (error) => said.push(error.message));
      page.on("request", (request) => request.method() === "POST" && writes.push(new URL(request.url()).pathname));
      await page.goto(origin + path);
      await page.waitForSelector(".ok-row, .ok-none, .ok-panel", { state: "attached" });
      await use({ page, writes, origin, focused: () => page.evaluate(() => document.activeElement?.closest("[data-key]")?.dataset.key ?? document.activeElement?.className ?? "") });
      assert.deepEqual(said, [], "the page has no errors");
    });
    const wide = size === "computer";

    open("the first row and its button are seen without moving the page, and nothing overflows", "agency", "/next/", async ({ page }) => {
      const box = await page.locator(".ok-row-do button").first().boundingBox();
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
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Brisa Line 239 €");
      await page.reload();
      assert.equal(await page.locator("#ok-panel-title").textContent(), "Carrusel Brisa Line 239 €");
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

    open("«Hecho» waits for the server, moves the focus to the next row and can be undone", "agency", "/next/", async ({ page, focused }) => {
      let answer; const held = new Promise((done) => { answer = done; });
      await page.route("**/tasks/t1/done", async (route) => { await held; await route.continue(); }, { times: 1 });
      await page.locator(row("tasks:t1")).getByRole("button", { name: "Hecho" }).click();
      await page.waitForSelector(`${row("tasks:t1")}[data-busy]`);
      answer();
      await page.waitForSelector(row("tasks:t1"), { state: "detached" });
      assert.equal(await focused(), "tasks:t2");
      assert.match(await page.locator(".ok-done").innerText(), /Necesita que OikSys pueda escribir en Plane/);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await page.waitForSelector(row("tasks:t1"));
      assert.equal(await focused(), "tasks:t1");
      await page.reload();
      await page.waitForSelector(row("tasks:t1"));
    });

    open("«Más tarde» opens with the keyboard, takes the row away and it can be brought back", "agency", "/next/?abre=tasks:t1", async ({ page, focused }) => {
      const button = page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" });
      await button.focus();
      await page.keyboard.press("Enter");
      const choice = page.getByRole(wide ? "menuitem" : "button", { name: /En una semana/ });
      await choice.waitFor();
      const box = await choice.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= options.viewport.width && box.y + box.height <= options.viewport.height, "the list fits in the screen");
      await page.keyboard.press("Escape");
      await choice.waitFor({ state: "detached" });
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
        if (way === "Reintentar") await own.waitFor({ state: "detached" });
        else { await own.getByRole("alert").waitFor({ state: "detached" }); assert.equal(writes.length, 1, "checking does not send it again"); }
      });
    }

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
      await page.evaluate((url) => fetch(url), `${origin}/next/?guardar=ok`);
      await page.locator(".ok-fill").getByRole("button", { name: "Pedir cambios" }).click();
      await page.waitForSelector(row(PIECE), { state: "detached" });
    });

    open("a conversation is given to a client", "agency", "/next/", async ({ page }) => {
      await page.locator(row("reception:rcp_1")).getByRole("button", { name: "Clasificar" }).click();
      await page.getByLabel("Motor Ejemplo").check();
      await page.locator(".ok-fill").getByRole("button", { name: "Clasificar" }).click();
      await page.waitForSelector(row("reception:rcp_1"), { state: "detached" });
    });

    open("what has arrived is seen, and stays in «Vistos»", "agency", "/next/?ver=llegado", async ({ page }) => {
      await page.locator(row("notifications:n1")).getByRole("button", { name: "Visto" }).click();
      await page.waitForSelector(row("notifications:n1"), { state: "detached" });
      await page.getByRole("button", { name: /^Vistos/ }).click();
      await page.waitForSelector(row("notifications:n1"));
      await page.waitForSelector(row("notifications:n3"));
    });

    open("in the workshop, a new to-do, and the word Plane nowhere", "workshop", "/next/", async ({ page, focused }) => {
      const none = async () => assert.equal(await page.evaluate(() => /plane/i.test(document.title + document.body.innerText + [...document.querySelectorAll("a, [aria-label], [title]")].map((one) => [one.href, one.title, one.ariaLabel]).join())), false, "the word Plane");
      await none();
      await page.getByRole("button", { name: "Nuevo pendiente" }).click();
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      assert.match(await page.getByRole("alert").innerText(), /Escribe qué hay que hacer/);
      await page.getByLabel("Qué hay que hacer").fill("Barnizar la mesa");
      await page.getByLabel("Cliente").selectOption({ label: "Café de la Plazuela" });
      await none();
      await page.getByRole("button", { name: "Guardar pendiente" }).click();
      await page.getByText("Barnizar la mesa").first().waitFor();
      await page.waitForSelector(".ok-panel", { state: "detached" });
      assert.match(await focused(), /^todos:/);
      await page.getByRole("link", { name: /Ha llegado/ }).click();
      assert.match(await page.locator(".ok-none").innerText(), /No ha llegado nada nuevo/);
      await none();
    });
  });
}
