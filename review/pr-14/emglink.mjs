// Opens a made-up emergency link on the front page of each company and says whether the page tries to redeem it.
import { createRequire } from "node:module"; const { chromium } = createRequire("/srv/new/package.json")("playwright-core");
const b = await chromium.launch(); for (const [n, base] of [["agency", "http://localhost:4393"], ["workshop", "http://localhost:4394"]]) { const c = await b.newContext({ baseURL: base }), p = await c.newPage(), posts = [];
  p.on("request", r => { if (r.method() === "POST") posts.push(new URL(r.url()).pathname); }); await p.goto("/__salir"); await p.goto("about:blank"); await p.goto("/#emergencia=" + "A".repeat(43), { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  console.log(n, "scripts:", await p.evaluate(() => [...document.scripts].map(s => new URL(s.src).pathname).join(" ")), "| POST:", posts.join(" ") || "none", "| url:", new URL(p.url()).pathname + new URL(p.url()).hash.slice(0, 13)); await c.close(); } await b.close();
