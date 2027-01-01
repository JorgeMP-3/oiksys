// The first client of a company that has just been installed, with the installer's own roles and personal grants.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { firstClient, givePermission } from "../test-support/first-client.mjs";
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

    open("the first owner adds a client, writes and confirms without changing permissions, and another person sees none of it", "dueno", async ({ page, origin, api, writes }) => {
      await firstClient(page, { origin, name: "Panadería Trigal", capture });
      assert.equal(writes.includes("/api/admin/permisos"), false);
      const list = "/api/bff/v1/my-clients", [{ id }] = (await api(list)).body.clients;
      await page.goto(origin + "/__entrar?quien=empleado");
      await page.locator("[data-ok-home] .ok-none").waitFor();
      assert.deepEqual((await api(list)).body.clients, []);
      for (const what of ["context", "request-areas"]) assert.equal((await api(`/api/bff/v1/clients/${id}/${what}`)).status, 404);
      assert.doesNotMatch(await page.locator("main").innerText(), /Panadería Trigal|A 30 días/);
      await page.goto(origin + "/next/clientes/");
      await page.locator(".ok-directory-empty").getByText("Todavía no te han dado ningún cliente").waitFor();
      assert.doesNotMatch(await page.locator("main").innerText(), /Panadería Trigal|A 30 días/);
      await capture(page, "member-clients");
    });

    open("a client that was added and a list that could not be read after it are both said, and only the list is read again", "dueno", async ({ page, origin, api, writes }) => {
      await withdraw(api, "clientes", "leer");
      writes.length = 0;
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
    const withdraw = async (api, app, ...actions) => {
      const { id } = (await api("/auth/session")).body.user;
      await may(api, ...actions.map(action => ({ kind: "persona", user_id: id, app, action, clients: null })));
    };
    const read = async (place) => (await place.innerText()).replace(/\s+/g, " ");

    // Where a window has just closed, a second press in the same place does nothing for half a second (twice.js): on a phone
    // the buttons of a question are over the ones of the page.
    const calm = (page) => page.waitForTimeout(600);
    /** What a test does in Administración, with the words of the page. */
    const desk = (page, origin) => {
      const panel = page.locator(".ok-panel"), asked = page.locator("dialog[open]"), done = page.locator(".ok-done"), row = (name) => page.locator(".adm-row", { hasText: name });
      const of = async (name) => { await page.goto(origin + "/equipo/"); await row(name).locator(".ok-row-main").click(); await page.locator(".adp-row[data-open]", { hasText: name }).waitFor(); await page.locator("#ok-admin-title").waitFor(); };
      const press = async (name) => { await calm(page); await panel.getByRole("button", { name, exact: true }).click(); }, yes = (name) => asked.getByRole("button", { name, exact: true }).click();
      /** Out of the company, and back: she reads first what closes, and nothing is asked again. */
      const off = async (who) => { await press("Se va de la empresa"); await press("Quitarle el acceso"); await page.locator("#ok-admin-title", { hasText: who + " ya está fuera de todo" }).waitFor(); };
      const enter = async (who) => { await page.goto(origin + "/__entrar?quien=" + who); await page.goto(origin + "/equipo/"); await row("Mateo Lino").waitFor(); };
      const invite = async (name, role) => {
        await page.goto(origin + "/equipo/");
        // The mail is written at the foot of the list, and it is already in the question.
        await page.locator(".adp-put input").fill(name.toLowerCase() + "@example.test");
        await page.locator(".adp-put").getByRole("button", { name: "Invitar" }).click();
        await asked.getByLabel("Nombre").fill(name);
        assert.equal(await asked.getByLabel("Correo").inputValue(), name.toLowerCase() + "@example.test");
        await asked.getByLabel("Puesto").selectOption({ label: role });
        await yes("Enviar invitación");
        await page.locator("#ok-admin-title", { hasText: name + " aún no ha entrado" }).waitFor();
      };
      return { panel, asked, done, row, of, press, yes, off, enter, invite };
    };
    const capture = async (page, kind) => {
      if (!process.env.ADMIN_SCREENSHOTS) return;
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${process.env.ADMIN_SCREENSHOTS}/${name.replace(", ", "-")}-${kind}-${colorScheme}.png` });
      }
    };

    open("the owner can see the four initial grants in the record and withdraw the client list", "dueno", async ({ page, origin, api }) => {
      await page.goto(origin + "/equipo/?ver=registro");
      const grants = page.locator(".adm-entry", { hasText: "La instalación del portal" });
      await grants.first().waitFor();
      assert.equal(await grants.count(), 4);
      const { of, panel, yes, done } = desk(page, origin);
      await of("Lucía Roble");
      await page.locator(".adp-opens > li", { hasText: "Lo que sabemos" }).getByText("Más que tu puesto").waitFor();
      await panel.getByRole("button", { name: "Cambiar la lista" }).click();
      await page.locator("dialog[open]").getByRole("radio", { name: /^Ning/ }).check();
      await yes("Guardar");
      await done.getByText("Permiso cambiado").waitFor();
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" })).status, 201);
      await page.goto(origin + "/next/");
      const start = page.locator("#ok-g-start + ul");
      await start.getByText("Hay un cliente y no lo ves").waitFor();
      assert.match(await read(start), /Dátelo en Administración/);
      const [whole, rows] = await start.locator(".ok-row-context > span").evaluate(one => [one.scrollWidth <= one.clientWidth, Math.round(one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight))]);
      assert.ok(whole && rows <= 3, `the whole explanation fits in ${rows} lines`);
    });

    open("the owner appoints administrators and they manage only the rest of the team", "dueno", async ({ page, origin, api }) => {
      const { panel, asked, done, row, of, press, yes, off, enter, invite } = desk(page, origin), options = () => asked.getByLabel("Puesto").locator("option:not([disabled])").allInnerTexts();
      for (const client of ["Panadería Trigal", "Taller Roble"]) assert.equal((await api("/api/admin/client-registry", "POST", { name: client })).status, 201);
      await enter("dueno");
      await of("Mateo Lino");
      await press("Cambiar su puesto");
      await asked.getByRole("radio", { name: "Administrador" }).check();
      await yes("Cambiar puesto");
      await done.getByText("Puesto cambiado").waitFor();
      await invite("Vera", "Administrador");
      assert.equal(await panel.getByRole("button", { name: "Anularla" }).count(), 1, "the owner manages her");

      await enter("empleado");
      await capture(page, "people");
      // What they cannot do is not offered, and who can is said there.
      for (const [who, says] of [["Lucía Roble", /^Administra el portal: su puesto, sus permisos y su acceso solo los cambia un propietario: Lucía Roble\.$/], ["Vera", /solo los cambia un propietario: Lucía Roble\.$/], ["Mateo Lino", /^Administras el portal: tu puesto y tus permisos solo los cambia un propietario: Lucía Roble\.$/]]) {
        await of(who);
        assert.match(await panel.locator(".ok-note").first().innerText(), says);
        assert.equal(await panel.getByRole("button", { name: /^(Cambiar|Quitar|Dar|Devolver|Enviar|Anular|Se va|Más)/ }).count(), 0, who);
        assert.equal(await page.locator(".adp-side").getByRole("button").count(), 0, who);
      }
      await capture(page, "administrator");
      await page.goto(origin + "/equipo/");
      await page.locator(".adp-put").getByRole("button", { name: "Invitar" }).click();
      assert.deepEqual(await options(), ["Equipo", "De fuera del equipo. Solo ve lo suyo."]);
      await asked.getByText("Administrador: es un puesto que administra, y solo lo da un propietario: Lucía Roble.").waitFor();
      // Of what the role gives nothing of, nothing is said: «Escribir, sin acceso» means nothing the first time.
      await asked.getByLabel("Puesto").selectOption({ label: "Equipo" });
      assert.match(await asked.locator(".ok-fill-note[role=status]").innerText(), /^(Con este puesto ve [^\n]+|Este puesto todavía no da nada)\.$/);
      await yes("Cancelar");
      await invite("Alba", "Equipo");
      // Bruno is of nobody yet: they say that he is of the team, and give him a role that is theirs to give.
      await of("Bruno Olmo");
      // With only one role to give, it is named in the button and one press does both things.
      await panel.getByRole("button", { name: /^Es del equipo.*Entra con el puesto de Equipo/s }).click();
      await done.getByText("Puesto cambiado").waitFor();
      const bruno = (await api("/api/admin/roles")).body.users.find((one) => one.display_name === "Bruno Olmo");
      assert.equal(bruno.role, "member");
      // A role that administers, and which ones do, are only the owner's.
      await page.goto(origin + "/equipo/?ver=puestos&abre=admin");
      await panel.getByText("Este puesto administra el portal: lo que da solo lo cambia un propietario: Lucía Roble.").waitFor();
      assert.equal(await panel.getByRole("button", { name: /^(Dar otra aplicación|Cambiar|Quitar)/ }).count(), 0);
      await page.goto(origin + "/equipo/?ver=ajustes&abre=admins");
      await panel.getByText("Esto solo lo cambia un propietario: Lucía Roble.").waitFor();
      assert.deepEqual([await panel.getByRole("checkbox", { name: "Equipo" }).isDisabled(), await panel.getByRole("button", { name: "Guardar" }).count()], [true, 0]);

      await of("Alba");
      await givePermission(page, "Clientes", ["Taller Roble"]);
      const alba = (await api("/api/admin/roles")).body.users.find((one) => one.display_name === "Alba"), workshop = (await api("/api/admin/client-registry")).body.clients.find((one) => one.name === "Taller Roble");
      assert.deepEqual((await api("/api/admin/permisos")).body.exceptions[alba.id].clientes.leer, [workshop.id]);
      // Alba has not come in yet: her invitation is cancelled. Bruno has: his access is taken away, and given back.
      await press("Anularla");
      await yes("Anular invitación");
      await done.getByText("Invitación anulada").waitFor();
      await of("Bruno Olmo");
      await off("Bruno");
      await page.locator(".adp-side").getByRole("button", { name: "Devolverle el acceso" }).click();
      await yes("Devolver el acceso");
      await done.getByText("Acceso devuelto").waitFor();
      await enter("dueno");
      await of("Mateo Lino");
      await off("Mateo");
    });

    open("«Deshacer» after somebody else changed the same thing says so, and changes nothing", "dueno", async ({ page, origin, api }) => {
      const { panel, done, of } = desk(page, origin);
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" })).status, 201);
      const { id } = (await api("/api/admin/roles")).body.users.find((one) => one.display_name === "Mateo Lino"), has = async () => (await api("/api/admin/permisos")).body.exceptions[id]?.clientes?.leer;
      await of("Mateo Lino");
      await givePermission(page, "Clientes");
      await done.getByRole("button", { name: "Deshacer" }).click();
      await panel.getByRole("button", { name: "Cambiar la lista" }).waitFor();
      await page.waitForFunction(() => !document.querySelector(".ok-done"));
      assert.equal(await has(), undefined, "alone, it is taken back");
      await givePermission(page, "Clientes");
      await may(api, { kind: "persona", user_id: id, clients: [] });
      await done.getByRole("button", { name: "Deshacer" }).click();
      await done.getByText("Ya no está como lo dejaste, así que no se ha tocado. Esto es lo que hay ahora.").waitFor();
      assert.deepEqual(await has(), []);
    });

    open("a question that is closed while it saves says how it ended, both when it was saved and when it was not", "dueno", async ({ page, origin, api }) => {
      const { asked, done, of, press } = desk(page, origin);
      const change = async (role, answer) => {
        let release, arrived;
        const held = new Promise((go) => { release = go; }), sent = new Promise((go) => { arrived = go; });
        await page.route("**/api/admin/roles", async (route) => { if (route.request().method() !== "PUT") return route.fallback(); arrived(); await held; await answer(route); }, { times: 3 });
        await press("Cambiar su puesto");
        await asked.getByRole("radio", { name: role }).check();
        await asked.getByRole("button", { name: "Cambiar puesto", exact: true }).click();
        await sent;
        await page.keyboard.press("Escape");
        await asked.waitFor({ state: "detached" });
        release();
      }, now = async () => (await api("/api/admin/roles")).body.users.find((one) => one.display_name === "Mateo Lino").role;
      await of("Mateo Lino");
      const before = await now();
      await change("Administrador", (route) => route.fulfill({ status: 409, json: { error: "version_conflict" } }));
      await done.locator(".ok-done-problem").waitFor();
      assert.deepEqual([await done.getByText("Puesto cambiado").count(), await now()], [0, before]);
      await page.unrouteAll();
      // It was saved and its answer is lost: it is looked at, and said.
      await change("Administrador", async (route) => { await route.fetch(); await route.abort(); });
      await done.getByText("Puesto cambiado").waitFor();
      assert.equal(await now(), "admin");
    });

    open("whoever administers without being an owner is told who may let them see the client", "dueno", async ({ page, origin, api }) => {
      const enter = async (who) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.locator("[data-ok-home] .ok-none").waitFor(); }, told = /No tienes permiso para verlo\. En Administración te lo puede dar Lucía Roble\./;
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
      // They are not sent to where they could not give it to themselves; and there, it is said who can.
      assert.deepEqual([await start.getByRole("link").getAttribute("href"), await page.getByRole("link", { name: "Abrir Administración" }).count()], ["/next/clientes/", 0]);
      await page.goto(origin + "/equipo/?ver=puestos&abre=member");
      await page.locator(".ok-panel").getByText("lo que da solo lo cambia un propietario: Lucía Roble.").waitFor();
      assert.equal(await page.locator(".ok-panel").getByRole("button", { name: "Dar otra aplicación" }).count(), 0);
      await enter("dueno");
      await may(api, { kind: "rol", role: "member", clients: "*" });
      await enter("empleado");
      await page.locator(".ok-theirs li").getByText("Panadería Trigal", { exact: true }).waitFor();
    });

    open("a reader can ask the first owner, and is told when nobody can answer any more", "dueno", async ({ page, origin, api }) => {
      const role = (name, app, ...actions) => actions.map((action) => ({ kind: "rol", role: name, app, action, clients: "*" })), block = page.locator('[data-block="context"]'), press = block.getByRole("button", { name: "Preguntar", exact: true });
      const { body: { id } } = await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" }), enter = async (who) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.goto(`${origin}/next/clientes/?cliente=${id}`); };
      await may(api, ...role("member", "clientes", "leer"), ...role("member", "context", "leer"));
      const areas = `/api/bff/v1/clients/${id}/request-areas`, requests = "/api/bff/v1/requests", question = randomUUID();
      assert.deepEqual((await api(areas)).body.areas, [], "the owner cannot ask herself or somebody who can only read");
      await enter("empleado");
      await press.click();
      await page.locator(".ok-ask").getByText("Lucía Roble").waitFor();
      assert.equal((await api(requests + "/" + question, "PUT", { client_id: id, area: "admin", question: "¿Cómo paga?", about: null })).status, 200);
      await enter("dueno");
      assert.deepEqual((await api(requests)).body.to_answer.map(one => one.id), [question]);
      assert.equal((await api(requests + "/" + question)).body.request.may.draft, true);
      await withdraw(api, "context", "editar", "confirmar");
      assert.deepEqual((await api(requests)).body.to_answer, []);
      await enter("empleado");
      const asks = async () => { await block.getByText("Ahora no puedes preguntar a nadie").click(); await block.getByText("Nadie más puede contestar sobre este cliente. Pide a Lucía Roble que otra persona del equipo pueda contestar.").waitFor(); assert.deepEqual([await press.count(), await block.getByRole("link").count()], [0, 0]); };
      await asks();
      await enter("dueno");
      // Whoever administers without being an owner may not be able to give it.
      await put(api, "config", { values: { "administran.roles": ["admin", "member"] } });
      await enter("empleado");
      await asks();
      await enter("dueno");
      await block.getByText("Ahora no puedes preguntar a nadie").click();
      await block.getByText("Da permiso a otra persona del equipo para ver este cliente y para leer, escribir y confirmar «Lo que sabemos». Si aún no está, invítala antes.").waitFor();
      assert.equal(await press.count(), 0);
      // The way leads to the people. There they give it to somebody for this client, with the words they have just read.
      await block.getByRole("link", { name: "Abrir Administración" }).click();
      await page.waitForURL("**/equipo/");
      await page.locator(".adm-row", { hasText: "Mateo Lino" }).getByRole("link").click();
      // Of what their role gives in part, what it gives is one line and what it does not, another.
      const box = page.locator("dialog[open]");
      await page.locator(".ok-panel").getByRole("button", { name: "Cambiar su puesto" }).click();
      for (const line of ["Lo que sabemos · Leer, de todos los clientes", "Lo que sabemos · Escribir y confirmar, sin acceso"]) await box.getByText(line, { exact: true }).waitFor();
      await box.getByRole("button", { name: "Cancelar" }).click();
      await calm(page);
      await givePermission(page, "Lo que sabemos", ["Panadería Trigal"], ["Escribir", "Confirmar"]);
      // Back in the page of the client, they can ask, and it says whom.
      await page.goto(`${origin}/next/clientes/?cliente=${id}`);
      await press.click();
      await page.locator(".ok-ask").getByText("Mateo Lino").waitFor();
    });

    open("an owner whose own exception hides the clients is not told that it is their role, and finds where to change it", "dueno", async ({ page, origin, api }) => {
      const { id } = (await api("/auth/session")).body.user;
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Panadería Trigal" })).status, 201);
      await may(api, { kind: "rol", role: "admin", clients: "*" }, { kind: "persona", user_id: id, clients: [] });
      await page.goto(origin + "/next/clientes/");
      const none = page.locator(".ok-none"), panel = page.locator(".ok-panel");
      await none.waitFor();
      assert.match(await read(none), /^Hay un cliente y no lo ves No tienes permiso para verlo\. Dátelo en Administración, en tu nombre o en tu puesto\./);
      await none.getByRole("link", { name: "Abrir Administración" }).click();
      await panel.getByRole("heading", { name: "No ves ningún cliente" }).waitFor();
      const taken = panel.locator(".adp-lack", { hasText: "Panadería Trigal" });
      assert.match(await read(taken), /Te lo quitaste .+\. No te sale en OikSys/);
      await taken.getByRole("button", { name: "Devolvértelo" }).click();
      await page.locator(".ok-done", { hasText: "Vuelves a ver Panadería Trigal" }).waitFor();
      await page.goto(origin + "/next/clientes/");
      await page.locator(".ok-client").getByText("Panadería Trigal", { exact: true }).waitFor();
    });

    open("what is taken from somebody leaves with its name, and what is given to them is not said to be missing", "dueno", async ({ page, origin, api }) => {
      await withdraw(api, "clientes", "leer");
      const field = page.getByLabel("Nombre del cliente"), back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))), done = page.locator(".ok-done");
      await page.goto(origin + "/next/clientes/");
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await field.fill("Panadería Trigal");
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await done.getByText(/No tienes permiso para verlo/).waitFor();
      await may(api, { kind: "rol", role: "admin", clients: "*" });
      await back();
      await page.locator(".ok-client", { hasText: "Panadería Trigal" }).getByRole("link").press("Enter");
      // The warning about the missing permission has gone.
      assert.equal(await page.getByText(/No tienes permiso para verlo/).count(), 0);
      await page.getByRole("button", { name: "Más de este cliente" }).click();
      await page.getByText("Cambiar nombre", { exact: true }).click();
      await field.fill("Panadería Espiga");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await done.getByText("Nombre cambiado").waitFor();
      await may(api, { kind: "rol", role: "admin", clients: [] });
      await page.route("**/api/admin/client-registry", (route) => route.fulfill({ status: 503, json: {} }));
      await back();
      // The client takes the whole page. Its name must be gone even before the list is opened.
      await page.getByText("No encontramos ese cliente").waitFor();
      assert.doesNotMatch(await page.evaluate(() => document.title + document.body.innerText), /Trigal|Espiga|Deshacer/);
      await page.getByRole("button", { name: "Todos los clientes", exact: true }).click();
      await page.getByText("No se han podido cargar los clientes").waitFor();
      assert.doesNotMatch(await page.evaluate(() => document.title + document.body.innerText), /Trigal|Espiga|Deshacer/);
    });

    open("Inicio keeps the last count, whichever answer comes last", "dueno", async ({ page, api }) => {
      await withdraw(api, "clientes", "leer");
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
      await withdraw(api, "clientes", "leer");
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
      const empty = page.locator(".ok-directory-empty");
      await empty.getByRole("heading", { name: "Todavía no te han dado ningún cliente" }).waitFor();
      await empty.getByText("Te los da Lucía Roble", { exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Nuevo cliente" }).count(), 0);
    });
  });
}
