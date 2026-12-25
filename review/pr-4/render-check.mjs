import { readFileSync, existsSync } from "node:fs";
import { chromium, webkit, ctx, BASE, PHONE } from "./lib.mjs";
const map = "body.ok{--ox-accent:var(--ok-accent);--ox-accent-ink:var(--ok-on-accent);--ox-raised:var(--ok-raised);--ox-fg:var(--ok-fg);--ox-h:var(--ok-h);--ox-scrim:var(--ok-scrim)}";
for (const [bn, bt] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await bt.launch();
  for (const name of ["native", "lit", "react", "preact", "kit", "kit-preact"]) for (const [vn, o, mode] of [["1440 light", { viewport: { width: 1440, height: 900 } }, "light"], ["390 dark", PHONE, "dark"]]) for (const mapped of name.startsWith("kit") ? [false, true] : [false]) {
    const c = await ctx(b, o, { theme: "oiksys", mode }), p = await c.newPage(); const errors = [];
    p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text().slice(0, 160)); }); p.on("pageerror", e => errors.push(String(e).slice(0, 160)));
    const css = `/srv/work/render/dist/${name}/app.css`;
    await p.route(/\/_frame\/v1\/clients\.js/, r => r.fulfill({ contentType: "text/javascript", body: `import "./page.js"; ${existsSync(css) ? `for (const h of ["/probe/app.css"${mapped ? ',"/probe/map.css"' : ""}]) document.head.append(Object.assign(document.createElement("link"),{rel:"stylesheet",href:h}));` : ""} import "/probe/app.js";` }));
    await p.route(/\/probe\/app\.js/, r => r.fulfill({ contentType: "text/javascript", body: readFileSync(`/srv/work/render/dist/${name}/app.js`) }));
    await p.route(/\/probe\/app\.css/, r => r.fulfill({ contentType: "text/css", body: readFileSync(css) }));
    await p.route(/\/probe\/map\.css/, r => r.fulfill({ contentType: "text/css", body: map }));
    let out = [];
    try {
      const res = await p.goto(BASE + "/next/clientes/"); const csp = Boolean(res.headers()["content-security-policy"]);
      await p.waitForSelector("#f", { timeout: 8000 }); await p.waitForLoadState("networkidle");
      const host = p.locator("[data-ok-clients-body]"); const btn = host.locator("li button");
      out.push(`csp=${csp} filas=${await btn.count()}`);
      await p.fill("#f", "zzzz"); out.push(`sin=${await btn.count()}`); await p.fill("#f", "norte"); out.push(`una=${await btn.count()}`);
      const st = await btn.first().evaluate(e => { const s = getComputedStyle(e); return `${Math.round(e.getBoundingClientRect().height)}px ${s.backgroundColor}`; });
      out.push(`botón ${st}`);
      await btn.first().focus(); await btn.first().press("Enter"); await p.waitForTimeout(250);
      const d = p.getByRole("dialog"); out.push(`diálogo «${await d.locator("h2").first().textContent()}» fondo ${await d.evaluate(e => getComputedStyle(e).backgroundColor)}`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      out.push(`cerrado=${(await d.count()) === 0} foco=${await p.evaluate(() => document.activeElement?.textContent?.slice(0, 20))}`);
    } catch (e) { out.push("FALLA " + String(e).split("\n")[0].slice(0, 140)); }
    console.log(bn, "|", name + (mapped ? "+6 tokens" : ""), "|", vn, "|", out.join(" · "), errors.length ? "| ERRORES " + JSON.stringify([...new Set(errors)]) : "");
    await c.close();
  }
  await b.close();
}
