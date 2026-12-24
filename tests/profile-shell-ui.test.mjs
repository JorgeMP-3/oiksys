// Real shell and preferences with a database; the answers of identity and data are synthetic.
import { go, openProfile, closeProfile } from "../test-support/menu.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { handleProfile } from "../src/profile.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
const browserModule = process.env.PROFILE_BROWSER_MODULE;

test("shell: Rubik local, listas #1066, Hoy, filtros y cursores, temas, destinos null y cierre real 401", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const directory = await tempDir(t, "n5-shell-");
  const db = await testDb(t);
  const server = createPortalServer({ dist: directory, basePath: "/" });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await build(directory, { basePath: "/" }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const userId = "00000000-0000-4000-8000-000000000001";
  const projectId = "00000000-0000-4000-8000-000000000002";
  const captures = process.env.PROFILE_SCREENSHOTS;
  if (captures) await mkdir(captures, { recursive: true });
  const backgrounds = new Map();
  for (const width of [1440, 390]) for (const theme of ["light", "dark"]) for (const background of ["neutral", "warm", "cool"]) {
    await handleProfile({ method: "PUT", userId, db, body: { status: "complete", proposed_role: "management", theme, background,
      interests: ["resultados", "clientes", "comunicacion", "automatizacion", "organizacion", "creatividad"] } });
    const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme }); page.setDefaultTimeout(30_000);
    const errors = [], requests = []; page.on("pageerror", error => errors.push(error.message)); page.on("request", request => requests.push(request.url()));
    await page.route("**/auth/session", route => route.fulfill({ json: { authenticated: true, workspace: {slug:"ejemplo"}, csrf_token: "synthetic-csrf",
      user: { id: userId, role: "studio", display_name: "Alex · Sintético", is_guest: false, can_manage_roles: false, projects: [{ id: projectId, name: "Cliente sintético", identifier: "TEST" }] } } }));
    const control = { unauthorized: false };
    const work = (name, key = "TEST-1") => ({ id: "00000000-0000-4000-8000-000000000003", key, name, href: `/ejemplo/browse/${key}/` });
    const project = { id: projectId, identifier: "TEST", name: "Cliente sintético" };
    await page.route("**/api/sections/today", route => route.fulfill({ json: { today: { total: 1, error: null,
      items: [{ ...work("Mi tarea de hoy"), client: { name: "Cliente sintético" }, date: "2026-10-21" }] } } }));
    await page.route("**/api/sections/studio*", route => {
      const params = new URL(route.request().url()).searchParams;
      return route.fulfill({ json: { schema_version: "nexo-estudio.v1", generated_at: "2026-10-21T10:00:00Z",
        filters: { project_ids: params.get("project_id") ? [params.get("project_id")] : [], assignee_ids: params.get("mine") === "1" ? [userId] : [], kind: params.get("kind") ?? "all" },
        pending: [{ work_item: work(params.has("cursor_pending") ? "Pendiente · Página 2" : "Pendiente sintético"), project, kind: "design", phase: "ready_for_design", assignees: [{ id: userId, display_name: "Alex" }], due_date: "2026-10-22" }],
        to_review: [{ work_item: work(params.has("cursor_to_review") ? "Revisión · Página 2" : "Propuesta sintética"), what: "proposal", reviewers: [{ id: userId, display_name: "Alex" }], href: "/ejemplo/browse/TEST-1/" }],
        performance: [{ work_item: work("Creatividad sintética"), creative: { ad_id: "synthetic-ad", name: "Creatividad", platform: "meta" }, period: { from: "2026-10-01", to: "2026-10-21" }, metrics: { spend: "100.00", impressions: 1000, ctr: "0.02", cpl: null, leads: 0 }, verdict: { state: "vigilar", source: "jev" }, href: "/ejemplo/browse/TEST-1/" }],
        next_cursor: { pending: params.has("cursor_pending") ? null : "opaque-pending", to_review: params.has("cursor_to_review") ? null : "opaque-review", performance: null },
      } });
    });
    await page.route("**/api/sections/paid*", route => control.unauthorized ? route.fulfill({ status: 401, json: { error: "authentication_required" } }) : route.fulfill({ json: {
      schema_version: "nexo-paid.v1", generated_at: "2026-10-21T10:00:00Z", platforms: { meta: "available", google: "coming", tiktok: "coming" },
      ready_to_publish: [{ work_item: work("Lista para publicar"), formats: ["1080x1350"], delivery: { state: "ready", href: "/ejemplo/grapheus" }, linked_ads: 0 }],
      stats: [{ project, period: { from: "2026-10-01", to: "2026-10-21" }, spend: "100.00", leads: 2, cpl: "50.00", source: "analysis" }],
      alerts: [{ project, ad: { id: "synthetic-ad", name: "Anuncio a vigilar" }, verdict: "vigilar", value: "0.76", since: "2026-10-21T10:00:00Z", href: "/ejemplo/browse/TEST-1/" }],
      next_cursor: { ready_to_publish: null, stats: null, alerts: null },
    } }));
    let delay = null, observed, release;
    await page.route("**/api/profile", async route => {
      const request = route.request();
      if (delay === request.method()) { observed(); await new Promise(resolve => { release = resolve; }); }
      const result = await handleProfile({ method: request.method(), body: request.postDataJSON(), userId, db, csrfToken: "synthetic-csrf" });
      await route.fulfill({ status: result.status, json: result.body });
    });
    await page.goto(origin + "/shell/#studio");
    await page.locator("[data-profile-open]:not([hidden])").waitFor({ state: "attached" });
    await page.getByText("Propuesta sintética", { exact: true }).waitFor();
    assert.equal(await page.locator('[data-panel-block="today"]').evaluate(node => node.closest("[data-view]").dataset.view), "home");
    assert.equal(await page.locator('[data-panel-block="pending"]').evaluate(node => node.closest("[data-view]").dataset.view), "studio");
    assert.match(await page.locator('[data-panel-block="pending"]').textContent(), /Lista para diseñar/);
    assert.match(await page.locator('[data-panel-block="performance"]').textContent(), /100.00/);
    assert.match(await page.locator('[data-panel-block="grapheus"]').textContent(), /Revisan: Alex/);
    await page.evaluate(() => document.fonts.ready);
    const style = await page.locator("body").evaluate(node => {
      const css = getComputedStyle(node); return { font: css.fontFamily, background: css.backgroundColor, accent: css.getPropertyValue("--shell-accent").trim(), fontLoaded: document.fonts.check("16px Rubik") };
    });
    assert.match(style.font, /Rubik/); assert.equal(style.fontLoaded, true); assert.equal(style.accent, "#fbbe0a");
    assert.ok(requests.some(url => url.endsWith("/brand/rubik-latin-variable.woff2")));
    assert.ok(requests.every(url => url.startsWith(origin + "/")), "solo recursos del propio sitio");
    backgrounds.set(`${theme}-${background}`, style.background);
    assert.equal(await page.locator("[data-shell-theme]").inputValue(), theme);
    assert.equal(await page.locator("[data-shell-background]").inputValue(), background);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const crm = page.locator(".recommendation").filter({ has: page.getByRole("heading", { name: "Informe CRM", exact: true }) });
    assert.equal(await crm.count(), 1); assert.equal(await crm.locator("a").count(), 0);
    assert.match(await crm.textContent(), /El informe de CRM estará disponible cuando el módulo se abra al equipo/);
    assert.equal(await page.locator(".recommendation").filter({ has: page.getByRole("heading", { name: "Nexo", exact: true }) }).count(), 0, "con sesión no se invita a entrar en Nexo");
    if (captures && background === "neutral") await page.screenshot({ path: join(captures, `shell-${width}-${theme}.png`), fullPage: true });
    assert.deepEqual(errors, []);
    if (width === 390 && theme === "dark" && background === "cool") {
      const studio = page.locator('[data-piece-filters="studio"]');
      await studio.locator('[name="project_id"]').selectOption(projectId);
      await studio.locator('[name="mine"]').selectOption("1");
      await studio.locator('[name="kind"]').selectOption("design");
      const filtered = page.waitForRequest(request => request.url().includes("/api/sections/studio?") && new URL(request.url()).searchParams.get("mine") === "1");
      await studio.getByRole("button", { name: "Aplicar", exact: true }).click();
      const filteredUrl = new URL((await filtered).url());
      assert.equal(filteredUrl.searchParams.get("project_id"), projectId);
      assert.equal(filteredUrl.searchParams.get("kind"), "design");
      const pendingNext = page.locator('[data-next-list="pending"]'); await pendingNext.waitFor({ state: "visible" });
      const next = page.waitForRequest(request => request.url().includes("cursor_pending="));
      await pendingNext.click(); const nextUrl = new URL((await next).url());
      assert.equal(nextUrl.searchParams.get("cursor_pending"), "opaque-pending");
      assert.equal(nextUrl.searchParams.get("mine"), "1"); assert.equal(nextUrl.searchParams.get("kind"), "design"); assert.equal(nextUrl.searchParams.get("project_id"), projectId);
      assert.equal(nextUrl.searchParams.has("cursor_to_review"), false);
      await page.getByText("Pendiente · Página 2", { exact: true }).waitFor();
      assert.equal(await pendingNext.isVisible(), false);
      const reviewNext = page.locator('[data-next-list="grapheus"]');
      const nextReview = page.waitForRequest(request => request.url().includes("cursor_to_review="));
      await reviewNext.click(); const reviewUrl = new URL((await nextReview).url());
      assert.equal(reviewUrl.searchParams.get("cursor_to_review"), "opaque-review");
      assert.equal(reviewUrl.searchParams.get("mine"), "1");
      await page.getByText("Revisión · Página 2", { exact: true }).waitFor();
      await go(page, '[data-section="home"]');
      await page.getByText("Mi tarea de hoy", { exact: true }).waitFor();
      assert.ok(requests.some(url => url === origin + "/api/sections/today"));
      assert.ok(!requests.some(url => url.includes("/api/sections/today?")), "Hoy no hereda filtros de equipo");
      await go(page, '[data-section="paid"]');
      await page.getByText("Lista para publicar", { exact: true }).waitFor();
      assert.match(await page.locator('[data-panel-block="stats"]').textContent(), /50.00/);
      assert.match(await page.locator('[data-panel-block="alerts"]').textContent(), /Vigilar/);
      assert.equal(await page.locator('[data-panel-block="ready"]').evaluate(node => node.closest("[data-view]").dataset.view), "paid");
      assert.equal(await page.locator('[data-panel-block="grapheus"]').evaluate(node => node.closest("[data-view]").dataset.view), "studio");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await go(page, "[data-profile-open]");
      assert.ok(await page.locator(".profile-choice input").evaluateAll(nodes => nodes.every(node => node.getBoundingClientRect().width <= 20)), "opciones del perfil con controles compactos");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole("button", { name: "Cerrar", exact: true }).click();
      // A PUT that ends after signing out: it does not bring back the editor, recommendations or messages.
      delay = "PUT";
      const sent = new Promise(resolve => { observed = resolve; });
      const response = page.waitForResponse(response => response.url().endsWith("/api/profile") && response.request().method() === "PUT");
      await openProfile(page); await page.locator("[data-shell-theme]").selectOption("light"); await sent; await closeProfile(page);
      control.unauthorized = true;
      await page.locator('[data-piece-filters="paid"]').getByRole("button", { name: "Aplicar", exact: true }).click();
      await page.locator("[data-session-error]").waitFor({ state: "visible" });
      release(); await response; await page.evaluate(() => new Promise(requestAnimationFrame));
      for (const selector of ["[data-profile-editor]", "[data-profile-open]", "[data-profile-recommendations]"]) assert.equal(await page.locator(selector).isVisible(), false);
      assert.equal(await page.locator("[data-profile-editor]").textContent(), "");
      assert.equal(await page.locator("[data-profile-status]").textContent(), "");
      assert.equal(await page.locator(".recommendation").count(), 0);
      // A late initial GET: it does not open the onboarding after the session is closed either.
      control.unauthorized = false; delay = "GET";
      const requested = new Promise(resolve => { observed = resolve; });
      const initialResponse = page.waitForResponse(response => response.url().endsWith("/api/profile") && response.request().method() === "GET");
      await page.goto(origin + "/shell/#studio"); await page.reload(); await requested;
      control.unauthorized = true;
      await go(page, '[data-section="paid"]');
      await page.locator("[data-session-error]").waitFor({ state: "visible" });
      release(); await initialResponse; await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.equal(await page.locator("[data-profile-open]").isVisible(), false);
      assert.equal(await page.locator("[data-profile-status]").textContent(), "");
      assert.equal(await page.locator(".recommendation").count(), 0);
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
  assert.equal(new Set(backgrounds.values()).size, 6, "los seis fondos se distinguen");
});
