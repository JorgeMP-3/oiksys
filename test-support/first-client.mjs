// The first owner can add a client from Inicio and confirm what is known of it without visiting Administración. The browser test
// (tests/just-installed.test.mjs) and the rehearsal of an installation (deploy/server/test/accounts.mjs) do it alike.
import assert from "node:assert/strict";

const CLIENTS = "/next/clientes/", said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();

/** Gives a permission to whoever is open in Administración, for all the clients or for the ones that are named. `actions`: besides the first one, which is already chosen. */
export async function givePermission(page, thing, clients = null, actions = []) {
  const asked = page.locator("dialog[open]");
  await page.locator(".ok-panel").getByRole("button", { name: "Dar un permiso" }).click();
  await asked.getByRole("combobox", { name: "Qué" }).selectOption({ label: thing });
  for (const name of actions) await asked.getByRole("checkbox", { name, exact: true }).check();
  await asked.getByRole("radio", { name: clients ? /^Solo est/ : /^Tod[oa]s/ }).check();
  for (const name of clients ?? []) await asked.getByRole("checkbox", { name }).check();
  await asked.getByRole("button", { name: "Dar un permiso" }).click();
  await page.locator(".ok-done").waitFor();
}

/**
 * @param {object} page  of an owner, in Inicio, before there is any client
 * @param {{ origin: string, name: string, step?: (label: string) => void, capture?: (page: object, kind: string) => Promise<void> }} o
 */
export async function firstClient(page, { origin, name, step = () => {}, capture }) {
  const start = page.locator("#ok-g-start + ul"), none = page.locator(".ok-none"), seen = page.locator(".ok-client, .ok-theirs li").getByText(name, { exact: true }); // In Clientes and in Inicio.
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
  // On a phone the newly opened client covers the list.
  await page.locator("#ok-client-title", { hasText: name }).waitFor();
  assert.equal(await page.locator(".ok-done-problem").count(), 0);
  step("find the client on both pages and open it");
  await go(CLIENTS, seen);
  await go("/next/", seen);
  assert.equal(await start.count(), 0);
  await capture?.(page, "first-home");
  await seen.click();
  step("write and confirm the first thing known of the client");
  const block = page.locator('[data-block="context"]'), ask = page.locator(".ok-ask");
  await block.getByRole("button", { name: "Escribir", exact: true }).click();
  await ask.locator("input").fill("Cómo paga");
  await ask.locator("textarea").fill("A 30 días.");
  await ask.getByRole("button", { name: "Guardar", exact: true }).click();
  await ask.waitFor({ state: "detached" });
  await block.getByRole("button", { name: "Confirmar: Cómo paga", exact: true }).click();
  const confirmed = block.getByText("Confirmado", { exact: true });
  await confirmed.waitFor();
  await page.reload();
  await confirmed.waitFor();
  assert.match(await said(block), /Cómo paga.*A 30 días\./);
  // The owner cannot answer their own question. Nobody else has been given this client yet.
  await block.locator(".ok-known-alone").waitFor();
  assert.equal(await block.getByRole("button", { name: "Preguntar", exact: true }).count(), 0);
  await capture?.(page, "first-client");
  await go("/next/", seen);
}
