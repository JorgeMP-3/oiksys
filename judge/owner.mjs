// A new company, on a phone: the owner adds the first client from the button of Inicio. Does he see it afterwards?
import { webkit } from "/work/node_modules/playwright-core/index.mjs";
const at = process.argv[2], b = await webkit.launch(), page = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", isMobile: true, hasTouch: true })).newPage();
page.setDefaultTimeout(5000);
const say = async what => console.log(what, "·", page.url().replace(at, ""), "·", (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260));
await page.goto(at + "/__entrar?quien=luis", { waitUntil: "networkidle" });
await page.getByText("Añade tu primer cliente").click(); await page.waitForTimeout(900); await say("after the button"); if (!(await page.getByRole("textbox").count())) { await page.getByRole("button", { name: /cliente|Añadir/i }).first().click(); await page.waitForTimeout(500); await say("after the second button"); }
const field = page.getByRole("textbox").first(); await field.fill("Panadería nueva"); await page.keyboard.press("Enter"); await page.waitForTimeout(1200); await say("after Enter");
await page.screenshot({ path: "/day/shots/6-luis-tras-anadir.png" });
await page.goto(at + "/next/", { waitUntil: "networkidle" }); await page.waitForTimeout(500); await say("Inicio again");
await b.close();
