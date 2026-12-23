// Prueba optativa: PROFILE_BROWSER_MODULE=/ruta/playwright/index.mjs node --test tests/profile-guardado-ui.test.mjs
// Guardado de «Tu vista» dentro del diálogo «Mi perfil» (#421, NO APTO de la revisión de #439):
// con una respuesta lenta manda la última elección, y un error se dice dentro del diálogo modal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { handleProfile } from "../src/profile.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { openProfile } from "../test-support/menu.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("Mi perfil: con un guardado lento gana la última elección y el error se dice dentro del diálogo", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const dist = await tempDir(t, "w5-guardado-");
  const db = await testDb(t);
  const server = createPortalServer({ dist, basePath: "/" });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await build(dist, { basePath: "/" }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const userId = "00000000-0000-4000-8000-000000000421";
  const saved = async () => (await handleProfile({ method: "GET", userId, db })).body.profile;
  await handleProfile({ method: "PUT", userId, db, body: { status: "complete", theme: "light", background: "neutral" } });

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  page.setDefaultTimeout(5000);
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, csrf_token: "csrf-ui",
    user: { id: userId, display_name: "Alex · Sintético", role: "studio", can_manage_roles: false, projects: [] } } }));
  await page.route("**/api/sections/**", route => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  // `hold` retiene el próximo PUT hasta `release()`; `fail` responde 503 sin guardar.
  const puts = []; let hold = false, fail = false, held, release;
  await page.route("**/api/profile", async route => {
    const req = route.request();
    if (req.method() === "PUT") {
      puts.push(req.postDataJSON());
      if (fail) return route.fulfill({ status: 503, json: { error: "unavailable" } });
      if (hold) { hold = false; const gate = new Promise(resolve => { release = resolve; }); held(); await gate; }
    }
    const result = await handleProfile({ method: req.method(), body: req.postDataJSON(), userId, db, csrfToken: "csrf-ui" });
    return route.fulfill({ status: result.status, json: result.body });
  });
  await page.goto(origin + "/shell/#home");
  await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
  await openProfile(page);
  const dialog = page.locator("[data-profile-dialog]"), themeSelect = page.locator("[data-shell-theme]");
  assert.equal(await themeSelect.inputValue(), "light");

  // 1. Oscuro con respuesta lenta y, antes de que llegue, otra vez claro: se guarda y se ve claro.
  hold = true;
  const firstHeld = new Promise(resolve => { held = resolve; });
  await themeSelect.selectOption("dark"); await firstHeld;
  await themeSelect.selectOption("light");
  const second = page.waitForRequest(req => req.url().endsWith("/api/profile") && req.method() === "PUT" && req.postDataJSON()?.theme === "light", { timeout: 3000 });
  release();
  const secondResponse = await (await second).response();
  assert.equal(secondResponse.status(), 200);
  await page.waitForFunction(() => document.querySelector("[data-profile-dialog-status]")?.textContent === "Preferencias guardadas.");
  assert.deepEqual(puts.map(body => body.theme), ["dark", "light"], "la segunda elección también sale");
  assert.equal((await saved()).theme, "light", "guardado: la última elección");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light", "tema visible: la última elección");
  assert.equal(await themeSelect.inputValue(), "light", "selector: la última elección");

  // 2. El guardado falla con el diálogo abierto: el mensaje está dentro del modal y se ve lo que sigue guardado.
  fail = true;
  await page.locator("[data-shell-background]").selectOption("warm");
  const message = dialog.getByRole("status").filter({ hasText: "No hemos podido guardar tus preferencias" });
  await message.waitFor({ state: "visible" });
  assert.equal(await dialog.evaluate(node => node.open && node.matches(":modal")), true, "el diálogo sigue modal");
  assert.equal(await page.evaluate(() => {
    const dialog = document.querySelector("[data-profile-dialog]");
    return [...document.querySelectorAll('[role="status"]')].filter(node => /No hemos podido guardar/.test(node.textContent)).every(node => dialog.contains(node));
  }), true, "el mensaje no queda tras el velo");
  assert.equal(await page.locator("[data-profile-status]").textContent(), "", "fuera del diálogo no se repite");
  assert.equal((await saved()).background, "neutral");
  assert.equal(await page.locator("html").getAttribute("data-background"), "neutral", "se ve lo guardado");
  assert.equal(await page.locator("[data-shell-background]").inputValue(), "neutral");

  // 3. Con el diálogo cerrado, el estado vuelve a decirse fuera.
  fail = false;
  await page.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" });
  await page.locator(".theme").click();
  await page.waitForFunction(() => document.querySelector("[data-profile-status]").textContent === "Preferencias guardadas.");
  assert.equal((await saved()).theme, "dark");
  assert.deepEqual(errors, []);
  await page.close();
});
