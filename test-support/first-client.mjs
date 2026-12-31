// The first owner can add a client from Inicio and confirm what is known of it without visiting Administración. The browser test
// (tests/just-installed.test.mjs) and the rehearsal of an installation (deploy/server/test/accounts.mjs) do it alike.
import assert from "node:assert/strict";

const CLIENTS = "/next/clientes/", said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();

/** Gives a permission to whoever is open in Administración, for all the clients or for the ones that are named. `actions`: besides the first one, which goes always. */
export async function givePermission(page, thing, clients = null, actions = []) {
  const asked = page.locator("dialog[open]"), done = page.locator(".ok-done"), said = async () => { await done.waitFor(); await page.locator(".adp-switch[aria-busy=true]").first().waitFor({ state: "detached" }); };
  const some = async () => {
    await asked.getByRole("radio", { name: clients ? /^Solo est/ : /^Tod[oa]s/ }).check();
    for (const ticked = asked.locator(".adm-clients input:checked"); await ticked.count();) await ticked.first().uncheck();
    for (const name of clients ?? []) await asked.getByRole("checkbox", { name }).check();
    await asked.getByRole("button", { name: "Guardar" }).click();
    await asked.waitFor({ state: "detached" });
    await done.waitFor();
  };
  if (thing === "Clientes") { await page.getByRole("button", { name: "Cambiar la lista" }).click(); return some(); }
  const line = page.locator(".adp-opens > li").filter({ hasText: thing }), rest = page.locator(".adp-rest > summary").first();
  if (!await line.getByRole("button", { name: /^Cambiar/ }).isVisible()) await rest.click();
  if (await line.getAttribute("data-open") === null) await line.getByRole("button", { name: /^Cambiar/ }).click();
  // No action brings another with it: to see it goes first, and then each one that was asked for.
  for (const name of [await line.getByRole("switch").first().innerText(), ...actions]) {
    const own = line.getByRole("switch", { name, exact: true });
    if (await own.getAttribute("aria-checked") === "false") {
      const choose = await own.getAttribute("aria-haspopup") === "dialog";
      await own.click();
      if (choose) await some(); else await said();
      await line.locator(`.adp-switch[aria-checked=true]`, { hasText: name }).waitFor();
      continue;
    }
    if (clients) { await line.locator(".adp-switches > div", { has: page.locator(".adp-switch", { hasText: name }) }).getByRole("button", { name: "Elegir clientes" }).click(); await some(); }
  }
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
  const block = page.locator('[data-block="context"]'), title = "Cómo pagan", words = "A 30 días.";
  await block.getByRole("button", { name: title, exact: true }).click();
  assert.equal(await block.getByLabel("Título", { exact: true }).inputValue(), title);
  await block.getByLabel("Apunta algo que haya que saber").fill(words);
  await block.getByRole("button", { name: "Guardar", exact: true }).click();
  const note = block.getByRole("listitem", { name: title, exact: true });
  await note.getByText(words, { exact: true }).waitFor();
  await note.getByRole("button", { name: "Confirmar: " + title, exact: true }).click();
  const confirmed = note.getByText("Lo confirmaste hoy", { exact: true });
  await confirmed.waitFor();
  await page.reload();
  await confirmed.waitFor();
  assert.equal(await note.getByText(words, { exact: true }).count(), 1);
  // The owner cannot answer their own question. Nobody else has been given this client yet.
  await block.locator(".ok-known-alone").waitFor();
  assert.equal(await block.getByRole("button", { name: "Preguntar", exact: true }).count(), 0);
  await capture?.(page, "first-client");
  await go("/next/", seen);
}
