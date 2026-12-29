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
      let down = false, release;
      const held = new Promise((done) => { release = done; });
      await page.route("**/api/admin/client-registry", async (route) => {
        if (route.request().method() === "POST") { await route.continue(); down = true; } else if (down) { await held; await route.fulfill({ status: 503, json: {} }); } else await route.continue();
      });
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await added.getByText("Cliente creado").waitFor();
      // While it has not answered, that there is none is not said either.
      await page.locator('.ok-list-area[aria-busy="true"]').waitFor();
      assert.deepEqual([await none.count(), await page.locator("[data-ok-count]").textContent()], [0, ""]);
      release();
      await none.getByText("No se han podido cargar los clientes").waitFor();
      await added.getByText("Cliente creado").waitFor();
      assert.equal(await page.getByText("Todavía no hay clientes").count(), 0);
      assert.equal(await page.locator("[data-ok-count]").textContent(), "");
      down = false;
      await page.unroute("**/api/admin/client-registry");
      await none.getByRole("button", { name: "Reintentar" }).click();
      await none.getByText("Hay un cliente y no lo ves").waitFor();
      await added.getByText(/No tienes permiso para verlo\. Dátelo en Administración/).waitFor();
      // Its cross stays beside what has been done, at the end, and not under the sentence.
      const [line, done, cross] = await Promise.all([added, added.getByText("Cliente creado"), added.getByRole("button", { name: "Cerrar" })].map((one) => one.boundingBox())), middle = done.y + done.height / 2;
      assert.ok(cross.y < middle && cross.y + cross.height > middle && line.x + line.width - cross.x - cross.width < 40, `the cross is at ${JSON.stringify(cross)}, in ${JSON.stringify(line)}`);
      assert.deepEqual(writes, ["/api/admin/client-registry"], "it is registered once");
    });

    // Nobody but an owner gives themselves a permission: the reason and the way are not the same for each person.
    const put = async (api, what, change) => { const at = "/api/admin/" + what, { version } = (await api(at)).body; assert.equal((await api(at, "PUT", { version, ...change })).status, 200, what); };
    const may = (api, ...changes) => put(api, "permisos", { changes: changes.map((one) => ({ app: "clientes", action: "leer", ...one })) });
    const read = async (place) => (await place.innerText()).replace(/\s+/g, " ");

    open("whoever administers without being an owner is told who may let them see the client", "dueno", async ({ page, origin, api }) => {
      const enter = async (who) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.locator("[data-ok-home] .ok-none").waitFor(); }, told = /No tienes permiso para verlo\. En Administración, en «Permisos», te lo puede dar Lucía Roble\./;
      await put(api, "config", { values: { "administran.roles": ["admin", "member"] } });
      await enter("empleado");
      await page.getByRole("link", { name: /Añade tu primer cliente/ }).click();
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await page.getByLabel("Nombre del cliente").fill("Panadería Trigal");
      await page.getByRole("button", { name: "Crear cliente" }).click();
      for (const place of [page.locator(".ok-none"), page.locator(".ok-done")]) { await place.getByText("Lucía Roble").waitFor(); assert.match(await read(place), told); }
      await page.goto(origin + "/next/");
      const start = page.locator("#ok-g-start + ul");
      await start.getByText("Lucía Roble").waitFor();
      assert.match(await read(start), told);
      // It is so where they are sent.
      await start.getByRole("link").click();
      const panel = page.locator("[data-permisos]");
      await panel.getByLabel("Rol", { exact: true }).selectOption("member");
      await panel.getByText(/Es tu propio rol/).waitFor();
      assert.equal(await panel.locator("#perm-rol-clientes-leer").isDisabled(), true);
      await enter("dueno");
      await may(api, { kind: "rol", role: "member", clients: "*" });
      await enter("empleado");
      await page.locator(".ok-client").getByText("Panadería Trigal", { exact: true }).waitFor();
    });

    open("an owner whose own exception hides the clients is not told that it is their role, and finds where to change it", "dueno", async ({ page, origin, api }) => {
      const { id } = (await api("/auth/session")).body.user;
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" })).status, 201);
      await may(api, { kind: "rol", role: "admin", clients: "*" }, { kind: "persona", user_id: id, clients: [] });
      await page.goto(origin + "/next/clientes/");
      const none = page.locator(".ok-none"), panel = page.locator("[data-permisos]");
      await none.waitFor();
      assert.match(await read(none), /^Hay un cliente y no lo ves No tienes permiso para verlo\. Dátelo en Administración, en «Permisos», por rol o por persona\./);
      await none.getByRole("link", { name: "Abrir Permisos" }).click();
      await panel.getByRole("button", { name: "Por persona" }).click();
      await panel.getByLabel("Persona", { exact: true }).selectOption(id);
      await panel.locator("#perm-persona-clientes-leer").selectOption("inherit");
      await panel.getByRole("button", { name: "Guardar 1 cambio" }).click();
      await panel.getByText(/Guardado y registrado/).waitFor();
      await page.goto(origin + "/next/clientes/");
      await page.locator(".ok-client").getByText("Panadería Trigal", { exact: true }).waitFor();
    });

    open("what is taken from somebody leaves with its name, and what is given to them is not said to be missing", "dueno", async ({ page, origin, api }) => {
      const field = page.getByLabel("Nombre del cliente"), back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))), done = page.locator(".ok-done");
      await page.goto(origin + "/next/clientes/");
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await field.fill("Panadería Trigal");
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await done.getByText(/No tienes permiso para verlo/).waitFor();
      await may(api, { kind: "rol", role: "admin", clients: "*" });
      await back();
      await page.locator(".ok-client").getByText("Panadería Trigal", { exact: true }).click();
      // Only that they may not see the client has gone. What is known of it has a permission of its own, and says so.
      assert.equal(await page.getByText(/No tienes permiso para verlo/).count(), 0);
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByText("Cambiar nombre", { exact: true }).click();
      await field.fill("Panadería Espiga");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await done.getByText("Nombre cambiado").waitFor();
      await may(api, { kind: "rol", role: "admin", clients: [] });
      await page.route("**/api/admin/client-registry", (route) => route.fulfill({ status: 503, json: {} }));
      await back();
      // With it open, a phone has the page of the client in front of the list: it says that it is not there.
      await page.locator(".ok-list-area").getByText("No se han podido cargar los clientes").waitFor({ state: "attached" });
      assert.doesNotMatch(await page.evaluate(() => document.title + document.body.innerText), /Trigal|Espiga|Deshacer/);
    });

    open("Inicio keeps the last count, whichever answer comes last", "dueno", async ({ page, api }) => {
      const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))), add = async (name) => assert.equal((await api("/api/admin/client-registry", "POST", { name })).status, 201);
      let release;
      await add("Panadería Trigal");
      const held = new Promise((done) => { release = done; }), asked = new Promise((done) => page.route("**/api/admin/client-registry", async (route) => { const response = await route.fetch(); done(); await held; await route.fulfill({ response }); }, { times: 1 }));
      await back();
      await asked;
      await add("Taller Olmo");
      await back();
      await page.getByText("Hay 2 clientes y no ves ninguno").waitFor();
      release();
      await page.waitForLoadState("networkidle");
      assert.equal(await page.getByText("Hay 2 clientes y no ves ninguno").count(), 1);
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
