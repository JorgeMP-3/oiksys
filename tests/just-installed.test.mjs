// The first client of a company that has just been installed, with the installer's own roles: whoever registers it does not
// see it until somebody gives their role that permission. The pages say so, and say where it is given.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { firstClient } from "../test-support/first-client.mjs";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await justInstalled({ after });

for (const { name, wide, launch, context } of browsers()) {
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

    open("the owner appoints administrators and they manage only the rest of the team", "dueno", async ({ page, origin, api }) => {
      const accounts = page.locator("[data-accounts]"), permissions = page.locator("[data-permisos]");
      const tab = id => page.locator("#tab-" + id).click();
      const role = name => accounts.getByLabel("Rol de " + name, { exact: true });
      const row = name => accounts.locator("tr[data-status]").filter({ hasText: name });
      const choices = field => field.locator("option").evaluateAll(options => options.map(o => o.value));
      const invited = accounts.getByLabel("Rol de la invitación");
      const invite = async (name, value) => {
        await accounts.getByLabel("Nombre", { exact: true }).fill(name);
        await accounts.getByLabel("Correo", { exact: true }).fill(name + "@example.test");
        await invited.selectOption(value);
        await accounts.getByRole("button", { name: "Invitar", exact: true }).click();
        await row(name).waitFor();
      };
      const enter = async who => {
        await page.goto(origin + "/__entrar?quien=" + who);
        await page.goto(origin + "/equipo/#altas");
        await invited.waitFor();
        await row("Mateo Lino").waitFor();
      };
      const deactivate = async name => {
        await row(name).getByRole("button", { name: "Dar de baja" }).click();
        // On a phone the confirmation can land under the same finger. The frame ignores a double tap for 500 ms.
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(600);
        const [response] = await Promise.all([
          page.waitForResponse(r => r.url().endsWith("/api/admin/identities") && r.request().method() === "POST"),
          page.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click(),
        ]);
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).resultado, true);
        await row(name).getByRole("button", { name: "Reactivar" }).waitFor();
      };
      const capture = async kind => {
        if (!process.env.ADMIN_SCREENSHOTS) return;
        if (kind !== "permissions" && !wide)
          await row("Mateo Lino").evaluate(node => node.scrollIntoView({ block: "center" }));
        for (const colorScheme of ["light", "dark"]) {
          await page.emulateMedia({ colorScheme });
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({ path: `${process.env.ADMIN_SCREENSHOTS}/${kind}-${page.viewportSize().width}-${colorScheme}.png` });
        }
      };
      for (const name of ["Panadería Trigal", "Taller Roble"])
        assert.equal((await api("/api/admin/client-registry", "POST", { name })).status, 201);
      await enter("dueno");
      await role("Mateo Lino").selectOption("admin");
      await row("Mateo Lino").getByRole("button", { name: "Confirmar" }).click();
      await accounts.getByText("Rol confirmado y registrado.").waitFor();
      await invite("Vera", "admin");
      await accounts.getByRole("button", { name: "Reenviar invitación de Vera" }).waitFor();
      await capture("owner");
      await enter("empleado");
      await accounts.getByText(/Solo un propietario puede nombrar/).waitFor();
      assert.deepEqual(await choices(invited), ["", "member", "client"]);
      for (const name of ["Mateo Lino", "Lucía Roble", "Vera"]) {
        assert.equal(await role(name).count(), 0);
        assert.equal(await row(name).getByText("Dar de baja").count(), 0);
        assert.equal(await accounts.getByLabel("Clasificación de " + name).count(), 0);
      }
      assert.equal(await accounts.getByRole("button", { name: /invitación de Vera/ }).count(), 0);
      const invitation = accounts.locator(".adm-inv-list li").filter({ hasText: "Vera" });
      await invitation.getByText("Solo un propietario puede cambiar esta cuenta.").waitFor();
      if (!wide) {
        const state = await invitation.locator(".adm-state").boundingBox(), note = await invitation.locator(".adm-inv-locked").boundingBox();
        assert.ok(note.y >= state.y + state.height && note.x + note.width <= context.viewport.width);
      }
      await capture("administrator");
      await invite("Alba", "member");
      assert.deepEqual(await choices(role("Alba")), ["member"]);
      await accounts.getByLabel("Clasificación de Bruno Olmo").selectOption("team");
      await accounts.locator("tr").filter({ hasText: "Bruno Olmo" }).getByText("Guardar").click();
      await role("Bruno Olmo").selectOption("member");
      await row("Bruno Olmo").getByRole("button", { name: "Confirmar" }).click();
      await accounts.getByText("Rol confirmado y registrado.").waitFor();
      await tab("ajustes");
      const setting = page.getByRole("group", { name: "Quién administra" });
      assert.equal(await setting.getByLabel("Equipo").isDisabled(), true);
      await page.getByText(/Solo un propietario puede elegir/).waitFor();
      await tab("acceso");
      assert.equal(await page.getByLabel("Administrador, Inicio").isDisabled(), true);
      assert.equal(await page.getByLabel("Equipo, Inicio").isDisabled(), false);
      await page.getByText(/Solo un propietario puede cambiar el acceso/).waitFor();
      await tab("permisos");
      assert.equal(await permissions.locator("#perm-rol-clientes-leer").isDisabled(), true);
      await permissions.getByText(/Solo un propietario puede cambiar sus permisos/).waitFor();
      await permissions.getByText("Por persona").click();
      const pick = permissions.getByLabel("Persona", { exact: true }), scope = permissions.locator("#perm-persona-clientes-leer");
      for (const name of ["Mateo Lino", "Vera"]) {
        await pick.selectOption({ label: name });
        assert.equal(await scope.isDisabled(), true);
      }
      await capture("permissions");
      await pick.selectOption({ label: "Alba" });
      await scope.selectOption("all");
      await permissions.getByText("Guardar 1 cambio").click();
      await permissions.getByText(/Guardado y registrado/).waitFor();
      const alba = (await api("/api/admin/roles")).body.users.find(u => u.display_name === "Alba");
      assert.equal((await api("/api/admin/permisos")).body.exceptions[alba.id].clientes.leer, "*");
      await tab("altas");
      await deactivate("Alba");
      await enter("dueno");
      await deactivate("Vera");
    });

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
      await panel.getByText(/Solo un propietario puede cambiar sus permisos/).waitFor();
      assert.equal(await panel.locator("#perm-rol-clientes-leer").isDisabled(), true);
      await enter("dueno");
      await may(api, { kind: "rol", role: "member", clients: "*" });
      await enter("empleado");
      await page.locator(".ok-client").getByText("Panadería Trigal", { exact: true }).waitFor();
    });

    open("where nobody else can answer about a client it is read before writing, with the way to solve it or whom to ask", "dueno", async ({ page, origin, api }) => {
      const role = (name, app, ...actions) => actions.map((action) => ({ kind: "rol", role: name, app, action, clients: "*" })), block = page.locator('[data-block="context"]'), press = block.getByRole("button", { name: "Preguntar", exact: true });
      const { body: { id } } = await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" }), enter = async (who) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.goto(`${origin}/next/clientes/?cliente=${id}`); };
      await may(api, ...role("admin", "clientes", "leer"), ...role("admin", "context", "leer"), ...role("member", "clientes", "leer"), ...role("member", "context", "leer"));
      await enter("empleado");
      const asks = async () => { await block.getByText("Ahora no puedes preguntar: nadie más puede contestar sobre este cliente. Pide a Lucía Roble que otra persona del equipo pueda contestar.").waitFor(); assert.deepEqual([await press.count(), await block.getByRole("link").count()], [0, 0]); };
      await asks();
      await enter("dueno");
      // Whoever administers without being an owner may not be able to give it.
      await put(api, "config", { values: { "administran.roles": ["admin", "member"] } });
      await enter("empleado");
      await asks();
      await enter("dueno");
      await block.getByText("Da permiso a otra persona del equipo para ver este cliente y para leer, escribir y confirmar «Lo que sabemos». Si aún no está, invítala antes.").waitFor();
      assert.equal(await press.count(), 0);
      await may(api, ...role("member", "context", "editar", "confirmar"));
      const way = block.getByRole("link", { name: "Abrir Administración" });
      assert.equal(await way.getAttribute("href"), "/equipo/#permisos");
      await way.click();
      await page.waitForURL("**/equipo/**");
      // Back from there, they can ask, and it says whom.
      await page.goBack();
      await press.click();
      await page.locator(".ok-ask").getByText("Mateo Lino").waitFor();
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
