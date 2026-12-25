// Somebody whose role has "webs": "none" in the company's file, with that role really assigned.
const { chromium } = await import("/srv/new/node_modules/playwright-core/index.mjs"), { ProfileStore } = await import("/srv/new/src/profile.mjs");
let db; const read = ProfileStore.prototype.getProfile; ProfileStore.prototype.getProfile = function (id) { db = this.db; return read.call(this, id); };
const { startExample } = await import("/srv/new/deploy/example/server.mjs"), { OWNER, ANA } = await import("/srv/new/test-support/herramientas.mjs"), { MATRIX } = await import("/srv/new/src/installation-roles.mjs");
const site = await startExample({ port: 0, dist: "/srv/dist/shop", signIn: true, frame: "defecto", person: ANA, views: "si", names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo" } });
const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1000, height: 560 }, locale: "es-ES" })).newPage();
await page.goto(site.address + "/next/perfil/"); await page.waitForTimeout(1500);
await db.query("UPDATE role_assignments SET role='repair' WHERE user_id=$1", [ANA]);
await page.goto(site.address + "/next/webs/"); await page.waitForTimeout(2000);
const session = await page.evaluate(async () => (await (await fetch("/auth/session")).json()).user.role), webs = await page.evaluate(async () => { const r = await fetch("/api/webs"); return [r.status, (await r.json()).webs?.map(w => w.name)]; });
const paid = await page.evaluate(async () => (await fetch("/api/sections/paid")).status), view = await page.evaluate(async () => (await (await fetch("/api/views/v1/active")).json()).view.menu);
console.log("file says", JSON.stringify(MATRIX.roles.find(r => r.id === "repair").access), "| session role", session, "| /api/webs", JSON.stringify(webs), "| view", JSON.stringify(view));
await page.screenshot({ path: "/srv/out/shop-repair-webs.png" }); await browser.close(); await site.close(); process.exit(0);
