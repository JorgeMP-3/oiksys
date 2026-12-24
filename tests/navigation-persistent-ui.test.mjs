import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("versioned rail, phone controls and login fragment", { skip: !browserModule }, async t => {
  const dist = await tempDir(t, "navigation-850-");
  await build(dist);
  const server = createPortalServer({ dist });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const shots = process.env.NAV_SCREENSHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  for (const width of [1280, 400]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    let guest = false;
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/fixture/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/_shell/v1/shell.css"><script src="/_shell/v1/pre.js"></script></head><body class="ox"><div class="ox-app" data-oiksys-shell><main class="ox-main"><h1>Fixture</h1></main></div><script type="module" src="/_shell/v1/shell.js"></script></body></html>' });
      if (url.pathname === "/auth/session") return route.fulfill({ json: { authenticated: true, csrf_token: "synthetic", workspace: { slug: "demo" }, user: { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona sintética", role: guest ? "client" : "admin", is_guest: guest, projects: [] } } });
      if (url.pathname === "/auth/metodos") return route.fulfill({ json: { propio: true } });
      if (url.pathname === "/auth/login") return route.fulfill({ contentType: "text/html", body: "Synthetic login" });
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    await page.goto(origin + "/fixture/");
    await page.locator("[data-profile-link]:not([hidden])").waitFor({ state: "attached" });
    assert.equal(await page.locator("[data-chrome]").count(), 1);
    assert.equal(await page.locator(".ox-mobile-profile").isVisible(), width === 400);
    assert.equal(await page.locator("[data-menu-toggle]").isVisible(), width === 400);
    if (width === 400) {
      assert.equal(await page.locator(".ox-panel").isVisible(), false);
      await page.locator(".ox-mobile-profile").focus();
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Mi perfil");
      await page.locator("[data-menu-toggle]").click();
      assert.equal(await page.locator("[data-menu-toggle]").getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("[data-menu-toggle]").getAttribute("aria-expanded"), "false");
      assert.equal(await page.evaluate(() => document.activeElement.hasAttribute("data-menu-toggle")), true);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (shots) await page.screenshot({ path: `${shots}/module-${width}.png` });
    for (const [path, selector, name] of [
      ["/movil/", ".mv-top a[href='/']", "mobile"],
      ["/tu-proyecto/", "nav a[href='/tu-proyecto/']", "guest"],
      ["/_shell/sin-acceso/anuncios/", ".ox-down a[href='/#home']", "denied"],
    ]) {
      guest = name === "guest";
      await page.goto(origin + path);
      assert.equal(await page.locator(selector).last().isVisible(), true, path);
      if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png` });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${path} ${width}px`);
    }
    guest = false;
    await page.goto(origin + "/#results");
    await page.locator("[data-login]").click();
    await page.waitForURL("**/auth/login");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("oiksys:login-fragment")), "#results");
    await page.goto(origin + "/shell/");
    await page.waitForFunction(() => location.hash === "#results");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("oiksys:login-fragment")), null);
    await page.close();
  }
  const page = await browser.newPage();
  await page.route("**/_shell/v1/nav.json", route => route.fulfill({ status: 503 }));
  await page.route("**/fixture/", route => route.fulfill({ contentType: "text/html", body: '<div data-oiksys-shell><main>Fixture</main></div><script type="module" src="/_shell/v1/shell.js"></script>' }));
  await page.goto(origin + "/fixture/");
  await page.locator("[data-shell-error] a[href='/']").waitFor();
  assert.equal(await page.locator("[data-shell-error] a").textContent(), "Ir a Inicio");
  await page.close();
});
