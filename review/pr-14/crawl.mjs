// usage: node crawl.mjs base out who[,who] [max]
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const require = createRequire("/srv/new/package.json");
const { chromium } = require("playwright-core");
const [base, out, whos, max = "45"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const WORDS = /\bPlane\b|planificador|bandeja|gestor de contraseñas|vaultwarden|correo|mcp|proyecto|anuncios|agencia|paid|estudio|crm|undefined|null|NaN|\[object/ig;
async function run(who, mobile) {
  const ctx = await browser.newContext({ baseURL: base, locale: "es-ES", colorScheme: "light", isMobile: mobile, hasTouch: mobile, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 850 } });
  const page = await ctx.newPage(); let here = "", bad = [];
  page.on("pageerror", e => bad.push(["pageerror", here, e.message]));
  page.on("console", m => { if (m.type() === "error") bad.push(["console", here, m.text().slice(0, 160)]); });
  page.on("response", r => { if (r.status() >= 400) bad.push([r.status(), here, new URL(r.url()).pathname + new URL(r.url()).search]); });
  page.on("request", r => { if (new URL(r.url()).origin !== base && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) bad.push(["external", here, r.url()]); });
  await page.goto("/__entrar?quien=" + who, { waitUntil: "networkidle" });
  const seen = new Map(), queue = [[new URL(page.url()).pathname, "(entrada)"]], external = new Map();
  while (queue.length && seen.size < +max) {
    const [path, from] = queue.shift(); if (seen.has(path)) continue;
    here = path; const r = await page.goto(path, { waitUntil: "networkidle", timeout: 15000 }).catch(e => ({ status: () => "ERR " + e.message.slice(0, 80) }));
    await page.waitForTimeout(120);
    const info = await page.evaluate(() => ({ title: document.title, h1: document.querySelector("h1")?.innerText, text: document.body.innerText,
      over: document.documentElement.scrollWidth - innerWidth,
      links: [...document.querySelectorAll("a[href]")].filter(a => a.checkVisibility?.() ?? true).map(a => [a.href, a.innerText.trim().slice(0, 40)]) })).catch(e => ({ text: "", links: [], title: String(e).slice(0, 80) }));
    const words = [...new Set([...info.text.matchAll(WORDS)].map(m => info.text.slice(Math.max(0, m.index - 25), m.index + m[0].length + 25).replace(/\s+/g, " ")))];
    seen.set(path, { status: r?.status?.(), from, landed: new URL(page.url()).pathname, title: info.title, h1: info.h1, over: info.over, words: words.slice(0, 8) });
    for (const [href, text] of info.links) { let u; try { u = new URL(href); } catch { continue; }
      if (u.origin !== base) { external.set(href, `${path} «${text}»`); continue; }
      if (/salir|logout|__/.test(u.pathname)) continue;
      const p = u.pathname + u.search; if (!seen.has(p)) queue.push([p, `${path} «${text}»`]); }
  }
  await ctx.close();
  return { who, mobile, pages: [...seen].map(([p, v]) => ({ p, ...v })), external: [...external], bad };
}
const jobs = whos.split(",").flatMap(w => (process.env.ONLY ? [process.env.ONLY === "phone"] : [false, true]).map(m => run(w, m)));
const res = await Promise.all(jobs); await browser.close();
writeFileSync(out + "/crawl.json", JSON.stringify(res, null, 1));
for (const r of res) { console.log(`\n== ${r.who} ${r.mobile ? "phone" : "desktop"}`);
  for (const p of r.pages) console.log(p.status, p.p, "->", p.landed === p.p.split("?")[0] ? "" : p.landed, "|", p.h1, p.over > 0 ? "OVERFLOW " + p.over : "", "| from", p.from, p.words.length ? "\n      words: " + p.words.join(" ¦ ") : "");
  console.log("external:", r.external.map(e => e.join(" <- ")).join("\n   ")); console.log("bad:", [...new Set(r.bad.map(b => JSON.stringify(b)))].join("\n   ")); }
