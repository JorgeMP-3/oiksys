// The single header of NEXO in the browser: local build, synthetic sessions and nothing from Plane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { emptyProfile } from "../public/profile-model.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const user = role => ({ id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role, is_guest: false, can_manage_roles: false, projects: [] });

async function setup(t, { marca = "Nexo" } = {}) {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "chrome-ui-");
  await build(directory, { marca });
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function open(path, { width = 1280, height = 900, role = "studio", delay = 150, sessionReady, theme = "light", routes } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.layoutShifts = [];
      new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.layoutShifts.push(e.value); }).observe({ type: "layout-shift", buffered: true });
    });
    await page.route("**/auth/session", async r => {
      await sessionReady;
      await new Promise(resolve => setTimeout(resolve, delay));
      return role ? r.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "synthetic-csrf", user: user(role) } }) : r.fulfill({ status: 401, json: { error: "authentication_required" } });
    });
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: { error: "unavailable" } }));
    await routes?.(page);
    await page.goto(origin + path);
    return { page, errors };
  }
  return { open };
}

test("#187: the side bar with a late session keeps Buscar and CLS 0 at 1280 px in both themes", { skip: !browserModule }, async t => {
  const { open } = await setup(t, { marca: "OikSys" });
  for (const theme of ["light", "dark"]) for (const path of ["/bienvenida/", "/aplicaciones/", "/guias/", "/conexiones/", "/incidencias/", "/shell/"]) {
    const { promise: sessionReady, resolve: releaseSession } = Promise.withResolvers();
    const { page, errors } = await open(path, { height: 844, role: "admin", delay: 0, sessionReady, theme });
    const search = page.locator(".ox-search");
    let before;
    try {
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
      before = await search.boundingBox();
    } finally { releaseSession(); }
    await page.waitForFunction(() => document.querySelector("[data-user-name]").textContent === "Persona de demostración");
    await page.waitForTimeout(300);
    const cls = await page.evaluate(() => window.layoutShifts.reduce((a, b) => a + b, 0));
    t.diagnostic(`1280×844 ${theme} ${path}: CLS ${cls}`);
    assert.equal(cls, 0, `${theme} ${path}: CLS ${cls}`);
    assert.equal(before.height, 36);
    assert.deepEqual(await search.boundingBox(), before, "Buscar conserva su tamaño y posición al aparecer los departamentos");
    assert.deepEqual(errors, []); await page.close();
  }
});

test("Pages of the team: the role decides the departments, without shifting anything and with no errors", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  for (const width of [1280, 390]) for (const path of ["/aplicaciones/", "/guias/", "/conexiones/"]) {
    const { page, errors } = await open(path, { width, role: "agile", delay: 300 });
    const name = page.locator("[data-chrome] [data-user-name]");
    await page.waitForFunction(() => document.querySelector("[data-chrome] [data-user-name]").textContent === "Persona de demostración");
    assert.equal(await page.locator("[data-user-initial]").textContent(), "P");
    if (width === 1280) {
      assert.equal(await name.isVisible(), true);
      assert.equal(await page.locator('[data-chrome] [data-section="results"]').isVisible(), true);
      assert.equal(await page.locator('[data-chrome] [data-section="crm"]').isVisible(), true);
      assert.equal(await page.locator('[data-chrome] [data-section="agile"]').count(), 0, "«Pronto» no sale en la barra (#420)");
      for (const hidden of ["studio", "paid"]) assert.equal(await page.locator(`[data-chrome] [data-section="${hidden}"]`).isVisible(), false, `agile no ve ${hidden}`);
      assert.equal(await page.locator("[data-chrome] [data-logout]").isVisible(), true);
      assert.equal(await page.locator("[data-welcome-link]").isVisible(), true);
    }
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
    const cls = await page.evaluate(() => window.layoutShifts.reduce((a, b) => a + b, 0));
    t.diagnostic(`${width}px ${path}: CLS ${cls}`);
    assert.equal(cls, 0, `${width}px ${path}: CLS ${cls}`);
    assert.deepEqual(errors, []); await page.close();
  }
});

