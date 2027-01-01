// The clients that only somebody who leaves could see: they are given to others from the same page. The access is taken away first and never
// waits for that, and what was not given then is given afterwards, with its way back.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek, HUGO } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import sample from "../test-support/agency/day.json" with { type: "json" };

const start = await companyWithApplications({ after }), CAFE = "Café de la Plazuela", BOOKS = "Librería Papel de Río";

for (const { name, context, launch } of browsers()) test(`${name}: the clients that somebody who leaves was the only one to see`, { timeout: 180_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const browser = await launch(), company = await start();
  t.after(() => browser.close()); t.after(company.close);
  await firstWeek(company);
  await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page, api, writes, origin }) => {
    const read = async () => (await api("/api/admin/permisos")).body, listOf = async (id) => (await read()).exceptions[id]?.clientes?.leer ?? null;
    const clients = (await api("/api/admin/client-registry")).body.clients, id = (label) => clients.find((one) => one.name === label).id;
    const people = (await company.db.query("SELECT user_id AS id, name FROM identities")), who = (label) => people.find((one) => one.name === label).id, NORA = who(sample.people.nora), BEA = who(sample.people.bea);
    const ME = (await api("/auth/session")).body.user.id;
    // Nobody of the team sees any client, except Hugo, one, and Bea, another. Whoever looks administers and sees all of them.
    const now = await read(), own = (user_id, list) => ({ kind: "persona", user_id, app: "clientes", action: "leer", clients: list }), others = Object.keys(now.exceptions).filter((one) => now.exceptions[one].clientes && ![ME, HUGO, BEA, NORA].includes(one));
    const wrote = await api("/api/admin/permisos", "PUT", { version: now.version, changes: [
      ...["member", "admin"].map(role => ({ kind: "rol", role, app: "clientes", action: "leer", clients: [] })),
      own(ME, "*"), own(HUGO, [id(CAFE)]), { ...own(HUGO, [id(CAFE)]), app: "plane-tasks", action: "terminar" },
      own(BEA, [id(BOOKS)]), own(NORA, null), ...others.map(one => own(one, [])),
    ] });
    assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
    const alone = page.locator(".adp-alone"), face = (label) => alone.getByRole("button", { name: label.split(" ")[0], exact: true }), done = page.locator(".ok-done"), given = () => writes.filter((one) => one === "/api/admin/permisos").length;
    const leaving = async (person) => { await page.goto(`${origin}/equipo/?abre=${person}`); await page.getByRole("button", { name: "Se va de la empresa" }).click(); await page.locator(".adp-leaves").waitFor(); };

    const scope = async (place, when) => {
      const told = place.locator(".adp-effects").filter({ hasText: when });
      await told.waitFor();
      const text = await told.innerText();
      assert.match(text, /Lo que sabemos .*escribir/);
      assert.match(text, /Citas .*apuntar y anular citas/);
      assert.match(text, /Campañas .*subir piezas y versiones/);
      assert.doesNotMatch(text, /aprobar o pedir cambios/);
    };

    // The role's own list is empty, but each member's list limits the applications it gives.
    const each = "Cada persona, solo con los clientes de su lista.";
    for (const role of ["admin", "member"]) {
      await page.goto(origin + "/equipo/?ver=puestos");
      const card = page.locator(`[data-role="${role}"]`);
      await card.getByText("Lo que sabemos", { exact: true }).waitFor();
      await card.getByRole("link", { name: "Cambiar lo que da" }).press("Enter");
      await page.locator('[data-grant="context"]').getByText(each).waitFor();
    }
    await page.getByRole("button", { name: "Dar otra aplicación" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("select").selectOption("context");
    await dialog.getByText(each).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /No da ningún cliente|Ya lo tiene, de todos los clientes/);
    await page.keyboard.press("Escape");

    // Nora follows the role. Adding the café keeps this client but starts a personal list.
    const inherited = id("Autoescuela Timón");
    assert.equal((await api("/api/admin/permisos", "PUT", { version: (await read()).version,
      changes: [{ kind: "rol", role: "member", app: "clientes", action: "leer", clients: [inherited] }] })).status, 200);
    await page.goto(origin + "/equipo/?abre=" + NORA);
    await page.getByRole("button", { name: "Dar " + CAFE + " a Nora" }).click();
    await page.locator(".adp-mini").getByText("Nora ya no seguirá la lista de su puesto.").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await listOf(NORA), null);

    // Nobody chosen: the access is taken away all the same, and it goes on being said.
    await leaving(HUGO);
    await alone.getByRole("heading", { name: CAFE + " se queda sin nadie" }).waitFor();
    await alone.getByText("Solo lo veis Hugo y tú, que administras. ¿A quién se lo das?").waitFor();
    let before = given();
    await page.getByRole("button", { name: "Quitarle el acceso" }).click();
    await page.locator(".adp-shut").waitFor({ state: "attached" });
    await alone.getByText("Solo lo ves tú, que administras. ¿A quién se lo das?").waitFor();
    assert.equal(given(), before);
    // What the title asks for stays first: the clients are beside it, with what has been closed.
    assert.equal(await page.locator(".adp-open .adp-alone").count(), 0);
    const warning = alone.getByText("Nora ya no seguirá la lista de su puesto.");
    await face(sample.people.bea).click();
    assert.doesNotMatch(await alone.innerText(), /ya no seguirá/);
    await face(sample.people.nora).click();
    await warning.waitFor();
    await scope(alone, /Nora.*podrá/);
    assert.equal(given(), before);
    const tick = alone.getByRole("checkbox", { name: /Lo mismo que tenía Hugo en este cliente.*Tareas.*terminar sus tareas/ });
    await alone.getByText("Lo demás, solo si lo marcas:").waitFor();
    const give = alone.getByRole("button", { name: "Dar " + CAFE + " a Nora" });
    const had = (await read()).exceptions[NORA];
    assert.equal(await tick.isChecked(), false);
    await tick.check();
    // Another administrator saves first. No part of the transfer survives, including the tick.
    const finishBooks = { ...own(BEA, [id(BOOKS)]), app: "plane-tasks", action: "terminar" };
    const moved = await api("/api/admin/permisos", "PUT", { version: (await read()).version, changes: [finishBooks] });
    assert.equal(moved.status, 200);
    await give.click();
    await page.getByText(/Alguien lo ha cambiado antes/).waitFor();
    assert.deepEqual((await read()).exceptions[NORA], had);
    assert.equal(await tick.isChecked(), false);
    before = given();
    await tick.check();
    await give.dblclick();
    await done.getByText(`Nora ya ve ${CAFE}`).waitFor();
    await scope(done, "También puede");
    await alone.waitFor({ state: "detached" });
    assert.equal(given(), before + 1);
    assert.deepEqual(await listOf(NORA), [id(CAFE), inherited].sort());
    assert.deepEqual((await read()).exceptions[NORA]["plane-tasks"].terminar, [id(CAFE)]);
    await done.getByText("Deshacer").click();
    await alone.getByRole("heading", { name: CAFE + " se queda sin nadie" }).waitFor();
    assert.equal(await listOf(NORA), null);

    assert.deepEqual((await read()).exceptions[NORA], had);

    // Chosen before: pressing a face only marks it, and one press does the two things and says both.
    await leaving(BEA);
    before = given();
    assert.equal(await alone.locator(".adp-effects").count(), 0);
    await face(sample.people.nora).click();
    await scope(alone, /Nora.*podrá/);
    await warning.waitFor();
    const keeps = "Quien haya recibido sus clientes conserva el acceso.";
    assert.ok((await page.locator(".adp-leaves .adp-foot").innerText()).includes(keeps));
    await alone.locator('[aria-pressed="true"]').getByText("Nora").waitFor();
    assert.equal(given(), before);
    assert.equal(await listOf(NORA), null);
    await page.getByRole("button", { name: "Quitarle el acceso" }).dblclick();
    await done.getByText("Bea ya no entra en OikSys").waitFor();
    await done.getByText(`${BOOKS} lo ve Nora`).waitFor();
    await scope(done, "También puede");
    await page.locator(".adp-shut").waitFor({ state: "attached" });
    assert.equal(await alone.count(), 0);
    assert.equal(given(), before + 1);
    assert.deepEqual(await listOf(NORA), [id(BOOKS), inherited].sort());
    assert.deepEqual((await read()).exceptions[NORA]["plane-tasks"], had["plane-tasks"]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing goes over the side");

    // Both people keep the bookshop when Bea comes back.
    const back = page.locator(".adp-note").filter({ hasText: "Si vuelve" });
    assert.ok((await back.innerText()).includes(keeps));
    await back.getByRole("button", { name: "Devolverle el acceso" }).click();
    assert.ok((await dialog.innerText()).includes(keeps));
    await dialog.getByRole("button", { name: "Devolver el acceso" }).click();
    await done.getByText("Acceso devuelto").waitFor();
    assert.deepEqual(await listOf(BEA), [id(BOOKS)]);
    assert.deepEqual(await listOf(NORA), [id(BOOKS), inherited].sort());

    // Somebody else takes away the chosen person's access before the press.
    const disable = async user_id => assert.equal((await api("/api/admin/identities", "POST", { orden: "desactivar", user_id })).status, 200);
    await page.goto(origin + "/equipo/?abre=" + HUGO);
    await face(sample.people.luis).click();
    await disable(who(sample.people.luis));
    await alone.getByRole("button", { name: "Dar " + CAFE + " a Luis" }).click();
    await alone.getByText(CAFE + " sigue sin nadie", { exact: false }).waitFor();
    assert.equal(await done.count(), 0);

    // Even a successful write is not enough. Disable Nora after it commits but before the fresh read.
    await face(sample.people.nora).click();
    await page.route("**/api/admin/permisos", async route => {
      if (route.request().method() !== "PUT") return route.continue();
      const saved = await route.fetch();
      assert.equal(saved.status(), 200);
      await disable(NORA);
      await route.fulfill({ response: saved });
    });
    await give.click();
    await done.getByText(CAFE + " sigue sin nadie", { exact: false }).waitFor();
    assert.doesNotMatch(await done.innerText(), /Nora ya ve/);
    assert.ok((await listOf(NORA)).includes(id(CAFE)), "a stored list is not proof of access");
    await page.unroute("**/api/admin/permisos");

    // Another administrator takes back just one action. Undo leaves that decision alone and describes what remains.
    await page.goto(origin + "/equipo/?abre=" + HUGO);
    await face(sample.people.bea).click();
    await tick.check();
    await alone.getByRole("button", { name: "Dar " + CAFE + " a Bea" }).click();
    await done.getByText(/terminar sus tareas/).waitFor();
    assert.equal((await api("/api/admin/permisos", "PUT", { version: (await read()).version, changes: [finishBooks] })).status, 200);
    before = given();
    await done.getByText("Deshacer").click();
    await done.getByText(/Esto es lo que hay ahora/).waitFor();
    assert.equal(given(), before);
    const receipt = await done.innerText();
    assert.match(receipt, /Tareas \(ver sus tareas\)/);
    assert.doesNotMatch(receipt, /terminar sus tareas/);
    assert.deepEqual(await listOf(BEA), [id(BOOKS), id(CAFE)].sort());
  });
});
