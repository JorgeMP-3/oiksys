// An application whose script does not arrive, on a phone: its page says so inside the frame, and «Reintentar» opens it where the
// person was going (public/_frame/v1/pre.js; docs/contracts/oiksys-frame-v1.md, «A page of a module»).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek, PAGES } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const LINE = "No se ha podido cargar esta página.", STILL = "Todavía no se puede cargar. Prueba otra vez dentro de un momento.";
// Each application loses it in one of the ways in which it happens.
const cut = (route) => route.abort("internetdisconnected"), busy = (route) => route.fulfill({ status: 503, body: "" });
const WAYS = { "plane-tasks": ["/tareas/page.js", cut], appointments: ["/citas/page.js", busy], campaigns: ["/campanas/es.mjs", cut], adverts: ["/_frame/v1/session.js", cut] };

for (const { name, context, launch } of browsers(["phone"])) test(`${name}: each application that loses its script says so, and opens when it is tried again`, { timeout: 120_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const browser = await launch();
  closers.push(() => browser.close());
  const company = await (await companyWithApplications({ after: (close) => closers.push(close) }))();
  closers.push(company.close);
  await firstWeek(company);
  await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async ({ page }) => {
    const said = page.locator("[data-ok-lost]"), retry = said.getByRole("button", { name: "Reintentar" }), host = page.locator("[data-ok-frame]");
    for (const [app, [path, label]] of Object.entries(PAGES)) {
      const [file, how] = WAYS[app], lost = (url) => url.pathname === file, address = `${company.address}${path}?from=home`;
      await page.route(lost, how);
      await page.goto(address);
      await said.waitFor();
      assert.equal(await said.locator("p").innerText(), LINE, label);
      if (file !== "/_frame/v1/session.js") await page.locator(".ok-frame .ok-bar").waitFor();
      else await page.locator('a[href="/"]').filter({ visible: true }).first().waitFor();
      if (file.endsWith("/page.js")) {
        await retry.click();
        await said.getByText(STILL).waitFor();
      }
      await page.unroute(lost);
      await retry.click();
      await page.locator(".ok-frame [data-ok-frame] .ok-ph h1").waitFor({ state: "attached" });
      assert.equal(await said.count(), 0, label);
      assert.equal(page.url(), address);
    }
    // It arrives after all: what the application paints takes the place of the line.
    const own = (url) => url.pathname === "/citas/page.js" && !url.search;
    await page.route(own, cut);
    await page.goto(company.address + "/citas/");
    await said.waitFor();
    await page.evaluate(() => import("/citas/page.js?again"));
    await host.locator(".ok-ph").waitFor({ state: "attached" });
    assert.equal(await said.count(), 0);
    await page.unroute(own);
    // Without pre.js, mount.js asks for it again, and the line is there all the same.
    let first = true;
    await page.route("**/_frame/v1/pre.js", (route) => { const now = first; first = false; return now ? cut(route) : route.continue(); });
    await page.route(own, cut);
    await page.goto(company.address + "/citas/");
    await said.waitFor();
    await page.unroute(own);
    // Neither an application that is slow nor one without the script of the frame says anything.
    for (const [file, how] of [["/citas/page.js", async (route) => { await new Promise((done) => setTimeout(done, 5000)); await route.continue(); }], ["/_frame/v1/mount.js", cut]]) {
      await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector("[data-ok-lost]")) globalThis.saidLost = true; }).observe(document, { childList: true, subtree: true }));
      await page.route((url) => url.pathname === file, how);
      await page.goto(company.address + "/citas/");
      await host.locator(".ok-ph").waitFor({ state: "attached" });
      assert.equal(await page.evaluate(() => globalThis.saidLost), undefined, file);
    }
  });
});
