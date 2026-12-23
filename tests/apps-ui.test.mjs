// Aplicaciones in the browser: local build, synthetic session and nothing from Plane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const user = { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "studio", is_guest: false, can_manage_roles: false, projects: [] };

test("Aplicaciones: en el móvil, cada ficha empieza por la app; el escritorio no cambia; sin desplazamientos", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "apps-ui-");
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
    await page.goto(`http://127.0.0.1:${server.address().port}/aplicaciones/`);
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const boxes = await page.locator(".nx-app").evaluateAll(apps => apps.map(app => {
      const box = s => app.querySelector(s).getBoundingClientRect();
      return { id: app.id, head: box(".nx-app-head"), art: box(".nx-app-art"), more: [...app.querySelectorAll(".nx-app-more > .nx-more")].map(d => d.getBoundingClientRect()) };
    }));
    assert.ok(boxes.length >= 9);
    for (const { id, head, art, more } of boxes) {
      if (width === 390) {
        assert.ok(head.bottom <= art.top, `${id}: la cabecera, antes que la ilustración`);
        assert.equal(Math.round(more[0].top), Math.round(more[1].top), `${id}: «Cómo se entra» y «Con qué se conecta», en una fila`);
        assert.ok(more.every(d => d.height >= 44), `${id}: objetivos táctiles de 44 px`);
      } else {
        assert.ok(art.right <= head.left && Math.abs(art.top - head.top) < 2, `${id}: en escritorio, la ilustración a la izquierda y la cabecera arriba a la derecha`);
      }
    }
    if (width === 390) {
      const more = page.locator("#app-plane .nx-app-more > .nx-more").first();
      await more.locator("summary").click();
      const [opened, other] = await page.locator("#app-plane .nx-app-more > .nx-more").evaluateAll(n => n.map(d => d.getBoundingClientRect()));
      assert.ok(opened.width > other.width * 1.5, "la que se abre ocupa el ancho");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    t.diagnostic(`${width}px: ${height}px de página (${(height / 844).toFixed(1)} pantallas), CLS ${await page.evaluate(() => window.shifts)}`);
    assert.equal(await page.evaluate(() => window.shifts), 0);
    assert.deepEqual(errors, []); await page.close();
  }
});
