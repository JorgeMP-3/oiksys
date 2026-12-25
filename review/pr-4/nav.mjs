import { chromium, ctx, BASE, DESK, PHONE } from "./lib.mjs";
const b = await chromium.launch();
const stats = p => p.evaluate(() => { const r = performance.getEntriesByType("resource"); const a = r.filter(e => /\.(js|css)(\?|$)/.test(e.name)), f = r.filter(e => /woff2/.test(e.name)), x = r.filter(e => /\/(api|auth)\//.test(new URL(e.name).pathname));
  return { assets: a.length, transferred: a.filter(e => e.transferSize > 0).length, bytes: a.reduce((s, e) => s + e.transferSize, 0), fontsBody: f.reduce((s, e) => s + e.encodedBodySize, 0), fontsTransfer: f.reduce((s, e) => s + e.transferSize, 0), api: x.length }; });
const idle = p => p.waitForLoadState("networkidle").then(() => p.evaluate(() => document.fonts.ready.then(() => 1)));
{
  const c = await ctx(b, { viewport: { width: 1440, height: 900 } }, { theme: "oiksys" }), p = await c.newPage();
  await p.goto(BASE + "/next/"); await idle(p); console.log("Inicio", await stats(p));
  await p.click('#ok-rail a[href="/next/clientes/"]'); await idle(p); console.log("Clientes", await stats(p));
  await p.click('[data-ok-clients-body] a[href*="cliente="]'); await idle(p); console.log("cliente", p.url(), await stats(p));
  await p.selectOption("#ok-c-period", { index: 1 }); await idle(p); console.log("periodo", p.url());
  await p.goBack(); await idle(p); console.log("atrás 1", p.url()); await p.goBack(); await idle(p); console.log("atrás 2", p.url(), await stats(p));
  await p.click('#ok-rail a[href="/next/"]'); await idle(p); console.log("Inicio", await stats(p));
  await c.close();
}
// The row that carries today's work, before and after moving it
for (const [name, o] of [["390x844", PHONE], ["1440x900", { viewport: { width: 1440, height: 900 } }]]) for (const theme of ["oiksys", "company"]) for (const mode of ["light", "dark"]) {
  const c = await ctx(b, o, { theme, mode }), p = await c.newPage(); await p.goto(BASE + "/next/"); await idle(p);
  const m = () => p.evaluate(() => { const row = document.querySelector("[data-ok-work-row]"), h = row.querySelector("h2"), a = [...row.querySelectorAll("a[href]")].find(a => a.getClientRects().length); const y = e => e && Math.round(e.getBoundingClientRect().top + scrollY); return { h: h?.textContent, top: y(h), firstLink: a?.textContent.slice(0, 40), linkEnd: a && Math.round(a.getBoundingClientRect().bottom + scrollY) }; });
  const before = await m(); await p.evaluate(() => document.querySelector("[data-ok-apps-section]").before(document.querySelector("[data-ok-work-row]"))); const after = await m();
  console.log(name, theme, mode, JSON.stringify(before), "→", JSON.stringify(after));
  await c.close();
}
await b.close();
