// Clientes as a person uses it in the example agency, with the real registry behind: in Chromium and in WebKit (the
// engine of Safari), on a computer and on a phone. The clients of the registry are the same to read and to write.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { noBrowser, sameWork } from "../test-support/same-work.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

test("Inicio and the list of clients say the same to each person of the agency", { skip: noBrowser, timeout: 120_000 }, (t) => sameWork(t, demo.address, ["admin", "management", "studio", "paid", "accounts"]));

const client = (page, name) => page.locator(".ok-client", { hasText: name });
const back = async (page, wide) => { await (wide ? page.locator(".ok-panel-close").getByRole("button") : page.locator("[data-ok-back]")).click(); await page.waitForSelector(".ok-panel", { state: "detached" }); };

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-client, .ok-none" }, async (tools) => {
      // Each one starts with the clients of the example, whatever the one before did.
      assert.equal((await tools.api("/demo/restart", "POST", {})).status, 200);
      await tools.page.reload();
      await tools.page.waitForSelector(".ok-client");
      await use(tools);
    }));

    open("the list has the figures of each client, and says that they are invented", "/next/clientes/", async ({ page }) => {
      assert.equal(await page.locator(".ok-client").count(), 5);
      await page.waitForSelector(".ok-client-n");
      assert.match(await client(page, "Hotel Cala Surna").innerText(), /318/);
      assert.match(await client(page, "Academia Trazal").innerText(), /Sin anuncios/, "what is not known is not a zero");
      await page.getByText("Cifras simuladas").click();
      await page.locator(".ok-simulated p", { hasText: "inventadas" }).waitFor();
    });

    open("a client opens beside the list and going back finds everything as it was", "/next/clientes/", async ({ page, focused }) => {
      await page.getByLabel("Filtrar clientes").fill("cal");
      assert.equal(await page.locator(".ok-client").count(), 2);
      await client(page, "Panadería Calamiga").getByRole("link").click();
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      assert.equal(await page.locator("#ok-client-title").innerText(), "Panadería Calamiga");
      assert.match(await page.title(), /^Panadería Calamiga/);
      if (wide) {
        await client(page, "Hotel Cala Surna").getByRole("link").click();
        await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Hotel Cala Surna");
        await page.goBack();
        await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Panadería Calamiga");
      }
      await page.getByRole("combobox", { name: "Periodo" }).selectOption("last_7_days");
      await page.waitForFunction(() => /^4\d/.test(document.querySelector('[data-block="ads"] .ok-figures dd')?.textContent));
      await page.reload();
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      assert.equal(await page.getByRole("combobox", { name: "Periodo" }).inputValue(), "last_7_days", "the period is kept");
      await back(page, wide);
      assert.equal(await page.getByLabel("Filtrar clientes").inputValue(), "cal", "and the filter");
      assert.equal(await focused(), await client(page, "Panadería Calamiga").getAttribute("data-key"));
    });

    open("a new name survives loading the page again, and can be taken back", "/next/clientes/", async ({ page }) => {
      await client(page, "Gimnasio Ritmara").getByRole("link").click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: "Cambiar nombre" }).click();
      const field = page.getByLabel("Nombre del cliente");
      assert.equal(await field.inputValue(), "Gimnasio Ritmara");
      await field.fill("Ritmara Centro");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Ritmara Centro");
      await page.waitForSelector("dialog", { state: "detached" });
      await page.reload();
      await page.waitForFunction(() => document.querySelector("#ok-client-title")?.textContent === "Ritmara Centro");
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: "Cambiar nombre" }).click();
      await field.fill("Gimnasio Ritmara");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Ritmara Centro");
    });

    open("when somebody changed it first, the page says so and what was written is still there", "/next/clientes/", async ({ page, api }) => {
      await client(page, "Panadería Calamiga").getByRole("link").click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      await page.getByRole(wide ? "menuitem" : "button", { name: "Cambiar nombre" }).click();
      const field = page.getByLabel("Nombre del cliente");
      await field.fill("Horno Calamiga");
      await page.waitForFunction(() => !document.querySelector("dialog [type=submit]").disabled);
      const own = (await api("/api/admin/client-registry")).body.clients.find((one) => one.name === "Panadería Calamiga");
      assert.equal((await api("/api/admin/client-registry/" + own.id, "PATCH", { version: own.version, name: "Pan de Calamiga" })).status, 200);
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      assert.match(await page.getByRole("alert").innerText(), /ahora se llama «Pan de Calamiga»/);
      assert.equal(await field.inputValue(), "Horno Calamiga");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Horno Calamiga");
    });

    open("a new client is created, opened and archived, and archiving can be undone", "/next/clientes/", async ({ page }) => {
      // What another engine created is archived, and its name is still taken.
      const alba = `Flores de Alba ${name}`;
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await page.getByRole("button", { name: "Crear cliente" }).click();
      assert.match(await page.getByRole("alert").innerText(), /Escribe el nombre/);
      await page.getByLabel("Nombre del cliente").fill(alba);
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await page.waitForFunction((title) => document.querySelector("#ok-client-title")?.textContent === title, alba);
      for (const again of [true, false]) {
        await page.getByRole("button", { name: "Más acciones" }).click();
        await page.getByRole(wide ? "menuitem" : "button", { name: "Archivar" }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
        await client(page, alba).waitFor({ state: "detached" });
        if (!again) break;
        await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
        await page.waitForFunction((title) => document.querySelector("#ok-client-title")?.textContent === title, alba);
      }
    });

    open("a client taken from somebody who does nothing leaves when they come back to the tab", "/next/clientes/", async ({ page }) => {
      await page.locator(".ok-row-main").first().click();
      const name = await page.locator("#ok-client-title").innerText();
      await page.route("**/api/bff/v1/my-clients", async (route) => { const answer = await route.fetch(), body = await answer.json(); await route.fulfill({ response: answer, json: { ...body, clients: body.clients.filter((one) => one.name !== name) } }); });
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.getByText("No encontramos ese cliente").waitFor();
      assert.equal(await page.getByText(name).count(), 0);
    });

    open("the page of a client says which to-dos nobody has and which messages nobody has answered", "/next/clientes/", async ({ page, api }) => {
      await api("/api/work/v1/todos", "POST", { request_id: "00000000-0000-4000-8000-0000000000a1", title: "Llamar por el cartel", client_id: await client(page, "Óptica Nortelia").getAttribute("data-key"), due: null, assignee_id: null });
      await client(page, "Óptica Nortelia").getByRole("link").click();
      assert.match(await page.locator('[data-block="todos"] li', { hasText: "Llamar por el cartel" }).innerText(), /Sin asignar/);
      await page.getByLabel("Añadir un pendiente").fill("Pedir las fotos");
      await page.getByText("Se guarda en OikSys, no en Plane").waitFor();
      const rows = page.locator('[data-block="reception"] li');
      await rows.first().waitFor();
      const messages = await rows.allInnerTexts();
      assert.ok(messages.every((one) => /Contestado|Sin contestar/.test(one)), messages.join(" | "));
    });

    open("the blocks of a client stay where they are first seen", "/next/clientes/", async ({ page }) => {
      await page.evaluate(() => {
        const seen = globalThis.seen = {}, look = () => { for (const one of document.querySelectorAll("[data-block]")) { const top = Math.round(one.getBoundingClientRect().top + scrollY), all = seen[one.dataset.block] ??= []; if (one.offsetHeight && all.at(-1) !== top) all.push(top); } requestAnimationFrame(look); };
        look();
      });
      await client(page, "Panadería Calamiga").getByRole("link").click();
      await page.waitForFunction(() => document.querySelectorAll("[data-block]").length > 3 && !document.querySelector("[data-block][aria-busy]"));
      const tops = await page.evaluate(() => new Promise((done) => { setTimeout(() => done(globalThis.seen), 300); }));
      assert.deepEqual(Object.entries(tops).filter(([, all]) => all.length > 1), []);
    });

    open("a block that fails says it beside the others, and can be asked again", "/next/clientes/", async ({ page }) => {
      let down = true;
      await page.route("**/api/anuncios/v1/clients/*/crm?*", (route) => (down ? route.fulfill({ status: 503, body: "{}" }) : route.continue()));
      await client(page, "Hotel Cala Surna").getByRole("link").click();
      const crm = page.locator('[data-block="crm"]');
      assert.match(await crm.getByRole("alert").innerText(), /no responde/);
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      down = false;
      await crm.getByRole("button", { name: "Reintentar" }).click();
      await crm.locator("table").waitFor();
    });

    open("an open client asks only for what is its own, and the list for the rest of Inicio when it is back", "/next/clientes/", async ({ page, origin }) => {
      const asked = [], besideNames = /^\/api\/(sections\/(plan|paid|notifications)$|sections\/studio(\?mine=1)?$|inicio\/avisos|work\/v1\/later|anuncios\/v1\/clients(\/totals\?.*)?$)/;
      page.on("request", (one) => { const { pathname, search } = new URL(one.url()); if (pathname.startsWith("/api/")) asked.push(pathname + search); });
      const href = await client(page, "Panadería Calamiga").getByRole("link").getAttribute("href");
      await page.goto("about:blank");
      asked.length = 0;
      await page.goto(new URL(href, origin + "/next/clientes/").href);
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      await page.waitForLoadState("networkidle");
      assert.deepEqual(asked.filter((one) => besideNames.test(one)), []);
      assert.ok(asked.length <= 15, `an open client asks ${asked.length} times: ${asked.join(" ")}`);
      asked.length = 0;
      await back(page, wide);
      await page.waitForSelector(".ok-client-n");
      await page.waitForLoadState("networkidle");
      assert.ok(asked.some((one) => besideNames.test(one)), "now it says what Inicio says");
      assert.ok(asked.length <= 13, `the list asks ${asked.length} times: ${asked.join(" ")}`);
    });

    open("a role without the registry has no button, and one without an application has no block", "/next/clientes/?rol=accounts", async ({ page }) => {
      assert.equal(await page.getByRole("button", { name: "Nuevo cliente" }).count(), 0);
      await client(page, "Hotel Cala Surna").getByRole("link").click();
      await page.waitForSelector("#ok-client-title");
      await page.getByRole("button", { name: "Más acciones" }).click();
      // A menu on a computer and a panel on a phone.
      const choices = page.locator('.ok-menu-list [role="menuitem"], .ok-choices-list button');
      await choices.filter({ visible: true }).first().waitFor();
      // The reference tells two clients of the same name apart: it is read here, and copied.
      const own = new URL(page.url()).searchParams.get("cliente");
      assert.deepEqual((await choices.filter({ visible: true }).allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim()), ["Copiar enlace", `Copiar referencia ${own}`]);
    });
  });
}
