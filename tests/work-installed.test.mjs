// The unmodified proposal pages served by real portal sessions in the workshop.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { startWorkshop } = await import("../deploy/workshop/server.mjs");

test("the workshop pages use persisted work through the portal", async t => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  for (const { name, launch, context, wide } of browsers()) {
    await t.test(name, { skip: !launch }, async child => {
      const browser = await launch();
      child.after(() => browser.close());
      await openOn(child, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: ".ok-row" },
        async ({ page, api }) => {
          page.setDefaultTimeout(15000);
          const title = "Barnizar la mesa " + name;
          await page.getByRole("button", { name: "Nuevo pendiente" }).click();
          await page.getByLabel("Qué hay que hacer").fill(title);
          await page.locator(".ok-fill").getByLabel("Cliente").selectOption({ label: "Librería Papel de Río" });
          // Lose only the first response. The second send must use the original receipt.
          await page.route("**/api/work/v1/todos", async route => {
            if (route.request().method() !== "POST") return route.fallback();
            await route.fetch();
            await route.abort();
          }, { times: 1 });
          await page.getByRole("button", { name: "Guardar pendiente" }).click();
          await page.getByText("No se sabe si se ha guardado.").waitFor();
          const saved = page.waitForResponse(response => response.url().endsWith("/api/work/v1/todos") && response.request().method() === "POST");
          await page.getByRole("button", { name: "Guardar pendiente" }).click();
          const response = await saved;
          assert.equal(response.status(), 200);
          const { item } = await response.json();
          const row = page.locator('[data-key="todos:' + item.id + '"]');
          await row.waitFor();
          // Open the saved link in a fresh document, independent of the optimistic row.
          const href = await row.locator(".ok-row-main").evaluate(link => link.href);
          await page.goto(href);
          assert.equal(await page.locator(".ok-panel-title").innerText(), title);
          await page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" }).click();
          await page.getByRole(wide ? "menuitem" : "button", { name: /En una semana/ }).click();
          await row.waitFor({ state: "detached" });
          await page.reload();
          await page.getByRole("link", { name: /Más tarde/ }).click();
          // The list ignores pointer presses for half a second as rows move under the finger.
          await row.getByRole("button", { name: "Traer ahora" }).press("Enter");
          await row.waitFor({ state: "detached" });
          await page.getByRole("link", { name: /Te toca/ }).click();
          await row.getByRole("button", { name: "Hecho" }).press("Enter");
          await row.waitFor({ state: "detached" });
          await page.getByRole("button", { name: "Deshacer" }).click();
          await row.waitFor();
          const read = await api("/api/work/v1/todos?client=" + item.client.id);
          assert.equal(read.body.items.filter(entry => entry.title === title).length, 1);
          assert.equal(read.body.items.find(entry => entry.id === item.id).revision, 3);
          await page.goto(demo.address + "/next/clientes/");
          await page.locator(".ok-client", { hasText: "Librería Papel de Río" }).getByRole("link").click();
          await page.getByText(title, { exact: true }).first().waitFor();
        });
    });
  }
});
