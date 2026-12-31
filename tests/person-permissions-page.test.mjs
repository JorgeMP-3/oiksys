// What one person can do in one application, from their own page: each action is shown as it is saved, because none implies another
// (oiksys.permisos.v1), and taking the first away takes with it the ones they have, which is said before.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });

for (const { name, context, launch } of browsers()) test(`${name}: the switches of a person say what is saved, and each one changes only its own`, { timeout: 120_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const browser = await launch(), company = await start();
  t.after(() => browser.close()); t.after(company.close);
  const { ANA } = await import("../test-support/tools.mjs"), { db } = company;
  const saved = async () => Object.fromEntries((await db.query("SELECT action, clients FROM permisos_persona WHERE user_id=$1 AND app='campaigns' ORDER BY action", [ANA])).map(({ action, clients }) => [action, clients]));
  // To upload without seeing: strange, and the server keeps it like that.
  for (const [action, clients] of [["leer", "[]"], ["editar", '"*"']]) await db.run("INSERT INTO permisos_persona VALUES ($1,'campaigns',$2,$3,'test',0) ON CONFLICT (user_id,app,action) DO UPDATE SET clients=excluded.clients", [ANA, action, clients]);
  const before = await saved();
  assert.deepEqual(before, { editar: '"*"', leer: "[]" });
  await openOn(t, { browser, context, origin: company.address, path: `/equipo/?abre=${ANA}`, ready: ".adp-opens" }, async ({ page }) => {
    const campaigns = page.locator('.adp-opens > li[data-key="campaigns"]'), one = (label) => campaigns.getByRole("switch", { name: label }), is = (label, on) => campaigns.locator(`[role="switch"][aria-checked="${on}"]:not([aria-busy])`).filter({ hasText: label }).waitFor();
    await campaigns.getByRole("button", { name: /^Cambiar/ }).click();
    await is("Ver las piezas", false);
    await is("Subir piezas y versiones", true);
    assert.equal(await one("Subir piezas y versiones").isEnabled(), true);
    // Given back, the first one brings nothing else with it.
    await one("Ver las piezas").click();
    await is("Ver las piezas", true);
    await is("Aprobar o pedir cambios", false);
    assert.equal((await saved()).editar, before.editar);
    await campaigns.getByText("Si quitas «Ver las piezas», se quitan también las demás.").waitFor();
    await one("Ver las piezas").click();
    await is("Ver las piezas", false);
    await is("Subir piezas y versiones", false);
    // Their role gives nothing of it, so nothing apart from it is kept.
    assert.deepEqual(await saved(), {});
    assert.equal(await campaigns.getByText("Si quitas").count(), 0);
  });
});
