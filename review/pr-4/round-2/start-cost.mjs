// Ordinary links start the page again on every change. How long until the first row of the list is there, warm cache?
import { chromium, webkit, ctx } from "../lib.mjs";
const [, , engine = "chromium", runs = "9", rate = "4", cold = ""] = process.argv;
const names = { 5401: "native", 5402: "kit", 5403: "basecoat, ready-made sheet", 5404: "basecoat, own CSS" }, got = {};
const b = await ({ chromium, webkit })[engine].launch();
const median = l => l.toSorted((a, b) => a - b)[Math.floor(l.length / 2)];
const open = async port => {
  const c = await ctx(b, { viewport: { width: 390, height: 844 } }, { theme: "oiksys" });
  await c.addInitScript(() => { const seen = () => { if (document.querySelector('ul[aria-label="Bandeja"] li')) { o.disconnect(); requestAnimationFrame(() => { self.__row = performance.now(); }); } }; const o = new MutationObserver(seen); o.observe(document, { childList: true, subtree: true }); });
  const p = await c.newPage(); p.setDefaultTimeout(40000);
  if (engine === "chromium") { const s = await c.newCDPSession(p); await s.send("Network.enable"); await s.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 1.25e6, uploadThroughput: 6e5 }); await s.send("Emulation.setCPUThrottlingRate", { rate: Number(rate) }); }
  return { c, p };
};
const visit = async (p, port) => { await p.goto(`http://localhost:${port}/next/clientes/`); await p.waitForFunction(() => self.__row); return p.evaluate(() => ({ row: self.__row, shell: performance.getEntriesByType("navigation")[0].responseStart, bytes: performance.getEntriesByType("resource").filter(r => /probe/.test(r.name)).reduce((n, r) => n + r.transferSize, 0) })); };
const pages = {}; for (const port of Object.keys(names)) { pages[port] = await open(port); await pages[port].p.goto(`http://localhost:${port}/next/`); await pages[port].p.waitForLoadState("networkidle"); }
for (const port of Object.keys(names)) { const first = await visit(pages[port].p, port); console.log(engine, names[port], "first visit", Math.round(first.row - first.shell), "ms after the first byte,", first.bytes, "bytes of the tray"); await visit(pages[port].p, port); }
for (let i = 0; i < Number(runs); i++) for (const port of Object.keys(names).toSorted(() => Math.random() - .5)) {
  await pages[port].p.goto("about:blank"); const r = await visit(pages[port].p, port); (got[port] ??= []).push(r.row - r.shell);
  if (r.bytes) console.log("not cached", names[port], r.bytes);
}
for (const [port, l] of Object.entries(got)) console.log(engine, `cpu/${rate}`, names[port], "median", Math.round(median(l)), "ms · from", Math.round(Math.min(...l)), "to", Math.round(Math.max(...l)));
await b.close();
