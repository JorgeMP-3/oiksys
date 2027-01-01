import { test, after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });
for (const { name, launch, context } of browsers()) test(name + " · an unfinished application stays in its own tab and keeps the version that was edited",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start(), path = "/equipo/?ver=aplicaciones";
    t.after(company.close);
    await firstWeek(company);
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: company.address, path, ready: ".adm-kind" }, async ({ page }) => {
      const other = await page.context().newPage();
      const field = (page, name) => page.locator(`.adm-program input[name=${name}]`);
      const startLink = async (page, name) => {
        await page.locator(".adm-add input").fill("https://calendar.example.test/");
        await page.locator(".adm-add button").click();
        await field(page, "name").fill(name);
      };
      await startLink(page, "Agenda");
      await page.locator(".adm-program button").filter({ hasText: "Luis" }).click();
      await other.goto(company.address + path);
      await startLink(other, "Equipo");
      await page.goto(company.address + "/next/");
      await page.goBack();
      assert.equal(await field(page, "name").inputValue(), "Agenda");
      assert.equal(await field(page, "url").inputValue(), "https://calendar.example.test/");
      assert.equal(await field(page, "responsible").inputValue(), "Luis Pardo");
      assert.equal(await field(other, "name").inputValue(), "Equipo");
      await field(page, "manage").fill("https://calendar.example.test/manage");
      await page.getByRole("button", { name: "Guardar", exact: true }).dblclick();
      await page.locator(".adm-app").filter({ hasText: "Agenda" }).waitFor();
      await page.reload();
      await page.locator(".adm-kind").first().waitFor();
      assert.equal(await page.locator(".adm-program").count(), 0);
      assert.equal(await page.locator(".adm-add input").inputValue(), "");
      await other.reload();
      await other.getByText(/Ha cambiado la lista/).waitFor();
      assert.equal(await field(other, "name").inputValue(), "Equipo");
      assert.ok(await other.getByRole("button", { name: "Guardar", exact: true }).isDisabled());
      await other.getByRole("button", { name: "Cancelar", exact: true }).click();
      await other.reload();
      await other.locator(".adm-kind").first().waitFor();
      assert.equal(await other.locator(".adm-program").count(), 0);
      await other.close();
    });
  });

for (const { name, launch, context } of browsers()) test(name + " · a program gets a responsible person and only the agents lose access",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const wire = connector(), company = await start({ wire });
    t.after(company.close);
    await firstWeek(company);
    const { ANA } = await import("../test-support/tools.mjs");
    const connection = await wire.connect(company.db, ANA);
    for (const n of [4, 3, 2, 1]) await wire.connect(company.db, ANA, { program: "Earlier " + n, ended_at: 1_800_000_100 + n, ended_by: "person" });
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: company.address, path: "/equipo/?ver=aplicaciones", ready: ".adm-kind" }, async ({ page }) => {
      const row = page.locator('[data-program="plane"]');
      assert.equal(await row.locator(".adm-responsible .ok-face").count(), 0, "a name is not an identity");
      await row.getByRole("button", { name: "Cambiar" }).click();
      await row.locator(".adm-choice button").filter({ hasText: "Bea" }).click();
      await row.getByText(/Responde Bea/).waitFor();
      await page.reload();
      await row.locator(".adm-responsible .ok-face").waitFor();
      await page.locator('[data-ok-view="agents"]').click();
      await page.locator(`[href*="${connection.id}"]`).waitFor();
      const plane = page.locator('[data-switch="plane-tasks"]');
      const past = page.locator('.adm-who[data-ended="true"]:visible');
      assert.equal(await past.count(), 3);
      assert.match(await past.first().innerText(), /Earlier 4/);
      await page.getByText("Ver los 4", { exact: true }).click();
      assert.equal(await past.count(), 4);
      await plane.getByRole("heading", { name: "Tareas" }).waitFor();
      await plane.getByText("Ven las tareas de su persona y preparan cambios").waitFor();
      await page.getByText("Las personas lo siguen usando").waitFor();
      await page.getByText("Lo que ya habían propuesto espera").waitFor();
      assert.equal(await page.locator(".adm-effects").count(), 1);
      await page.getByRole("link", { name: "Qué pueden hacer y cómo se desconectan" }).waitFor();
      await plane.getByRole("button", { name: /^Parar Tareas/ }).click();
      await plane.getByText(/Lo paraste/).waitFor();
      await page.reload();
      await plane.getByRole("button", { name: /^Volver a dejarles Tareas/ }).click();
      await plane.getByRole("button", { name: /^Parar/ }).waitFor();
    });
  });

for (const { name, launch, context } of browsers()) test(name + " · a role changes in place, waits for the server and keeps personal exceptions",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: company.address, path: "/equipo/?ver=puestos&abre=member", ready: ".adm-grants" }, async ({ page, api }) => {
      const current = async () => (await api("/api/admin/permisos")).body, before = await current();
      const row = page.locator('[data-grant="campaigns"]'), first = row.getByRole("switch").first();
      await row.getByRole("button", { name: "Cambiar Campañas" }).click();
      await row.getByText(/Si quitas.*se quitan también las demás/).waitFor();
      let release, arrived;
      const held = new Promise(resolve => { release = resolve; }), sent = new Promise(resolve => { arrived = resolve; }), writes = [];
      await page.route("**/api/admin/permisos", async route => {
        if (route.request().method() !== "PUT") return route.fallback();
        writes.push(route.request().postDataJSON());
        arrived();
        await held;
        await route.continue();
      });
      await first.dblclick();
      await sent;
      assert.equal(await first.getAttribute("aria-checked"), "true");
      assert.equal(await page.locator(".ok-done").count(), 0);
      release();
      await row.getByText("No la abren").waitFor();
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0].changes, ["leer", "editar"].map(action => ({ kind: "rol", role: "member", app: "campaigns", action, clients: null })));
      const after = await current();
      assert.deepEqual(after.exceptions, before.exceptions);
      assert.deepEqual(after.templates.admin, before.templates.admin);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await row.locator('[role="switch"][aria-checked=true]').nth(1).waitFor();
      assert.deepEqual((await current()).templates.member, before.templates.member);
      await row.getByRole("button", { name: "De algunos" }).click();
      await page.locator("dialog[open]").getByRole("checkbox").first().waitFor();
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
      // This member also has an exception for just some clients. The personal page compares it with the role above.
      const person = (await api("/api/admin/roles")).body.users.find(one => one.display_name === "Bea Soto");
      await page.goto(company.address + "/equipo/?abre=" + person.id);
      const application = page.locator('.adp-opens > li[data-key="campaigns"]');
      await application.getByRole("button", { name: /^Cambiar/ }).click();
      await application.locator('[role="switch"][aria-checked=true]').nth(1).waitFor();
      assert.equal(writes.length, 2);
    });
  });
