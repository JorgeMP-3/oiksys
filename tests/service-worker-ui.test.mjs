// The service worker of the application installed on a phone (/sw.js): it keeps only the files with a fingerprint, which
// are the same for everybody, and it is emptied when the person signs out. In a real browser, with invented data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bff, ANA } from "../test-support/herramientas.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

test("it keeps only what has a fingerprint, and signing out empties it", { skip: !browserModule }, async (t) => {
  const f = await bff(t, { construir: true }), cookie = await f.sesion(ANA), origin = f.origen;
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), [name, value] = cookie.split("=");
  await context.addCookies([{ name, value, url: origin }]);
  const page = await context.newPage();
  await page.goto(origin + "/next/");
  // The page asks for it only in the installed application, which a browser without a window cannot be.
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => navigator.serviceWorker.ready));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await page.locator("[data-ok-menu] a").first().waitFor();
  const cached = await page.evaluate(async () => {
    const out = [];
    for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) out.push(new URL(url).pathname + new URL(url).search);
    return out;
  });
  assert.ok(cached.length > 0, "the static files are kept");
  for (const url of cached) assert.match(url, /^\/(?!api\/|auth\/|next\/)[^?]+\?v=[0-9a-f]{16}$/, url);
  await page.goto(origin + "/next/perfil/");
  await page.locator("[data-ok-logout]").first().click();
  await page.waitForURL(origin + "/next/");
  await page.waitForFunction(async () => (await caches.keys()).length === 0);
});
