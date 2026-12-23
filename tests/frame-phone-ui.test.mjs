// The new frame on a phone (360 px wide, touch): Inicio, Mi perfil (Mi vista), Clientes and the module pages, with a
// lot of data. Nothing makes the page scroll sideways, what a finger presses has the room it needs (44 px; a link
// inside a sentence is exempt, WCAG 2.5.8), and the top bar is walked with Tab in the order it is drawn, also while
// the preview line shows. A browser test: it runs in the jail (test-support/ui-in-jail.sh) on the preview harness.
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
const PAGES = ["/next/?datos=muchos", "/next/?datos=vacio", "/next/perfil/?datos=muchos&vistas=si", "/next/clientes/?datos=muchos", "/next/guias/primer-dia/", "/equipo/?equipo=ok", "/anuncios/?muro=ok"];
const FINGER = 44;
// Where a small target fails the test: the frame, and the modules already fixed for touch.
const REQUIRED = ["/next/", "/equipo/", "/anuncios/"];

// What the page measures of itself: sideways overflow, every visible thing a finger presses that is under 44 px in
// either direction, and anything marked `hidden` that is drawn all the same.
const measure = (finger) => {
  const doc = document.documentElement, small = [], shown = [];
  const name = (node) => `${node.tagName.toLowerCase()}.${String(node.className).split(" ").filter(Boolean).join(".")} «${(node.textContent || node.getAttribute("aria-label") || "").trim().slice(0, 30)}»`;
  const inSentence = (node) => node.tagName === "A" && getComputedStyle(node).display === "inline"
    && [...node.parentElement.childNodes].some((sibling) => sibling !== node && sibling.nodeType === 3 && sibling.textContent.trim());
  for (const node of document.querySelectorAll("a[href], button, summary, [role=button], select, input:not([type=hidden])")) {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    // Not drawn (display: none gives an empty box), not reachable, or only for a screen reader (1 px, clipped).
    if (box.width <= 1 || box.height <= 1 || style.visibility === "hidden" || node.closest("[inert]") || node.disabled) continue;
    // The attribute is not trusted: a hidden control that has a box is drawn, and that is a fault of its own.
    if (node.closest("[hidden]")) { shown.push(`${name(node)} está oculto y se dibuja`); continue; }
    // A native checkbox or radio is pressed through its label.
    if (node.matches("input[type=checkbox], input[type=radio]") && node.closest("label")) continue;
    if (inSentence(node)) continue;
    if (box.height < finger || box.width < finger) small.push(`${name(node)} ${Math.round(box.width)}×${Math.round(box.height)}`);
  }
  const wide = [...document.querySelectorAll("body *")].filter((node) => node.getBoundingClientRect().right > doc.clientWidth + 1 && !node.closest("[hidden]") && getComputedStyle(node).position !== "fixed")
    .slice(0, 5).map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(" ").join(".")} → ${Math.round(node.getBoundingClientRect().right)}`);
  return { scroll: doc.scrollWidth, client: doc.clientWidth, small: [...new Set([...small, ...shown])], wide };
};

test("el marco en un móvil de 360 px: sin desplazamiento lateral, con sitio para el dedo y la barra en su orden", { skip: !browserModule, timeout: 240_000 }, async (t) => {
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
    t.diagnostic(`${path}: ${found.scroll}/${found.client}; pequeños: ${found.small.length}`);
    if (found.scroll > found.client) problems.push(`${path}: se desplaza de lado (${found.scroll} > ${found.client}): ${found.wide.join(" | ")}`);
    // A module draws its own page with its own styles and release: what it has too small is listed, not required,
    // until that module is fixed and joins REQUIRED.
    for (const one of found.small) (REQUIRED.some((prefix) => path.startsWith(prefix)) ? problems : pending).push(`${path}: ${one}`);
    // The wall of Anuncios has two more faces: its list as a table, and the detail of one ad (a modal dialog).
    if (path.startsWith("/anuncios/")) for (const [label, open] of [["Tabla", async () => { await page.getByRole("button", { name: "Tabla", exact: true }).click(); await page.locator(".ads-list table .ads-card-open").first().waitFor();
        assert.ok(await page.locator(".ads-list table .ads-card-open", { hasText: /^4x3$/ }).count(), `${path}: la tabla tiene un anuncio de nombre corto`); }], ["detalle", async () => { const title = page.locator("table .ads-card-open").first(), name = (await title.textContent()).trim();
        await title.click();
        // The detail itself, not its error screen: the ad's name as the title, its figures drawn and its evolution read.
        await page.locator("dialog.ads-detail[open] .ads-detail-figs").waitFor();
        await page.locator("dialog.ads-detail[open] .ads-detail-trend svg, dialog.ads-detail[open] .ads-detail-trend table").first().waitFor({ state: "attached" });
        assert.equal((await page.locator("dialog.ads-detail[open] #ads-detail-title").textContent()).trim(), name, `${path}: el detalle es el del anuncio pulsado`);
        assert.equal(await page.locator("dialog.ads-detail[open] .ox-error").count(), 0, `${path}: el detalle se abre sin error`); }]]) {
      await open();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(400);
      const face = await page.evaluate(measure, FINGER);
      t.diagnostic(`${path} «${label}»: ${face.scroll}/${face.client}; pequeños: ${face.small.length}`);
      if (face.scroll > face.client) problems.push(`${path} «${label}»: se desplaza de lado (${face.scroll} > ${face.client}): ${face.wide.join(" | ")}`);
      for (const one of face.small) problems.push(`${path} «${label}»: ${one}`);
    }
    // Administración is nine panels behind tabs: each is opened with its tab and measured as a page of its own, once
    // its tab is the selected one and its panel is the only one drawn.
    if (path.startsWith("/equipo/")) {
      const all = page.locator(".ox-tabs button.ox-tab[role=tab]");
      assert.equal(await all.count(), 9, `${path}: las nueve pestañas`);
      const seen = new Set();
      for (let index = 0; index < 9; index += 1) {
        const tab = all.nth(index), label = (await tab.textContent()).trim();
        if (index) { await tab.click(); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400); }
        const drawn = await page.evaluate(() => [...document.querySelectorAll("[role=tabpanel]")].filter((panel) => !panel.hidden && panel.getBoundingClientRect().height > 0).map((panel) => panel.id));
        assert.equal(await tab.getAttribute("aria-selected"), "true", `${path}: la pestaña «${label}» queda elegida`);
        assert.deepEqual(drawn, [await tab.getAttribute("aria-controls")], `${path}: «${label}» enseña su panel y solo ese`);
        seen.add(drawn[0]);
        const panel = await page.evaluate(measure, FINGER);
        t.diagnostic(`${path} «${label}»: ${panel.scroll}/${panel.client}; pequeños: ${panel.small.length}`);
        if (panel.scroll > panel.client) problems.push(`${path} «${label}»: se desplaza de lado (${panel.scroll} > ${panel.client}): ${panel.wide.join(" | ")}`);
        for (const one of panel.small) problems.push(`${path} «${label}»: ${one}`);
      }
      assert.equal(seen.size, 9, `${path}: nueve paneles distintos medidos`);
    }
  }

  // The top bar, walked with the Tab key from its first control: the order of focus is the order it is drawn in,
  // also while the preview line shows.
  for (const mode of ["previa", "defecto"]) {
    await page.goto(`${base}/next/?marco=${mode}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const at = () => page.evaluate(() => { const node = document.activeElement, box = node.getBoundingClientRect();
      return node.closest(".ok-top") ? { name: (node.textContent || node.getAttribute("aria-label") || "").trim().slice(0, 24), left: Math.round(box.left), middle: Math.round(box.top + box.height / 2) } : null; });
    await page.locator(".ok-top .ok-menu-btn").focus();
    const order = [];
    for (let one = await at(); one && order.length < 8; one = await at()) { order.push(one); await page.keyboard.press("Tab"); }
    t.diagnostic(`barra (${mode}): ${order.map((one) => `${one.name}@${one.left},${one.middle}`).join(" → ")}`);
    assert.ok(order.length >= 3, `Tab recorre la barra (${mode}): ${order.length}`);
    if (mode === "previa") assert.ok(order.length >= 4, "con la línea de vista previa, su enlace está en la barra");
    // Drawn order: by row (controls of one row share their middle, within half a finger), then from left to right.
    const drawn = [...order].sort((a, b) => (Math.abs(a.middle - b.middle) > 22 ? a.middle - b.middle : a.left - b.left));
    if (JSON.stringify(drawn) !== JSON.stringify(order)) problems.push(`barra (${mode}): el foco va ${order.map((one) => one.name).join(" → ")} y se dibuja ${drawn.map((one) => one.name).join(" → ")}`);
  }
  for (const one of [...problems, ...pending.map((one) => `(módulo) ${one}`)]) t.diagnostic(one);
  assert.deepEqual(problems, []);
});
