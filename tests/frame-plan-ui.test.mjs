// Runs on the pinned browser. Synthetic reads.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, extname } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("Plan: real-browser switch, deep links, themes and 360px without horizontal scroll", { skip: !browserModule && "needs the pinned browser", timeout: 120_000 }, async (t) => {
  const { chromium } = await import(browserModule);
  const dist = await tempDir(t, "plan-browser-");
  await build(dist);
  const fixture = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url)));
  const asked = [], errors = [], mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const json = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (url.pathname.startsWith("/api/") || url.pathname === "/auth/session") asked.push([req.method, url.pathname]);
    if (url.pathname === "/auth/session") return json({ user: { id: "1", display_name: "Ana", role: "accounts", is_guest: false, projects: [] }, capabilities: {}, csrf_token: "synthetic", workspace: { slug: "ejemplo" }, frame_default: true });
    if (url.pathname === "/api/sections/planner") return json(fixture);
    if (url.pathname === "/api/bff/v1/my-clients") return json({ schema_version: "oiksys.bff-my-clients.v1", clients: fixture.projects.map(({ project }, i) => ({ id: `cl_test${i}`, name: project.name, plane_project_id: project.id })) });
    try {
      const path = join(dist, url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname);
      const content = await readFile(path);
      res.writeHead(200, { "content-type": mime[extname(path)] || "application/octet-stream" }).end(content);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  t.after(() => context.close());
  await context.addInitScript(() => { localStorage.setItem("ok:theme", "company"); localStorage.setItem("ok:mode", "light"); });
  const page = await context.newPage(), base = `http://127.0.0.1:${server.address().port}`;
  page.on("pageerror", (error) => errors.push(error.message));
  // While it loads the board has a card too, an empty one: on a busy machine that one is seen first.
  const ready = async () => { await page.locator("[data-ok-plan]:not([aria-busy]) [data-ok-plan-board] .ok-card").first().waitFor(); await page.evaluate(() => document.fonts.ready); };
  const open = async (query) => { await page.goto(base + "/next/planificador/?month=2026-11" + query); await ready(); };
  const capture = async (name) => {
    if (process.env.PLAN_CAPTURES === "1") process.stdout.write(`PLAN_PNG ${name} ${(await page.screenshot({ fullPage: true })).toString("base64")}\n`);
  };
  await open("");
  assert.equal(await page.locator("h1").textContent(), "Plan");
  assert.deepEqual(await page.locator(".ok-plan-chain").first().locator(":scope > li > b").allTextContents(), ["Oferta", "Pieza", "Anuncios", "Resultados"]);
  assert.ok(await page.getByText("Parada aquí", { exact: true }).count());
  const desktopSteps = await page.locator(".ok-plan-chain").first().locator(":scope > li").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
  assert.ok(desktopSteps.every((top) => Math.abs(top - desktopSteps[0]) < 1), "four steps in one desktop row");
  assert.equal(await page.locator(".ok-plan-heading > [data-ok-plan-views].ok-seg").count(), 1);
  assert.doesNotMatch(await page.locator("[data-ok-plan]").textContent(), /pieza raíz|piezas hijas|lectura/i);
  await capture("mes-claro-1440.png");
  await page.evaluate(() => oiksysTheme.set({ mode: "dark" }));
  await capture("mes-oscuro-1440.png");
  await page.evaluate(() => oiksysTheme.set({ mode: "light" }));

  // The month is already in the address; changing any filter persists it before following a view link.
  await page.locator("[data-ok-plan-type] button").filter({ hasText: /^VN$/ }).click();
  await page.locator("[data-ok-plan-views] a").filter({ hasText: "Por área" }).click();
  await ready();
  const switched = new URL(page.url());
  assert.equal(switched.searchParams.get("vista"), "areas");
  assert.equal(switched.searchParams.get("type"), "vn");
  assert.equal(switched.searchParams.get("brand"), "Surna");
  assert.equal(switched.searchParams.get("month"), "2026-11");
  await page.locator(".ok-plan-area a").first().click();
  await ready();
  const target = new URL(page.url()).hash;
  assert.match(target, /^#campaign-/);
  assert.equal(await page.evaluate(() => document.activeElement.id), target.slice(1));
  assert.equal(await page.locator(target).getAttribute("data-ok-held"), null);

  await open("&vista=areas");
  assert.deepEqual(await page.locator("[data-ok-plan-board] h2").allTextContents(), ["Cuentas", "Estudio", "Paid Media"]);
  await capture("areas-claro-1440.png");
  await open("&vista=personas");
  assert.equal(await page.locator("[data-ok-plan-people]").isVisible(), true);
  await capture("personas-sin-lectura-1440.png");

  await page.setViewportSize({ width: 360, height: 800 });
  for (const theme of ["company", "oiksys"]) for (const mode of ["light", "dark"]) for (const view of ["mes", "areas"]) {
    await open(view === "areas" ? "&vista=areas" : "");
    await page.evaluate(({ theme, mode }) => oiksysTheme.set({ theme, mode }), { theme, mode });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${theme}/${mode}/${view}: overflow`);
    if (view === "mes") {
      const tops = await page.locator(".ok-plan-chain").first().locator(":scope > li").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
      assert.equal(tops[0], tops[1]); assert.equal(tops[2], tops[3]); assert.ok(tops[2] > tops[0], "two pairs on mobile");
    }
    assert.equal(await page.locator("[data-ok-plan] [tabindex]").evaluateAll((nodes) => nodes.some((n) => Number(n.getAttribute("tabindex")) > 0)), false);
    if (theme === "ejemplo" && mode === "light" && view === "mes") await capture("mes-claro-360.png");
  }
  assert.deepEqual(errors, []);
  assert.ok(asked.every(([method]) => method === "GET"));
  assert.ok(asked.filter(([, path]) => path.startsWith("/api/sections/")).every(([, path]) => path === "/api/sections/planner"));
  t.diagnostic("Empresa Ejemplo and OikSys, light/dark, Mes/Por área: 360px; no horizontal overflow, no page errors or writes.");
});
