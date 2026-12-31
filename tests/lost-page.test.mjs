// A page of the portal whose script does not arrive, as on a phone that changes network: it says so where its content goes, and
// «Reintentar» opens it where the person was (public/_frame/v1/pre.js). For the applications: tests/lost-script.test.mjs.
// OIKSYS_SHOTS=<dir> saves how each one looks.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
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
  ["administracion", "/equipo/?ver=puestos", "admin-view.js", busy, "[data-ok-admin] > *"],
  ["ayuda", "/next/guias/", "help.js", cut, "[data-ok-help] > *"],
  ["herramientas", "/next/herramientas/", "tools.js", cut, "[data-ok-gallery-body] > *"],
];

// Each page is opened by somebody whose browser has nothing yet: what an earlier page left in the memory of Safari is not asked for again, so
// nothing would be lost. The first thing they open is a sheet, to have where to say what will not arrive.
const cookiesOf = async (who) => (await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.getSetCookie().map((line) => { const [pair] = line.split(";"), at = pair.indexOf("="); return { name: pair.slice(0, at), value: pair.slice(at + 1), domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }; });

for (const { name, context, launch } of browsers()) describe(name, { skip: launch ? false : "this engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, who, use) => test(title, { timeout: 240_000 }, async (t) => openOn(t, { browser, context: { ...context, storageState: { cookies: await cookiesOf(who), origins: [] } }, origin: company.address, path: "/_frame/v1/tokens.css", ready: "body" }, async (tools) => {
    const said = tools.page.locator("[data-ok-lost]");
    await use({ ...tools, said, retry: said.getByRole("button", { name: "Reintentar" }), shot: async (what) => { if (shots) await tools.page.screenshot({ path: `${shots}/lost-${what}-${name.replace(/\W+/g, "-")}.png` }); } });
  }));

  for (const [what, path, file, how, content] of PAGES) open(`${what} without ${file} says so, and one press brings it back`, "dueno", async ({ page, said, retry, shot }) => {
    const lost = (url) => url.pathname === "/_frame/v1/" + file;
    await page.route(lost, how);
    await page.goto(company.address + path);
    await said.waitFor();
    const address = page.url();
    assert.equal(await said.locator("p").innerText(), LINE);
    assert.equal(await page.locator(".ok-skel, [aria-busy=true]").filter({ visible: true }).count(), 0, "nothing says that it is on its way");
    await shot(what);
    // What was lost is asked for first: without it, the person keeps this page and not the one of the browser.
    if (how === cut || file === "profile.js") {
      await retry.click();
      await said.getByText(STILL).waitFor();
      assert.equal(await retry.isEnabled(), true);
    }
    await page.unroute(lost);
    await retry.click();
    await said.waitFor({ state: "detached" });
    await page.locator(content).first().waitFor({ state: "attached" });
    assert.deepEqual([await said.count(), page.url()], [0, address]);
  });

  // A guest has one page, whatever they ask for.
  open("the page of a guest says so too, and one press brings it back", "invitado", async ({ page, said, retry, shot }) => {
    const lost = (url) => url.pathname === "/_frame/v1/guest.js";
    await page.route(lost, cut);
    await page.goto(company.address + "/next/");
    await said.waitFor();
    await shot("invitado");
    await page.unroute(lost);
    await retry.click();
    await page.locator("[data-ok-guest-logout]:enabled").waitFor();
    assert.equal(await said.count(), 0);
  });

  open("neither a page that is slow nor one that the server has written whole says anything", "dueno", async ({ page }) => {
    await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector("[data-ok-lost]")) globalThis.saidLost = true; }).observe(document, { childList: true, subtree: true }));
    for (const [file, how, path, content] of [["home.js", async (route) => { await new Promise((done) => setTimeout(done, 3000)); await route.continue(); }, "/next/", "[data-ok-home] > *"], ["all.js", cut, "/next/todo/", ".ok-all a"]]) {
      await page.route((url) => url.pathname === "/_frame/v1/" + file, how);
      await page.goto(company.address + path);
      await page.locator(content).first().waitFor();
      assert.equal(await page.evaluate(() => globalThis.saidLost), undefined, file);
    }
  });
});
