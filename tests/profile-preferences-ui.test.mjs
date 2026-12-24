import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { emptyProfile } from "../public/profile-model.js";

test("Mi perfil enlaza las preferencias solo para quien ve Anuncios", { skip: !process.env.PLAYWRIGHT_MODULE }, async t => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const out = await tempDir(t, "profile-ui-");
  await build(out);
  const server = createPortalServer({ dist: out });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ["--no-sandbox"] });
  t.after(() => browser.close());
  for (const [role, visible] of [["paid", true], ["agile", false]]) {
    const page = await browser.newPage();
    await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, user: { role, display_name: "Prueba", projects: [] }, workspace: { slug: "demo" }, csrf_token: "test" } }));
    await page.route("**/api/**", route => route.fulfill({ json: route.request().url().endsWith("/api/profile") ? { profile: { ...emptyProfile(), status: "complete" }, csrf_token: "test" } : {} }));
    await page.goto(`http://127.0.0.1:${server.address().port}/shell/`);
    await page.locator("[data-profile-open]").click();
    const editor = page.locator("[data-profile-editor]");
    const link = editor.getByRole("link", { name: "Correo de Anuncios" });
    assert.equal(await link.count(), visible ? 1 : 0, role);
    assert.equal(await editor.getByRole("heading", { name: "Preferencias de las aplicaciones" }).count(), visible ? 1 : 0, role);
    assert.equal(await page.locator('[data-section="ads"]').isVisible(), visible, role);
    if (visible) assert.equal(await link.getAttribute("href"), "/anuncios/correo/");
    await page.close();
  }
  const page = await browser.newPage();
  await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, user: { role: "admin", can_manage_roles: true, display_name: "Prueba", projects: [] }, workspace: { slug: "demo" }, csrf_token: "test" } }));
  await page.route("**/api/**", route => route.fulfill({ json: route.request().url().endsWith("/api/profile") ? { profile: { ...emptyProfile(), status: "complete" }, csrf_token: "test" } : {} }));
  await page.goto(`http://127.0.0.1:${server.address().port}/shell/`);
  await page.locator("[data-profile-open]").click();
  const editor = page.locator("[data-profile-editor]");
  await editor.locator('input[name="proposed_role"]').first().check();
  const link = editor.getByRole("link", { name: "Correo de Anuncios" });
  const nav = page.locator('[data-section="ads"]');
  for (const [role, visible] of [["agile", false], ["paid", true], ["self", true]]) {
    await page.locator("[data-view-as]").selectOption(role);
    assert.equal(await nav.isVisible(), visible, role);
    assert.equal(await link.count(), visible ? 1 : 0, role);
    assert.equal(await editor.getByRole("heading", { name: "Preferencias de las aplicaciones" }).count(), visible ? 1 : 0, role);
    assert.equal(await editor.locator('input[name="proposed_role"]').first().isChecked(), true, role);
  }
  await page.close();
});
