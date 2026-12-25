// A tool of the team opens inside the frame of the application (docs/contracts/oiksys-caja-v1.md, «The page»), in the
// example workshop and in both engines.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { browsers, openOn } = await import("../test-support/work-browser.mjs");
const { account } = await import("../test-support/work-pages.mjs");
const { startWorkshop } = await import("../deploy/workshop/server.mjs");
let demo;
before(async () => { demo = await startWorkshop({ port: 0 }); });
after(() => demo?.close());

test("the page carries the menu of the person and is never kept; the template alone does not exist", async () => {
  const manager = await account(demo.address, "admin"), page = await manager.request("/m/cortes/"), html = await page.text();
  assert.equal(page.headers.get("cache-control"), "private, no-store");
  assert.match(page.headers.get("content-security-policy"), /frame-src [^;]*\/m\/cortes\//);
  assert.match(/<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1], /href="\/m\/cortes\/"[^>]*aria-current="page"/);
  assert.match(html, /<iframe data-caja data-src="\/m\/cortes\/index\.html" sandbox="allow-scripts"/);
  assert.doesNotMatch(html, /\[\[|<!--ok:/);
  assert.equal((await manager.request("/_frame/v1/tool.html")).status, 404);
  assert.equal((await (await account(demo.address, "client")).request("/m/cortes/")).status, 404);
});

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => {
      await (await account(demo.address, "admin")).json("/demo/restart", {});
      browser = await launch();
    });
    after(() => browser?.close());
    test("it is used inside the frame, in the mode of the portal, and Back returns", (t) => openOn(t, { browser, context: { ...context, locale: context.isMobile ? "es-ES" : "en-US", colorScheme: "dark" }, origin: demo.address, path: "/next/", ready: ".ok-row" }, async ({ page }) => {
      const failures = [];
      page.on("response", response => { if (response.status() >= 400) failures.push(new URL(response.url()).pathname); });
      page.on("console", message => { if (/Refused to apply a stylesheet|Content Security Policy/i.test(message.text())) failures.push(message.text()); });
      await page.locator('a[href="/m/cortes/"]:visible').first().click();
      const tool = page.frameLocator("main iframe");
      const length = tool.getByLabel("Largo de cada pieza (cm)"), count = tool.getByLabel("Número de piezas");
      assert.equal(await length.inputValue(), "");
      assert.equal(await count.inputValue(), "");
      await length.fill("80");
      await count.fill("5");
      assert.match(await tool.locator("output").innerText(), /^4\s*m$/);
      assert.equal(await tool.locator("html").getAttribute("data-ok-mode"), "dark");
      const seen = await page.evaluate(() => {
        const frame = document.querySelector("main iframe").getBoundingClientRect(), bar = document.querySelector(".ok-bar"), end = bar?.offsetParent || bar?.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
        return { title: document.querySelector("h1").textContent, tab: document.title, wide: document.documentElement.scrollWidth - innerWidth, gap: Math.round(end - frame.bottom), more: document.documentElement.scrollHeight - innerHeight };
      });
      assert.match(seen.tab, /^Lista de cortes/);
      assert.deepEqual({ ...seen, tab: 0 }, { title: "Lista de cortes", tab: 0, wide: 0, gap: 0, more: 0 });
      await tool.getByRole("button", { name: "Añadir medida" }).click();
      assert.equal(await tool.locator("output").innerText(), "—");
      await length.nth(1).fill("72,5");
      await count.nth(1).fill("2,5");
      assert.equal(await tool.locator("output").innerText(), "—");
      assert.match(await tool.locator(".error").nth(1).innerText(), /entero/);
      await count.nth(1).fill("2");
      assert.match(await tool.locator("output").innerText(), /^5,45\s*m$/);
      await tool.getByText("Lista guardada en el taller.").waitFor();
      assert.equal(await tool.locator("html").evaluate(el => el.scrollWidth - el.clientWidth), 0);
      assert.equal(await tool.locator(".ok-side, .ok-band, .ok-bar").count(), 0);
      await page.goBack();
      await page.waitForSelector(".ok-row");
      await page.goForward();
      assert.equal(await length.nth(1).inputValue(), "72,5");
      assert.equal(await count.nth(1).inputValue(), "2");
      await length.nth(1).fill("72.55");
      assert.equal(await tool.locator("output").innerText(), "—");
      assert.match(await tool.locator(".error").nth(1).innerText(), /decimal/);
      await length.nth(1).fill("72.5");
      await tool.getByRole("button", { name: "Eliminar medida" }).first().click();
      assert.match(await tool.locator("output").innerText(), /^1,45\s*m$/);
      await tool.getByText("Lista guardada en el taller.").waitFor();
      await page.goto(demo.address + "/m/cortes/?rol=carpentry");
      assert.equal(await length.inputValue(), "");
      assert.equal(await count.inputValue(), "");
      await page.goto(demo.address + "/m/cortes/?rol=admin");
      assert.equal(await length.inputValue(), "72.5");
      assert.equal(await count.inputValue(), "2");
      assert.deepEqual(failures, []);

      await page.request.get(demo.address + "/next/?guardar=503");
      await count.fill("3");
      await tool.getByText("Los últimos cambios no se han guardado.").waitFor();
      assert.equal(await count.inputValue(), "3");
      await page.request.get(demo.address + "/next/?guardar=ok");
      await tool.getByRole("button", { name: "Reintentar" }).click();
      await tool.getByText("Lista guardada en el taller.").waitFor();
      await page.reload();
      assert.equal(await count.inputValue(), "3");
    }));
  });
}
