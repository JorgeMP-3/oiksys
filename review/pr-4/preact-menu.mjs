import { readFileSync } from "node:fs"; import { chromium, ctx, BASE } from "./lib.mjs";
const b = await chromium.launch();
for (const name of ["kit", "kit-preact"]) for (const key of ["ArrowDown", "Enter"]) { const c = await ctx(b, {}, { theme: "oiksys" }), p = await c.newPage(); const dir = `/srv/work/render/dist-tray/${name}`;
  await p.route(/\/_frame\/v1\/clients\.js/, r => r.fulfill({ contentType: "text/javascript", body: `import "./page.js"; import "/probe/app.js";` })); await p.route(/\/probe\//, r => r.fulfill({ contentType: "text/javascript", body: readFileSync(`${dir}/app.js`) }));
  await p.goto(BASE + "/next/clientes/"); const m = p.getByRole("button", { name: "Más acciones de Tarea inventada 2" }); await m.waitFor(); await p.waitForLoadState("networkidle"); await m.focus(); await p.keyboard.press(key); await p.getByRole("menu").waitFor(); await p.waitForTimeout(600);
  const who = () => p.evaluate(() => `${document.activeElement.getAttribute("role")}:${document.activeElement.textContent.slice(0, 22)}`); const first = await who(); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(80); console.log(name, key, "→ focus:", first, "| after another arrow:", await who()); await c.close(); }
await b.close();
