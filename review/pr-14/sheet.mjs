// The pictures of the review: three sheets, from the captures of shots.mjs and lock.mjs.
import { createRequire } from "node:module"; import { readFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire("/srv/new/package.json")("playwright-core"); mkdirSync("/root/sheets", { recursive: true });
const b = await chromium.launch();
{ const c = await b.newContext({ baseURL: "http://localhost:4394", locale: "es-ES", isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 }, colorScheme: "light" }), p = await c.newPage();
  await p.goto("/__entrar?quien=dueno"); await p.goto("/equipo/", { waitUntil: "networkidle" }); const s = p.getByLabel("Clasificación de Lucía Roble"); await s.selectOption("client");
  await p.evaluate(() => document.querySelector("[aria-label='Clasificación de Lucía Roble']").scrollIntoView({ block: "center" })); await p.waitForTimeout(200); await p.screenshot({ path: "/root/lock/before.png" }); await c.close(); }
const img = f => "data:image/png;base64," + readFileSync(f).toString("base64");
const sheet = async (out, w, h, list) => { const p = await b.newPage({ viewport: { width: list.length * (w + 24) + 24, height: h + 90 } });
  await p.setContent(`<style>body{margin:0;padding:24px;background:#d9dde3;display:flex;gap:24px;font:600 17px system-ui,sans-serif;color:#1c222b}figure{margin:0;width:${w}px}div{height:${h}px;overflow:hidden;border-radius:10px;background:#f7f4ed}img{width:100%;display:block}figcaption{margin-bottom:10px}</style>` + list.map(([t, f]) => `<figure><figcaption>${t}</figcaption><div><img src="${img(f)}"></div></figure>`).join(""));
  await p.waitForTimeout(150); await p.screenshot({ path: "/root/sheets/" + out, fullPage: true }); await p.close(); };
await sheet("workshop-phone.png", 390, 844, [["Lucía, la propietaria", "/root/ws/owner-home-phone.png"], ["Mateo, un empleado", "/root/ws/employee-home-phone.png"], ["Clara, una invitada", "/root/ws/guest-home-phone.png"]]);
await sheet("workshop-computer.png", 760, 505, [["Lucía, la propietaria", "/root/ws/owner-home-desktop.png"], ["Mateo, un empleado", "/root/ws/employee-home-desktop.png"], ["Clara, una invitada", "/root/ws/guest-home-desktop.png"]]);
await sheet("owner-locked-out.png", 390, 844, [["1. Lucía elige «Invitada» y guarda", "/root/lock/before.png"], ["2. «No se ha cambiado nada»", "/root/lock/after-save.png"], ["3. Ya no puede administrar", "/root/lock/owner-as-guest.png"]]);
await b.close();
