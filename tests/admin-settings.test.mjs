// «Administración», the settings under «Puestos»: each of its rows opens its panel, touched in the list and loaded with its own address, which is
// what a phone does when it had put the tab away.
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


  test("roles show their people and the original menu, with settings in place", (t) => openOn(t, { browser, context, origin: demo.address, path: "/equipo/?rol=admin&ver=ajustes", ready: ".adm-role-card" }, async ({ page }) => {
    assert.equal(new URL(page.url()).searchParams.get("ver"), "puestos");
    assert.equal(await page.locator('[data-ok-view="settings"]').count(), 0);
    const card = page.locator(".adm-role-card[data-role]").first();
    await card.locator("summary").press("Enter");
    await card.locator(".ok-about dt", { hasText: "Su menú" }).waitFor();
    assert.ok(await page.locator(".adm-role-card .adm-faces a").count());
    assert.equal(await card.getByRole("switch").count(), 2);
    const outside = page.locator(".adm-role-card:not([data-role])").getByRole("switch");
    assert.equal(await outside.count(), 2);
    assert.match(await outside.last().innerText(), /Salen en las aplicaciones/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await card.locator(".adm-history a").click();
    await page.locator(".ok-panel #ok-admin-title").waitFor();
    await page.goBack();
    await card.waitFor();
    // A company can have more than two roles. The guest switch is still the third card.
    assert.equal(await page.locator(".adm-role-card:nth-child(3):not([data-role])").count(), 1);
    await page.route("**/auth/session", async route => {
      const response = await route.fetch(), body = await response.json();
      body.user.is_owner = false;
      await route.fulfill({ response, json: body });
    });
    await page.reload();
    await card.waitFor();
    assert.equal(await page.locator(".adm-role-card[data-role] .adm-role-toggle:first-child:enabled").count(), 0);
    for (const role of await page.locator(".adm-role-card[data-role]").all()) {
      const [administration, factor] = await role.getByRole("switch").all();
      if (await administration.getAttribute("aria-checked") === "true") {
        assert.equal(await factor.getAttribute("aria-checked"), "true");
        assert.ok(await factor.isDisabled());
      }
    }
  }));

  test("the switch for guests in applications waits for the server and can be undone without changing sign-in", (t) => openOn(t, { browser, context, origin: demo.address, path: "/equipo/?rol=admin&ver=puestos", ready: ".adm-role-card" }, async ({ page }) => {
    const switches = page.locator(".adm-role-card:not([data-role])").getByRole("switch");
    const enter = switches.first(), apps = switches.last(), checked = control => control.getAttribute("aria-checked");
    const before = await checked(apps), entry = await checked(enter), writes = [];
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route("**/api/admin/config", async route => {
      if (route.request().method() === "PUT") {
        writes.push(route.request().postDataJSON().values);
        await held;
      }
      await route.continue();
    });
    const done = page.locator(".ok-done");
    try {
      await apps.dblclick();
      assert.equal(await checked(apps), before);
      assert.equal(await done.count(), 0);
    } finally { release(); }
    const on = before !== "true";
    await done.getByText(on ? "Desde ahora salen en las listas de las aplicaciones." : "Ya no salen en las listas de las aplicaciones.").waitFor();
    await page.locator(`.adm-role-card:not([data-role]) [role="switch"]:last-of-type[aria-checked="${on}"]`).waitFor();
    assert.deepEqual(writes, [{ "personas.incluir_clientes": on }]);
    await done.getByRole("button", { name: "Deshacer" }).click();
    await page.locator(`.adm-role-card:not([data-role]) [role="switch"]:last-of-type[aria-checked="${before}"]`).waitFor();
    assert.equal(await checked(enter), entry);
    assert.deepEqual(writes[1], { "personas.incluir_clientes": !on });
  }));

  test("every setting opens, touched and loaded again", (t) => openOn(t, { browser, context, origin: demo.address, path: "/equipo/?rol=admin&ver=ajustes", ready: ".ok-row-main" }, async ({ page }) => {
    // «Tu empresa» is a page of its own.
    const rows = page.locator(".ok-list-area .ok-row-main[href*='abre=']"), list = page.url(), title = page.locator(".ok-panel #ok-admin-title");
    const settings = await rows.evaluateAll((all) => all.map((row) => ({ name: row.querySelector("b").textContent.trim(), to: row.getAttribute("href") })));
    const moved = ["admins", "factor", "guests", "programs", "connected"];
    assert.equal(settings.length, 9 - moved.length, "only settings without their own controls remain");
    for (const id of moved) assert.equal(await page.locator(`.adm-settings [data-key="${id}"]`).count(), 0);
    for (const { name: setting, to } of settings) {
      await page.locator(`.ok-row-main[href="${to}"]`).click();
      await title.filter({ hasText: setting }).waitFor();
      await page.reload();
      await title.filter({ hasText: setting }).waitFor();
      await page.goto(list);
      await rows.first().waitFor();
    }
    for (const id of moved) {
      await page.goto(new URL(`?ver=ajustes&abre=${id}&rol=admin`, list).href);
      await title.waitFor();
      assert.equal(new URL(page.url()).searchParams.get("abre"), id);
    }
  }));

  test("the tools of the team turned off on the server have a row that says it, with what is left in GitHub", (t) => openOn(t, { browser, context, origin: demo.address, path: "/equipo/?rol=admin&ver=ajustes", ready: ".ok-row-main" }, async ({ page }) => {
    const list = page.url();
    let team_tools;
    await page.route("**/api/admin/config", async (route) => { const response = await route.fetch(); return route.fulfill({ response, json: { ...await response.json(), team_tools } }); });
    for (const [state, left, row, said] of [["kept", [{ organisation: "workshop", application: "oiksys-workshop" }], /Apagadas.*siguen abiertas/, /«oiksys-workshop» todavía puede leer allí/], ["closed", null, /Apagadas.*están cerradas/, /No se ha podido leer qué aplicación/]]) {
      team_tools = { state, left };
      await page.goto(list);
      await page.locator(".ok-row-main", { hasText: "Herramientas del equipo" }).filter({ hasText: row }).click();
      await page.locator(".ok-panel", { hasText: said }).waitFor();
      assert.equal(await page.locator(".ok-panel form").count(), 0, "it is only said: the order is given on the server");
    }
  }));
});
