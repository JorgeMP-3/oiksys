import { mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { chromium, ctx, BASE } from "./lib.mjs";
const keep = /const keep = `([\s\S]*?)`;/.exec(readFileSync("/srv/probe/stable.mjs", "utf8"))[1].replaceAll("\\\\", "\\");
const vt = "@view-transition{navigation:auto}.ok .ok-rail{view-transition-name:rail}::view-transition-group(root),::view-transition-old(root),::view-transition-new(root){animation-duration:.18s}::view-transition-group(rail),::view-transition-new(rail){animation:none}::view-transition-old(rail){display:none}";
const b = await chromium.launch(); const v = await b.newContext(); const viewer = await v.newPage();
for (const variant of ["today", "transition", "kept", "kept+transition"]) {
  const c = await ctx(b, { viewport: { width: 1440, height: 900 } }, { theme: "oiksys" }), p = await c.newPage(), cdp = await c.newCDPSession(p);
  await p.goto(BASE + "/next/"); await p.waitForLoadState("networkidle");
  if (variant !== "today") { await p.route(/\/probe\/keep\.js/, r => r.fulfill({ contentType: "text/javascript", body: keep })); await p.route(/\/probe\/vt\.css/, r => r.fulfill({ contentType: "text/css", body: vt }));
    await p.route(u => u.pathname.startsWith("/next/"), async r => { if (r.request().resourceType() !== "document") return r.fallback(); const res = await r.fetch(); let html = await res.text(); if (variant.includes("transition")) html = html.replace("</head>", '<link rel="stylesheet" href="/probe/vt.css"></head>'); if (variant.includes("kept")) html = html.replace('<script type="module"', '<script defer src="/probe/keep.js"></script><script type="module"'); r.fulfill({ response: res, body: html }); }); }
  await p.route(/\/(api|auth)\/|roles\.json/, async r => { await new Promise(d => setTimeout(d, 100)); r.fallback(); });
  for (const u of ["/next/planificador/", "/next/clientes/"]) { await p.goto(BASE + u); await p.waitForLoadState("networkidle"); }
  const frames = []; cdp.on("Page.screencastFrame", f => { frames.push([f.metadata.timestamp, f.data]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 }); await p.waitForTimeout(400); const t0 = Date.now() / 1000; frames.length = 0;
  await p.evaluate(() => document.querySelector('#ok-rail a[href="/next/planificador/"]').click()); await p.waitForURL("**/planificador/"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(500); await cdp.send("Page.stopScreencast");
  // the ink of the menu in each frame: how many dark pixels there are where its entries go
  const ink = await viewer.evaluate(async list => { const out = []; for (const d of list) { const i = new Image(); i.src = "data:image/png;base64," + d; await i.decode(); const k = document.createElement("canvas"); k.width = i.width; k.height = i.height; const x = k.getContext("2d"); x.drawImage(i, 0, 0); const s = i.width / 1440, px = x.getImageData(48 * s, 100 * s, 150 * s, 640 * s).data; let n = 0; for (let j = 0; j < px.length; j += 4) if (px[j] + px[j + 1] + px[j + 2] < 360) n++; out.push(n); } return out; }, frames.map(f => f[1]));
  const full = ink.at(-1); const times = frames.map(([t]) => Math.round((t - t0) * 1000)); let without = 0; for (let i = 0; i < frames.length - 1; i++) if (ink[i] < full * 0.5) without += times[i + 1] - times[i];
  console.log(variant.padEnd(16), "menu not on screen for", without, "ms ·", times.map((t, i) => `${t}:${Math.round(ink[i] / full * 100)}%`).join(" "));
  const dir = `/srv/work/film2/${variant}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); frames.forEach(([, d], i) => writeFileSync(`${dir}/${String(times[i]).padStart(5, "0")}.png`, Buffer.from(d, "base64")));
  await c.close();
}
await b.close();
