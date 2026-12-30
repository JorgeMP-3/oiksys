// The box of any page finds the work of the four applications, for whom it is and while it is theirs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

// Closed at the end of all: what is registered from the hook that starts a company would be closed when that hook ends, its Plane too.
const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const start = await companyWithApplications({ after: (close) => closers.push(close) });

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  // Of the whole group: a test that runs out of time while they start would leave them open, and the file would never end.
  let browser, company;
  before(async () => { [browser, company] = await Promise.all([launch(), start()]); await firstWeek(company); });
  after(async () => { await browser?.close(); await company?.close(); });
  test("«factura» leads to the late task of its person, and what is taken from somebody is not found", { timeout: 90_000 }, async (t) => {
    const as = (who, use) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async ({ page, api }) => {
      const input = page.locator("[data-ok-search-input]"), option = page.locator(".ok-search-option"), note = page.locator("[data-ok-search-note]");
      const find = async (text) => {
        if (await page.locator(".ok-search-panel").isVisible()) await page.locator("[data-ok-search-close]").dispatchEvent("click");
        if (wide) await page.keyboard.press("Control+k");
        else await page.locator("[data-ok-search-open]").tap();
        await input.fill(text);
        await page.waitForFunction(() => { const said = document.querySelector("[data-ok-search-note]").textContent; return said && !/^Buscando|Buscando todavía/.test(said); });
        assert.ok(await page.locator(".ok-search-panel").evaluate((node) => node.scrollWidth <= node.clientWidth), "it fits");
        return option.allInnerTexts();
      };
      await use({ page, api, find, input, option, note });
    });

    const whose = (text) => text.split(/\s*\n\s*/)[1].split(" · ")[0];
    let allowed;
    await as("dueno", async ({ page, api, find, input, option, note }) => {
      await page.goto(company.address + "/next/clientes/");
      const found = await find("FACTURA");
      assert.equal(found.length, 1, await note.textContent());
      assert.match(found[0], /^Factura de noviembre\s+Librería Papel de Río · Por hacer · .+, con retraso$/);
      assert.equal(await page.locator(".ok-search-group").innerText(), "Tareas");
      // The same poster is a piece for one client and a task for another: each says which.
      const posters = await find("cartel de reyes");
      allowed = (await api("/api/admin/client-registry")).body;
      assert.equal(posters.length, 2);
      assert.ok(posters.every((text) => allowed.clients.some(({ name }) => name === whose(text))), "each says of which client it is");
      assert.deepEqual(await page.locator(".ok-search-group").allInnerTexts(), ["Tareas", "Campañas"], "in the order of the menu");
      await find("factura");
      if (wide) await input.press("Enter");
      else await option.first().tap();
      await page.waitForURL(/\/tareas\/\?item=/);
      await page.getByRole("heading", { name: "Factura de noviembre" }).first().waitFor();
    });

    await as("empleado", async ({ page, find, note }) => {
      await page.goto(company.address + "/campanas/");
      assert.deepEqual(await find("factura"), [], "the task of another person is not found");
      assert.equal(await note.innerText(), "Sin resultados");
      const theirs = await find("presupuesto"), client = whose(theirs[0]);
      assert.equal(theirs.length, 1);
      assert.match(theirs[0], /^17:15 · Repasar el presupuesto/);
      // While the page is open, the client is taken from this person.
      const clients = allowed.clients.filter(({ name }) => name !== client).map(({ id }) => id);
      await as("dueno", async ({ api }) => {
        const { version } = (await api("/api/admin/permisos")).body;
        const changes = ["leer", "editar", "llegada"].map((action) => ({ kind: "rol", role: "member", app: "appointments", action, clients }));
        assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
      });
      assert.deepEqual(await find("presupuesto"), []);
      const panel = await page.locator(".ok-search-panel").innerHTML();
      assert.ok(![/presupuesto/i, new RegExp(client)].some((said) => said.test(panel)), "not even its title");
    });
  });
});
