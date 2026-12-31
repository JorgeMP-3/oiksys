// Mi perfil in a browser, over the portal's own server: what a person changes there is saved, seen at once and can be taken
// back. What each part works out is in profile-state and profile-rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { PARTS } from "../public/_frame/v1/profile-rows.js";

const LIST = ".ok-profile:not([aria-busy]) .ok-profile-access";

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  // One company for each browser: a key left behind would change what the next one finds.
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, path, ready, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));
  const panel = (page) => page.locator(".ok-panel"), title = (page) => page.locator(".ok-panel-title"), press = (place, label) => place.getByRole("button", { name: label, exact: true }).click();
  const confirm = (page, label) => press(page.locator("dialog[open]"), label);

  open("each part opens, touched in the profile and loaded with its own address", "/next/perfil/?rol=paid", LIST, async ({ page, origin }) => {
    const rows = await page.locator(".ok-profile [data-part]").evaluateAll(all => [...new Set(all.map(row => row.dataset.part))]);
    assert.deepEqual(rows.sort(), PARTS.filter(id => !["registro", "agente"].includes(id)).sort());
    for (const href of rows) {
      await page.goto(origin + "/next/perfil/");
      await page.locator(`[data-part="${href}"]`).first().click();
      await title(page).waitFor();
      const said = await title(page).innerText();
      await page.reload();
      await title(page).filter({ hasText: said }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${href}: no sideways scroll`);
    }
    await page.goto(origin + "/next/perfil/#mi-vista");
    await page.waitForURL(url => url.pathname === "/next/todo/");
    await page.goto(origin + "/next/perfil/#agente");
    await page.locator(".ok-profile-agent").waitFor();
    assert.equal(await page.locator(".ok-order, .ok-profile [data-ok-theme-set]").count(), 0);
  });

  open("a key is made with one press, shown once, and withdrawn", "/next/perfil/?rol=studio", LIST, async ({ page }) => {
    const row = page.locator("[data-part=claves]");
    await row.click();
    await press(panel(page), "Crear clave");
    const secret = page.locator(".ok-secret code");
    await secret.waitFor();
    assert.match(await secret.innerText(), /^oks_pat_[\w-]{20,}$/);
    // The key is shown first, and the list is read again after it.
    await panel(page).getByRole("button", { name: "Retirar", exact: true }).waitFor();
    // It is not said again: neither when the part is closed and opened, nor when the page is loaded.
    if (wide) await press(panel(page), "Cerrar"); else await page.goBack();
    await row.click();
    await panel(page).getByRole("button", { name: "Retirar", exact: true }).waitFor();
    assert.equal(await secret.count(), 0);
    await press(panel(page), "Retirar");
    await page.getByText("Clave retirada").waitFor();
    await panel(page).getByText("Anteriores").waitFor();
    assert.equal(await panel(page).getByRole("button", { name: "Retirar", exact: true }).count(), 0);
  });

  open("a post is asked for and waits, and what is stored is read whole and deleted only when it is confirmed", "/next/perfil/?rol=studio&ver=puesto", ".ok-panel-title", async ({ page, api, origin }) => {
    await panel(page).getByText("Ahora eres").waitFor();
    await panel(page).getByText("Pedir otro puesto").click();
    await panel(page).getByRole("combobox", { name: "Puesto", exact: true }).selectOption({ label: "Cuentas" });
    await press(panel(page), "Pedir el cambio");
    await panel(page).getByText("Has pedido Cuentas.").waitFor();

    await page.goto(origin + "/next/perfil/?ver=guardado");
    const asked = [], stored = async () => (await api("/api/profile")).body.profile;
    await panel(page).getByText("Puesto pedido", { exact: true }).waitFor();
    assert.match(await panel(page).innerText(), /Puesto pedido\s+Cuentas/);
    await page.route("**/api/profile", (route) => (route.request().method() === "DELETE" ? (asked.push("DELETE"), asked.length === 1 ? route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }) : route.fallback()) : route.fallback()));
    await press(panel(page), "Borrar todo");
    await page.keyboard.press("Escape");
    assert.deepEqual([asked, (await stored()).proposed_role], [[], "accounts"], "left as it was");
    await press(panel(page), "Borrar todo");
    await confirm(page, "Borrar todo");
    await panel(page).getByText("No se ha borrado.").waitFor();
    assert.equal((await stored()).proposed_role, "accounts");
    await press(panel(page), "Borrar todo");
    await confirm(page, "Borrar todo");
    await panel(page).getByText("No hay nada guardado.").waitFor();
    assert.equal(await stored(), null);
    // The post who administers gave is as it was.
    await page.goto(origin + "/next/perfil/?ver=puesto");
    await panel(page).getByText("Ahora eres Estudio.").waitFor();
  });

  open("what each post sees is for anybody of the team to read, without asking Administración", "/next/perfil/?rol=paid&ver=puestos", ".ok-panel select", async ({ page }) => {
    const asked = [];
    page.on("request", (request) => asked.push(new URL(request.url()).pathname));
    const options = await panel(page).locator("option").allInnerTexts();
    for (const post of options) {
      await panel(page).locator("select").selectOption({ label: post });
      assert.match(await panel(page).innerText(), /Su menú\s+Inicio/, post);
    }
    assert.deepEqual(asked.filter((path) => /admin/.test(path)), []);
  });
});
