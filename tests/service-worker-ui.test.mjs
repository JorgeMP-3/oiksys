// The service worker of the application installed on a phone (/sw.js): it keeps only the files with a fingerprint, which
// are the same for everybody, and it is emptied when the person signs out. In a real browser, with invented answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { closeWhole } from "../test-support/close-whole.mjs";
import { writePages } from "../test-support/written-pages.mjs";
import matrix from "../content/roles.json" with { type: "json" };

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const SESSION = { authenticated: true, workspace: { slug: "demo" }, csrf_token: "synthetic-csrf", user: { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "paid" } };

test("it keeps only what has a fingerprint, and signing out empties it", { skip: !browserModule }, async (t) => {
  const dist = await tempDir(t, "service-worker-");
  await build(dist);
  const server = createPortalServer({ dist });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true }), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await Promise.all(browser.contexts().map(closeWhole)); await browser.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // On the context, so it also answers what goes through the worker.
  await context.route(/\/(?:auth|api)\//, (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
  await context.route("**/auth/session", (route) => route.fulfill({ json: SESSION }));
  await context.route("**/auth/logout", (route) => route.fulfill({ json: { logged_out: true } }));
  await writePages(context, { matrix, user: { ...SESSION.user, is_guest: false } });
  const page = await context.newPage();
  await page.goto(origin + "/next/perfil/");
  // The page asks for the worker only in the installed application, which a browser of a test cannot be.
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js", { scope: "/" }); await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await page.locator(".ok-topnav a").first().waitFor({ state: "attached" });
  const kept = () => page.evaluate(async () => {
    const out = [];
    for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) out.push(new URL(url).pathname + new URL(url).search);
    return out;
  });
  const cached = await kept();
  assert.ok(cached.length > 0, "the static files are kept");
  for (const url of cached) assert.match(url, /^\/(?!api\/|auth\/|next\/)[^?]+\?v=[0-9a-f]{16}$/, url);
  await page.locator("main [data-ok-logout]").click();
  await page.waitForURL((url) => url.pathname !== "/next/perfil/");
  await page.waitForFunction(async () => (await caches.keys()).length === 0);
});
