// How often does «the failure of one does not hide the next» miss? Two actions in a row, the first one fails.
import { chromium, webkit, ctx } from "../lib.mjs";
for (const [bn, bt] of [["webkit", webkit], ["chromium", chromium]]) { const b = await bt.launch();
  for (const [port, name] of [[5401, "native"], [5402, "kit"], [5403, "basecoat"]]) { const seen = {};
    const c = await ctx(b, { viewport: { width: 1440, height: 900 } }, { theme: "oiksys" }), p = await c.newPage(); p.setDefaultTimeout(20000);
    for (let i = 0; i < 12; i++) {
      await p.goto(`http://localhost:${port}/next/clientes/`); await p.getByRole("button", { name: "Tarea inventada 1", exact: true }).waitFor(); await p.waitForLoadState("networkidle");
      // Both presses in the page itself, 30 ms apart, so the load of the machine does not decide the order.
      const r = await p.evaluate(async () => { const D = n => document.querySelector(`button[aria-label="Hecho: Tarea inventada ${n}"]`) ?? [...document.querySelectorAll("button")].find(x => (x.getAttribute("aria-label") ?? "").endsWith("inventada " + n) && x.textContent.trim() === "Hecho"); const wait = ms => new Promise(f => setTimeout(f, ms)); D(3).click(); await wait(30); D(5).click(); await wait(900); const l = [...document.querySelectorAll('ul[aria-label="Bandeja"] li')].map(x => x.querySelector("button").textContent.match(/\d+/)[0]).join(""); return l + " undo " + [...document.querySelectorAll("button")].filter(x => x.textContent === "Deshacer").length; });
      seen[r] = (seen[r] ?? 0) + 1;
    }
    console.log(bn, name, JSON.stringify(seen)); await c.close();
  } await b.close(); }
