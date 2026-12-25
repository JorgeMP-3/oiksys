// Interface of the installation's own login: the notice «sin vínculo» in the sign-in and the card «Conectar Plane» in
// the shell
// and in Tu proyecto. Synthetic session served by route(); the BFF is already tested in bff-oidc.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const ID = "00000000-0000-4000-8000-000000000001";
const session = (extra, user = {}) => ({ authenticated: true, workspace: { slug: "ejemplo" }, csrf_token: "synthetic-csrf",
  user: { id: ID, display_name: "Persona", role: null, projects: [], ...user }, ...extra });

test("Own login: the notice of the missing link, and «Conectar Plane» only for whoever can connect it", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), dir = await tempDir(t, "login-propio-ui-");
  await build(dir);
  const server = createPortalServer({ dist: dir }), browser = await chromium.launch({ headless: true });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function open(path, value, sections = { status: 503, json: { error: "request_failed" } }) {
    const page = await browser.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message)); page.setDefaultTimeout(30_000);
    await page.route("**/auth/session", route => route.fulfill({ json: value }));
    await page.route("**/api/**", route => route.fulfill(sections));
    await page.route("**/api/issues/**", route => route.fulfill({ status: 401, json: {} }));
    await page.goto(origin + path);
    t.after(() => page.close());
    return { page, errors };
  }

  // Sign-in: each notice only appears with its own (?aviso=sin-vinculo, or ?aviso=cuenta-lista of the sign-up).
  for (const [query, shown] of [["", null], ["?aviso=sin-vinculo", "sin-vinculo"], ["?aviso=cuenta-lista", "cuenta-lista"],
                                ["?aviso=otro", null]]) {
    const page = await browser.newPage(); await page.goto(origin + "/" + query);
    await page.locator("[data-login]").waitFor();
    for (const notice of ["sin-vinculo", "cuenta-lista"])
      assert.equal(await page.locator(`[data-aviso="${notice}"]`).isVisible(), shown === notice, `${query || "no notice"}: ${notice}`);
    if (shown === "sin-vinculo") assert.match(await page.locator('[data-aviso="sin-vinculo"]').textContent(), /enlace/);
    if (shown === "cuenta-lista") assert.match(await page.locator('[data-aviso="cuenta-lista"]').textContent(), /ya está lista: entra con tu correo/);
    await page.close();
  }

  // A single button: with `unico`, only «Entrar» towards OikSys, with the focus of the entrance; «Entrar con
  // Plane» leaves the front page. With `propio` and no `unico`, both; with no `propio`, only that of Plane.
  for (const [methods, visible] of [[{ plane: true, propio: true, unico: true }, ["Entrar"]],
                                     [{ plane: true, propio: true, unico: false }, ["Entrar con Plane", "Entrar con OikSys"]],
                                     [{ plane: true, propio: false, unico: false }, ["Entrar con Plane"]]]) {
    const page = await browser.newPage();
    await page.route("**/auth/metodos", route => route.fulfill({ json: methods }));
    await page.goto(origin + "/?next=/anuncios/");
    await page.locator("[data-login]").waitFor({ state: "attached" });
    await page.waitForFunction(unico => !unico || document.querySelector("[data-login]").hidden, methods.unico);
    await page.waitForTimeout(150);
    const shown = await page.locator(".actions a:visible").allTextContents();
    // The visible name comes from {marca} (OikSys or Nexo, depending on the output served): it is not fixed here.
    assert.deepEqual(shown.map(s => s.trim().replace(/^Entrar con (OikSys|Nexo)$/, "Entrar con {marca}")),
      visible.map(s => s.replace("Entrar con OikSys", "Entrar con {marca}")), JSON.stringify(methods));
    if (methods.unico) {
      assert.equal(await page.locator("[data-entrada-foco]").getAttribute("href"), "/auth/oidc/login?next=%2Fanuncios%2F");
      assert.equal(await page.locator("[data-entrada-foco]").count(), 1);
    }
    await page.close();
  }

  // Shell: a card with the way back to the current page, only if the OIDC session can connect Plane.
  const cases = [
    [{ plane_connected: false, plane_connectable: true }, true],
    [{ plane_connected: false, plane_connectable: false }, false],
    [{ plane_connected: true, plane_connectable: false }, false],
    [{}, false]
  ];
  for (const [extra, shown] of cases) {
    const { page, errors } = await open("/shell/", session(extra, { role: "admin", can_manage_roles: true, is_owner: true }));
    // The shell finishes painting when its content is no longer busy: what the person sees.
    await page.locator('.shell-content[aria-busy="false"]').waitFor();
    const card = page.locator("[data-plane-connect]").first();
    assert.equal(await card.isVisible(), shown, JSON.stringify(extra));
    if (shown) assert.equal(await card.locator("[data-plane-connect-link]").getAttribute("href"), "/auth/plane/connect");
    assert.deepEqual(errors, []);
  }

  for (const path of ["/shell/", "/tu-proyecto/"]) {
    const { page } = await open(path, session({ plane_connected: false, plane_connectable: true, plane_autolink_attempted: true },
      { role: "admin", can_manage_roles: true, is_owner: true, is_guest: path === "/tu-proyecto/" }));
    const notice = page.locator("[data-plane-connect]").first();
    await notice.waitFor({ state: "visible" });
    assert.match(await notice.textContent(), /No se ha podido conectar Plane/);
    assert.match(await notice.textContent(), /no se ha podido conectar Plane/);
  }

  // If the session falls (401: expired, link withdrawn or person deactivated), the card goes with it.
  {
    const { page, errors } = await open("/shell/", session({ plane_connected: false, plane_connectable: true }, { role: "admin" }),
      { status: 401, json: { error: "authentication_required" } });
    await page.locator("[data-session-error]").first().waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-plane-connect]").first().isVisible(), false, "after the 401 connecting is not offered");
    assert.deepEqual(errors, []);
  }

  // Tu proyecto (guest: whoever never came in through Plane), with the same rule.
  for (const [extra, shown] of cases.slice(0, 2)) {
    const { page, errors } = await open("/tu-proyecto/", session(extra, { is_guest: true, role: "client" }));
    await page.waitForFunction(() => document.querySelector("main")?.getAttribute("aria-busy") !== "true" || document.readyState === "complete");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-plane-connect]").isVisible(), shown, "tu-proyecto " + JSON.stringify(extra));
    assert.deepEqual(errors, []);
  }
});
