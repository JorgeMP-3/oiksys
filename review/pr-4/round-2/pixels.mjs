// The same page with Basecoat's ready-made sheet on and off: what a person would see change outside the tray.
import { chromium, ctx, PHONE } from "../lib.mjs";
const b = await chromium.launch();
for (const [port, sheet] of [[5403, "basecoat.cdn.min.css"], [5402, "app.css"]]) for (const [w, o] of [[1440, { viewport: { width: 1440, height: 900 } }], [390, PHONE]]) {
  const c = await ctx(b, o, { theme: "oiksys" }), p = await c.newPage(); p.setDefaultTimeout(30000);
  await p.goto(`http://localhost:${port}/next/clientes/`); await p.getByRole("button", { name: "Tarea inventada 1", exact: true }).waitFor(); await p.waitForLoadState("networkidle");
  await p.addStyleTag({ content: "[data-ok-clients-body]{display:none!important}*{transition:none!important;animation:none!important;caret-color:transparent!important}" }).catch(async () => { await p.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync("[data-ok-clients-body]{display:none!important}*{transition:none!important;animation:none!important}"); document.adoptedStyleSheets = [s]; }); });
  await p.waitForTimeout(500); const on = await p.screenshot();
  const props = await p.evaluate(sheet => { const s = [...document.styleSheets].find(x => x.href?.endsWith("/" + sheet)); const pick = () => { const d = document.documentElement, q = document.body; return [getComputedStyle(d).scrollBehavior, getComputedStyle(q).overscrollBehavior, getComputedStyle(d).scrollbarWidth, getComputedStyle(d).scrollbarColor].join(" | "); }; const a = pick(); s.disabled = true; return a + "  ->  " + pick(); }, sheet);
  await p.waitForTimeout(500); const off = await p.screenshot();
  const d = await p.evaluate(async ([a, z]) => { const px = async s => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), x => x.charCodeAt(0))])); const c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; }; const [x, y] = [await px(a), await px(z)]; let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++; return [n, x.length / 4]; }, [on.toString("base64"), off.toString("base64")]);
  console.log(sheet, w, "pixels that differ outside the tray:", d.join(" of "), "·", props); await c.close();
}
await b.close();
