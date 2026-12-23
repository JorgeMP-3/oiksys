// The view /movil/ and the installed app (#144) in a real browser: notices, summary of a client with fixtures of
// oiksys-ads.v1, CLS 0 at 390 px in light and dark, and the service worker. No live data. MOVIL_CAPTURAS=<folder> saves
// the screenshots at 390 px.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE, shots = process.env.MOVIL_CAPTURAS;
const ads = JSON.parse(await readFile(new URL("../test-support/fixtures/oiksys-ads-movil.json", import.meta.url)));
const hoy = new Date(), ayer = new Date(Date.now() - 86400_000);
const SESSION = { authenticated: true, workspace: { slug: "demo" }, csrf_token: "synthetic-csrf", user: { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "paid" } };
const NOTICES = { schema_version: "nexo-avisos.v1", inbox: { count: 4, more: false }, alerts: { count: 3, more: false }, offer_alerts: { count: 0 }, ready_to_publish: { count: 12, more: true } };
const NOTIFICATIONS = { schema_version: "nexo-notificaciones.v1", href: "/demo/notifications/", unread: { total: 2, mentions: 1 }, items: [
  { created_at: hoy.toISOString(), read: false, kind: "mention", actor: { display_name: "Ana" }, work_item: { key: "DEMO-12", name: "Carrusel de invierno", href: "/demo/projects/p/issues/12/" }, project: { name: "Concesionario Ejemplo" } },
  { created_at: hoy.toISOString(), read: false, kind: "state", value: "En revisión", actor: { display_name: "Luis" }, work_item: { key: "DEMO-9", name: "Vídeo de taller" }, project: { name: "Concesionario Ejemplo" } },
  { created_at: ayer.toISOString(), read: true, kind: "comment", actor: { display_name: "Marta" }, work_item: { key: "CLI-3", name: "Banner de la clínica" }, project: { name: "Clínica de Prueba" } }] };

async function setup(t) {
  const directory = await tempDir(t, "movil-ui-");
  await build(directory, { marca: "OikSys" });
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  return { browser, origin: `http://127.0.0.1:${server.address().port}` };
}

// The answers of the BFF and of Anuncios, synthetic. `state` changes what they answer.
async function routes(page, state = {}) { // page or context: both have route()
  const asked = [];
  await page.route("**/auth/session", r => state.signedOut ? r.fulfill({ status: 401, json: { error: "authentication_required" } }) : r.fulfill({ json: SESSION }));
  await page.route("**/auth/logout", r => r.fulfill({ json: { logged_out: true } }));
  await page.route("**/api/sections/notices", async r => { await new Promise(s => setTimeout(s, 120)); return r.fulfill({ json: NOTICES }); });
  await page.route("**/api/sections/notifications", async r => { await new Promise(s => setTimeout(s, 260)); return r.fulfill({ json: NOTIFICATIONS }); });
  await page.route("**/api/anuncios/v1/**", async r => {
    const url = new URL(r.request().url()); asked.push(url.pathname + url.search);
    if (state.adsDown) return r.fulfill({ status: 503, json: { error: { code: "unavailable" } } });
    await new Promise(s => setTimeout(s, 150));
    if (url.pathname.endsWith("/clients")) return r.fulfill({ json: state.noClients ? { schema: "oiksys-ads.clients.v1", clients: [] } : ads.clients });
    if (url.pathname.endsWith("/totals")) return r.fulfill({ json: ads.totals });
    if (url.pathname.endsWith("/ads")) return r.fulfill({ json: ads.ads });
    return r.fulfill({ status: 404, json: { error: { code: "not_found" } } });
  });
  return asked;
}
const clsScript = () => {
  window.layoutShifts = [];
  new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.layoutShifts.push(e.value); }).observe({ type: "layout-shift", buffered: true });
};

