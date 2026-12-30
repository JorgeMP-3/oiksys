// The same query for two people in a company just installed. One sees the current text, the other a previous confirmation.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await justInstalled({ after });
const { OWNER, ANA } = await import("../test-support/tools.mjs");
const line = "La dirección de entrega está en la última página del albarán.";
const long = "Llegan los martes. ".repeat(95);
const names = ["Río Claro", "Taller de Papel"];

async function prepare(api) {
  const request = async (path, method, data, expected = 200) => {
    const { status, body } = await api(path, method, data);
    assert.equal(status, expected, path);
    return body;
  };
  const clients = [];
  for (const name of names) clients.push((await request("/api/admin/client-registry", "POST", { name }, 201)).id);
  async function give(person, ids) {
    const path = "/api/admin/permisos", { version } = await request(path, "GET");
    const grants = ["clientes.leer", "context.leer", ...(person === OWNER ? ["context.editar", "context.confirmar"] : [])];
    const changes = grants.map(pair => {
      const [app, action] = pair.split(".");
      return { kind: "persona", user_id: person, app, action, clients: ids };
    });
    await request(path, "PUT", { version, changes });
  }
  await give(OWNER, clients);
  for (const client of clients) {
    const base = `/api/bff/v1/clients/${client}/context/`, path = base + randomUUID();
    await request(base + randomUUID(), "PUT", { version: 0, title: "Otros datos", text: long });
    await request(path, "PUT", { version: 0, title: "Envíos", text: long + line });
    if (client === clients[1]) {
      await request(path + "/confirm", "POST", { version: 1 });
      await request(path, "PUT", { version: 1, title: "Ahora", text: long });
    }
  }
  await give(OWNER, [clients[0]]);
  await give(ANA, [clients[1]]);
  return clients;
}

for (const { name, launch, context, wide } of browsers()) test(`${name}: one press opens the matching passage of the only client this person can read`,
  { skip: launch ? false : "the engine is not installed", timeout: 120_000 }, async t => {
    const company = await start();
    t.after(company.close);
    const browser = await launch();
    t.after(() => browser.close());
    let clients;
    for (const [i, who] of ["dueno", "empleado"].entries()) {
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async ({ page, api }) => {
        clients ??= await prepare(api);
        if (wide) await page.keyboard.press("Control+k");
        else await page.locator("[data-ok-search-open]").tap();
        const input = page.getByRole("combobox");
        await input.fill("direccion envios");
        const option = page.locator(".ok-search-option");
        await option.first().waitFor();
        assert.equal(await option.count(), 1);
        assert.equal(await option.locator("b").innerText(), "Envíos. " + line);
        assert.equal(await option.locator("small").innerText(), (i ? "Lo último confirmado de " : "Lo que sabemos de ") + names[i]);
        assert.ok(await page.locator(".ok-search-panel").evaluate(node => node.scrollWidth <= node.clientWidth));
        if (wide) await input.press("Enter");
        else await option.tap();
        const match = page.locator(".ok-known mark");
        await match.waitFor();
        assert.equal(new URL(page.url()).searchParams.get("cliente"), clients[i]);
        assert.equal(await match.innerText(), "dirección");
        assert.equal(await match.evaluate(node => Boolean(node.closest(".ok-known-before"))), i === 1);
        assert.ok(await match.evaluate(node => {
          const { left, top, width, height } = node.getBoundingClientRect();
          return document.activeElement === node && document.elementFromPoint(left + width / 2, top + height / 2) === node;
        }), "the word has focus and is in view without scrolling");
      });
    }
  });
