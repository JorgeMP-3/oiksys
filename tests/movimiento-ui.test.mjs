import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const id = "00000000-0000-4000-8000-000000000001";
const group = (spend, leads) => ({ currency: "EUR", definition_id: "leads", data_origin: "meta", current: { spend: spend.toFixed(2), leads }, previous: { spend: (spend * 0.9).toFixed(2), leads: Math.round(leads * 0.8) }, change: { leads_percent: "25.00" } });

// Working motion (#182): it answers to something, lasts less than 300 ms, does not stay in a loop, does not move the
// layout and disappears with reduced motion.
test("Inicio: entrada escalonada, cifras que cuentan y nada en bucle", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "movimiento-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;

  const open = async reducedMotion => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.adsShifts = []; window.contando = [];
      new MutationObserver(ms => { for (const m of ms) if (m.target.dataset?.cuenta) window.contando.push([m.target.dataset.cuenta, m.target.textContent]); }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-cuenta"] });
      new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.sources.some(s => s.node?.closest?.(".ox-ads-hero"))) window.adsShifts.push(e.value); }).observe({ type: "layout-shift", buffered: true });
    });
    await page.route("**/auth/session", r => r.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "c", user: { id, display_name: "Marta Gil", role: "admin", is_owner: true, can_manage_roles: false, projects: [] } } }));
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.route("**/api/profile", r => r.fulfill({ json: { csrf_token: "c", profile: null } }));
    await page.route("**/api/anuncios/v1/**", r => {
      const path = new URL(r.request().url()).pathname;
      if (path.endsWith("/clients")) return r.fulfill({ json: { clients: [{ id: "a", name: "Grupo Ejemplo", wall_enabled: true }, { id: "b", name: "Autodemo", wall_enabled: true }] } });
      return r.fulfill({ json: { groups: [path.includes("/a/") ? group(42150.5, 9120) : group(20784, 4184)] } });
    });
    return { page, errors };
  };
  // All the finite animations there are now, with their duration and their delay.
  const animations = page => page.evaluate(() => document.getAnimations().map(a => ({ ...a.effect.getComputedTiming(), name: a.animationName ?? a.effect.target?.className ?? "" }))
    .map(({ duration, delay, iterations, name }) => ({ duration, delay, iterations, name: String(name) })));

  const { page, errors } = await open("no-preference");
  await page.goto(origin + "/shell/#home");
  await page.locator("[data-ads-summary-body] .ox-hero-n").waitFor();
  const counting = await animations(page);
  await page.waitForTimeout(400);
  // While it counts, the text is already the final figure (what is read and what takes the space); what counts goes on
  // top.
  const steps = await page.evaluate(() => window.contando), hero = steps.filter(([, text]) => text === "13.304");
  assert.ok(hero.length > 1 && hero.some(([shown]) => shown !== "13.304"), `la cifra cuenta: ${JSON.stringify(hero)}`);
  const finals = await page.locator("[data-ads-summary-body] :is(.ox-kpi-n, .ox-hero-n)").allTextContents();
  assert.ok(steps.every(([, text]) => finals.includes(text)), "el texto no cambia mientras cuenta");
  assert.deepEqual(await page.locator("[data-ads-summary-body] .ox-hero-n").evaluate(n => [n.textContent, n.className, "cuenta" in n.dataset]), ["13.304", "ox-hero-n", false]);
  assert.deepEqual(await page.evaluate(() => window.adsShifts), [], "contar no mueve nada");
  assert.doesNotMatch(await page.locator(".nx-ads-summary").textContent(), /null/, "sin notas, nada escrito");

  // On changing section, its blocks come in staggered, each one in less than 300 ms.
  await page.evaluate(() => { location.hash = "#results"; });
  await page.waitForTimeout(30);
  const entering = (await animations(page)).filter(a => a.iterations === 1);
  assert.ok(entering.length >= 1, "la sección nueva entra");
  for (const a of [...counting, ...entering].filter(a => a.iterations === 1)) assert.ok(a.duration <= 300 && a.delay <= 150, `${a.name}: ${a.duration} ms con ${a.delay} ms de retraso`);
  await page.waitForTimeout(500);
  assert.deepEqual((await animations(page)).filter(a => a.iterations === Infinity), [], "nada en bucle con la página cargada");
  assert.deepEqual(errors, []);
  await page.close();

  // Reduced motion: no animation, and the figure arrives already in place.
  const quiet = await open("reduce");
  await quiet.page.goto(origin + "/shell/#home");
  await quiet.page.locator("[data-ads-summary-body] .ox-hero-n").waitFor();
  assert.equal(await quiet.page.locator("[data-ads-summary-body] .ox-hero-n").textContent(), "13.304");
  await quiet.page.evaluate(() => { location.hash = "#results"; });
  await quiet.page.waitForTimeout(30);
  assert.deepEqual(await animations(quiet.page), []);
  assert.deepEqual(quiet.errors, []);
  await quiet.page.close();
});
