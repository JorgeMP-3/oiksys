// A permission that cannot be read, as a bad migration would leave it: its person goes on with the rest of what they have, and whoever
// administers reads which one it is, of a person or of a role, and takes it away. OIKSYS_SHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), shots = process.env.OIKSYS_SHOTS, SAID = "No se entiende lo que hay guardado, y mientras tanto no da nada. Cámbialo o quítalo.";

for (const { name, context, launch } of browsers()) test(`${name}: with one permission that cannot be read the rest opens, and Administración says which one it is`, { timeout: 120_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const browser = await launch(), company = await start();
  t.after(() => browser.close()); t.after(company.close);
  const { ANA } = await import("../test-support/tools.mjs"), { db } = company, shot = async (page, what) => shots && page.screenshot({ path: `${shots}/unreadable-${what}-${name.replace(/\W+/g, "-")}.png`, fullPage: true });
  await firstWeek(company);
  for (const [table, column, who, app] of [["permisos_persona", "user_id", ANA, "campaigns"], ["permisos_rol", "role", "member", "appointments"]])
    await db.run(`INSERT INTO ${table} VALUES ($1,$2,'leer','["bad id!"]','test',0) ON CONFLICT (${column},app,action) DO UPDATE SET clients=excluded.clients`, [who, app]);
  await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home] > *" }, async ({ page, origin }) => {
    await page.goto(origin + "/next/clientes/");
    await page.locator(".ok-client[data-key], [data-ok-clients] [data-key]").first().waitFor();
    // The panel of adverts asks for the names of the clients before it draws anything.
    await page.goto(origin + "/panel-de-anuncios/");
    await page.locator("[data-ok-frame]").getByText("Autoescuela Timón").first().waitFor({ state: "attached" });
    await shot(page, "adverts");
  });
  await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home] > *" }, async ({ page, origin }) => {
    const left = async () => (await db.query("SELECT app FROM permisos_persona WHERE clients LIKE '%bad id!%' UNION SELECT app FROM permisos_rol WHERE clients LIKE '%bad id!%' ORDER BY app")).map(({ app }) => app);
    for (const [what, list, key, label, rest] of [["person", "/equipo/", ANA, "Campañas", ["appointments"]], ["role", "/equipo/?ver=puestos", "member", "Citas", []]]) {
      await page.goto(origin + list);
      const row = page.locator(`.adm-row[data-key="${key}"]`), line = page.locator(".ok-panel li, .adp-side li").filter({ hasText: SAID });
      await row.getByText("Tiene un permiso que no se entiende").waitFor();
      await shot(page, what + "-list");
      await row.locator(".ok-row-main").click();
      await line.waitFor();
      assert.deepEqual([await line.count(), await line.locator("b").first().innerText()], [1, label]);
      await shot(page, what);
      await line.getByRole("button", { name: /^Quitar/ }).click();
      await page.locator(".ok-ask").getByRole("button", { name: "Quitar", exact: true }).click();
      await line.waitFor({ state: "detached" });
      assert.deepEqual(await left(), rest);
      await page.goto(origin + list);
      await row.waitFor();
      assert.equal(await row.getByText("Tiene un permiso que no se entiende").count(), 0);
    }
  });
});
