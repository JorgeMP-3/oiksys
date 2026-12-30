// The box of any page finds the work of the four applications, for whom it is and while it is theirs.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });

for (const { name, launch, context, wide } of browsers()) test(`${name}: «factura» leads to the late task of its person, and what is taken from somebody is not found`,
  { skip: launch ? false : "the engine is not installed", timeout: 150_000 }, async (t) => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const browser = await launch();
    t.after(() => browser.close());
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

    let kept, allowed;
    await as("dueno", async ({ page, api, find, input, option }) => {
      await page.goto(company.address + "/next/clientes/");
      const found = await find("FACTURA");
      assert.equal(found.length, 1);
      assert.match(found[0], /^Factura de noviembre\s+Librería Papel de Río · Por hacer · .+, con retraso$/);
      assert.equal(await page.locator(".ok-search-group").innerText(), "Tareas");
      // The same poster is a piece for one client and a task for another: each says which.
      const posters = await find("cartel de reyes");
      assert.deepEqual(posters.map((text) => text.split(/\s*\n\s*/)[1].split(" · ")[0]).sort(), ["Café de la Plazuela", "Cocinas Brizal"]);
      await find("factura");
      if (wide) await input.press("Enter");
      else await option.first().tap();
      await page.waitForURL(/\/tareas\/\?item=/);
      await page.getByRole("heading", { name: "Factura de noviembre" }).first().waitFor();
      allowed = (await api("/api/admin/client-registry")).body;
    });

    await as("empleado", async ({ page, find, note }) => {
      await page.goto(company.address + "/campanas/");
      assert.deepEqual(await find("factura"), [], "the task of another person is not found");
      assert.equal(await note.innerText(), "Sin resultados");
      kept = await find("presupuesto");
      assert.match(kept[0], /Repasar el presupuesto\s+Obrador Lumbre/);
      // While the page is open, the client is taken from this person.
      const clients = (allowed.clientes ?? allowed.clients).filter((client) => client.name !== "Obrador Lumbre").map((client) => client.id);
      await as("dueno", async ({ api }) => {
        const { version } = (await api("/api/admin/permisos")).body;
        const changes = ["leer", "editar", "llegada"].map((action) => ({ kind: "rol", role: "member", app: "appointments", action, clients }));
        assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
      });
      assert.deepEqual(await find("presupuesto"), []);
      assert.doesNotMatch(await page.locator(".ok-search-panel").innerHTML(), /presupuesto|Lumbre/i, "not even its title");
    });
  });
