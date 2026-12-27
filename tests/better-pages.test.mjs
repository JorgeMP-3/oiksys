// The changes of the sample «antes y después» (deploy/better) on screen, with a source that takes long. Their switches are
// put in the page as the door of the sample does it. The rules, without a browser, are in tests/better-slow.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import proposals from "../deploy/better/proposals.mjs";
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
      // What comes now waits behind the line of what is new, which openOn presses.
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

    open("whoever chose a client can go back to all of them when nothing of the others is left, and the choice ends with the last thing of theirs", "/next/", ".ok-row", async ({ page }) => {
      const own = (name, n) => Array.from({ length: n }, (_, i) => ({ id: `${name}-${i}`, revision: 1, title: `${name} ${i}`, client: { id: "cl_" + name.toLowerCase().padStart(26, "0"), name }, due: null, can: ["done"] }));
      let items = [...own("Uno", 2), ...own("Dos", 6)];
      await page.route(/\/api\/(sections|reception|inicio|agentes)\//, (route) => route.fulfill({ status: 404, json: { error: { code: "not_found" } } }));
      await page.route("**/api/work/v1/todos", (route) => route.fulfill({ json: { schema_version: "oiksys-work.v1", items } }));
      await turnOn(page, "filter");
      await page.reload();
      const choose = page.locator(".ok-whose select"), titles = page.locator(".ok-row b"), count = page.locator('[data-ok-view="mine"] [data-ok-view-count]');
      const again = async (next) => { items = next; await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); };
      await choose.waitFor({ state: "attached" });
      await choose.selectOption({ label: "Uno (2)" });
      await page.locator('[data-ok-view="arrived"]').click();
      await page.locator('[data-ok-view="mine"]').click();
      assert.deepEqual([await choose.locator("option:checked").innerText(), await titles.count()], ["Uno (2)", 2], "looking at the notices does not take the choice away");
      await again(own("Uno", 2));
      await page.waitForFunction(() => document.querySelectorAll(".ok-whose option").length === 2);
      assert.deepEqual(await choose.locator("option").allInnerTexts(), ["Todos los clientes", "Uno (2)"], "it says that a client is chosen, and how to see all of them");
      await again(own("Dos", 6));
      await titles.getByText("Dos 5").waitFor();
      await again([...own("Uno", 2), ...own("Dos", 6)]);
      await choose.waitFor({ state: "attached" });
      assert.deepEqual([await choose.inputValue(), await titles.count(), await count.innerText()], ["", 8, "8"], "it does not come back by itself");
    });

    open("the change that the guide leaves half written opens its form, and there «Aprobar» is not", "/next/estudio/", ".ok-row", async ({ page }) => {
      const [, path, , [key, text]] = proposals.find(({ id }) => id === "write").go;
      await turnOn(page, "write");
      // As the guide writes it (guide.js), for whoever is signed in here.
      await page.evaluate(([own, text]) => sessionStorage.setItem(`ok:draft:${JSON.parse(document.getElementById("ok-data").textContent).person.id}:${own}`, text), [key.slice(key.indexOf(":") + 1), text]);
      await page.goto(new URL(path, demo.address).href);
      const panel = page.locator(".ok-panel");
      await panel.locator("textarea").waitFor();
      assert.deepEqual([await panel.locator("textarea").inputValue(), await panel.getByRole("button", { name: /^Aprobar/ }).count()], [text, 0]);
    });

    open("what has been classified is said with its client and its title, and nothing goes over it", "/next/", ".ok-row", async ({ page }) => {
      await turnOn(page, "said");
      await page.reload();
      const row = page.locator(".ok-row", { has: page.getByRole("button", { name: /^Clasificar/ }) }).first(), classify = row.getByRole("button", { name: /^Clasificar/ });
      // It may come after the rest, behind the line of what is new.
      await classify.click({ trial: true });
      const title = await row.locator("b").innerText();
      await classify.click();
      await page.locator(".ok-pick").first().click();
      await page.locator(".ok-panel-do").getByRole("button", { name: /^Clasificar/ }).click();
      const done = page.locator(".ok-done");
      await done.getByRole("link", { name: "Ver ficha" }).waitFor();
      assert.ok((await done.innerText()).replaceAll("\u00a0", " ").includes(title.replaceAll("\u00a0", " ")));
      for (const size of ["100%", "130%"]) {
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, size);
        assert.deepEqual(await done.evaluate((one) => {
          const parts = [...one.querySelectorAll("b, :scope > p:first-child > span, :scope > div > *")].map((part) => [part.textContent, part.getBoundingClientRect()]).filter(([, box]) => box.width);
          return parts.flatMap(([name, a], i) => parts.slice(i + 1).filter(([, b]) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map(([other]) => `${name} × ${other}`));
        }), [], size);
      }
      // The next browser asks the same company: the message goes back to where it was.
      await done.getByRole("button", { name: "Deshacer" }).click();
      await classify.waitFor();
    });
  });
}
