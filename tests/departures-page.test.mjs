import test, { after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek, hugoThere } from "../test-support/company-with-applications.mjs";
import { bookshop } from "../test-support/company-with-tasks.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });
for (const { name, launch, context } of browsers()) test(name + " · a departure and the reminders left for the next visit",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adm-row" }, async ({ page }) => {
        await page.locator(".adm-row .ok-row-main").filter({ hasText: "Hugo" }).click();
        await page.locator(".ok-panel li").filter({ hasText: "Clientes" }).first().getByRole("button").first().click();
        await page.locator('.ok-ask input[value="some"]').check();
        await page.locator(".ok-ask label").filter({ hasText: "Librería Papel de Río" }).locator("input").uncheck();
        const preview = page.locator(".adm-preview").getByText(/Sigue en el proyecto de Librería/);
        await preview.waitFor();
        assert.ok(await preview.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
        const href = await preview.locator("a").getAttribute("href");
        await page.locator(".ok-ask button[type=submit]").click();
        const project = page.locator(".adm-exit");
        await project.getByText(/Ya no lo ve en OikSys/).waitFor();
        assert.equal(await project.locator("a").getAttribute("href"), href);
        company.plane.projects[bookshop].left = [hugoThere];
        await project.getByText("Comprobar").click();
        await project.waitFor({ state: "detached" });
        await page.locator(".ok-panel-do").getByRole("button", { name: "Más" }).click();
        await page.getByText("Quitar el acceso", { exact: true }).last().click();
        await page.locator(".ok-ask button[type=submit]").click();
        const panel = page.locator(".adm-exit");
        await panel.getByText(/Sigue en Plane/).waitFor();
        assert.match(await panel.innerText(), /Citas, Campañas y Panel de anuncios/);
        assert.equal(await panel.locator("a").first().getAttribute("href"), "https://plane.example.test/demo/settings/members");
        await panel.getByText("Marcar hecho").first().click();
        await panel.getByText("Accesos cerrados").click();
        await panel.getByText(/Hecho por Marta/).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        company.plane.people.find(person => person.id === hugoThere).active = false;
        await page.goto(company.address + "/equipo/");
        const queue = page.locator(".adm-exits .ok-todos.is-own");
        await queue.getByText("Contraseñas", { exact: true }).waitFor();
        await queue.getByText("Hugo Olmo").click();
        await panel.getByText("Marcar hecho").click();
        await panel.getByText("Todos los accesos revisados").waitFor();
        await page.goto(company.address + "/equipo/");
        await page.locator(".adm-exits summary").first().click();
        assert.equal(await queue.count(), 0);
        await page.getByText("Añadir programa").click();
        const form = page.locator(".adm-program");
        for (const [field, value] of Object.entries({ name: "Library", url: "https://library.example.test/",
          manage: "https://library.example.test/people", responsible: "Marta" })) await form.locator("input[name=" + field + "]").fill(value);
        await form.getByText("Guardar").click();
        await page.locator(".adm-exits").getByText(/Library/).first().waitFor();
      });
    } finally { await browser.close(); }
  });
