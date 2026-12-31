import { test, after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });
for (const { name, launch, context } of browsers()) test(name + " · a program gets a responsible person and only the agents lose access",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const wire = connector(), company = await start({ wire });
    t.after(company.close);
    await firstWeek(company);
    const { ANA } = await import("../test-support/tools.mjs");
    const connection = await wire.connect(company.db, ANA);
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
      await plane.getByText("Ven las tareas de su persona y preparan cambios").waitFor();
      await page.getByText("Las personas la siguen usando").waitFor();
      await page.getByText("Lo que ya habían propuesto espera").waitFor();
      assert.equal(await page.locator(".adm-effects").count(), 1);
      await page.getByRole("link", { name: "Qué pueden hacer y cómo se desconectan" }).waitFor();
      await plane.getByRole("button", { name: /^Parar/ }).click();
      await plane.getByText(/Lo paraste/).waitFor();
      await page.reload();
      await plane.getByRole("button", { name: /^Volver a dejarles/ }).click();
      await plane.getByRole("button", { name: /^Parar/ }).waitFor();
    });
  });
