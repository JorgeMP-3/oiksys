// The workshop starts with no application grants. An owner can issue the first one from its local panel.
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("a standalone owner can grant an application without a menu its first client and action", { timeout: 90000 }, async t => {
  const dir = await tempDir(t, "workshop-application-");
  await cp("deploy/workshop", dir, { recursive: true });
  const file = join(dir, "roles.json");
  const matrix = JSON.parse(await readFile(file, "utf8"));
  matrix.applications = { cita: { roles: ["carpentry"] } };
  await writeFile(file, JSON.stringify(matrix));
  await put(dir, "cita", { ...manifest, interfaz: { menu: false } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  t.after(() => { delete process.env.OIKSYS_INSTALLATION_DIR; });
  const { startWorkshop } = await import("../deploy/workshop/server.mjs");
  const workshop = await startWorkshop({ port: 0 });
  t.after(() => workshop.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  const employee = await browser.newPage({ baseURL: workshop.address });
  await employee.goto("/__entrar?quien=empleado");
  const clients = async () => (await (await employee.request.get("/api/bff/v1/my-clients")).json()).clients;
  const permissions = async () => {
    const { apps } = await (await employee.request.get("/api/bff/v1/my-permissions")).json();
    return apps.find(app => app.id === "cita").actions;
  };
  const initial = await clients();
  assert.equal(initial.length, 1);
  assert.equal(initial[0].directory_only, true);
  const none = { all: false, clients: [] };
  assert.deepEqual(await permissions(), { leer: none, confirmar: none });

  const owner = await browser.newPage({ baseURL: workshop.address });
  owner.setDefaultTimeout(10000);
  await owner.goto("/");
  await owner.goto("/equipo/?ver=puestos&abre=carpentry");
  const panel = owner.locator(".ok-panel"), dialog = owner.locator("dialog[open]"), pick = (name) => dialog.getByLabel(name, { exact: true });
  assert.doesNotMatch(await panel.innerText(), /Plane|Anuncios|CRM|Tableros|Citas/);
  await panel.getByRole("button", { name: "Dar un permiso" }).click();
  const thing = dialog.locator("select");
  await thing.waitFor();
  const things = await thing.locator("option").allInnerTexts();
  assert.ok(things.includes("Citas"));
  assert.doesNotMatch(things.join(" "), /Plane|Anuncios|CRM|Tableros/);
  await thing.selectOption({ label: "Citas" });
  assert.deepEqual(await dialog.getByRole("group", { name: "Qué puede hacer" }).getByRole("checkbox").count(), 2);
  assert.equal(await pick("Editar").count(), 0);
  assert.equal(await pick(initial[0].name).isChecked(), false);
  await pick(initial[0].name).check();
  await dialog.getByRole("button", { name: "Dar un permiso" }).click();
  await owner.getByText("Permiso dado").waitFor();
  await panel.getByText("Citas", { exact: true }).waitFor();
  assert.deepEqual(await permissions(), { leer: { all: false, clients: [initial[0].id] }, confirmar: none });
  assert.deepEqual(await clients(), initial);

  // The log shows what has just been done, without reloading.
  await owner.locator('[data-ok-view="record"]').click();
  await owner.locator(".adm-entry").filter({ hasText: "Citas" }).first().waitFor();

  // Mi perfil of the employee: the clients they were given, by name, and no application this company does not have.
  await employee.goto("/next/perfil/?ver=permisos");
  const own = employee.locator(".ok-panel"), place = own.locator(".is-places li").filter({ hasText: "Citas" });
  await place.waitFor();
  assert.match(await place.textContent(), /Leer/);
  assert.doesNotMatch(await place.textContent(), /Confirmar/);
  assert.ok((await place.locator("details").textContent()).includes(initial[0].name));
  assert.doesNotMatch(await own.textContent(), /Plane|Anuncios|CRM|Tableros|MCP/);

  // They put their menu in order here too, and the page's follows it; there are no keys nor Plane to speak of.
  await employee.goto("/next/perfil/?ver=menu");
  const names = () => employee.locator("nav.ok-menu").first().locator("a span").allTextContents(), before = await names();
  assert.deepEqual(before.slice(0, 2), ["Inicio", "Clientes"]);
  await own.getByRole("button", { name: "Quitar Clientes del menú" }).click();
  await own.getByRole("button", { name: "Guardar", exact: true }).click();
  await employee.getByText("Tu menú, guardado").waitFor();
  await employee.waitForFunction(() => ![...document.querySelectorAll("nav.ok-menu a span")].some((one) => one.textContent === "Clientes"));
  await own.getByRole("button", { name: "Volver al de tu puesto" }).click();
  await employee.waitForFunction((was) => [...document.querySelector("nav.ok-menu").querySelectorAll("a span")].map((one) => one.textContent).join() === was, before.join());
  assert.equal(await employee.locator(".ok-row-main[href*='ver=claves'], .ok-row-main[href*='ver=plane'], .ok-row-main[href*='ver=asistente']").count(), 0);

  // A link kept from the previous interface goes to its page here too (local-home.js), and Inicio alone stays.
  for (const [kept, page] of [["/shell/#perfil", "/next/perfil/"], ["/movil/?pwa=1#cliente", "/next/clientes/"], ["/shell/", "/next/"]]) {
    await employee.goto(kept);
    await employee.waitForURL(workshop.address + page);
    await employee.locator(":is(.ok-menu, .ok-topnav) a").first().waitFor();
  }
});
