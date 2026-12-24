// A real browser against the BFF, with synthetic sessions and /nexo/me. No live data.
import { openMenu, openProfile, closeFirstProfile } from "../test-support/menu.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));
const publicGuide = JSON.parse(await readFile(new URL("../content/guides.json", import.meta.url))).guides.find(guide => guide.id === "plane");

async function setup(t, viewport) {
  const directory = await tempDir(t, "client-ui-");
  const dist = join(directory, "dist");
  await build(dist);
  const calls = [], state = { role: 5, unavailable: false, projects: [
    { id, name: 'Proyecto <img src=x onerror="alert(1)"> & Compañía', identifier: "CLI", role: 5 },
    { id: other, name: "Otra campaña compartida", identifier: "OTRA", role: 5 },
    { id: "https://evil.test", name: "No es un proyecto válido", role: 5 },
  ] };
  const server = createBffServer({ key: randomBytes(32), secret: "synthetic-" + "s".repeat(40),
    ownerIds: [id], matrix, workspace: "otro-equipo", websDir: join(directory, "webs"), dist }, {
    db: await testDb(t), fetchImpl: async url => {
      const path = new URL(url).pathname; calls.push(path);
      if (path === "/oauth/revoke") return Response.json({});
      assert.equal(path, "/nexo/me", "Tu proyecto no consulta secciones ni datos adicionales");
      return state.unavailable ? Response.json({ error: "invalid_token" }, { status: 401 }) : Response.json({
        schema_version: "nexo-me.v1", user: { id, display_name: "Persona invitada" },
        workspace: { slug: "otro-equipo", role: state.role }, projects: state.projects,
      });
    },
  });
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const session = await server.sessionStore.create({ access_token: "synthetic-access", refresh_token: "synthetic-refresh",
    expires_at: Date.now() + 3600_000, user: { id } });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "__Host-nexo", value: session.cookie, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
  // Local proxy of the deployment origin: it keeps the Secure cookie, the CSP and the Origin of logout.
  await context.route(PUBLIC_ORIGIN + "/**", async route => {
    const request = route.request(), url = new URL(request.url());
    const response = await fetch(origin + url.pathname + url.search, { method: request.method(),
      headers: await request.allHeaders(), body: request.postDataBuffer() ?? undefined, redirect: "manual" });
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  const page = await context.newPage(); page.setDefaultTimeout(30_000);
  return { page, context, server, calls, state, session };
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`guest ${viewport.width}: only Tu proyecto, its links and the Plane guide, with no internal readers`, { skip: !browserModule }, async t => {
    const f = await setup(t, viewport), { page } = f, requests = [], errors = [], failures = [];
    page.on("request", request => requests.push(new URL(request.url()).pathname));
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => { if (response.status() >= 400) failures.push(response.status()); });
    await page.goto(PUBLIC_ORIGIN + "/#paid");
    await page.getByRole("heading", { name: f.state.projects[0].name, exact: true }).waitFor();
    assert.deepEqual(await page.locator("nav a").allTextContents(), ["Inicio", "Tu proyecto"]);
    assert.equal(await page.getByRole("heading", { name: "Tu proyecto", exact: true }).count(), 1);
    assert.equal(await page.locator("[data-client-projects] article").count(), 2);
    assert.equal(await page.locator("[data-client-projects] img").count(), 0, "el nombre se trata como texto");
    assert.deepEqual(await page.locator("[data-client-projects] a").evaluateAll(links => links.map(a => a.href)), [
      `https://plane.oiksys.example/otro-equipo/projects/${id}/issues/`,
      `https://plane.oiksys.example/otro-equipo/projects/${other}/issues/`,
    ]);
    assert.equal(await page.getByRole("heading", { name: "Guías de Plane", exact: true }).count(), 1);
    assert.equal(await page.getByRole("heading", { name: publicGuide.title, exact: true }).count(), 1);
    assert.deepEqual(await page.locator('#guias article h3').allTextContents(), [publicGuide.title], "solo la guía pública de consulta, sin las de gestión");
    assert.equal(await page.locator("[data-session-error]").isVisible(), false);
    assert.doesNotMatch(await page.locator("body").innerText(), /Departamentos|Aplicaciones|Noticias|Resultados|Paid Media|Mi perfil|Confirmar roles/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desbordamiento en móvil");
    // The old shortcuts and bookmarks do not open the team's menu either.
    await page.keyboard.press("Control+k");
    assert.equal(await page.getByRole("dialog").count(), 0);
    for (const path of ["/shell/#results", "/noticias/", "/aplicaciones/", "/guias/"]) {
      await page.goto(PUBLIC_ORIGIN + path);
      await page.getByRole("heading", { name: f.state.projects[0].name, exact: true }).waitFor();
      assert.deepEqual(await page.locator("nav a").allTextContents(), ["Inicio", "Tu proyecto"]);
    }
    assert.ok(!requests.some(path => /^\/api\//.test(path)), "cero peticiones de departamento, perfil o cualquier API interna");
    assert.ok(!requests.some(path => /\/(shell|profile|nexo-ui)\.js$|roles\.json|search-index\.json/.test(path)));
    assert.ok(f.calls.every(path => path === "/nexo/me"));
    assert.deepEqual(errors, []); assert.deepEqual(failures, []);
    assert.ok((await page.screenshot({ fullPage: true })).length > 0);
    await page.getByRole("button", { name: "Salir de Nexo", exact: true }).click();
    await page.waitForURL(PUBLIC_ORIGIN + "/");
    await page.waitForFunction(() => !document.querySelector("[data-client-shell]"));
    assert.equal(await f.server.sessionStore.get(f.session.cookie), null);
  });
}

test("Tu proyecto: with no projects and an expired session; a member keeps the menu and the client preview", { skip: !browserModule }, async t => {
  const f = await setup(t, { width: 390, height: 844 }), { page } = f;
  f.state.projects = [];
  await page.goto(PUBLIC_ORIGIN + "/");
  await page.getByText("Todavía no tienes proyectos compartidos en Plane.", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-client-projects] a").count(), 0);
  // Clients switched off from the panel (#205): the notice, with no projects, and the way out is still available.
  await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, csrf_token: "csrf",
    client_access: false, plane_connected: true, plane_connectable: true, user: { id, display_name: "Persona invitada", is_guest: true, projects: [] } } }));
  await page.reload();
  await page.getByText(/Tu acceso a .+ no está activo ahora/).waitFor();
  assert.equal(await page.locator("[data-logout]").isDisabled(), false);
  // Only the notice and the way out (#235): no presentation of projects, no guides, no «Conectar Plane».
  for (const selector of ["#tu-proyecto", "#guias", "[data-plane-connect]"]) assert.equal(await page.locator(selector).isVisible(), false, selector);
  await page.unroute("**/auth/session");
  // Someone who has never entered through Plane is not a known client yet (#1436): only «Termina de entrar», with its button.
  await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, csrf_token: "csrf",
    client_access: false, plane_connected: false, plane_connectable: true, user: { id, display_name: "Persona invitada", is_guest: true, projects: [] } } }));
  await page.reload();
  await page.getByText("Termina de entrar", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-plane-connect]").isVisible(), true);
  for (const selector of ["#tu-proyecto", "#guias"]) assert.equal(await page.locator(selector).isVisible(), false, selector);
  await page.unroute("**/auth/session");
  await page.reload();
  await page.getByText("Todavía no tienes proyectos compartidos en Plane.", { exact: true }).waitFor();
  // It expires after the HTML is received, during the client's session request.
  await page.route("**/auth/session", async route => { f.state.unavailable = true; await route.fallback(); });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-session-error]").waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-client-projects] a").count(), 0);
  assert.equal(await page.locator("[data-nexo-shell]").count(), 0);
  await page.unroute("**/auth/session");
  f.state.unavailable = false; f.state.role = 15;
  const fresh = await f.server.sessionStore.create({ access_token: "synthetic-access", refresh_token: "synthetic-refresh",
    expires_at: Date.now() + 3600_000, user: { id } });
  await f.context.addCookies([{ name: "__Host-nexo", value: fresh.cookie, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
  await page.route("**/api/**", route => route.fulfill({ json: {} }));
  await page.route("**/api/issues/**", route => route.fulfill({ status: 401, json: {} }));
  await page.goto(PUBLIC_ORIGIN + "/");
  await page.locator("[data-user-name]").filter({ hasText: "Persona invitada" }).waitFor({ state: "attached" });
  await closeFirstProfile(page);
  await openMenu(page);
  assert.equal(await page.locator('[aria-label="Departamentos"]').isVisible(), true);
  assert.equal(await page.getByRole("navigation", { name: "General", exact: true }).getByRole("link", { name: "Inicio", exact: true }).isVisible(), true);
  for (const name of ["Aplicaciones", "Guías", "Noticias"]) assert.equal(await page.getByRole("navigation", { name: "Portal", exact: true }).getByRole("link", { name, exact: true }).isVisible(), true);
  await openProfile(page);
  await page.locator("[data-view-as]").selectOption("client");
  assert.equal(await page.locator("[data-client-shell]").count(), 0, "Ver como Cliente de un miembro no lo convierte en invitado");
});
