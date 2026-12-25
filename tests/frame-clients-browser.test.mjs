// Client page: synthetic owner reads, both themes/modes, 360 px and print, in the pinned browser.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { createPortalServer } from "../src/serve.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const P1 = "11111111-1111-4111-8111-111111111111";
const dates = { from: "2026-10-01", to: "2026-10-31" };
const totals = { groups: [{ currency: "EUR", definition_id: "lead", data_origin: "real", period: dates, current: { spend: "1200", leads: 30 }, previous: null }] };
const adverts = { ...JSON.parse(await readFile(new URL("../test-support/fixtures/oiksys-ads-movil.json", import.meta.url), "utf8")).ads, periods: [dates] };
const crm = { schema: "oiksys-ads.crm.v1", status: "ok", ...dates, spend: { amount: "1200", currency: "EUR", reason: null }, sources: [
  { provider: "walcu", complete: true, counts: { leads_total: 30, appointments_total: 10, sales_total: 2 }, cost: { lead: { value: "40", reason: null }, appointment: { value: "120", reason: null }, sale: { value: "600", reason: null } } }] };

test("client page in both themes and modes at 360 px: shared period, real costs, Webs and printable dates", { skip: !browserModule && "needs the pinned browser", timeout: 120_000 }, async t => {
  const { chromium } = await import(browserModule);
  const dist = await tempDir(t, "client-browser-"), browser = await chromium.launch({ headless: true });
  await build(dist, { marca: "OikSys" });
  const server = createPortalServer({ dist }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  for (const theme of ["oiksys", "company"]) for (const mode of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, colorScheme: mode, locale: "es-ES", timezoneId: "Europe/Madrid" });
    const page = await context.newPage(), errors = [], asked = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(([theme, mode]) => { localStorage.setItem("ok:theme", theme); localStorage.setItem("ok:mode", mode); }, [theme, mode]);
    await page.route("**/auth/session", r => r.fulfill({ json: { user: { id: "synthetic", display_name: "Persona", role: "paid", is_guest: false, projects: [] }, workspace: { slug: "demo" } } }));
    await page.route("**/api/**", r => {
      const url = new URL(r.request().url()); asked.push(url.pathname + url.search);
      const body = url.pathname === "/api/bff/v1/my-clients" ? { schema_version: "oiksys.bff-my-clients.v1", clients: [{ id: "cl_sur", name: "Grupo Sur", plane_project_id: P1 }] }
        : url.pathname.endsWith("/totals") ? totals : url.pathname.endsWith("/ads") ? adverts : url.pathname.endsWith("/crm") ? crm
        : url.pathname === "/api/webs" ? { webs: [{ slug: "sur", name: "Web Sur", project_id: P1 }] }
        : url.pathname === "/api/webs/sur/versions" ? { versions: [{ label: "v1" }] }
        : url.pathname === "/api/sections/planner" ? { schema_version: "nexo-planificador.v1", month: "2026-11", current: [], previous: [], next_cursor: {} }
        : url.pathname === "/api/sections/studio" ? { schema_version: "nexo-estudio.v1", pending: [], to_review: [] } : null;
      return r.fulfill(body ? { json: body } : { status: 404, json: { error: { code: "not_found" } } });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/next/clientes/?cliente=cl_sur&periodo=last_month`);
    await page.locator("[data-ok-clients-status]").filter({ hasText: "Grupo Sur: cargado." }).waitFor();
    assert.equal(await page.locator("html").getAttribute("data-ok-theme"), theme);
    assert.equal(await page.locator("html").getAttribute("data-ok-mode"), mode);
    assert.ok(await page.locator("#ok-c-period").evaluate(select => Math.abs(select.getBoundingClientRect().width - select.parentElement.getBoundingClientRect().width) <= 1), `${theme}/${mode}: select arrow extends beyond its border`);
    for (const key of ["ads", "attention", "crm"]) {
      const block = page.locator(`[data-ok-client-block="${key}"]`);
      const metadata = block.locator(":scope > p.ok-meta");
      assert.equal(await metadata.count(), 1);
      assert.match(await metadata.textContent(), /^Mes pasado · 1 oct – 31 oct 2026 · Según /);
      assert.equal((await block.textContent()).split("Mes pasado").length - 1, 1);
    }
    assert.ok((await page.locator('[data-ok-client-block="crm"]').textContent()).includes("600,00"));
    // What asks for a look: the two adverts of the answer, each whole on the screen.
    const looked = page.locator('[data-ok-client-block="attention"] li');
    assert.deepEqual(await looked.locator(".ok-badge").allTextContents(), ["Cara", "Vigilar · Jev duda"]);
    assert.ok(await looked.evaluateAll((rows) => rows.every((row) => [...row.querySelectorAll("*")].every((part) => part.getBoundingClientRect().right <= row.closest(".ok-card").getBoundingClientRect().right))), `${theme}/${mode}: an advert past its card`);
    assert.equal(await page.locator('a[href="/next/webs/?web=sur"]').textContent(), "Web Sur");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${theme}/${mode}: page overflow`);
    await page.locator("#ok-c-period").selectOption("month"); await page.waitForURL("**periodo=month");
    await page.locator("[data-ok-clients-status]").filter({ hasText: "Grupo Sur: cargado." }).waitFor();
    assert.ok(asked.includes("/api/anuncios/v1/clients/cl_sur/totals?period=month"));
    assert.ok(asked.includes("/api/anuncios/v1/clients/cl_sur/crm?period=month"));
    // A4 minus the frame's 13 mm margins on each side.
    await page.setViewportSize({ width: 696, height: 1000 });
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("[data-ok-client-period]").isVisible(), false);
    for (const key of ["ads", "crm"]) {
      assert.ok((await page.locator(`[data-ok-client-block="${key}"]`).innerText()).includes("1 oct – 31 oct 2026"));
      assert.equal(await page.locator(`[data-ok-client-block="${key}"] [data-ok-client-open]`).isVisible(), false);
    }
    assert.ok(await page.locator('[data-ok-client-block="crm"] table').evaluate(table => table.getBoundingClientRect().right <= document.querySelector(".ok-sheet").getBoundingClientRect().right + 1), `${theme}/${mode}: printed costs clipped`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
