import { readFileSync } from "node:fs";
import { chromium, ctx, BASE, PHONE } from "./lib.mjs";
const b = await chromium.launch();
const first = readFileSync("/srv/oiksys/src/frame-first-paint.css", "utf8"), sizes = readFileSync("/srv/oiksys/devkit/ui/tokens-shell.css", "utf8");
console.log("existing mapping:", new Set([...first.matchAll(/--ox-[a-z0-9-]+(?=:)/g)].map(m => m[0])).size, "properties --ox-* taken from the frame");
const square = ":root:root:root[data-ok-look=\"next\"] body{--ox-r-xs:var(--ok-r-ctl);--ox-r-s:var(--ok-r-ctl);--ox-r-m:var(--ok-r-ctl);--ox-r-l:var(--ok-r-card);--ox-r-xl:var(--ok-r-sheet)}";
for (const [vn, o, mode] of [["1440 light", { viewport: { width: 1440, height: 900 } }, "light"], ["390 dark", PHONE, "dark"]]) for (const extra of [false, true]) {
  const c = await ctx(b, o, { theme: "oiksys", mode }), p = await c.newPage();
  const css = { "app.css": readFileSync("/srv/work/render/dist/kit/app.css"), "sizes.css": sizes, "first.css": first, ...(extra ? { "square.css": square } : {}) };
  await p.route(/\/_frame\/v1\/clients\.js/, r => r.fulfill({ contentType: "text/javascript", body: `import "./page.js"; document.documentElement.dataset.okLook="next"; document.body.classList.add("ox"); for (const h of ${JSON.stringify(Object.keys(css))}) document.head.append(Object.assign(document.createElement("link"),{rel:"stylesheet",href:"/probe/"+h})); import "/probe/app.js";` }));
  await p.route(/\/probe\//, r => { const n = new URL(r.request().url()).pathname.split("/").pop(); r.fulfill(n === "app.js" ? { contentType: "text/javascript", body: readFileSync("/srv/work/render/dist/kit/app.js") } : { contentType: "text/css", body: css[n] }); });
  await p.goto(BASE + "/next/clientes/"); await p.waitForSelector("#f"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
  const btn = p.locator("[data-ok-clients-body] li button").first();
  console.log(vn, extra ? "+ 5 radii" : "", await btn.evaluate(e => { const s = getComputedStyle(e), i = getComputedStyle(document.querySelector("#f")); return JSON.stringify({ height: e.getBoundingClientRect().height, bg: s.backgroundColor, ink: s.color, radius: s.borderRadius, font: s.fontFamily.slice(0, 14), field: i.borderColor }); }));
  await btn.click(); await p.waitForTimeout(200); await p.screenshot({ path: `/srv/work/film2-adapter-${vn.replace(" ", "-")}${extra ? "-square" : ""}.png` });
  await c.close();
}
await b.close();
