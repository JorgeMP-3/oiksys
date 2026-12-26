// The first thing an owner does in a company just installed, on screen: add a client from Inicio. Registering it does not
// let anybody see it, so both pages say so, and say where that permission is given. The browser test
// (tests/just-installed.test.mjs) and the rehearsal of an installation (deploy/server/test/accounts.mjs) do it alike.
import assert from "node:assert/strict";

const CLIENTS = "/next/clientes/", PERMISSIONS = "/equipo/#permisos", said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();

/**
 * @param {object} page  of an owner, in Inicio, before there is any client
 * @param {{ origin: string, name: string, step?: (label: string) => void }} o
 */
export async function firstClient(page, { origin, name, step = () => {} }) {
  const start = page.locator("#ok-g-start + ul"), none = page.locator(".ok-none"), seen = page.locator(".ok-client").getByText(name, { exact: true });
  const go = async (path, ready) => { await page.goto(origin + path); await ready.waitFor(); };
  step("add the first client from Inicio");
  await start.waitFor();
  assert.match(await said(start), /^Añade tu primer cliente/);
  await start.getByRole("link").click();
  await page.waitForURL("**" + CLIENTS);
  await none.waitFor();
  assert.match(await said(none), /^Todavía no hay clientes/);
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await page.getByLabel("Nombre del cliente").fill(name);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await page.locator(".ok-done-problem").waitFor();

  // As they come back, on another day too: neither page asks for the first one again, nor says that there is none.
  step("read in Clientes and in Inicio why it is not there");
  await go(CLIENTS, none);
  assert.match(await said(none), /^Hay un cliente y no lo ves No tienes permiso para verlo\. Dátelo en Administración, en «Permisos», por rol o por persona\./);
  assert.equal(await none.getByRole("link").getAttribute("href"), PERMISSIONS);
  await go("/next/", start);
  assert.match(await said(start), /^Hay un cliente y no lo ves/);
  assert.equal(await page.getByText("Añade tu primer cliente").count(), 0);
  const [whole, lines] = await start.locator(".ok-row-context > span").evaluate((one) => [one.scrollWidth <= one.clientWidth, Math.round(one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight))]);
  assert.ok(whole && lines <= 3, `what to do is read to the end, and not in a narrow column: ${lines} lines`);

  step("give the permission where Inicio says, and see the client");
  await start.getByRole("link").click();
  await page.waitForURL("**" + PERMISSIONS);
  const panel = page.locator("[data-permisos]");
  await panel.locator("#perm-rol-clientes-leer").selectOption("all");
  await panel.getByRole("button", { name: "Guardar 1 cambio" }).click();
  await panel.getByText(/Guardado y registrado/).waitFor();
  await go(CLIENTS, seen);
  await go("/next/", seen);
}
