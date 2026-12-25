// The same list on a phone with the menu of a row open: ours by hand, the kit's and Basecoat's with our own CSS.
import { writeFileSync } from "node:fs";
import { chromium, ctx, PHONE } from "../lib.mjs";
const b = await chromium.launch(), shots = [];
for (const [port, title, text] of [[5401, "A mano", "72 líneas de menú nuestras · 2 kB"], [5402, "Con el kit (React)", "Lo propuesto · 109 kB la primera vez"], [5404, "Con Basecoat, sin React", "26 + 10 líneas y poco estilo · 6 kB"]]) {
  const c = await ctx(b, PHONE, { theme: "oiksys" }), p = await c.newPage(); p.setDefaultTimeout(30000);
  await p.goto(`http://localhost:${port}/next/clientes/`); await p.getByRole("button", { name: "Tarea inventada 1", exact: true }).waitFor(); await p.waitForLoadState("networkidle");
  await p.getByRole("button", { name: "Más acciones de Tarea inventada 3" }).focus(); await p.keyboard.press("ArrowDown"); await p.getByRole("menu").waitFor(); await p.waitForTimeout(400);
  shots.push([title, text, (await p.screenshot()).toString("base64")]); await c.close();
}
const c = await b.newContext({ viewport: { width: 1290, height: 960 }, deviceScaleFactor: 1.5 }), p = await c.newPage();
await p.setContent(`<body style="margin:0;padding:24px;background:#e9ebef;font:16px system-ui;display:flex;gap:24px">${shots.map(([t, s, i]) => `<figure style="margin:0;width:398px"><figcaption style="height:58px"><b style="font-size:20px">${t}</b><br>${s}</figcaption><img style="width:398px;border:1px solid #9aa" src="data:image/png;base64,${i}"></figure>`).join("")}</body>`);
writeFileSync("controls.png", await p.screenshot({ fullPage: true })); await b.close();
