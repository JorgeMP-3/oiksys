// A page of the portal whose script does not arrive, as on a phone that changes network: it says so where its content goes, and
// «Reintentar» opens it where the person was (public/_frame/v1/pre.js). For the applications: tests/lost-script.test.mjs.
// OIKSYS_SHOTS=<dir> saves how each one looks.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const company = await (await justInstalled({ after }))(), shots = process.env.OIKSYS_SHOTS;
after(company.close);
const LINE = "No se ha podido cargar esta página.", STILL = "Todavía no se puede cargar. Prueba otra vez dentro de un momento.";
const cut = (route) => route.abort("internetdisconnected"), busy = (route) => route.fulfill({ status: 503, body: "" });
// Where each one is, what is lost and how, and what it has once its script has filled it.
const PAGES = [
  ["inicio", "/next/?ver=llegado", "home.js", cut, "[data-ok-home] > *"],
  ["clientes", "/next/clientes/", "es-work.js", cut, "[data-ok-clients] > *"],
  ["perfil", "/next/perfil/", "profile.js", busy, "[data-ok-profile] > *"],
  ["administracion", "/equipo/?ver=ajustes", "admin-view.js", busy, "[data-ok-admin] > *"],
  ["ayuda", "/next/guias/", "help.js", cut, "[data-ok-help] > *"],
  ["herramientas", "/next/herramientas/", "tools.js", cut, "[data-ok-gallery-body] > *"],
];

for (const { name, context, launch } of browsers()) test(`${name}: each page of the portal that loses its script says so, and one press brings it back`, { timeout: 120_000, skip: launch ? false : "this engine is not installed" }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home] > *" }, async ({ page }) => {
    const said = page.locator("[data-ok-lost]"), retry = said.getByRole("button", { name: "Reintentar" });
    for (const [what, path, file, how, content] of PAGES) {
      const lost = (url) => url.pathname === "/_frame/v1/" + file;
      await page.route(lost, how);
      await page.goto(company.address + path);
      await said.waitFor();
      const address = page.url();
      assert.equal(await said.locator("p").innerText(), LINE, what);
      assert.equal(await page.locator(".ok-skel, [aria-busy=true]").filter({ visible: true }).count(), 0, "nothing says that it is on its way");
      if (shots) await page.screenshot({ path: `${shots}/lost-${what}-${name.replace(/\W+/g, "-")}.png` });
      // The script itself is asked for first: without it, the person keeps this page and not the one of the browser.
      if (file === "home.js" || file === "profile.js") {
        await retry.click();
        await said.getByText(STILL).waitFor();
        assert.equal(await retry.isEnabled(), true);
      }
      await page.unroute(lost);
      await retry.click();
      await said.waitFor({ state: "detached" });
      await page.locator(content).first().waitFor({ state: "attached" });
      assert.deepEqual([await said.count(), page.url()], [0, address], what);
    }
    // A guest has one page, whatever they ask for.
    const lost = (url) => url.pathname === "/_frame/v1/guest.js";
    await page.route(lost, cut);
    await page.goto(company.address + "/__entrar?quien=invitado");
    await said.waitFor();
    if (shots) await page.screenshot({ path: `${shots}/lost-invitado-${name.replace(/\W+/g, "-")}.png` });
    await page.unroute(lost);
    await retry.click();
    await page.locator("[data-ok-guest-logout]:enabled").waitFor();
    assert.equal(await said.count(), 0);
    await page.goto(company.address + "/__entrar?quien=dueno");
    // Neither a page that is slow nor one that the server has written whole says anything.
    await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector("[data-ok-lost]")) globalThis.saidLost = true; }).observe(document, { childList: true, subtree: true }));
    for (const [file, how, path, content] of [["home.js", async (route) => { await new Promise((done) => setTimeout(done, 3000)); await route.continue(); }, "/next/", "[data-ok-home] > *"], ["all.js", cut, "/next/todo/", ".ok-all a"]]) {
      await page.route((url) => url.pathname === "/_frame/v1/" + file, how);
      await page.goto(company.address + path);
      await page.locator(content).first().waitFor();
      assert.equal(await page.evaluate(() => globalThis.saidLost), undefined, file);
    }
  });
});
