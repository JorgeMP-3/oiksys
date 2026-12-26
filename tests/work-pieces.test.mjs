// Piezas as a person uses it in the example agency: in Chromium and in WebKit (the engine of Safari), on a computer and on
// a phone. What it remembers and what it sends is tried without a browser in pieces-state.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/herramientas.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

const PAGE = "/next/estudio/", row = (page, name) => page.locator(".ok-row", { hasText: name }), figures = (page) => page.locator(".pz-path b").allInnerTexts().then((all) => all.join());
const steps = (page, value) => page.waitForFunction((want) => [...document.querySelectorAll(".pz-path b")].map((one) => one.textContent).join() === want, value);

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-row, .pz-person, .pz-card, .ok-none" }, async (tools) => {
      assert.equal((await tools.api("/demo/restart", "POST", {})).status, 200);
      await tools.page.reload();
      await tools.page.waitForSelector(".ok-row, .pz-person, .pz-card");
      await use(tools);
    }));

    open("a piece is approved seeing its version and what nobody has answered, the next one opens, and it can be taken back", PAGE, async ({ page, writes }) => {
      assert.equal(await figures(page), "4,5,6,3");
      await row(page, "Vídeo de Elena en la óptica").locator("a").first().click();
      const panel = page.locator(".ok-panel");
      assert.match(await panel.innerText(), /versión 1[\s\S]*Sin contestar[\s\S]*música del cierre/);
      assert.equal(await page.evaluate(() => document.activeElement.id), "ok-panel-title");
      await panel.getByRole("button", { name: "Aprobar" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar la versión 1" }).click();
      // The list goes by days and then by name: which of the two is next depends on the hour at which the example was started.
      await page.locator("#ok-panel-title", { hasText: /^\s*Carrusel (Escapada Salina|Dunas con desayuno)/ }).waitFor();
      assert.deepEqual(writes.filter((path) => path.includes("approvals")), ["/api/sections/studio/format-approvals"]);
      await steps(page, "4,5,5,4");
      await page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await steps(page, "4,5,6,3");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    open("several are approved seeing each one, and what has something new is not marked with the rest", PAGE, async ({ page, writes }) => {
      await page.getByRole("button", { name: "Aprobar varias" }).click();
      await page.getByRole("button", { name: "Marcar las que siguen igual" }).click();
      assert.equal(await page.locator(".pz-card[data-on]").count(), 2);
      assert.equal(await page.locator(".pz-card[data-on] .pz-news").count(), 0);
      await page.getByRole("button", { name: "Aprobar 2 piezas" }).click();
      await steps(page, "4,5,4,5");
      assert.equal(writes.filter((path) => path.includes("approvals")).length, 1);
      assert.doesNotMatch(page.url(), /aprobar/);
    });

    open("changes are asked for saying what fails, and what is written survives a refresh", PAGE, async ({ page }) => {
      await row(page, "Vídeo de gafas de sol Cendal").locator("a").first().click();
      await page.locator(".ok-panel").getByRole("button", { name: "Pedir cambios" }).click();
      await page.keyboard.type("La fecha no se lee");
      await page.reload();
      await page.locator(".ok-panel textarea").waitFor();
      assert.equal(await page.locator(".ok-panel textarea").inputValue(), "La fecha no se lee");
      await page.locator(".ok-fill").getByRole("button", { name: "Pedir cambios" }).click();
      await row(page, "Vídeo de gafas de sol Cendal").filter({ hasText: "Cambios pedidos" }).waitFor();
      await row(page, "Vídeo de gafas de sol Cendal").locator("a").first().click();
      assert.match(await page.locator(".ok-said-text").innerText(), /La fecha no se lee/);
      if (wide) await page.keyboard.press("Escape"); else await page.locator("[data-ok-back]").click();
      await page.waitForSelector(".ok-panel", { state: "detached" });
    });

    open("the filters share one button on a phone and stay in the address", PAGE, async ({ page }) => {
      const filters = page.getByRole("button", { name: /^Filtrar/ });
      assert.equal(await filters.isVisible(), !wide);
      assert.equal(await page.locator(".pz-path").isVisible(), wide);
      if (!wide) {
        assert.ok((await page.locator(".ok-row").first().boundingBox()).y < 260);
        await filters.click();
        await page.getByRole("dialog").getByLabel("Paso", { exact: true }).selectOption("review");
        await page.getByRole("button", { name: "Ver las piezas" }).click();
        await page.getByRole("button", { name: "Filtrar · 1" }).click();
        await page.getByRole("button", { name: "Quitar filtros" }).click();
      }
      if (wide) await page.getByRole("button", { name: "Mías" }).click(); else await page.getByRole("dialog").getByLabel("De quién").selectOption({ label: "Las mías" });
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length === 1);
      assert.match(page.url(), /mias=1/);
      if (!wide) await page.getByRole("button", { name: "Ver las piezas" }).click();
      await page.goBack();
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length > 5);
      if (!wide) await filters.click();
      const choices = page.locator(wide ? ".pz-choose select" : "dialog .pz-filters select");
      await choices.first().selectOption({ label: "Luis Pardo" });
      await page.waitForFunction(() => [...document.querySelectorAll(".ok-row-context")].every((one) => one.textContent.includes("Luis Pardo")));
      await choices.nth(1).selectOption({ label: "Óptica Nortelia" });
      await page.waitForFunction(() => [...document.querySelectorAll(".ok-row-context")].every((one) => /Norte.*Luis/s.test(one.textContent)));
      const names = await page.locator(".ok-row b").allInnerTexts();
      await page.goto(page.url());
      await page.waitForSelector(".ok-row");
      assert.deepEqual(await page.locator(".ok-row b").allInnerTexts(), names, "a copied link opens the same");
    });

    open("without Plane every view says so, and none stays loading", PAGE, async ({ page }) => {
      for (const view of ["", "?vista=equipo", "?vista=rendimiento"]) {
        await page.goto(demo.address + PAGE + (view ? view + "&" : "?") + "vinculo=falta");
        await page.getByText("Tu cuenta no está conectada con Plane").first().waitFor();
        await page.waitForFunction(() => document.querySelector(".ok-list-area").getAttribute("aria-busy") !== "true");
      }
      await page.goto(demo.address + PAGE + "?vinculo=ok");
      await page.waitForSelector(".ok-row");
    });

    open("when the session has ended, nothing that was read stays and nothing else is sent", PAGE, async ({ page, writes }) => {
      await page.getByRole("button", { name: "Aprobar varias" }).click();
      await page.getByRole("button", { name: "Marcar las que siguen igual" }).click();
      // The example signs in by itself: here the server says that nobody is signed in any more.
      await page.route(/\/auth\/session$|\/format-approvals$/, (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      await page.route(/\/next\/estudio\//, (route) => route.fulfill({ contentType: "text/html", body: "<h1>Entrar</h1>" }));
      await page.getByRole("button", { name: "Aprobar 2 piezas" }).click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.doesNotMatch(await page.content(), /Salina|Marta Gil|ok-data/);
      assert.ok(writes.filter((path) => path.includes("approvals")).length <= 1);
    });

    open("the team says what each person has open, and leads to their pieces", PAGE + "?vista=equipo", async ({ page }) => {
      await page.locator(".pz-person", { hasText: "Marta Gil" }).getByRole("link").click();
      await page.waitForURL(/persona=/);
      await page.waitForFunction(() => document.querySelector(".ok-row") && [...document.querySelectorAll(".ok-row-context")].every((one) => one.textContent.includes("Marta Gil")));
    });
  });
}

test("who only prepares the adverts sees what is ready to publish, and nothing else", { skip: browsers()[0].launch ? false : "the engine is not installed" }, async (t) => {
  const browser = await browsers()[0].launch();
  t.after(() => browser.close());
  const context = await browser.newContext(), page = await context.newPage(), said = [];
  page.on("pageerror", (error) => said.push(error.message));
  await page.goto(demo.address + "/next/todo/?rol=admin");
  assert.equal(await page.evaluate(async () => { const { csrf_token: token } = await (await fetch("/auth/session")).json(), { version } = await (await fetch("/api/admin/access")).json(); return (await fetch("/api/admin/access", { method: "PUT", headers: { "content-type": "application/json", "x-csrf-token": token }, body: JSON.stringify({ version, changes: [{ role: "paid", section: "studio", level: "none" }] }) })).status; }), 200);
  await page.goto(demo.address + PAGE + "?rol=paid");
  await page.waitForSelector(".ok-row");
  assert.deepEqual([await page.locator(".ok-group").count(), await page.locator(".ok-row").count(), await page.locator(".pz-path").count(), await page.locator(".ok-views").count()], [1, 2, 0, 0], "two of the three: the other one is of a client that this role does not see");
  assert.deepEqual(said, []);
});
