// What one person can do in one application, from their own page: each action is shown as it is saved, because none implies another
// (oiksys.permisos.v1), and taking the first away takes with it the ones they have, which is said before.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek, HUGO } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after });
// The catalogue reads the installation once, so load it after the invented company has set it up.
const { default: P } = await import("../public/_frame/v1/es-admin-people.js");

test("Personas counts clients apart from the office in history, role previews and handovers", () => {
  const names = ["Río", "La oficina", "La oficina del barrio", "La Oficina"];
  assert.equal(P.did.clients(names), "tres clientes y La oficina");
  assert.equal(P.alone.title(names), "Tres clientes y La oficina se quedan sin nadie");
  assert.equal(P.alone.offer("Ana", names), "Dar los tres clientes y La oficina a Ana");
  assert.equal(P.alone.did("Ana", names.slice(0, 2)), "Ana ya ve Río y La oficina");
  assert.equal(P.alone.given(names, ["Ana"]), "Sus tres clientes y La oficina los ve Ana");
  assert.equal(P.alone.title(["La oficina"]), "La oficina se queda sin nadie");
  const offices = [{ name: "La oficina" }];
  assert.match(P.which1.with("Equipo", { list: [], offices }, 1), /ve La oficina y abre una aplicación/);
  assert.match(P.which1.with("Equipo", { list: [{ name: "Río" }], offices }, 2), /ve el único cliente y La oficina/);
});

for (const { name, context, launch, wide } of browsers().filter(one => one.name.startsWith("chromium"))) test(`${name}: Personas counts clients apart from the office but keeps its grant`, { timeout: 120_000, skip: !launch }, async (t) => {
  const company = await start();
  t.after(company.close);
  const browser = await launch();
  t.after(() => browser.close());
  await firstWeek(company);
  await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page, api, quiet }) => {
    const row = who => page.locator(".adp-row").filter({ hasText: who }), title = page.locator("#ok-admin-title");
    const { clients } = (await api("/api/admin/client-registry")).body;
    const { id: office } = (await api("/api/admin/client-registry", "POST", { name: "La oficina" })).body;
    const four = clients.filter(one => one.name !== "Café de la Plazuela").map(one => one.id);
    assert.equal(four.length, 4);
    const { version } = (await api("/api/admin/permisos")).body;
    const grant = async (name, clients) => ({ kind: "persona", user_id: await row(name).getAttribute("data-key"), app: "clientes", action: "leer", clients });
    const two = clients.filter(one => ["Librería Papel de Río", "Obrador Lumbre"].includes(one.name)).map(one => one.id);
    const changes = [await grant("Bea Soto", [...four, office]), await grant("Nora Vidal", two)];
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
    await page.reload();
    await row("Nora Vidal").getByText(/sin tres clientes, sin La oficina/).waitFor();
    await quiet();
    if (!wide) assert.equal(await title.count(), 0);
    await row("Bea Soto").getByRole("link").click();
    await title.filter({ hasText: "Bea no ve Café de la Plazuela" }).waitFor();
    assert.match(await page.locator(".adp-lin").innerText(), /Ve los otros cuatro, y La oficina\./);
    assert.equal(await page.getByRole("button", { name: "Quitar La oficina a Bea" }).isEnabled(), true);
    await page.goBack();
    await row("Nora Vidal").getByRole("link").click();
    await title.filter({ hasText: "Nora solo ve dos clientes" }).waitFor();
    assert.match(await page.locator(".adp-lin").innerText(), /No ve los otros tres\./);
    assert.equal(await page.getByRole("button", { name: "Dar La oficina a Nora" }).isEnabled(), true);
  });
});

for (const { name, context, launch } of browsers().filter(one => one.name.startsWith("chromium"))) test(`${name}: a person's history and the role that comes back with them`, { timeout: 120_000, skip: !launch }, async t => {
  const company = await start();
  t.after(company.close);
  const browser = await launch();
  t.after(() => browser.close());
  await firstWeek(company);
  const at = Date.now() + 1000;
  for (const [i, [actor, action]] of [[HUGO, "new_account_event"], ["bff:list", "user_created"], [HUGO, "email_cleared_unverified"], [HUGO, "email_set"]].entries()) {
    await company.db.run("INSERT INTO oiksys_identity_audit (at,actor,action,user_id) VALUES ($1,$2,$3,$4)", [at + i, actor, action, HUGO]);
  }
  await openOn(t, { browser, context, origin: company.address, path: "/equipo/?abre=" + HUGO, ready: ".adp-lately" }, async ({ page, api }) => {
    const latest = page.locator(".adp-lately");
    await latest.getByText("Se actualizó el correo de Hugo al entrar").waitFor();
    assert.deepEqual(await latest.locator("li > time + span").allTextContents(), [
      "Se actualizó el correo de Hugo al entrar", "Se quitó el correo de Hugo al entrar", "Quien lleva el servidor creó la cuenta de Hugo", "Hugo hizo un cambio",
    ]);

    const membership = "/api/admin/membership";
    assert.equal((await api(membership, "PUT", { user_id: HUGO, member_type: "client" })).status, 200);
    assert.equal((await api(membership)).body.people.find(one => one.user_id === HUGO).stored_role, "member");
    await page.reload();
    await page.getByRole("button", { name: "Pasar al equipo" }).click();
    const dialog = page.getByRole("dialog"), warning = dialog.getByText("Al guardar recuperará el puesto de Equipo y sus accesos personales.");
    await warning.waitFor();
    await dialog.getByRole("radio", { name: "De fuera del equipo" }).check();
    assert.equal(await warning.count(), 0);
    await dialog.getByRole("radio", { name: "Del equipo", exact: true }).check();
    await warning.waitFor();
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await page.locator(".adp-lin").filter({ hasText: /^Equipo\./ }).waitFor();
    assert.equal((await api(membership)).body.people.find(one => one.user_id === HUGO).stored_role, undefined);
  });
});

