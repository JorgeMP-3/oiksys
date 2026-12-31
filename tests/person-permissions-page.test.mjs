// What one person can do in one application, from their own page: each action is shown as it is saved, because none implies another
// (oiksys.permisos.v1), and taking the first away takes with it the ones they have, which is said before.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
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
    await title.filter({ hasText: "Nora no ve tres clientes" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Dar La oficina a Nora" }).isEnabled(), true);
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
