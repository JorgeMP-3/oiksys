// The first client of a company that has just been installed, with the installer's own roles: whoever registers it does not
// see it until somebody gives their role that permission. The pages say so, and say where it is given.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { firstClient } from "../test-support/first-client.mjs";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await justInstalled({ after });

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser, company;
    before(async () => { [browser, company] = [await launch(), await start()]; });
    after(async () => { await browser?.close(); await company?.close(); });

    test("whoever adds the first client reads why they do not see it, gives the permission and sees it", { timeout: 120_000 }, async (t) => {
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "#ok-g-start" }, ({ page }) => firstClient(page, { origin: company.address, name: "Panadería Trigal" }));
    });

    test("whoever may not add clients is told whom to ask, and not that there is something to do", async (t) => {
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: ".ok-none" }, async ({ page }) => {
        await page.waitForLoadState("networkidle");
        assert.equal(await page.locator("#ok-g-start").count(), 0);
        await page.goto(company.address + "/next/clientes/");
        assert.match((await page.locator(".ok-none").innerText()).replace(/\s+/g, " "), /^Todavía no ves ningún cliente/);
      });
    });
  });
}
