import test, { after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek, hugoThere } from "../test-support/company-with-applications.mjs";
import { bookshop } from "../test-support/company-with-tasks.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
// Who answers for «Contraseñas» has the name that the day of the invented agency gives them (firstWeek).
import sample from "../test-support/agency/day.json" with { type: "json" };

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
        await project.getByText("Confirmar a mano").click();
        await project.getByText("Ya no tiene acceso").click();
        await project.getByText("Proyectos revisados a mano").waitFor();
        await page.locator(".ok-panel-do").getByRole("button", { name: "Más" }).click();
        await page.getByText("Quitar el acceso", { exact: true }).last().click();
        await page.locator(".ok-ask button[type=submit]").click();
        const panel = page.locator(".adm-exit");
        await panel.getByText(/Sigue en Plane/).waitFor();
        assert.equal(await panel.getByText("Lo quita Marta Roble", { exact: true }).count(), 2);
        await panel.getByText("Lo quita " + sample.people.luis).waitFor();
        assert.match(await panel.innerText(), /Citas, Campañas y Panel de anuncios/);
        assert.equal(await panel.locator("a").first().getAttribute("href"), "https://plane.example.test/demo/settings/members");
        await panel.getByText("Marcar hecho").first().click();
        await panel.getByText("Accesos cerrados").click();
        await panel.getByText(/Hecho por Marta/).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        company.plane.people.find(person => person.id === hugoThere).active = false;
        await page.goto(company.address + "/equipo/");
        const queue = page.locator(".adm-exits .ok-todos.is-own");
        await queue.getByText(/Plane y Contraseñas/).waitFor();
        const titleStart = selector => page.locator(selector).first().evaluate(node =>
          node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft));
        assert.equal(await titleStart(".adm-exits > .ok-group"), await titleStart(".ok-list-area > .ok-group"));
        await queue.getByText("Hugo Olmo").click();
        await panel.getByText("Marcar hecho").click();
        await panel.getByText("Confirmar a mano").click();
        await panel.getByText("Ya no tiene acceso").click();
        await panel.getByText("Todos los accesos revisados").waitFor();
        await page.goto(company.address + "/equipo/");
        await page.locator(".adm-exits summary").first().click();
        assert.equal(await queue.count(), 0);
        const catalogue = page.locator(".adm-exits");
        for (const [label, kind] of [["Citas", "Integrada"], ["Campañas", "Integrada"], ["Panel de anuncios", "Integrada"],
          ["Tareas", "Conectada"], ["Slack", "Enlace"], ["Contraseñas", "Enlace"]]) {
          assert.match(await catalogue.locator("li").filter({ hasText: label }).innerText(), new RegExp(kind));
        }
        await page.getByText("Añadir programa").click();
        const form = page.locator(".adm-program");
        for (const [field, value] of Object.entries({ name: "OneDrive", url: "https://files.example.test/",
          manage: "https://files.example.test/people", responsible: "Supervisor" })) await form.locator("input[name=" + field + "]").fill(value);
        await form.getByText("Guardar").click();
        await catalogue.getByText(/OneDrive/).first().waitFor();
        await page.goto(company.address + "/__entrar?quien=empleado");
        await page.goto(company.address + "/next/todo/");
        const apps = page.locator("#ok-all-applications + ul");
        for (const [label, kind] of [["Citas", "Integrada"], ["Tareas", "Conectada"], ["Slack", "Enlace"], ["OneDrive", "Enlace"]]) {
          const badge = apps.locator("a").filter({ hasText: label }).locator(".ok-app-kind");
          assert.ok(await badge.isVisible());
          assert.equal(await badge.innerText(), kind);
        }
        const link = apps.locator("a").filter({ hasText: "OneDrive" });
        assert.equal(await link.getAttribute("href"), "https://files.example.test/");
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.doesNotMatch(await page.content(), /files\.example\.test\/people|Supervisor|Hugo Olmo/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      });
    } finally { await browser.close(); }
  });

for (const { name, launch, context } of browsers()) test(name + " · an unverified Plane account needs a human confirmation",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const hugo = company.plane.people.find(person => person.id === hugoThere);
    hugo.email = "hugo.olmo@example.test";
    const previous = "00000002-0000-4000-8000-000000000044";
    company.plane.people.push({ id: previous, name: "Hugo", email: "hugo@example.test", active: false });
    company.plane.projects[bookshop].members[previous] = 15;
    company.plane.projects[bookshop].left = [previous];
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adm-row" }, async ({ page }) => {
        await page.locator(".adm-row .ok-row-main").filter({ hasText: "Hugo" }).click();
        await page.locator(".ok-panel li").filter({ hasText: "Clientes" }).first().getByRole("button").first().click();
        await page.locator('.ok-ask input[value="some"]').check();
        await page.locator(".ok-ask label").filter({ hasText: "Librería Papel de Río" }).locator("input").uncheck();
        await page.locator(".adm-preview").getByText(/No se ha podido comprobar/).waitFor();
        await page.locator(".ok-ask button[type=submit]").click();
        const panel = page.locator(".adm-exit");
        const confirm = async summary => {
          await panel.getByText(/No se ha podido comprobar desde/).waitFor();
          await panel.getByText("Confirmar a mano").click();
          await panel.getByText("Ya no tiene acceso").click();
          await panel.getByText(summary).click();
          await panel.getByText(/Hecho por Marta/).waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        };
        company.plane.projects[bookshop].left = [previous, hugoThere];
        await confirm("Proyectos revisados a mano");
        await page.locator(".ok-panel-do").getByRole("button", { name: "Más" }).click();
        await page.getByText("Quitar el acceso", { exact: true }).last().click();
        await page.locator(".ok-ask button[type=submit]").click();
        await panel.getByText(/No se ha podido comprobar desde/).waitFor();
        hugo.active = false;
        await confirm("Accesos cerrados");
        assert.doesNotMatch(await panel.innerText(), /Lo confirmó Plane/);
      });
    } finally { await browser.close(); }
  });
