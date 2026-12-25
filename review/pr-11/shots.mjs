// The portal of one company, opened as a person would: what each role finds in the menu, and pictures.
import { writeFileSync, mkdirSync } from "node:fs";
const [, , root, name] = process.argv, out = "/srv/out"; mkdirSync(out, { recursive: true });
const { chromium } = await import(`/srv/new/node_modules/playwright-core/index.mjs`);
const { ProfileStore } = await import(`${root}/src/profile.mjs`);
let db; const read = ProfileStore.prototype.getProfile; ProfileStore.prototype.getProfile = function (id) { db = this.db; return read.call(this, id); };
const { startExample } = await import(`${root}/deploy/example/server.mjs`);
const { OWNER, ANA } = await import(`${root}/test-support/herramientas.mjs`), { MATRIX } = await import(`${root}/src/installation-roles.mjs`).catch(async () => ({ MATRIX: JSON.parse((await import("node:fs")).readFileSync(`${root}/content/roles.json`)) }));
const site = await startExample({ port: 0, dist: `/srv/dist/${name}`, signIn: true, frame: "defecto", person: OWNER, views: "si", names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo" } });
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1280, height: 850 }, locale: "es-ES" }), page = await context.newPage(), errors = [];
page.setDefaultTimeout(30_000); page.on("pageerror", e => errors.push(e.message));
const menu = async () => { await page.waitForSelector("[data-ok-menu]:not([aria-busy])"); return page.evaluate(() => { const lines = []; for (const n of document.querySelectorAll("[data-ok-menu] .ok-nav-group, [data-ok-menu] a, [data-ok-menu-foot] a")) if (!n.closest("details")) lines.push(n.matches("a") ? `  ${n.textContent.trim()} → ${n.getAttribute("href")}` : n.textContent.trim()); return lines; }); };
const result = {};
await page.goto(site.address + "/next/"); result["dueño"] = await menu(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/${name}-dueno.png` });
await page.goto(site.address + "/__entrar?quien=ana");
for (const role of [...MATRIX.roles.map(r => r.id).filter(r => r !== "client"), "sin"]) { await page.goto(`${site.address}/next/?rol=${role}`); result[role] = await menu(); if (name === "shop" && role === "repair") { await page.waitForTimeout(1000); await page.screenshot({ path: `${out}/${name}-repair.png` }); } }
if (name === "shop") { await page.goto(site.address + "/next/webs/"); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/shop-repair-webs.png` }); result["repair en Webs"] = [await page.evaluate(() => document.body.innerText.slice(0, 300) + " | html " + document.documentElement.outerHTML.length)];
  await page.goto(site.address + "/next/guias/interfaz/"); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/shop-guia.png`, fullPage: false }); }
if (name === "fewer") { await page.goto(site.address + "/next/perfil/?rol=studio"); await page.waitForTimeout(1000);
  await db.query("INSERT INTO profiles VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET data=excluded.data", [ANA, JSON.stringify({ version: 1, status: "complete", proposed_role: "agile", proposed_department: "agile", theme: "dark", background: "neutral", apps: [], interests: [], block_order: null, dismissed: [] }), 1]);
  await page.goto(site.address + "/next/perfil/"); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/fewer-perfil.png` }); result["perfil"] = [(await page.locator("main").innerText()).slice(0, 700)]; }
await page.goto(site.address + "/next/perfil/?rol=" + (MATRIX.roles.some(r => r.id === "studio") ? "studio" : "sales")); await page.waitForTimeout(1500);
result["mi vista · catálogo"] = await page.evaluate(async () => (await (await fetch("/api/views/v1/catalogue")).json()).entries.map(e => `${e.id}: ${e.title}`));
const add = page.getByRole("button", { name: /Crear|Nueva|Personalizar|Copiar/ }).first(); if (await add.count()) { await add.click(); await page.waitForTimeout(800); }
const editor = page.locator("[data-ok-views], #ok-s-views, section:has(> h2:text('Mi vista'))").first(); if (await editor.count()) { result["mi vista · pantalla"] = (await editor.innerText()).split("\n").filter(Boolean); await editor.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}/${name}-vista.png` }); }
const guest = await browser.newContext({ locale: "es-ES" }), g = await guest.newPage(); await g.goto(site.address + "/__entrar?quien=invitado"); await g.waitForTimeout(1500); result["invitado"] = [g.url().replace(site.address, ""), (await g.locator("body").innerText()).slice(0, 200)];
writeFileSync(`${out}/${name}.json`, JSON.stringify(result, null, 1)); console.log(name, "errors", errors);
await browser.close(); await site.close(); process.exit(0);