for (const theme of ["light", "dark"]) {
  test(`/movil/ a 390 px en ${theme === "light" ? "claro" : "oscuro"}: avisos y cliente sin saltos`, { skip: !browserModule }, async t => {
    const { browser, origin } = await setup(t);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme, serviceWorkers: "block" });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("console", m => m.type() === "error" && errors.push(m.text()));
    await page.addInitScript(clsScript);
    const asked = await routes(page);
    await page.goto(origin + "/movil/");
    await page.locator(".nx-notice").first().waitFor();
    assert.deepEqual(await page.locator(".nx-notice-num").allTextContents(), ["4", "3", "12+"]);
    assert.match(await page.locator("[data-notice-list]").innerText(), /conversaciones por clasificar[\s\S]*alertas de Jev[\s\S]*piezas listas para publicar/);
    assert.equal(await page.locator("[data-tab-badge]").textContent(), "3 avisos", "la pestaña cuenta los avisos");
    assert.equal(await page.locator(".nx-notif").count(), 3);
    assert.equal(await page.locator("a.nx-notif").first().getAttribute("href"), "https://plane.oiksys.example/demo/projects/p/issues/12/");
    assert.equal(await page.locator("[data-notif-count]").innerText(), "3 sin leer");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desbordamiento");
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    if (shots) await page.screenshot({ path: join(shots, `movil-avisos-${theme}.png`), fullPage: true });

    await page.getByRole("link", { name: "Cliente" }).click();
    await page.locator(".mv-group").waitFor();
    assert.deepEqual(await page.locator("[data-ads-client] option").allTextContents(), ["Concesionario Ejemplo", "Clínica de Prueba"], "solo clientes con muro");
    assert.match(await page.locator(".mv-group").innerText(), /812,40\s€[\s\S]*\+26,9 %[\s\S]*37[\s\S]*21,96\s€[\s\S]*-14,2 %/);
    assert.match(await page.locator(".mv-group").innerText(), /Datos de ejemplo/);
    assert.match(await page.locator(".mv-group").innerText(), /Con datos 6 de 7 días/);
    assert.deepEqual(await page.locator(".mv-ad .mv-verdict").allTextContents(), ["Cara", "Jev duda"], "solo Cara y Vigilar, y la duda de Jev se dice");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desbordamiento");
    await page.waitForTimeout(400);
    if (shots) await page.screenshot({ path: join(shots, `movil-cliente-${theme}.png`), fullPage: true });

    await page.locator(".mv-period label", { hasText: "Este mes" }).click();
    await page.waitForFunction(() => !document.querySelector("[data-ads]").hasAttribute("aria-busy"));
    assert.ok(asked.some(q => /\/totals\?period=month$/.test(q)), asked.join(" "));
    assert.ok(asked.some(q => /\/ads\?period=month&order=attention&limit=5$/.test(q)));
    const cls = await page.evaluate(() => window.layoutShifts.reduce((a, b) => a + b, 0));
    t.diagnostic(`CLS ${cls}`);
    assert.equal(cls, 0, `CLS ${cls}`);
    assert.deepEqual(errors, []);
  });
}

test("/movil/: sin sesión, sin Anuncios y sin clientes se dice; en escritorio la app abre la vista completa", { skip: !browserModule }, async t => {
  const { browser, origin } = await setup(t);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  let page = await context.newPage();
  await routes(page, { signedOut: true });
  await page.goto(origin + "/movil/");
  await page.locator("[data-session-error]").waitFor({ state: "visible" });
  assert.equal(await page.locator(".mv-tabs").isVisible(), false);
  await page.close();

  page = await context.newPage();
  await routes(page, { adsDown: true });
  await page.goto(origin + "/movil/#cliente");
  await page.getByText("Anuncios no está disponible ahora. Vuelve a probar en un rato.").waitFor();
  await page.close();

  page = await context.newPage();
  await routes(page, { noClients: true });
  await page.goto(origin + "/movil/#cliente");
  await page.getByText("Todavía no tienes clientes con anuncios.").waitFor();
  await page.close();

  const wide = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await routes(wide);
  await wide.goto(origin + "/movil/?pwa=1");
  await wide.waitForURL(origin + "/");
  await wide.close();
});

test("service worker: guarda solo lo que lleva huella y se vacía al salir", { skip: !browserModule }, async t => {
  const { browser, origin } = await setup(t);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await routes(context); // on the context: also what goes through the worker
  const page = await context.newPage();
  await page.goto(origin + "/movil/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.locator(".nx-notice").first().waitFor();
  const cached = await page.evaluate(async () => {
    const out = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(new URL(r.url).pathname + new URL(r.url).search);
    return out;
  });
  assert.ok(cached.length > 0, "el shell estático queda guardado");
  for (const url of cached) assert.match(url, /^\/(?!api\/|auth\/|movil\/)[^?]+\?v=[0-9a-f]{16}$/, url);
  await page.getByRole("button", { name: "Salir" }).click();
  await page.waitForURL(origin + "/");
  await page.waitForFunction(async () => (await caches.keys()).length === 0);
});
