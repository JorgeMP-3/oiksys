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
  assert.match(/<nav class="ok-topnav"[^>]*>(.*?)<\/nav>/s.exec(html)[1], /href="\/m\/cortes\/"[^>]*aria-current="page"/);
  assert.match(html, /<iframe data-caja data-src="\/m\/cortes\/index\.html" sandbox="allow-scripts allow-forms"/);
  assert.doesNotMatch(html, /\[\[|<!--ok:/);
  assert.equal((await manager.request("/_frame/v1/tool.html")).status, 404);
  assert.equal((await (await account(demo.address, "client")).request("/m/cortes/")).status, 404);
});

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    test("it is used inside the frame, in the mode of the portal, and Back returns", (t) => openOn(t, { browser, context: { ...context, colorScheme: "dark" }, origin: demo.address, path: "/next/", ready: ".ok-theirs" }, async ({ page }) => {
      await page.locator('.ok-programs a[href="/m/cortes/"]').click();
      const tool = page.frameLocator("main iframe");
      await tool.getByLabel("Número de piezas").fill("5");
      assert.match(await tool.locator("output").innerText(), /^4\s*m$/);
      assert.equal(await tool.locator("html").getAttribute("data-ok-mode"), "dark");
      const seen = await page.evaluate(() => {
        const frame = document.querySelector("main iframe").getBoundingClientRect(), bar = document.querySelector(".ok-bar"), end = bar?.offsetParent || bar?.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
        return { title: document.querySelector("h1").textContent, tab: document.title, wide: document.documentElement.scrollWidth - innerWidth, gap: Math.round(end - frame.bottom), more: document.documentElement.scrollHeight - innerHeight };
      });
      assert.match(seen.tab, /^Lista de cortes/);
      assert.deepEqual({ ...seen, tab: 0 }, { title: "Lista de cortes", tab: 0, wide: 0, gap: 0, more: 0 });
      await page.goBack();
      await page.waitForSelector(".ok-theirs");
      await page.goForward();
      await tool.getByLabel("Número de piezas").waitFor();
    }));
  });
}
