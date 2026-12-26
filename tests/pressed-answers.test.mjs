// Whoever presses something is told what happened, also when it did not arrive and when nothing has changed.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));

  open("what does not arrive when sharing a problem, or taking somebody away, is said in its row", "/next/guias/?rol=admin&ver=problemas&tipo=incidencias", ".ok-row", async ({ page }) => {
    await page.route(/\/admin\/(grant|pending)$/, (route) => route.abort());
    for (const what of ["Compartir", "Quitar"]) {
      const row = page.locator(".ok-row", { has: page.getByRole("button", { name: what, exact: true }) }).first();
      await row.getByRole("button", { name: what, exact: true }).click();
      await row.locator(".ok-problem").waitFor();
      assert.equal(await page.locator(".ok-problem").count(), 1, "only there");
    }
  });

  open("reading the plan again says when it was read", "/next/planificador/?rol=admin", ".ok-list-foot", async ({ page }) => {
    const read = page.locator(".ok-list-foot [role=status]"), before = await read.innerText();
    assert.match(before, /^Leído de Plane a las \d{1,2}:\d{2}\.$/);
    await page.getByRole("button", { name: "Actualizar", exact: true }).click();
    // In the same minute too: it is said with another word, and not only with another time.
    await page.locator(".ok-list-foot [role=status]", { hasText: /^Actualizado a las \d{1,2}:\d{2}\.$/ }).waitFor();
  });
});
