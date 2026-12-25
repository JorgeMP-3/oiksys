// What the ready-made stylesheet of Basecoat, and the kit's, change in the rest of the page: every property of every element outside the tray.
import { chromium, ctx, PHONE } from "../lib.mjs";
const b = await chromium.launch();
for (const [port, sheet] of [[5403, "basecoat.cdn.min.css"], [5402, "app.css"]]) for (const [w, o] of [[1440, { viewport: { width: 1440, height: 900 } }], [390, PHONE]]) for (const mode of ["light", "dark"]) {
  const c = await ctx(b, o, { theme: "oiksys", mode }), p = await c.newPage(); p.setDefaultTimeout(30000);
  await p.goto(`http://localhost:${port}/next/clientes/`); await p.getByRole("button", { name: "Tarea inventada 1", exact: true }).waitFor(); await p.waitForLoadState("networkidle");
  const r = await p.evaluate(async sheet => {
    const s = [...document.styleSheets].find(x => x.href?.endsWith("/" + sheet)); if (!s) return "no sheet";
    const tray = document.querySelector("[data-ok-clients-body]"), all = [...document.querySelectorAll("html, body, body *")].filter(e => !tray.contains(e) && !["SCRIPT", "STYLE", "TEMPLATE"].includes(e.tagName));
    const skip = /^(--|.*(-origin|perspective))/, read = () => all.map(e => { const c = getComputedStyle(e), out = {}; for (const k of c) if (!skip.test(k)) out[k] = c.getPropertyValue(k); const q = e.getBoundingClientRect(); out["@box"] = [q.x, q.y, q.width].map(Math.round).join(); return out; });
    const wait = () => new Promise(f => setTimeout(f, 400)); await wait(); const on = read(); s.disabled = true; await wait(); const off = read(); s.disabled = false;
    const changed = {}, moved = []; let n = 0; all.forEach((e, i) => { const d = Object.keys(on[i]).filter(k => on[i][k] !== off[i][k]); if (d.length) n++; for (const k of d) { (changed[k] ??= new Set()).add(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "")); } if (d.includes("@box") && e.checkVisibility()) moved.push(e.tagName + ":" + off[i]["@box"] + ">" + on[i]["@box"]); });
    return { elements: all.length, changed: n, visiblyMoved: moved.length, moved: moved.slice(0, 4), props: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.size > 3 ? v.size + " elements" : [...v].join(" ")])) };
  }, sheet);
  console.log(sheet, w, mode, JSON.stringify(r)); await c.close();
}
await b.close();
