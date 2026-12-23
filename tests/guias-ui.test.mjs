// Guías en el navegador: build local, sesión sintética y nada de Plane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const user = { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "studio", is_guest: false, can_manage_roles: false, projects: [] };

test("Guías por herramienta: filas que se deslizan en el móvil, filtros por sección y sin desplazamientos", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "guias-ui-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => { window.shifts = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.shifts += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.route("**/auth/session", r => r.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "x", user } }));
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.goto(`http://127.0.0.1:${server.address().port}/guias/`);
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const rows = await page.locator(".nx-vgroup .nx-vrow").evaluateAll(list => list.map(row => ({ tool: row.parentElement.dataset.tool, cards: row.children.length, scrolls: row.scrollWidth > row.clientWidth + 1, top: [...row.children].map(c => Math.round(c.getBoundingClientRect().top)) })));
    assert.ok(rows.length >= 6);
    for (const row of rows) {
      if (width === 390) {
        assert.equal(new Set(row.top).size, 1, "en el móvil, los vídeos de una herramienta van en una fila");
        if (row.cards > 1) assert.ok(row.scrolls, JSON.stringify(row));
      } else assert.equal(row.scrolls, false, "en escritorio, rejilla sin desplazamiento lateral");
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desplazamiento lateral de la página");
    if (width === 390) {
      const chapters = await page.locator(".nx-vcard.is-featured .nx-chapters button").evaluateAll(b => b.map(x => x.getBoundingClientRect()));
      assert.equal(new Set(chapters.map(c => Math.round(c.top))).size, 1, "los capítulos del destacado, en una fila");
      assert.ok(chapters.every(c => c.height >= 44), "capítulos de 44 px");
    }
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    t.diagnostic(`${width}px: ${height}px de página (${(height / 844).toFixed(1)} pantallas), CLS ${await page.evaluate(() => window.shifts)}`);
    assert.equal(await page.evaluate(() => window.shifts), 0);
    await page.getByRole("button", { name: "Analysis (vídeos archivados)", exact: true }).click();
    assert.deepEqual(await page.locator(".nx-vgroup:not([hidden])").evaluateAll(s => s.map(x => x.dataset.tool)), ["analysis"], "el filtro deja solo su sección");
    assert.deepEqual(await page.locator('.nx-vgroup[data-tool="analysis"] .nx-vcard').evaluateAll(cards => cards.map(card => card.id)), ["v-analysis", "v-analysis-alertas", "v-analysis-jev-propuestas"]);
    await page.getByRole("button", { name: "Todas", exact: true }).click();
    assert.ok(await page.locator(".nx-vgroup:not([hidden])").count() >= 6);
    assert.deepEqual(errors, []); await page.close();
  }
});
