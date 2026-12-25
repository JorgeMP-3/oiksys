import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, webkit, ctx, BASE, PHONE } from "./lib.mjs";
const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
// Throwaway: the frame as it is, and the same frame that keeps in this tab what it last drew in the rail and the bar.
const keep = `(()=>{const K="probe:rail";const parts=()=>["[data-ok-menu]","[data-ok-menu-foot]","[data-ok-name]","[data-ok-initials]","[data-ok-role]"].map(s=>document.querySelector(s));
try{const s=JSON.parse(sessionStorage.getItem(K));if(s){parts().forEach((n,i)=>{if(n&&s.html[i]!=null)n.innerHTML=s.html[i]});const m=document.querySelector("[data-ok-menu]");m.removeAttribute("aria-busy");
for(const a of document.querySelectorAll("#ok-rail a[href]"))a.pathname===location.pathname?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current");const b=document.querySelector("[data-ok-search]");if(b&&s.search)b.hidden=false;const r=[...document.querySelectorAll("#ok-rail,#ok-rail *")].find(n=>n.scrollHeight>n.clientHeight+4&&/auto|scroll/.test(getComputedStyle(n).overflowY));if(r)r.scrollTop=s.top}}catch{}
addEventListener("pagehide",()=>{const m=document.querySelector("[data-ok-menu]");if(!m||m.hasAttribute("aria-busy"))return;const r=[...document.querySelectorAll("#ok-rail,#ok-rail *")].find(n=>n.scrollHeight>n.clientHeight+4&&/auto|scroll/.test(getComputedStyle(n).overflowY));sessionStorage.setItem(K,JSON.stringify({html:parts().map(n=>n?.innerHTML??null),search:!document.querySelector("[data-ok-search]")?.hidden,top:r?.scrollTop??0}))})})();`;
const watch = () => { const m = globalThis.__m = {}; const tick = () => { const menu = document.querySelector("[data-ok-menu]"); const links = menu?.querySelectorAll("a[href]").length ?? 0; if (links && m.menu == null) m.menu = Math.round(performance.now()); if (!links && m.menu != null) m.lost = true; requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
for (const [bn, bt] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await bt.launch();
  for (const kept of [false, true]) {
    const menus = [], tops = [];
    for (let i = 0; i < 5; i++) {
      const c = await ctx(b, { viewport: { width: 1440, height: 700 } }, { theme: "oiksys" }), p = await c.newPage(); await p.addInitScript(watch); const errors = []; p.on("pageerror", e => errors.push(String(e)));
      if (kept) { await p.route(/\/probe\/keep\.js/, r => r.fulfill({ contentType: "text/javascript", body: keep }));
        await p.route(u => u.pathname.startsWith("/next/"), async r => { if (r.request().resourceType() !== "document") return r.fallback(); const res = await r.fetch({ maxRedirects: 0 }); if (res.status() !== 200) return r.fulfill({ response: res }); r.fulfill({ response: res, body: (await res.text()).replace('<script type="module"', '<script defer src="/probe/keep.js"></script><script type="module"').replace("</nav>", "</nav>") }); }); }
      // the same delay in both browsers: every answer of the server waits 100 ms
      await p.route(/\/(api|auth)\/|roles\.json/, async r => { await new Promise(d => setTimeout(d, 100)); r.fallback(); });
      for (const u of ["/next/", "/next/clientes/", "/next/noticias/"]) { await p.goto(BASE + u); await p.waitForLoadState("networkidle"); }
      const set = await p.evaluate(() => { const r = [...document.querySelectorAll("#ok-rail,#ok-rail *")].find(n => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)); if (r) r.scrollTop = 200; return r ? [r.className || r.tagName, Math.round(r.scrollTop)] : null; });
      await p.evaluate(() => document.querySelector('#ok-rail a[href="/next/clientes/"]').click()); await p.waitForURL("**/next/clientes/"); await p.waitForLoadState("networkidle");
      const r = await p.evaluate(() => ({ ...globalThis.__m, top: Math.round([...document.querySelectorAll("#ok-rail,#ok-rail *")].find(n => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY))?.scrollTop ?? -1), fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1) }));
      menus.push(r.menu); tops.push(`${set?.[1]}→${r.top}`); if (i === 0) console.log(bn, kept ? "kept" : "today", JSON.stringify(r), errors.length ? errors : "");
      await c.close();
    }
    console.log(bn, kept ? "with the menu kept in the tab" : "as it is", "· menu there at", median(menus), "ms · scroll of the menu", tops[0]);
  }
  await b.close();
}
