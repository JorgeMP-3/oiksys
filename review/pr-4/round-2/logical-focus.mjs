// The eleven checks again, with one difference: a menu that keeps the focus and points at its option (aria-activedescendant)
// counts as being on that option, which is what the ARIA menu pattern says. Before, only document.activeElement counted.
import { readFileSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { chromium, webkit, ctx, PHONE } from "../lib.mjs";
const src = readFileSync("../tray-check.mjs", "utf8");
const body = src.slice(src.indexOf("    const T ="), src.indexOf("    await p.goto")) + src.slice(src.indexOf("    await check("), src.indexOf('    if (bn === "chromium")'));
const active = `const active = p => p.evaluate(() => { const a = document.activeElement, on = document.getElementById(a?.getAttribute("aria-activedescendant") || "-") ?? a; return on?.getAttribute("aria-label") ?? on?.textContent?.trim().slice(0, 40); });`;
writeFileSync("logical-checks.mjs", `${active}\nexport async function verify(p, check) {\n${body}\n}\n`);
const { verify } = await import("./logical-checks.mjs");
for (const [bn, bt] of [["chromium", chromium], ["webkit", webkit]]) { const b = await bt.launch();
  for (const [port, name] of [[5401, "native"], [5402, "kit"], [5403, "basecoat, ready-made sheet"], [5404, "basecoat, own CSS"]].filter(([port]) => !process.argv[2] || process.argv[2] === String(port))) for (const [w, o] of [[1440, { viewport: { width: 1440, height: 900 } }], [390, PHONE]]) {
    const c = await ctx(b, o, { theme: "oiksys" }), p = await c.newPage(); p.setDefaultTimeout(4000); let ok = 0; const bad = [], errors = [];
    p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text().slice(0, 90)); }); p.on("pageerror", e => errors.push(String(e).slice(0, 90)));
    await p.goto(`http://localhost:${port}/next/clientes/`, { timeout: 30000 }); await p.getByRole("button", { name: "Tarea inventada 1", exact: true }).waitFor({ timeout: 20000 }); await p.waitForLoadState("networkidle");
    await verify(p, async (what, f) => { let r; try { r = await f(); } catch (e) { r = "ERROR " + String(e).split("\n")[0].slice(0, 80); } if (r === true) ok++; else bad.push(`${what} [${r}]`); });
    // «Más tarde» with the keyboard, which the eleven checks only try with the mouse.
    await p.fill("#f", ""); const M = p.getByRole("button", { name: "Más acciones de Tarea inventada 2" }); await M.focus(); await p.keyboard.press("ArrowDown"); await p.getByRole("menu").waitFor(); await p.waitForTimeout(80); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
    const after = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent?.slice(0, 40));
    console.log(bn, name, w, `${ok}/11`, bad.join(" ; "), "· «Más tarde» with the keyboard leaves the focus on:", after, errors.length ? JSON.stringify(errors) : ""); await c.close();
  } await b.close(); }
