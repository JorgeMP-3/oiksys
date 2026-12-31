// Mi perfil in a browser, over the portal's own server: what a person changes there is saved, seen at once and can be taken
// back. What each part works out is in profile-state and profile-rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { PARTS } from "../public/_frame/v1/profile-rows.js";

const LIST = ".ok-list-area:not([aria-busy]) .ok-row-main";

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  // One company for each browser: a menu or a key left behind would change what the next one finds.
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, path, ready, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));
  const panel = (page) => page.locator(".ok-panel"), title = (page) => page.locator(".ok-panel-title"), press = (place, label) => place.getByRole("button", { name: label, exact: true }).click();
  const confirm = (page, label) => press(page.locator("dialog[open]"), label);

  open("each part opens, touched in the list and loaded with its own address", "/next/perfil/?rol=paid", LIST, async ({ page, origin }) => {
    const rows = await page.locator(".ok-list-area .ok-row-main[href*='ver=']").evaluateAll((all) => all.map((row) => row.getAttribute("href")));
    assert.deepEqual(rows.map((href) => new URLSearchParams(href.split("?")[1]).get("ver")).sort(), PARTS.filter((id) => id !== "registro").sort(), "the record of the agents is there for whoever has something in it (tests/agent-record-page.test.mjs)");
    for (const href of rows) {
      await page.goto(origin + "/next/perfil/");
      await page.locator(`.ok-row-main[href="${href}"]`).click();
      await title(page).waitFor();
      const said = await title(page).innerText();
      await page.reload();
      await title(page).filter({ hasText: said }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${href}: no sideways scroll`);
    }
    await page.goto(origin + "/next/perfil/#mi-vista");
    await title(page).filter({ hasText: "Tu menú" }).waitFor();
  });

  open("the menu is put in order, the one of the page follows it at once, and the one of the post comes back", "/next/perfil/?rol=studio&ver=menu", ".ok-order li", async ({ page }) => {
    const order = () => page.locator(".ok-order").first().locator("li[data-menu] b").allInnerTexts(), // The one at the foot of a phone: the first of their menu, in their order.
      menu = () => page.locator("nav.ok-bar a").allTextContents();
    const first = await order(), before = await menu(), save = panel(page).getByRole("button", { name: "Guardar", exact: true });
    assert.equal(first[0], "Inicio");
    assert.equal(await save.isDisabled(), true, "there is nothing to save yet");
    await press(panel(page), `Bajar ${first[1]}`);
    assert.deepEqual((await order()).slice(0, 3), [first[0], first[2], first[1]]);
    assert.deepEqual(await menu(), before, "nothing changes until it is saved");
    await press(panel(page), `Quitar ${first[2]} del menú`);
    await save.click();
    await page.getByText("Tu menú, guardado").waitFor();
    await page.waitForFunction((was) => [...document.querySelectorAll("nav.ok-bar a")].map((one) => one.textContent).join() !== was, before.join());
    assert.equal((await menu())[1], first[1]);
    assert.ok(!(await menu()).includes(first[2]), "what is left out is only in the whole menu");
    await page.reload();
    await page.locator(".ok-order li").first().waitFor();
    assert.deepEqual([(await order())[1], (await menu())[1]], [first[1], first[1]]);
    await press(panel(page), "Volver al de tu puesto");
    await page.getByText("Vuelves al menú de tu puesto").waitFor();
    await page.waitForFunction((was) => [...document.querySelectorAll("nav.ok-bar a")].map((one) => one.textContent).join() === was, before.join());
    assert.deepEqual(await order(), first);
  });

  open("the menu of the page that is cut half way leaves the one there was, without an error", "/next/perfil/?rol=paid&ver=menu", ".ok-order li", async ({ page }) => {
    const menu = () => page.locator("nav.ok-bar a").allTextContents(), before = await menu(), second = await page.locator(".ok-order").first().locator("li[data-menu] b").nth(1).innerText();
    // The page answers and its text does not finish coming, as when it is left or the network goes. `route` can only cut it before it answers.
    await page.evaluate(() => { const { text } = Response.prototype; Response.prototype.text = function () { if (new URL(this.url).pathname !== location.pathname) return text.call(this); document.documentElement.dataset.cut = ""; return Promise.reject(new TypeError("Load failed")); }; });
    await press(panel(page), `Quitar ${second} del menú`);
    await press(panel(page), "Guardar");
    await page.getByText("Tu menú, guardado").waitFor();
    await page.locator("html[data-cut]").waitFor({ state: "attached" });
    assert.deepEqual(await menu(), before);
    await page.reload();
    await page.locator(".ok-order li").first().waitFor();
    assert.ok(!(await menu()).includes(second), "it was saved");
  });

  open("a saved menu is shared, another person follows it or takes a copy, and only its owner deletes it", "/next/perfil/?rol=accounts&ver=menu", ".ok-order li", async ({ page, origin }) => {
    const others = page.locator("details", { hasText: "Menús guardados" }), of = (text) => others.locator("li", { hasText: text }), what = wide ? "menuitem" : "button";
    // The row first comes into sight: a list of things to do closes if the page moves under it.
    const things = async (row) => { const opener = row.getByRole("button", { name: /^Más de/ }); await opener.scrollIntoViewIfNeeded(); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); await opener.click(); };
    const more = async (row, label) => { await things(row); await page.getByRole(what, { name: label, exact: true }).click(); };
    const second = await page.locator(".ok-order").first().locator("li[data-menu] b").nth(1).innerText();
    await press(panel(page), `Quitar ${second} del menú`);
    await press(panel(page), "Guardar");
    await page.getByText("Tu menú, guardado").waitFor();
    await others.locator("summary").click();
    await more(of("Mi menú"), "Cambiar el nombre");
    await page.locator("dialog[open]").getByLabel("Nombre", { exact: true }).fill("El de Cuentas");
    await confirm(page, "Guardar");
    await of("El de Cuentas").waitFor();
    await more(of("El de Cuentas"), "Compartir con el equipo");
    await panel(page).getByText("Este menú lo ve también tu equipo").waitFor();

    await page.goto(origin + "/next/perfil/?rol=studio&ver=menu");
    await others.locator("summary").click();
    await things(of("El de Cuentas"));
    assert.deepEqual(await page.locator('.ok-menu-list:visible [role="menuitem"], .ok-choices-list button').allInnerTexts(), ["Copiar a los míos"], "it is of somebody else");
    await page.keyboard.press("Escape");
    await press(of("El de Cuentas"), "Usar");
    await panel(page).getByText("Usas «El de Cuentas».").waitFor();

    await page.goto(origin + "/next/perfil/?rol=accounts&ver=menu");
    await others.locator("summary").click();
    await more(of("El de Cuentas"), "Borrar");
    await confirm(page, "Borrar");
    await page.getByText("Menú borrado").waitFor();
    await page.goto(origin + "/next/perfil/?rol=studio&ver=menu");
    await panel(page).getByText("Es el de tu puesto.").waitFor();
  });

  open("a key is made with one press, shown once, and withdrawn", "/next/perfil/?rol=studio", LIST, async ({ page }) => {
    const row = page.locator(".ok-row-main[href*='ver=claves']");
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