test("Phone: «Menú» opens the drawer of the bar, it closes with Escape and on choosing, and the theme is remembered", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  const { page, errors } = await open("/guias/", { width: 390 });
  const toggle = page.locator("[data-menu-toggle]"), portal = page.locator("#nx-nav"), depts = page.locator("[data-chrome] .ox-sections");
  await page.waitForFunction(() => !document.querySelector('[data-chrome] [data-section="studio"]').hidden);
  assert.equal(await toggle.isVisible(), true);
  assert.equal(await portal.isVisible(), false); assert.equal(await depts.isVisible(), false);
  const before = await page.locator("main").boundingBox();
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator('#nx-nav a[href="/guias/"]').isVisible(), true);
  assert.equal(await page.locator('[data-chrome] [data-section="studio"]').isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin scroll horizontal");
  const box = await page.locator('#nx-nav a[href="/aplicaciones/"]').boundingBox();
  assert.ok(box.height >= 40, `objetivo táctil de ${box.height}px`);
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false"); assert.equal(await portal.isVisible(), false);
  assert.deepEqual(await page.locator("main").boundingBox(), before);
  await toggle.click(); await page.locator('#nx-nav a[href="/aplicaciones/"]').click();
  await page.waitForURL(/\/aplicaciones\/$/);
  assert.equal(await page.locator("[data-menu-toggle]").getAttribute("aria-expanded"), "false");
  await toggle.click(); await page.locator(".theme").click();
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.reload(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
  assert.deepEqual(errors, []); await page.close();
});

test("With no session: the bar offers «Entrar» and shows neither departments nor «Salir»", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  const { page, errors } = await open("/aplicaciones/", { role: null });
  await page.locator("[data-chrome] [data-login]").waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-chrome] [data-user-name]").textContent(), "Sin sesión");
  assert.equal(await page.locator("[data-chrome] .ox-sections [data-section]:visible").count(), 0);
  assert.equal(await page.locator("[data-chrome] [data-logout]").isVisible(), false);
  assert.deepEqual(errors, []); await page.close();
});

test("Shell: the same side bar; the departments change the view without reloading", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  const { page, errors } = await open("/shell/#home", { role: "admin" });
  await page.locator('nav [data-section="results"]').waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-chrome] [data-logout]").isVisible(), true);
  await page.evaluate(() => { window.sameDocument = true; });
  await page.locator('nav [data-section="results"]').click();
  await page.waitForFunction(() => location.hash === "#results" && !document.querySelector('[data-view="results"]').hidden);
  assert.equal(await page.evaluate(() => window.sameDocument), true);
  assert.equal(await page.locator('nav [data-section="results"]').getAttribute("aria-current"), "page");
  assert.deepEqual(errors.filter(e => !/request_failed|authentication_required/.test(e)), []); await page.close();
});

test("#420: the active section stays in view inside the bar, also at 1280 × 720", { skip: !browserModule }, async t => {
  const { open } = await setup(t, { marca: "OikSys" });
  for (const [path, id] of [["/_shell/no-disponible/administration/", "administration"], ["/shell/#webs", "webs"]])
    for (const [width, height] of [[1440, 900], [1280, 900], [1280, 720]]) {
      const { page, errors } = await open(path, { width, height, role: "admin", delay: 0 });
      const link = page.locator(`[data-chrome] [data-section="${id}"]`);
      await page.waitForFunction(id => { const a = document.querySelector(`[data-chrome] [data-section="${id}"]`); return !a.hidden && a.getAttribute("aria-current") === "page"; }, id);
      await page.waitForTimeout(150);
      const box = await link.boundingBox(), frame = await page.locator("[data-chrome] .ox-sections").boundingBox();
      t.diagnostic(`${path} ${width}×${height}: enlace ${Math.round(box.y)}–${Math.round(box.y + box.height)}, secciones ${Math.round(frame.y)}–${Math.round(frame.y + frame.height)}`);
      assert.ok(box.y >= frame.y - 0.5 && box.y + box.height <= frame.y + frame.height + 0.5, `${path} ${width}×${height}: la activa no se ve entera`);
      assert.equal(await page.locator("[data-chrome] .ox-sections").getByText("Pronto").count(), 0);
      assert.deepEqual(errors, []); await page.close();
    }
});

