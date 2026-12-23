import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));

test("Bienvenida: CLS ≤0,01 con sesión tardía, cada rol, tamaño y tema", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "welcome-cls-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const failures = [];
  for (const width of [1280, 390]) for (const theme of ["light", "dark"]) for (const { id: role } of matrix.roles.filter(role => role.id !== "client")) {
    const scores = [];
    for (let run = 0; run < 3; run++) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme, reducedMotion: "reduce" });
      const page = await context.newPage(), errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(theme => {
        localStorage.setItem("theme", theme);
        window.layoutShifts = [];
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.layoutShifts.push({
            time: entry.startTime, value: entry.value,
            sources: entry.sources.map(source => ({ node: source.node?.outerHTML?.slice(0, 220), previous: source.previousRect.toJSON(), current: source.currentRect.toJSON() })),
          });
        }).observe({ type: "layout-shift", buffered: true });
      }, theme);
      let releaseSession;
      const sessionReady = new Promise(resolve => { releaseSession = resolve; });
      await page.route("**/auth/session", async route => {
        await sessionReady;
        await route.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "synthetic", user: {
          id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role, is_guest: false, can_manage_roles: false, projects: [],
        } } });
      });
      try {
        await page.goto(`http://127.0.0.1:${server.address().port}/bienvenida/`, { waitUntil: "domcontentloaded" });
        await page.locator("[data-welcome-status]").waitFor({ state: "visible" });
        await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
      } finally { releaseSession(); }
      await page.locator("[data-welcome]").waitFor({ state: "visible" });
      await page.waitForFunction(() => document.querySelector("[data-user-name]")?.textContent === "Persona de demostración");
      await page.waitForTimeout(600);
      const shifts = await page.evaluate(() => window.layoutShifts);
      // Ventanas CLS: hasta 5 s, separadas por 1 s sin desplazamientos.
      let score = 0, value = 0, first = 0, last = -Infinity;
      for (const shift of shifts) {
        if (shift.time - last > 1000 || shift.time - first > 5000) { value = 0; first = shift.time; }
        value += shift.value; score = Math.max(score, value); last = shift.time;
      }
      scores.push(score);
      if (score > .01) t.diagnostic(JSON.stringify({ width, theme, role, run, score, shifts }));
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      assert.match(await page.locator("[data-welcome-body]").textContent(), /Tu rol:/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      await context.close();
    }
    scores.sort((a, b) => a - b);
    t.diagnostic(`${width}px ${theme} ${role}: CLS ${scores.join(", ")}; mediana ${scores[1]}`);
    if (scores.some(score => score > .01)) failures.push({ width, theme, role, scores });
  }
  assert.deepEqual(failures, [], "cada pasada debe mantener CLS ≤0,01");
});
