// The same second day on a phone screen: what Marta sees, and what it takes Luis to write one client by hand.
import { webkit } from "/work/node_modules/playwright-core/index.mjs";
const at = process.argv[2], out = "/day/shots", b = await webkit.launch();
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", isMobile: true, hasTouch: true })).newPage();
const shot = async (name, path) => { if (path) await page.goto(at + path, { waitUntil: "networkidle" }); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, "·", page.url().replace(at, ""), "·", (await page.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 330)); };
await page.goto(at + "/__entrar?quien=marta", { waitUntil: "networkidle" });
await shot("1-marta-inicio", "/next/");
await shot("2-marta-clientes", "/next/clientes/");
const row = page.locator("main a, main button").filter({ hasText: /Cliente inventado 02/ }).first();
if (await row.count()) { await row.click(); await page.waitForTimeout(800); await shot("3-marta-un-cliente"); } else console.log("no row for client 02");
await page.goto(at + "/__entrar?quien=luis", { waitUntil: "networkidle" });
await shot("4-luis-inicio", "/next/");
await shot("5-luis-administracion", "/equipo/");
console.log("buttons there:", JSON.stringify((await page.locator("button:visible, a:visible, summary:visible").allInnerTexts()).map(s => s.trim()).filter(Boolean).slice(0, 40)));
await b.close();
