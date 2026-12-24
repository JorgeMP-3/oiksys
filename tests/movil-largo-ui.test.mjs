// A shorter phone page in Aplicaciones and Cómo se conecta, without removing content: local build and synthetic
// session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const user = { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "studio", is_guest: false, can_manage_roles: false, projects: [] };
// They used to measure 12.4 and 14.8 screens of 844 px: the cut has to leave them below.
const SCREEN = 844;

test("Móvil: enlace al mapa, componentes de dos en dos y dueños en tarjetas; el escritorio no cambia", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "movil-largo-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const open = async (path, width) => {
    const page = await browser.newPage({ viewport: { width, height: SCREEN } }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => { window.shifts = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.shifts += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.route("**/auth/session", r => r.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "x", user } }));
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.goto(`http://127.0.0.1:${server.address().port}${path}`);
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    return { page, errors, screens: async () => (await page.evaluate(() => document.documentElement.scrollHeight)) / SCREEN };
  };
  for (const width of [1280, 390]) {
    const apps = await open("/aplicaciones/", width);
    const mapLink = apps.page.locator('#conexiones a[href="/conexiones/"]');
    assert.equal(await mapLink.isVisible(), true, "el mapa se consulta desde Aplicaciones");
    if (width === 390) {
      const screens = await apps.screens(); t.diagnostic(`Aplicaciones 390: ${screens.toFixed(1)} pantallas`);
      assert.ok(screens <= 12, `Aplicaciones en el móvil: ${screens.toFixed(1)} pantallas (antes, 12,4)`);
    }
    await mapLink.click(); await apps.page.waitForURL(/\/conexiones\/$/);
    assert.equal(await apps.page.locator(width === 390 ? ".diagram-tall" : ".diagram-wide").isVisible(), true);
    assert.equal(await apps.page.evaluate(() => window.shifts), 0); assert.deepEqual(apps.errors, []); await apps.page.close();

    const map = await open("/conexiones/", width);
    const tops = await map.page.locator(".nx-component").evaluateAll(n => n.slice(0, 2).map(x => Math.round(x.getBoundingClientRect().top)));
    const display = await map.page.locator(".nx-ownership table").first().evaluate(t => getComputedStyle(t).display);
    if (width === 390) {
      assert.equal(tops[0], tops[1], "componentes de dos en dos");
      assert.equal(display, "block", "la tabla de dueños, en tarjetas");
      assert.match(await map.page.locator(".nx-ownership td").first().evaluate(td => getComputedStyle(td, "::before").content), /^".+"$/, "cada dato con el nombre de su columna");
      const screens = await map.screens(); t.diagnostic(`Cómo se conecta 390: ${screens.toFixed(1)} pantallas`);
      assert.ok(screens <= 14, `Cómo se conecta en el móvil: ${screens.toFixed(1)} pantallas (antes, 14,8)`);
    } else {
      assert.equal(display, "table", "en escritorio, tabla");
    }
    assert.equal(await map.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await map.page.evaluate(() => window.shifts), 0); assert.deepEqual(map.errors, []); await map.page.close();
  }
});
