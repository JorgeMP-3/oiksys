// The browser is installed outside the repository; the product still has no dependency on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { handleProfile } from "../src/profile.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { openMenu } from "../test-support/menu.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("UI perfil en el shell: onboarding, temas, descartes, invitados y orden dentro de cada sección", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const dist = await tempDir(t, "n5-ui-");
  const db = await testDb(t);
  const basePath = process.env.PROFILE_BASE_PATH ?? "/";
  const server = createPortalServer({ dist, basePath });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await build(dist, { basePath }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const captures = process.env.PROFILE_SCREENSHOTS;
  if (captures) await mkdir(captures, { recursive: true });
  for (const [width, theme] of [[1440, "light"], [1440, "dark"], [390, "light"], [390, "dark"]]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme });
    page.setDefaultTimeout(30_000);
    page.on("pageerror", error => console.error(error.message));
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    const userId = `00000000-0000-4000-8000-00000000${width === 390 ? "02" : "01"}${theme === "dark" ? "02" : "01"}`;
    // The old front page of /nexo/ no longer exists (#96): the profile is tested in the shell.
    const user = { id: userId, display_name: "Alex", role: "studio", can_manage_roles: false, projects: [] };
    await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, user, csrf_token: "csrf-ui" } }));
    await page.route("**/api/sections/**", route => route.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.route("**/api/profile", async route => {
      const req = route.request();
      if (req.method() !== "GET") assert.equal(req.headers()["x-csrf-token"], "csrf-ui");
      const result = await handleProfile({ method: req.method(), body: req.postDataJSON(), userId, db, csrfToken: "csrf-ui" });
      if (result.status !== 200) console.error("profile response", result, req.postDataJSON());
      return route.fulfill({ status: result.status, json: result.body });
    });
    await page.goto(origin + basePath + "shell/#home");
    const editor = page.locator("[data-profile-editor]");
    await editor.waitFor({ state: "visible" });
    assert.match(await editor.textContent(), /confirmarán tu propuesta/);
    await page.getByLabel("Departamento propuesto").selectOption("studio");
    await page.getByRole("radio", { name: "Estudio", exact: true }).check();
    if (captures) await editor.screenshot({ path: join(captures, `onboarding-${width}-${theme}.png`), style: ".top { position: relative !important; }" });
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("checkbox", { name: "Grapheus", exact: true }).check();
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("checkbox", { name: "IA y automatización" }).check();
    await page.getByLabel("Tema", { exact: true }).selectOption(theme);
    // Theme and background are in «Tu vista», inside the same dialog (#421): they are saved at once and the editor goes
    // on.
    await page.getByLabel("Fondo", { exact: true }).selectOption("cool");
    await page.getByRole("button", { name: "Guardar mi perfil" }).click();
    await page.waitForFunction(() => document.querySelector("[data-profile-editor]").hidden);
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    assert.equal(await page.locator("html").getAttribute("data-background"), "cool");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const recommendation = page.locator(".recommendation").filter({ has: page.getByRole("heading", { name: "MCP de Nexo en Claude", exact: true }) });
    await recommendation.getByRole("button", { name: "Descartar" }).click();
    await recommendation.waitFor({ state: "detached" });
    if (captures) await page.locator("[data-nexo-panel]").screenshot({ path: join(captures, `profile-${width}-${theme}.png`), style: ".top { position: relative !important; }" });
    await page.reload();
    await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
    assert.equal(await recommendation.count(), 0);
    assert.equal(await editor.isVisible(), false);
    await openMenu(page); await page.getByRole("button", { name: "Mi perfil" }).click();
    await page.getByRole("button", { name: "Borrar mis preferencias" }).click();
    await page.waitForFunction(() => document.querySelector("[data-profile-status]").textContent.includes("borrado"));
    assert.equal((await handleProfile({ method: "GET", userId, db })).body.profile, null);
    assert.deepEqual(errors, []);
    await page.reload(); await editor.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Saltar por ahora" }).click();
    await page.waitForFunction(() => document.querySelector("[data-profile-editor]").hidden);
    await page.reload(); await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
    assert.equal(await editor.isVisible(), false);
    await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, user: { ...user, is_guest: true }, csrf_token: "csrf-ui" } }));
    await page.reload(); await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
    await openMenu(page); await page.getByRole("button", { name: "Mi perfil" }).click();
    assert.match(await editor.textContent(), /rol es Cliente/);
    assert.equal(await editor.getByRole("radio").count(), 0);
    // The shell separates Estudio and Paid: the preferences do not change what belongs to each.
    await handleProfile({ method: "PUT", userId, db, body: { status: "complete", block_order: ["grapheus", "alerts", "today"] } });
    await page.reload(); await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
    await page.evaluate(() => {
      const panel = document.querySelector("[data-nexo-panel]");
      // Synthetic cards: the order by profile is tested on any block with data-panel-block.
      for (const key of ["today", "alerts", "grapheus"]) {
        if (panel.querySelector(`[data-panel-block="${key}"]`)) continue;
        const card = document.createElement("article"); card.dataset.panelBlock = key; panel.append(card);
      }
      const make = (name, keys) => {
        const section = document.createElement("section"); section.dataset.testSection = name;
        const title = document.createElement("h2"); title.textContent = name; section.append(title);
        for (const key of keys) section.append(panel.querySelector(`[data-panel-block="${key}"]`));
        panel.append(section); return section;
      };
      const studio = make("studio", ["today", "grapheus"]), paid = make("paid", ["alerts"]);
      const notice = document.createElement("p"); notice.dataset.testNotice = ""; notice.textContent = "Aviso del departamento";
      studio.insertBefore(notice, studio.querySelector('[data-panel-block="grapheus"]'));
      const anotherToday = studio.querySelector('[data-panel-block="today"]').cloneNode(true);
      anotherToday.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
      anotherToday.removeAttribute("id"); paid.append(anotherToday);
      // The shell may hide a section because of the confirmed role; the profile does not reveal it.
      paid.hidden = true;
      const value = { items: [{ name: "Sintético" }], total: 1, error: null };
      panel.nexoPanelValue = { today: value, alerts: value, grapheus: value };
      panel.dispatchEvent(new CustomEvent("nexo:panel"));
    });
    assert.deepEqual(await page.locator('[data-test-section="studio"] > [data-panel-block]').evaluateAll(nodes => nodes.map(n => n.dataset.panelBlock)), ["grapheus", "today"]);
    assert.deepEqual(await page.locator('[data-test-section="paid"] > [data-panel-block]').evaluateAll(nodes => nodes.map(n => n.dataset.panelBlock)), ["alerts", "today"]);
    assert.equal(await page.locator('[data-test-section="paid"]').isHidden(), true);
    assert.deepEqual(await page.locator('[data-panel-block="today"]').evaluateAll(nodes => nodes.map(node => node.hidden)), [false, false]);
    assert.deepEqual(await page.locator('[data-test-section="studio"] > *').evaluateAll(nodes => nodes.map(node => node.dataset.panelBlock ?? (node.hasAttribute("data-test-notice") ? "notice" : "heading"))), ["heading", "grapheus", "notice", "today"]);
    // On changing section, cards are missing: the profile is still available with no exceptions.
    await page.evaluate(() => {
      const panel = document.querySelector("[data-nexo-panel]");
      panel.querySelectorAll("[data-panel-block]").forEach(node => node.remove());
      panel.dispatchEvent(new CustomEvent("nexo:panel"));
    });
    assert.deepEqual(errors, []);
    await page.close();
  }
});
