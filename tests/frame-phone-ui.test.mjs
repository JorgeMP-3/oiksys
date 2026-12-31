// The frame on a phone (360 px wide, touch): Inicio, Mi perfil, Clientes and the module pages, with a
// lot of data. Nothing makes the page scroll sideways, what a finger presses has the room it needs (44 px; a link
// inside a sentence is exempt, WCAG 2.5.8), and the top bar is walked with Tab in the order it is drawn, also while
// the preview line shows. A browser test, on the example company.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// ?datos=vacio: the person with nothing, where Inicio hides what leads nowhere (no client: no «Abrir Anuncios»).
const PAGES = ["/next/?datos=muchos", "/next/?datos=vacio", "/next/perfil/?datos=muchos&vistas=si", "/next/perfil/?ver=menu", "/next/perfil/?ver=puesto", "/next/perfil/?ver=permisos", "/next/perfil/?ver=claves", "/next/clientes/?datos=muchos", "/next/guias/primer-dia/", "/equipo/?equipo=ok"];
const FINGER = 44;
// Where a small target fails the test: the frame, and the modules already fixed for touch.
const REQUIRED = ["/next/", "/equipo/"];

// What the page measures of itself: sideways overflow, every visible thing a finger presses that is under 44 px in
// either direction, and anything marked `hidden` that is drawn all the same.
const measure = (finger) => {
  const doc = document.documentElement, small = [], shown = [];
  const name = (node) => `${node.tagName.toLowerCase()}.${String(node.className).split(" ").filter(Boolean).join(".")} «${(node.textContent || node.getAttribute("aria-label") || "").trim().slice(0, 30)}»`;
  const inSentence = (node) => node.tagName === "A" && getComputedStyle(node).display === "inline"
    && [...node.parentElement.childNodes].some((sibling) => sibling !== node && sibling.nodeType === 3 && sibling.textContent.trim());
  for (const node of document.querySelectorAll("a[href], button, summary, [role=button], select, input:not([type=hidden])")) {
    // A row link can cover its positioned list item through ::after. Standalone role links cover only themselves.
    const row = node.closest("li"), style = getComputedStyle(node);
    const cover = row && node.offsetParent === row && style.position === "static" && node.matches(".ok-row-main, .is-profile .ok-todos a, .ok-my-programs a")
      && getComputedStyle(node, "::after").position === "absolute";
    // The label around a search field includes its icon and its padding. Pressing anywhere there focuses the field.
    const label = node.matches('input[type="search"]') && node.closest("label");
    const box = (cover ? row : label && label.control === node ? label : node).getBoundingClientRect();
    // Not drawn (display: none gives an empty box), not reachable, or only for a screen reader (1 px, clipped).
    if (box.width <= 1 || box.height <= 1 || style.visibility === "hidden" || node.closest("[inert]") || node.disabled) continue;
    // The attribute is not trusted: a hidden control that has a box is drawn, and that is a fault of its own.
    if (node.closest("[hidden]")) { shown.push(`${name(node)} is hidden and is drawn`); continue; }
    // A native checkbox or radio is pressed through its label.
    if (node.matches("input[type=checkbox], input[type=radio]") && node.closest("label")) continue;
    if (inSentence(node)) continue;
    if (box.height < finger || box.width < finger) small.push(`${name(node)} ${Math.round(box.width)}×${Math.round(box.height)}`);
  }
  const wide = [...document.querySelectorAll("body *")].filter((node) => node.getBoundingClientRect().right > doc.clientWidth + 1 && !node.closest("[hidden]") && getComputedStyle(node).position !== "fixed")
    .slice(0, 5).map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(" ").join(".")} → ${Math.round(node.getBoundingClientRect().right)}`);
  return { scroll: doc.scrollWidth, client: doc.clientWidth, small: [...new Set([...small, ...shown])], wide };
};

test("the frame on a 360 px phone: no sideways scroll, room for the finger and the bar in its order", { skip: !browserModule, timeout: 240_000 }, async (t) => {
  const { chromium } = await import(browserModule);
  const port = await new Promise((resolve) => { const probe = createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
  const tmp = await tempDir(t, "frame-phone-");
  const child = spawn(process.execPath, ["--import", "./test-support/tmp.mjs", "test-support/frame-dev.mjs", String(port)], { cwd: root, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, TMPDIR: tmp } });
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const gone = new Promise((resolve) => child.once("exit", resolve)); child.kill(); await gone; } await rm(tmp, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => { child.stdout.on("data", (chunk) => String(chunk).includes(`:${port}/next/`) && resolve()); child.once("exit", (code) => reject(new Error(`frame-dev exited: ${code}`))); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage(), base = `http://localhost:${port}`;
  await page.goto(base + "/__entrar?quien=dueno");
  const problems = [], pending = [];
  for (const path of PAGES) {
    const answer = await page.goto(base + path, { waitUntil: "networkidle" });
    if (!answer.ok()) { problems.push(`${path} → ${answer.status()}`); continue; }
    // The lists are drawn from their reads, which have all answered (networkidle), and the fonts set the sizes.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const found = await page.evaluate(measure, FINGER);
    t.diagnostic(`${path}: ${found.scroll}/${found.client}; small: ${found.small.length}`);
    if (found.scroll > found.client) problems.push(`${path}: it scrolls sideways (${found.scroll} > ${found.client}): ${found.wide.join(" | ")}`);
    // A module draws its own page with its own styles and release: what it has too small is listed, not required,
    // until that module is fixed and joins REQUIRED.
    for (const one of found.small) (REQUIRED.some((prefix) => path.startsWith(prefix)) ? problems : pending).push(`${path}: ${one}`);
    // Measure both kinds of role links and the pages behind the old setting addresses.
    if (path.startsWith("/equipo/")) for (const [label, address] of [["roles", "?ver=puestos&abre=studio"], ["record", "?ver=registro"], ["settings", "?ver=ajustes"], ["a setting", "?ver=ajustes&abre=admins"], ["a person", null]]) {
      await page.goto(new URL("/equipo/" + (address ?? ""), page.url()).href);
      if (!address) await page.locator(".adm-row a").nth(2).click();
      if (!address || address.includes("abre=")) await page.locator(".ok-panel").waitFor();
      else if (label === "settings") await page.locator(".adm-role-card").first().waitFor();
      else await page.locator(".ok-list-area:not([aria-busy])").waitFor({ state: "attached" });
      await page.waitForTimeout(400);
      const seen = await page.evaluate(measure, FINGER);
      t.diagnostic(`${path} «${label}»: ${seen.scroll}/${seen.client}; small: ${seen.small.length}`);
      if (seen.scroll > seen.client) problems.push(`${path} «${label}»: it scrolls sideways (${seen.scroll} > ${seen.client}): ${seen.wide.join(" | ")}`);
      for (const one of seen.small) problems.push(`${path} «${label}»: ${one}`);
    }
  }

  // The top of the page, walked with the Tab key from its first control: the order of focus is the order it is drawn in.
  {
    await page.goto(`${base}/next/`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const at = () => page.evaluate(() => { const node = document.activeElement, box = node.getBoundingClientRect();
      return node.closest(".ok-crown, .ok-band") ? { name: (node.textContent || node.getAttribute("aria-label") || "").trim().slice(0, 24), left: Math.round(box.left), middle: Math.round(box.top + box.height / 2) } : null; });
    await page.locator(".ok-crown .ok-brand").focus();
    const order = [];
    for (let one = await at(); one && order.length < 8; one = await at()) { order.push(one); await page.keyboard.press("Tab"); }
    t.diagnostic(`bar: ${order.map((one) => `${one.name}@${one.left},${one.middle}`).join(" → ")}`);
    assert.ok(order.length >= 3, `Tab walks the bar: ${order.length}`);
    // Drawn order: by row (controls of one row share their middle, within half a finger), then from left to right.
    const drawn = [...order].sort((a, b) => (Math.abs(a.middle - b.middle) > 22 ? a.middle - b.middle : a.left - b.left));
    if (JSON.stringify(drawn) !== JSON.stringify(order)) problems.push(`bar: the focus goes ${order.map((one) => one.name).join(" → ")} and it is drawn ${drawn.map((one) => one.name).join(" → ")}`);
  }
  for (const one of [...problems, ...pending.map((one) => `(module) ${one}`)]) t.diagnostic(one);
  assert.deepEqual(problems, []);
});
