// Where Inicio and a client lead, in the whole example agency: a person follows each link and finds what it said. In
// Chromium and in WebKit (the engine of Safari), on a computer and on a phone.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));

    open("every link of Inicio, in its two views, opens a page that is there", "/next/?rol=admin", ".ok-row", async ({ page, origin }) => {
      const found = new Map();
      for (const view of ["", "?ver=llegado"]) {
        await page.goto(`${origin}/next/${view}`);
        await page.waitForSelector(".ok-row");
        await page.waitForLoadState("networkidle");
        for (const [text, href] of await page.locator("#ok-main a[href]").evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.href]))) if (href.startsWith(origin)) found.set(href.split("#")[0], text);
      }
      const answers = await page.evaluate((links) => Promise.all(links.map(async (href) => [href, (await fetch(href)).status])), [...found.keys()]);
      assert.ok(answers.some(([href]) => href.endsWith("/reception/")), "a conversation is one of them");
      assert.deepEqual(answers.filter(([, status]) => status !== 200), []);
    });

    open("a signal of Paid Media leads to its own list, with what it said: in Piezas or in Resumen, the second entry of their menu", "/next/?rol=paid", ".ok-row", async ({ page }) => {
      assert.deepEqual(await page.locator(wide ? ".ok-side nav a" : ".ok-bar a").evaluateAll((links) => links.slice(0, 2).map((link) => link.getAttribute("href"))), ["/next/", "/next/paid-media/"]);
      const lists = [["ready:pieces", "Abrir", /\/next\/estudio\/\?paso=publicar$/, () => page.locator("main")],
        ["ads:", "Ver en Resumen", /\/next\/paid-media\/#ok-b-alerts$/, () => page.locator("section", { has: page.locator("#ok-b-alerts") }).last()]];
      for (const [key, label, address, where] of lists) {
        await page.goto(new URL("/next/", page.url()).href);
        await page.locator(`[data-key^="${key}"]`).getByRole("button", { name: "Ver" }).click();
        const names = (await page.locator(".ok-panel li b").allInnerTexts()).map((name) => name.trim());
        assert.ok(names.length, key);
        await page.locator(".ok-panel-do").getByRole("link", { name: label, exact: true }).click();
        await page.waitForURL(address);
        for (const name of names) await where().getByText(name).first().waitFor();
      }
    });

    open("«Equipo» in Piezas: who has what, and each name opens their pieces", "/next/estudio/?rol=admin", "[data-ok-view=team]", async ({ page }) => {
      await page.locator("[data-ok-view=team]").click();
      await page.waitForURL(/\?vista=equipo$/);
      const person = page.locator(".pz-person").getByRole("link").first();
      await person.waitFor();
      assert.equal(await page.locator(".pz-path").filter({ visible: true }).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const who = await person.locator("b").innerText();
      await person.click();
      await page.waitForURL(/\?(persona=|mias=1)/);
      await page.locator(".ok-row", { hasText: who }).first().waitFor();
    });

    open("what the search finds opens what it says: a piece, and the pieces of a person", "/next/clientes/?rol=admin", ".ok-client", async ({ page, origin }) => {
      const { work_item: piece, assignees: [person] } = await page.evaluate(() => fetch("/api/sections/studio").then((answer) => answer.json()).then(({ pending }) => (pending.items ?? pending).find((one) => one.assignees?.length)));
      for (const [group, name, address] of [["Piezas", piece.name, /\/next\/estudio\/\?abre=/], ["Personas", person.display_name, /\/next\/estudio\/\?persona=/]]) {
        await page.goto(origin + "/next/clientes/");
        if (await page.locator("[data-ok-search-open]").isVisible()) await page.locator("[data-ok-search-open]").click();
        await page.locator("[data-ok-search-input]").fill(name);
        await page.getByRole("group", { name: group }).getByRole("option", { name }).first().click();
        await page.waitForURL(address);
        await page.locator(group === "Piezas" ? ".ok-panel" : ".ok-row", { hasText: name }).first().waitFor();
      }
    });

    open("a client says which figures are invented, and leads to its own plan", "/next/clientes/?rol=admin", ".ok-client", async ({ page }) => {
      await page.locator(".ok-client", { hasText: "Hotel Cala Surna" }).getByRole("link").click();
      for (const block of ["ads", "crm"]) {
        await page.locator(`[data-block="${block}"]`).locator(".ok-figures, table").first().waitFor();
        assert.match(await page.locator(`[data-block="${block}"]`).innerText(), /Datos de ejemplo/, block);
      }
      assert.match(await page.locator('.ok-panel a[href*="/next/planificador/"]').first().getAttribute("href"), /[?&]dealer=/);
    });
  });
}

test("what is approved in Inicio is then ready to be published in Resumen", { skip: browsers().every(({ launch }) => !launch) && "no engine is installed" }, async (t) => {
  const { launch, context } = browsers(["computer"]).find((one) => one.launch), browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: '[data-key^="pieces:"]' }, async ({ page, origin }) => {
    const piece = page.locator('[data-key^="pieces:"]').first();
    await piece.getByRole("button", { name: "Revisar" }).click();
    const title = await page.locator("#ok-panel-title").innerText(), ready = page.locator("section", { has: page.locator("#ok-b-ready") }).last();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Aprobar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
    await page.locator(".ok-panel").waitFor({ state: "detached" });
    await page.goto(origin + "/next/paid-media/");
    await ready.getByText(title).first().waitFor();
  });
});