test("#420: «Pronto» does not open by its anchor: /shell/#team leads to Inicio", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  const { page, errors } = await open("/shell/#team", { role: "admin", delay: 0 });
  await page.locator('[data-view="home"]').waitFor({ state: "visible" });
  assert.equal(await page.locator('[data-view="team"]').count(), 0);
  assert.equal(await page.locator('[data-chrome] [data-section="home"]').getAttribute("aria-current"), "page");
  assert.deepEqual(errors, []); await page.close();
});

test("#420: the tabs of Aplicaciones say that there is more; the chosen one stays in view", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  for (const width of [1024, 1280, 1440]) {
    const { page, errors } = await open("/aplicaciones/", { width, role: "admin", delay: 0 });
    const tabs = page.locator(".nx-index.ox-tabs");
    await page.waitForTimeout(200);
    const [scrollW, clientW] = await tabs.evaluate(n => [n.scrollWidth, n.clientWidth]);
    t.diagnostic(`${width}px: pestañas ${scrollW} px en ${clientW} px`);
    if (width === 1024) assert.ok(scrollW > clientW, "a 1024 no caben: es el caso que se prueba");
    assert.equal(await tabs.evaluate(n => n.hasAttribute("data-more-end")), scrollW > clientW + 1, `${width}px: el borde avisa solo si hay más`);
    if (scrollW > clientW) {
      await tabs.evaluate(n => n.scrollTo({ left: n.scrollWidth }));
      await page.waitForFunction(() => { const n = document.querySelector(".ox-tabs"); return n.hasAttribute("data-more-start") && !n.hasAttribute("data-more-end"); });
      // Going to the last app marks it and leaves it in view.
      await tabs.evaluate(n => n.scrollTo({ left: 0 }));
      await page.locator('.ox-tabs a[href="#conexiones"]').click();
      await page.waitForFunction(() => document.querySelector('.ox-tabs a[href="#conexiones"]').hasAttribute("aria-current"));
      await page.waitForTimeout(600);
      const tab = await page.locator('.ox-tabs a[href="#conexiones"]').boundingBox(), bar = await tabs.boundingBox();
      assert.ok(tab.x >= bar.x - 0.5 && tab.x + tab.width <= bar.x + bar.width + 0.5, `${width}px: la elegida queda a la vista`);
    }
    assert.deepEqual(errors, []); await page.close();
  }
});

test("#420: «Mi perfil» in the bar outside the shell; in the shell, /#perfil opens the editor", { skip: !browserModule }, async t => {
  const { open } = await setup(t);
  const routes = page => page.route("**/api/profile", r => r.fulfill({ json: { profile: { ...emptyProfile(), status: "complete", theme: "light" }, csrf_token: "synthetic-csrf" } }));
  for (const path of ["/aplicaciones/", "/guias/", "/_shell/no-disponible/ads/"]) {
    const { page, errors } = await open(path, { role: "studio", delay: 0, routes });
    const link = page.locator("[data-chrome] [data-profile-link]");
    await link.waitFor({ state: "visible" });
    assert.equal(await link.getAttribute("href"), "/#perfil");
    assert.equal(await page.locator("[data-chrome] [data-profile-open]").isVisible(), false);
    assert.deepEqual(errors, []); await page.close();
  }
  const { page, errors } = await open("/shell/#perfil", { role: "studio", delay: 0, routes });
  await page.locator("[data-profile-editor]").waitFor({ state: "visible" });
  assert.equal(await page.evaluate(() => location.hash), "#home", "el ancla vuelve a Inicio");
  assert.equal(await page.locator("[data-chrome] [data-profile-link]").isVisible(), false, "en el shell, el botón de siempre");
  assert.equal(await page.locator("[data-chrome] [data-profile-open]").isVisible(), true);
  assert.deepEqual(errors, []); await page.close();
});
