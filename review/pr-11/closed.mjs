// Where somebody with Webs closed can still press «Webs», and what a closed page shows.
const { chromium } = await import("/srv/new/node_modules/playwright-core/index.mjs"), { ProfileStore } = await import("/srv/new/src/profile.mjs");
let db; const read = ProfileStore.prototype.getProfile; ProfileStore.prototype.getProfile = function (id) { db = this.db; return read.call(this, id); };
const { startExample } = await import("/srv/new/deploy/example/server.mjs"), { OWNER, ANA } = await import("/srv/new/test-support/herramientas.mjs");
const site = await startExample({ port: 0, dist: "/srv/dist/shop", signIn: true, frame: "defecto", person: ANA, views: "si", names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo" } });
const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1000, height: 560 }, locale: "es-ES" })).newPage();
await page.goto(site.address + "/next/perfil/"); await page.waitForTimeout(1500);
await db.query("UPDATE role_assignments SET role='repair' WHERE user_id=$1", [ANA]);
await page.goto(site.address + "/next/paid-media/?departamento=ok"); await page.waitForTimeout(1500); console.log("Publicidad closed:", (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 200)); await page.screenshot({ path: "/srv/out/closed-paid.png" });
for (const start of ["/next/aplicaciones/", "/next/aplicaciones/webs/"]) { await page.goto(site.address + start); await page.waitForTimeout(1000); console.log(start, await page.evaluate(() => [...document.querySelectorAll("main a")].filter(a => /webs/i.test(a.getAttribute("href"))).map(a => `${a.innerText.trim().replace(/\s+/g, " ").slice(0, 40)} → ${a.getAttribute("href")}`))); }
for (const path of ["/next/webs/", "/#webs", "/next/guias/webs/"]) { const r = await page.goto(site.address + path); await page.waitForTimeout(2000); console.log(path, "→", page.url().replace(site.address, ""), r?.status(), "text:", JSON.stringify((await page.evaluate(() => document.body.innerText)).slice(0, 80))); }
await page.goto(site.address + "/next/webs/"); await page.screenshot({ path: "/srv/out/closed-webs.png" }); console.log("/api/webs", await page.evaluate(async u => (await fetch(u)).status, "/api/webs").catch(e => e.message));
await browser.close(); await site.close(); process.exit(0);
