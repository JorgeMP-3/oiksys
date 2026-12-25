import { gzipSync } from "node:zlib";
import { chromium, ctx, BASE, DESK, PHONE } from "./lib.mjs";
const b = await chromium.launch();
console.log("chromium", b.version());
let c = await ctx(b, DESK), p = await c.newPage();
await p.goto(BASE + "/next/"); await p.waitForLoadState("networkidle");
const links = await p.$$eval("#ok-rail a[href]", as => as.map(a => [a.textContent.trim(), a.href]));
const seen = new Map(); for (const [t, h] of links) { if (h.includes("#")) continue; if (!seen.has(h)) seen.set(h, t); }
console.log("destinations", seen.size);
await c.close();
for (const [href, name] of seen) {
  if (!href.startsWith(BASE)) { console.log(`${name} | ${href} | external`); continue; }
  const row = [name, new URL(href).pathname];
  for (const [label, o] of [["desk", DESK], ["phone", PHONE]]) {
    const c = await ctx(b, o), p = await c.newPage(); let n = 0, js = 0, css = 0, apis = 0, bad = []; const jobs = [];
    p.on("response", r => { n++; const u = new URL(r.url()); if (/^\/(api|auth)\//.test(u.pathname)) apis++; if (r.status() >= 400) bad.push(r.status() + " " + u.pathname);
      jobs.push((async () => { const t = r.headers()["content-type"] ?? ""; if (!/javascript|text\/css/.test(t) || r.status() !== 200) return; const body = await r.body().catch(() => null); if (!body) return; const z = gzipSync(body, { level: 9 }).length; /css/.test(t) ? css += z : js += z; })()); });
    const res = await p.goto(href); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready); await Promise.all(jobs);
    const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    row.push(`${label} ${res.status()} n=${n} api=${apis} ${Math.round((js + css) / 1000)}kB overflow=${over}` + (label === "desk" && bad.length ? " bad:" + [...new Set(bad)].join(",") : ""));
    await c.close();
  }
  console.log(row.join(" | "));
}
await b.close();
