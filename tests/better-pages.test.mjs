// The changes of the sample «antes y después» (deploy/better) on screen, with a source that takes long. Their switches are
// put in the page as the door of the sample does it. The rules, without a browser, are in tests/better-slow.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

const turnOn = (page, ids) => page.route("**/next/**", async (route) => {
  if (route.request().resourceType() !== "document") return route.fallback();
  const response = await route.fetch(), body = (await response.text()).replace(/<html\b/, `<html data-ok-better="${ids}"`).replace("</head>", '<link rel="stylesheet" href="/_frame/v1/better.css"></head>');
  return route.fulfill({ response, body });
});
/** Every answer of this address waits until it is let go. */
const hold = async (page, url) => { let go; const held = new Promise((done) => { go = done; }); await page.route(url, async (route) => { await held; await route.fallback(); }); return go; };
/** Whether this was ever on screen, however short: it is asked at the end. */
const watch = (page, text) => page.addInitScript((text) => { globalThis.ever = false; new MutationObserver(() => { globalThis.ever ||= Boolean(document.body?.textContent.includes(text)); }).observe(document, { childList: true, characterData: true, subtree: true }); }, text);

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));

    open("the page of a client never says that there is nothing, nor that a part is all, while something has not answered", "/next/clientes/", ".ok-client", async ({ page }) => {
      await page.locator(".ok-client", { hasText: "Óptica Nortelia" }).getByRole("link").click();
      await page.waitForSelector(".ok-panel.is-client");
      const go = await hold(page, "**/api/sections/plan*"), block = page.locator('[data-block="todos"]'), reading = block.getByText("Todavía se está leyendo lo que te toca. Puede faltar algo aquí.");
      await turnOn(page, "client");
      await watch(page, "Nada pendiente, ni tuyo ni del equipo.");
      await page.reload();
      await reading.waitFor();
      assert.equal(await block.getAttribute("aria-busy"), "true");
      go();
      await block.getByText("Decidir con Cuentas si se para el vídeo de Cendal").waitFor();
      await reading.waitFor({ state: "detached" });
      assert.deepEqual([await block.getAttribute("aria-busy"), await page.evaluate(() => globalThis.ever)], [null, false]);
    });

    open("Inicio says that it is still reading where it says what goes first and whose, and then a client can be chosen", "/next/", ".ok-row", async ({ page }) => {
      const go = await hold(page, "**/api/sections/plan*"), line = page.locator(".ok-list-area > section").first(), choose = line.getByRole("combobox");
      await turnOn(page, "first filter");
      await page.reload();
      await line.getByText("Leyendo el resto…").waitFor();
      assert.equal(await choose.count(), 0);
      go();
      await page.locator(".is-late").waitFor();
      await page.locator(".is-late").getByRole("button").click();
      await choose.waitFor({ state: "attached" });
      assert.equal(await line.getByText("Leyendo el resto…").count(), 0);
    });

    open("two clients with the same name are two in the list to choose from, and the tab counts the one that is chosen", "/next/", ".ok-row", async ({ page }) => {
      const twin = (id, n) => ({ id: `twin-${n}`, revision: 1, title: `Pendiente ${n}`, client: { id, name: "Hotel Gemelo" }, due: null, can: ["done"] }), [one, two] = ["a", "b"].map((end) => "cl_" + end.padStart(26, "0"));
      await page.route("**/api/work/v1/todos", (route) => route.fulfill({ json: { schema_version: "oiksys-work.v1", items: [twin(one, 1), twin(two, 2), twin(two, 3)] } }));
      await turnOn(page, "filter");
      await page.reload();
      const choose = page.locator(".ok-whose select");
      await choose.waitFor({ state: "attached" });
      assert.deepEqual(await choose.locator("option", { hasText: "Hotel Gemelo" }).evaluateAll((all) => all.map(({ value, text }) => [value, text])), [[one, "Hotel Gemelo (1)"], [two, "Hotel Gemelo (2)"]]);
      await choose.selectOption(two);
      assert.deepEqual([await page.locator(".ok-row b").allInnerTexts(), await page.locator('[data-ok-view="mine"] [data-ok-view-count]').innerText()], [["Pendiente 2", "Pendiente 3"], "2"]);
    });
  });
}