for (const { name, context, launch } of browsers()) test(`${name}: the switches of a person say what is saved, and each one changes only its own`, { timeout: 120_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const company = await start();
  t.after(company.close);
  const browser = await launch();
  t.after(() => browser.close());
  const { ANA } = await import("../test-support/tools.mjs"), { db } = company;
  const saved = async () => Object.fromEntries((await db.query("SELECT action, clients FROM permisos_persona WHERE user_id=$1 AND app='campaigns' ORDER BY action", [ANA])).map(({ action, clients }) => [action, clients]));
  // To upload without seeing: strange, and the server keeps it like that.
  for (const [action, clients] of [["leer", "[]"], ["editar", '"*"']]) await db.run("INSERT INTO permisos_persona VALUES ($1,'campaigns',$2,$3,'test',0) ON CONFLICT (user_id,app,action) DO UPDATE SET clients=excluded.clients", [ANA, action, clients]);
  const before = await saved();
  assert.deepEqual(before, { editar: '"*"', leer: "[]" });
  await openOn(t, { browser, context, origin: company.address, path: `/equipo/?abre=${ANA}`, ready: ".adp-opens" }, async ({ page }) => {
    const campaigns = page.locator('.adp-opens > li[data-key="campaigns"]'), one = (label) => campaigns.getByRole("switch", { name: label }), is = (label, on) => campaigns.locator(`[role="switch"][aria-checked="${on}"]:not([aria-busy])`).filter({ hasText: label }).waitFor();
    await campaigns.getByRole("button", { name: /^Cambiar/ }).click();
    await is("Ver las piezas", false);
    await is("Subir piezas y versiones", true);
    assert.equal(await one("Subir piezas y versiones").isEnabled(), true);
    // Given back, the first one brings nothing else with it.
    await one("Ver las piezas").click();
    const choose = page.getByRole("dialog");
    await choose.getByRole("radio", { name: /^Todos/ }).check();
    await choose.getByRole("button", { name: "Guardar" }).click();
    await is("Ver las piezas", true);
    await is("Aprobar o pedir cambios", false);
    assert.equal((await saved()).editar, before.editar);
    await campaigns.getByText("Si quitas «Ver las piezas», se quitan también las demás.").waitFor();
    await one("Ver las piezas").click();
    await is("Ver las piezas", false);
    await is("Subir piezas y versiones", false);
    // Their role gives nothing of it, so nothing apart from it is kept.
    assert.deepEqual(await saved(), {});
    assert.equal(await campaigns.getByText("Si quitas").count(), 0);
  });
});

test("turning a personal action back on requires a scope, even after reloading or with other unrestricted actions", { timeout: 120_000 }, async (t) => {
  const { launch, context } = browsers(["computer"])[0];
  if (!launch) return t.skip("Chromium is not installed");
  const company = await start();
  t.after(company.close);
  await firstWeek(company);
  const browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: company.address, path: `/equipo/?abre=${HUGO}`, ready: ".adp-opens" }, async ({ page, api, quiet }) => {
    const path = "/api/admin/permisos", { version } = (await api(path)).body;
    const cafe = (await api("/api/admin/client-registry")).body.clients.find(one => one.name === "Café de la Plazuela");
    const cases = [["campaigns", "aprobar", "Aprobar o pedir cambios"], ["adverts", "leer", "Ver anuncios"]];
    const own = (app, action, clients) => ({ kind: "persona", user_id: HUGO, app, action, clients });
    // The role gives all clients for other actions in campaigns, and nothing at all in adverts.
    const changes = [{ kind: "rol", role: "member", app: "adverts", action: "leer", clients: null }, ...cases.map(([app, action]) => own(app, action, [cafe.id]))];
    assert.equal((await api(path, "PUT", { version, changes })).status, 200);
    const writes = [], dialog = page.getByRole("dialog"), save = dialog.getByRole("button", { name: "Guardar" });
    page.on("request", request => { if (request.method() === "PUT" && request.url().endsWith(path)) writes.push(request.postDataJSON().changes); });
    for (const [app, action, name] of cases) {
      const row = page.locator(`.adp-opens > li[data-key="${app}"]`), toggle = checked => row.getByRole("switch", { name, checked });
      const reopen = async () => {
        await page.reload();
        await row.waitFor({ state: "attached" });
        if (!await row.isVisible()) await page.locator(".adp-rest > summary").click();
        await row.getByRole("button", { name: /^Cambiar/ }).click();
      };
      await reopen();
      await toggle(true).click();
      await toggle(false).waitFor();
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      await toggle(true).waitFor();
      assert.deepEqual(writes.splice(0), [[own(app, action, null)], [own(app, action, [cafe.id])]]);
      for (const reload of [false, true]) {
        await toggle(true).click();
        await toggle(false).waitFor();
        if (reload) await reopen();
        await toggle(false).click();
        await dialog.getByRole("radio", { name: /^Solo est/, checked: true }).waitFor();
        assert.equal(await dialog.getByRole("checkbox", { checked: true }).count(), 0);
        await save.click();
        await quiet();
        assert.deepEqual(writes.splice(0), [[own(app, action, null)]], "opening and submitting an empty choice give nothing");
        if (reload) await dialog.getByRole("radio", { name: /^Todos/ }).check();
        else await dialog.getByRole("checkbox", { name: cafe.name }).check();
        await save.click();
        await toggle(true).waitFor();
        assert.deepEqual(writes.splice(0), [[own(app, action, reload ? "*" : [cafe.id])]]);
      }
    }
  });
});
