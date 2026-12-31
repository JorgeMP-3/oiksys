// The search of any page finds the work of the four applications, for whom it is and while it is theirs; and the layer as a browser opens and closes it.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn, patient } from "../test-support/work-browser.mjs";

// Closed at the end of all: what is registered from the hook that starts a company would be closed when that hook ends, its Plane too.
const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const start = await companyWithApplications({ after: (close) => closers.push(close) });

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  // Of the whole group: a test that runs out of time while they start would leave them open, and the file would never end.
  let browser, company;
  before(async () => { [browser, company] = await Promise.all([launch(), start()]); await firstWeek(company); });
  after(async () => { await browser?.close(); await company?.close(); });
  test("«factura» leads to the late task of its person, and what is taken from somebody is not found", { timeout: 240_000 }, async (t) => {
    const as = (who, use) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async ({ page, api }) => {
      const input = page.locator("[data-ok-search-input]"), option = page.locator(".ok-search-option"), note = page.locator("[data-ok-search-note]");
      await patient(page);
      // How long the search waits for the ones that have not answered (`WAITS`, in search.js), once a test has said it: on a busy machine all of it can go by before one answers.
      await page.addInitScript(() => { const wait = globalThis.setTimeout; globalThis.setTimeout = (run, ms, ...more) => wait(run, ms === 600 && globalThis.moment || ms, ...more); });
      const find = async (text) => {
        if (await input.isVisible()) await page.keyboard.press("Escape");
        // At once after closing it: the field that has just closed is not where they are writing.
        if (wide) await page.keyboard.press("/");
        else await page.locator("[data-ok-search-open]").tap();
        await input.fill(text);
        await page.waitForFunction(() => { const said = document.querySelector("[data-ok-search-note]").textContent; return said && !/^Buscando|Buscando todavía/.test(said); });
        assert.ok(await page.locator(".ok-search-panel").evaluate((node) => node.scrollWidth <= node.clientWidth), "it fits");
        return option.allInnerTexts();
      };
      await use({ page, api, find, input, option, note });
    });

    let allowed;
    const whose = (text) => allowed.clients.find(({ name }) => text.split(/\s*\n\s*/).at(-1).includes(name))?.name, OFFER = /^Buscar «.+» en la ayuda/;
    await as("dueno", async ({ page, api, find, input, option, note }) => {
      await page.goto(company.address + "/next/clientes/");
      const found = await find("FACTURA");
      assert.equal(found.length, 1, await note.textContent());
      assert.match(found[0], /^Factura de noviembre\s+Tarea de Librería Papel de Río, en Plane\. Por hacer\. Venció ayer$/);
      // It is a layer over the page, with the focus in it, and the first one in hand.
      assert.deepEqual(await page.evaluate(() => [document.querySelector("[data-ok-search-layer]").matches(":modal"), document.activeElement.getAttribute("role"), document.querySelector(".ok-search-option").getAttribute("aria-selected")]), [true, "combobox", "true"]);
      // The same poster is a piece for one client and a task for another: each says which.
      const posters = await find("cartel de reyes");
      allowed = (await api("/api/admin/client-registry")).body;
      assert.equal(posters.length, 2);
      assert.ok(posters.every((text) => whose(text)), "each says of which client it is");
      await page.locator(".ok-search-piece").waitFor();
      assert.equal(await page.locator(".ok-search-piece").evaluateAll((all) => all.filter((one) => one.complete && one.naturalWidth > 0 && one.getBoundingClientRect().height <= 56).length), 1, "the piece is seen, whole and in its place");
      // Citas answers first, with one that only speaks of the poster: the poster is above it. If Campañas takes too long, what is on screen does not move.
      const visits = { schema_version: "oiksys-work.v1", found: [{ id: "z", title: "Llamar a la imprenta", state: "Por el cartel de Reyes" }] }, order = () => option.locator("b").allInnerTexts();
      await page.route("**/api/citas/v1/buscar?**", (route) => route.fulfill({ json: visits }));
      for (const late of [false, true]) {
        // The page waits for the others a moment, from when the portal has answered. Campañas comes within it, or once what there is has been seen.
        await page.evaluate((most) => { globalThis.moment = most; }, late ? null : 20_000);
        const found = Promise.withResolvers(), said = Promise.withResolvers(), seen = Promise.withResolvers();
        await page.route("**/api/campanas/v1/buscar?**", async (route) => { const response = await route.fetch(); found.resolve(); await said.promise; await (late ? seen.promise : new Promise((done) => setTimeout(done, 250))); await route.fulfill({ response }); }, { times: 1 });
        await page.route("**/api/bff/v1/buscar?**", async (route) => { const response = await route.fetch(); await found.promise; await route.fulfill({ response }); said.resolve(); }, { times: 1 });
        const whole = find("cartel reyes"), before = [];
        if (late) {
          // Until the list of the search before this one, that had the piece, has gone.
          await page.waitForFunction(() => { const all = [...document.querySelectorAll(".ok-search-option")]; return all.some((one) => one.textContent.includes("imprenta")) && !all.some((one) => one.querySelector(".ok-search-piece")); });
          before.push(...await order());
          seen.resolve();
        }
        await whole;
        // Until its picture arrives, the piece has another drawing in its place.
        await page.locator(".ok-search-piece").waitFor({ state: "attached" });
        const names = await order(), only = names.indexOf("Llamar a la imprenta"), piece = await option.evaluateAll((all) => all.findIndex((one) => one.querySelector(".ok-search-piece")));
        assert.ok(piece >= 0 && only >= 0 && piece < only === !late, names.join(" / "));
        assert.deepEqual(names.slice(0, before.length), before, "nothing moves");
      }
      await page.unroute("**/api/citas/v1/buscar?**");
      // Who to call there: the telephone is read without opening anything.
      const [client, ...people] = await find("lumbre");
      assert.match(client, /^Obrador Lumbre\s+Cliente\. /);
      assert.ok(people.some((text) => /^Inés Lumbre\s+600 000 000\. .+ de Obrador Lumbre$/.test(text)), people.join(" / "));
      // What was in the report of the morning: nobody had written an answer, and now there is one.
      for (const [word, answer] of [["invitar", "Dejar entrar a otra persona"], ["permisos", "Dejar entrar a otra persona"], ["contraseña", "Si alguien no puede entrar"]]) assert.ok((await find(word)).some((text) => text.startsWith(answer)), word);
      await find("factura");
      if (wide) await input.press("Enter");
      else await option.first().tap();
      await page.waitForURL(/\/tareas\/\?item=/);
      await page.getByRole("heading", { name: "Factura de noviembre" }).first().waitFor();
    });

    await as("empleado", async ({ page, find, note }) => {
      await page.goto(company.address + "/campanas/");
      const [offer, ...none] = await find("factura");
      assert.ok(OFFER.test(offer) && !none.length, "the task of another person is not found");
      assert.equal(await note.innerText(), "Nada con ese nombre");
      const theirs = await find("presupuesto"), client = whose(theirs[0]);
      assert.equal(theirs.length, 1);
      assert.match(theirs[0], /^Repasar el presupuesto\s+Cita de .+\. Hoy, a las 17:15$/);
      // While the page is open, the client is taken from this person.
      const clients = allowed.clients.filter(({ name }) => name !== client).map(({ id }) => id);
      await as("dueno", async ({ api }) => {
        const { version } = (await api("/api/admin/permisos")).body;
        const changes = ["leer", "editar", "llegada"].map((action) => ({ kind: "rol", role: "member", app: "appointments", action, clients }));
        assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
      });
      const after = await find("presupuesto");
      assert.ok(after.length === 1 && OFFER.test(after[0]), after.join());
      assert.ok(!(await page.locator(".ok-search-panel").innerHTML()).includes(client), "not even of whom it was");
    });
  });
});
