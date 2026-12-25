import { chromium, ctx, BASE, DESK } from "./lib.mjs";
const b = await chromium.launch();
for (const u of ["/next/herramientas/", "/equipo/"]) { const c = await ctx(b, DESK), p = await c.newPage(); const n = {}; p.on("request", r => { if (["fetch", "xhr"].includes(r.resourceType())) { const k = new URL(r.url()).pathname; n[k] = (n[k] ?? 0) + 1; } }); await p.goto(BASE + u); await p.waitForLoadState("networkidle"); console.log(u, "fetches", Object.values(n).reduce((a, x) => a + x, 0), "repeated", JSON.stringify(Object.fromEntries(Object.entries(n).filter(([, x]) => x > 1)))); await c.close(); }
// what a person without Plane is left with: which frame pages read only sections
const c = await ctx(b, DESK), p = await c.newPage();
for (const u of ["/next/", "/next/bandeja/", "/next/planificador/", "/next/clientes/", "/next/estudio/", "/next/paid-media/", "/next/resultados/"]) { const s = new Set(); const f = r => { const k = new URL(r.url()).pathname; if (/^\/api\//.test(k)) s.add(k); }; p.on("request", f); await p.goto(BASE + u); await p.waitForLoadState("networkidle"); p.off("request", f); console.log(u, [...s].filter(k => !/herramientas|views/.test(k)).join(" ")); }
await b.close();
