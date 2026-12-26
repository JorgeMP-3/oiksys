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
          const saved = page.waitForResponse(response => response.url().endsWith("/api/work/v1/todos") && response.request().method() === "POST");
          await page.getByRole("button", { name: "Guardar pendiente" }).click();
          const response = await saved;
          assert.equal(response.status(), 201);
          const { item } = await response.json();
          const row = page.locator('[data-key="todos:' + item.id + '"]');
          await row.waitFor();
          await page.reload();
          await row.locator(".ok-row-main").click();
          await page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" }).click();
          await page.getByRole(wide ? "menuitem" : "button", { name: /En una semana/ }).click();
          await row.waitFor({ state: "detached" });
          await page.reload();
          await page.getByRole("link", { name: /Más tarde/ }).click();
          await row.getByRole("button", { name: "Traer ahora" }).click();
          await row.waitFor({ state: "detached" });
          await page.getByRole("link", { name: /Te toca/ }).click();
          await row.getByRole("button", { name: "Hecho" }).click();
          await row.waitFor({ state: "detached" });
          await page.getByRole("button", { name: "Deshacer" }).click();
          await row.waitFor();
          const read = await api("/api/work/v1/todos?client=" + item.client.id);
          assert.equal(read.body.items.find(entry => entry.id === item.id).revision, 3);
          await page.goto(demo.address + "/next/clientes/");
          await page.locator(".ok-client", { hasText: "Librería Papel de Río" }).getByRole("link").click();
          await page.getByText(title, { exact: true }).filter({ visible: true }).first().waitFor();
        });
    });
  }
});

test("what one person gives, the other finishes on their phone, and it comes back to who gave it, without a dot", async t => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  for (const { name, launch, context, wide } of browsers()) {
    await t.test(name, { skip: !launch }, async child => {
      const browser = await launch(), title = "Medir la barra " + name, one = page => page.locator(".ok-row", { hasText: title });
      child.after(() => browser.close());
      const open = (role, use) => openOn(child, { browser, context, origin: demo.address, path: "/next/?rol=" + role, ready: ".ok-bar, .ok-side" }, use);
      const plain = async page => assert.equal(await page.locator(".ok-needs:visible, .ok-done-needs:visible").count(), 0, "nothing here is simulated");
      const sent = (page, end) => page.waitForResponse(response => response.url().endsWith(end) && response.request().method() === "POST");
      await open("admin", async ({ page }) => {
        await page.getByRole("button", { name: "Nuevo pendiente" }).first().click();
        await page.getByLabel("Qué hay que hacer").fill(title);
        await page.locator(".ok-fill").getByLabel("Quién lo hace").selectOption({ label: "Mateo Lino" });
        await page.getByRole("button", { name: "Guardar pendiente" }).click();
        // It stays in sight of who gave it, with who has it, and it is not theirs to finish at a touch.
        await one(page).getByText("Mateo Lino").waitFor();
        assert.equal(await one(page).getByRole("button", { name: "Hecho" }).count(), 0);
        await plain(page);
      });
      await open("carpentry", async ({ page }) => {
        // Whoever wrote it decides alone that a private one is of a client: the form does not offer what the server refuses.
        await one(page).locator(".ok-row-main").click();
        await page.getByRole("button", { name: "Más acciones" }).click();
        assert.equal(await page.getByRole(wide ? "menuitem" : "button", { name: "Borrar" }).count(), 0);
        await page.getByRole(wide ? "menuitem" : "button", { name: "Editar" }).click();
        assert.equal(await page.getByRole("dialog").getByLabel("Cliente").isDisabled(), true);
        await page.goto(demo.address + "/next/");
        const done = sent(page, "/done");
        await one(page).getByRole("button", { name: "Hecho" }).click();
        assert.equal((await done).status(), 200);
        await one(page).waitFor({ state: "detached" });
        await page.getByRole("button", { name: /Ver lo hecho/ }).click();
        await page.getByText(title).first().waitFor();
        await plain(page);
      });
      await open("admin", async ({ page }) => {
        assert.equal(await one(page).count(), 0, "it waits for nobody");
        await page.getByRole("link", { name: /Avisos/ }).first().click();
        await one(page).locator(".ok-row-main").click();
        await page.locator(".ok-panel").getByText("Mateo Lino").first().waitFor();
        const reopened = sent(page, "/done");
        await page.locator(".ok-panel").getByRole("button", { name: "Reabrir" }).click();
        assert.equal((await reopened).status(), 200);
        await plain(page);
      });
      await open("carpentry", ({ page }) => one(page).waitFor());
      // Only whoever asked for it deletes it.
      await open("admin", async ({ page }) => {
        await one(page).locator(".ok-row-main").click();
        await page.getByRole("button", { name: "Más acciones" }).click();
        await page.getByRole(wide ? "menuitem" : "button", { name: "Borrar" }).click();
        await one(page).waitFor({ state: "detached" });
      });
    });
  }
});
