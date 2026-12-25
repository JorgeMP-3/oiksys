// usage: node shots.mjs base out who:path=name ...   (each on desktop and phone)
import { createRequire } from "node:module"; import { mkdirSync } from "node:fs";
const { chromium } = createRequire("/srv/new/package.json")("playwright-core");
const [base, out, ...jobs] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const by = {}; for (const j of jobs) { const [, who, path, name] = /^(\w+):(.+)=([\w-]+)$/.exec(j); (by[who] ??= []).push([path, name]); }
await Promise.all(Object.entries(by).flatMap(([who, list]) => [false, true].map(async mobile => {
  const ctx = await browser.newContext({ baseURL: base, locale: "es-ES", timezoneId: "Europe/Madrid", colorScheme: "light", reducedMotion: "reduce", isMobile: mobile, hasTouch: mobile, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 850 } });
  await ctx.clock?.setFixedTime?.(new Date("2026-12-25T12:00:00Z"));
  const page = await ctx.newPage(); if (who !== "nadie") await page.goto("/__entrar?quien=" + who, { waitUntil: "networkidle" }); else await page.goto("/__salir", { waitUntil: "networkidle" });
  for (const [path, name] of list) { await page.goto(path, { waitUntil: "networkidle" }); if (path.includes("#")) { await page.reload({ waitUntil: "networkidle" }); }
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/${name}-${mobile ? "phone" : "desktop"}.png`, fullPage: true, animations: "disabled" }); }
  await ctx.close(); })));
await browser.close();
