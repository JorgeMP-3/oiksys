import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

test("#198: Portal no salta al recibir la barra lateral en fragmentos de HTML", { skip: !browserModule }, async t => {
  const directory = await tempDir(t, "rail-stream-");
  await build(directory);
  const html = await readFile(join(directory, "bienvenida/index.html"), "utf8");
  // The cut that was seen: only the first link of Portal has arrived; the rest and the account are missing.
  const cut = html.indexOf("</a>", html.indexOf('id="nx-nav"')) + 4;
  assert.ok(cut > 4);
  const assets = createPortalServer({ dist: directory });
  let releaseHtml;
  const server = createServer(async (req, res) => {
    if (req.url !== "/bienvenida/") return assets.emit("request", req, res);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.write(html.slice(0, cut));
    await new Promise(resolve => { releaseHtml = resolve; });
    res.end(html.slice(cut));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(async () => { releaseHtml?.(); await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 844 }, colorScheme: theme, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.shifts = [];
      new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shifts.push(entry.value); })
        .observe({ type: "layout-shift", buffered: true });
    });
    let releaseSession;
    const session = new Promise(resolve => { releaseSession = resolve; });
    await page.route("**/auth/session", async route => {
      await session;
      await route.fulfill({ json: { authenticated: true, user: { id: "demo", role: "paid", display_name: "Persona de demostración" } } });
    });
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/bienvenida/`, { waitUntil: "commit" });
      await page.locator(".ox-portal a").first().waitFor({ state: "attached" });
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
      const partialVisible = await page.locator(".ox-portal").isVisible();
      releaseHtml(); await page.waitForLoadState("domcontentloaded");
      await page.locator(".ox-portal").waitFor({ state: "visible" });
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => window.shifts.reduce((sum, value) => sum + value, 0)), 0, `${theme}: CLS antes de la sesión`);
      assert.equal(partialVisible, false, "la barra espera completa, sin depender de JavaScript ni de la sesión");
      assert.equal(await page.locator("#nx-nav a:visible").count(), 5);
      const portal = await page.locator(".ox-portal").boundingBox(), search = await page.locator(".ox-search").boundingBox();
      releaseSession(); await page.locator("[data-welcome]").waitFor({ state: "visible" });
      assert.deepEqual(await page.locator(".ox-portal").boundingBox(), portal);
      assert.deepEqual(await page.locator(".ox-search").boundingBox(), search);
      await page.locator('#nx-nav a[href="/aplicaciones/"]').focus();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("href")), "/aplicaciones/");
    } finally { releaseHtml?.(); releaseSession(); await context.close(); }
  }
});
