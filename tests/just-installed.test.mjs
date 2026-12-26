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
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, who, use) => test(title, { timeout: 120_000 }, async (t) => {
      const company = await start();
      t.after(company.close);
      await openOn(t, { browser, context, origin: company.address, path: `/__entrar?quien=${who}`, ready: ".ok-none" }, use);
    });

    open("whoever adds the first client reads why they do not see it, gives the permission and sees it", "dueno", ({ page, origin }) => firstClient(page, { origin, name: "Panadería Trigal" }));

    open("a client that was added and a list that could not be read after it are both said, and only the list is read again", "dueno", async ({ page, origin, writes }) => {
      const none = page.locator(".ok-none"), added = page.locator(".ok-done", { hasText: "Panadería Trigal" });
      await page.goto(origin + "/next/clientes/");
      await none.getByText("Todavía no hay clientes").waitFor();
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await page.getByLabel("Nombre del cliente").fill("Panadería Trigal");
      let down = false;
      await page.route("**/api/admin/client-registry", async (route) => {
        if (route.request().method() === "POST") { await route.continue(); down = true; } else await (down ? route.fulfill({ status: 503, json: {} }) : route.continue());
      });
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await none.getByText("No se han podido cargar los clientes").waitFor();
      await added.getByText("Cliente creado").waitFor();
      assert.equal(await page.getByText(/Todavía no hay clientes|no tiene permiso/).count(), 0);
      assert.equal(await page.locator("[data-ok-count]").textContent(), "");
      down = false;
      await page.unroute("**/api/admin/client-registry");
      await none.getByRole("button", { name: "Reintentar" }).click();
      await none.getByText("Hay un cliente y no lo ves").waitFor();
      await added.getByText(/tu puesto no tiene permiso para verlo/).waitFor();
      assert.deepEqual(writes, ["/api/admin/client-registry"], "it is registered once");
    });

    open("Inicio does not go on asking for the first client when it cannot read again whether there is one", "dueno", async ({ page, api }) => {
      const first = page.getByText("Añade tu primer cliente"), problem = page.getByText("No se han podido leer tus clientes."), back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await first.waitFor();
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" })).status, 201);
      await page.route("**/api/admin/client-registry", (route) => route.fulfill({ status: 503, json: {} }));
      await back();
      await problem.waitFor();
      assert.equal(await first.count(), 0);
      await page.unroute("**/api/admin/client-registry");
      await page.getByRole("button", { name: "Reintentar" }).click();
      await page.getByText("Hay un cliente y no lo ves").waitFor();
    });

    open("whoever may not add clients is told whom to ask, and not that there is something to do", "empleado", async ({ page, origin }) => {
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator("#ok-g-start").count(), 0);
      await page.goto(origin + "/next/clientes/");
      assert.match((await page.locator(".ok-none").innerText()).replace(/\s+/g, " "), /^Todavía no ves ningún cliente/);
    });
  });
}
