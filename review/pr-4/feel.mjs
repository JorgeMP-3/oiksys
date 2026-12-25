import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, ctx, BASE, PHONE } from "./lib.mjs";
const b = await chromium.launch();
const marks = () => { // first moment each part of the page is there, from the start of the navigation
  const m = globalThis.__m = {}; const now = () => Math.round(performance.now());
  const look = () => { const menu = document.querySelector("[data-ok-menu]"); if (menu && !m.skeleton && menu.hasAttribute("aria-busy")) m.skeleton = now(); if (menu && !m.menu && !menu.hasAttribute("aria-busy") && menu.querySelector("a[href]")) m.menu = now();
    const main = document.querySelector("#ok-main"); if (main && !m.busy && main.querySelector('[aria-busy="true"], .ok-skel')) m.busy = now(); if (main && m.busy && !main.querySelector('[aria-busy="true"], .ok-skel')) { m.done ??= now(); } else delete m.done; };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
};
const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const [name, o, rtt, cpu] of [["computer, 40 ms", { viewport: { width: 1440, height: 900 } }, 40, 1], ["computer, 100 ms", { viewport: { width: 1440, height: 900 } }, 100, 1], ["phone, 100 ms, CPU ÷4", PHONE, 100, 4]]) {
  const got = {};
  for (let i = 0; i < 7; i++) {
    const c = await ctx(b, o, { theme: "oiksys" }), p = await c.newPage(); await p.addInitScript(marks);
    const cdp = await c.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: rtt, downloadThroughput: 5e6, uploadThroughput: 2e6 }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    // everything is already in the browser's cache: this is the second visit of the day
    for (const u of ["/next/", "/next/clientes/", "/next/planificador/"]) { await p.goto(BASE + u); await p.waitForLoadState("networkidle"); }
    await p.goto(BASE + "/next/"); await p.waitForLoadState("networkidle");
    for (const to of ["/next/clientes/", "/next/planificador/", "/next/"]) {
      await p.evaluate(h => document.querySelector(`#ok-rail a[href="${h}"]`).click(), to); await p.waitForURL(BASE + to); await p.waitForLoadState("networkidle");
      const r = await p.evaluate(() => ({ ...globalThis.__m, fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1) }));
      const g = got[to] ??= { fcp: [], menu: [], done: [] }; for (const k of ["fcp", "menu", "done"]) if (r[k] != null) g[k].push(r[k]);
    }
    await c.close();
  }
  for (const [to, g] of Object.entries(got)) console.log(name, "→", to, "first paint", median(g.fcp), "ms · menu", median(g.menu), "ms · content complete", median(g.done), "ms", `(menu ${Math.min(...g.menu)}–${Math.max(...g.menu)})`);
}
// What is seen: the frames of one change of page
mkdirSync("/srv/work/film", { recursive: true });
const c = await ctx(b, { viewport: { width: 1440, height: 900 } }, { theme: "oiksys" }), p = await c.newPage(), cdp = await c.newCDPSession(p);
await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 100, downloadThroughput: 5e6, uploadThroughput: 2e6 });
for (const u of ["/next/planificador/", "/next/clientes/"]) { await p.goto(BASE + u); await p.waitForLoadState("networkidle"); }
let t0 = null; const frames = [];
cdp.on("Page.screencastFrame", f => { frames.push([f.metadata.timestamp, f.data]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await p.waitForTimeout(300); t0 = Date.now() / 1000; frames.length = 0;
await p.evaluate(() => document.querySelector('#ok-rail a[href="/next/planificador/"]').click()); await p.waitForURL("**/planificador/"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
await cdp.send("Page.stopScreencast");
for (const [t, d] of frames) { const ms = Math.round((t - t0) * 1000); writeFileSync(`/srv/work/film/${String(ms).padStart(5, "0")}.png`, Buffer.from(d, "base64")); }
console.log("frames", frames.map(([t]) => Math.round((t - t0) * 1000)).join(" "));
await b.close();
