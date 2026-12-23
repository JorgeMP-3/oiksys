import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

// La entrada animada de la portada (#182): se salta al instante, dura poco, «Entrar» funciona desde el
// principio, una vez por sesión del navegador, nunca a quien ya ha entrado, quieta con movimiento
// reducido y sin saltos de maquetación.
test("Portada: la entrada animada es corta, saltable y no estorba", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "entrada-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const open = async (options = {}, init) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.shifts = 0;
      new PerformanceObserver(l => { for (const e of l.getEntries()) window.shifts += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    if (init) await page.addInitScript(init);
    return { context, page, errors };
  };
  const playing = page => page.evaluate(() => "entrada" in document.documentElement.dataset);
  // Lo que se ve al final: dónde está cada cosa y que nada quede con estilos de GSAP (salvo el
  // transform-origin que deja en los SVG, que sin transform no mueve nada).
  const final = page => page.evaluate(() => ({
    boxes: ["h1", ".nx-nexus", ".actions"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }),
    styled: [...document.querySelectorAll(".nx-hero *")].filter(el => el.style.cssText.replace(/transform-origin:[^;]*;?/, "").trim() || (el.matches(".nx-tile, .nx-hub, .nx-wave, .nx-halo-flash") && el.hasAttribute("transform"))).length,
    hidden: [...document.querySelectorAll(".nx-stage-wide, [data-entrada-linea], [data-entrada-aparece]")].filter(el => getComputedStyle(el).visibility !== "visible").length,
  }));

  // Quieta: con movimiento reducido no hay entrada ni «Saltar»; es la referencia del estado final.
  const quiet = await open({ reducedMotion: "reduce" });
  await quiet.page.goto(origin + "/");
  assert.equal(await playing(quiet.page), false);
  assert.equal(await quiet.page.locator("[data-entrada-saltar]").isVisible(), false);
  const still = await final(quiet.page);
  assert.equal(still.hidden, 0);
  await quiet.context.close();

  // Primera visita: «Saltar» y «Entrar» desde el primer momento; acaba sola en menos de 5 s, sin saltos.
  const first = await open();
  const t0 = Date.now();
  await first.page.goto(origin + "/", { waitUntil: "commit" });
  await first.page.locator("[data-entrada-saltar]").waitFor({ state: "visible" });
  const enter = first.page.locator("[data-entrada-foco]");
  assert.equal(await enter.evaluate(a => { const r = a.getBoundingClientRect(); return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, "nada tapa «Entrar»");
  await first.page.waitForFunction(() => !("entrada" in document.documentElement.dataset), null, { timeout: 6000 });
  const took = Date.now() - t0;
  t.diagnostic(`la entrada dura ${took} ms (con la carga)`);
  assert.ok(took < 5000, `dura ${took} ms`);
  assert.deepEqual(await final(first.page), still, "acaba exactamente en la portada quieta");
  assert.equal(await first.page.evaluate(() => window.shifts), 0, "CLS 0");
  assert.equal(await first.page.locator("[data-entrada-saltar]").isVisible(), false);
  // En la misma sesión del navegador ya no vuelve.
  await first.page.reload();
  assert.equal(await playing(first.page), false);
  assert.deepEqual(first.errors, []);
  await first.context.close();

  // Se salta al momento con Esc, con Intro, con cualquier tecla, con un clic y con «Saltar».
  for (const how of ["Escape", "Enter", "a", "click", "button"]) {
    const { context, page, errors } = await open();
    await page.goto(origin + "/");
    await page.waitForTimeout(400);
    assert.equal(await playing(page), true, `${how}: aún entrando`);
    if (how === "click") await page.mouse.click(40, 860);
    // «Saltar»: el pointerdown ya la salta y lo esconde antes del click; un clic de verdad en él.
    else if (how === "button") { const b = await page.locator("[data-entrada-saltar]").boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    else await page.keyboard.press(how);
    await page.waitForTimeout(50);
    assert.equal(await playing(page), false, `${how}: saltada`);
    assert.deepEqual(await final(page), still, `${how}: en la portada quieta`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Pedir movimiento reducido a mitad la para: ningún tween activo y la portada quieta (revisión de cx4).
  {
    const { context, page, errors } = await open();
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.gsap?.globalTimeline.getChildren(true, true, true).some(a => a.isActive()));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => gsap.globalTimeline.getChildren(true, true, true).filter(a => a.isActive()).length), 0, "reduce: sin tweens activos");
    assert.equal(await playing(page), false, "reduce: terminada");
    assert.deepEqual(await final(page), still, "reduce: en la portada quieta");
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Con la fuente o GSAP retenidos, el titular se ve igual y la entrada acaba antes de 5 s. GSAP que
  // llega tarde no la vuelve a arrancar (revisión de cx4).
  for (const held of ["**/*.woff2", "**/vendor/gsap/**"]) {
    const { context, page, errors } = await open(), gate = Promise.withResolvers();
    await page.route(held, async route => { await gate.promise; await route.continue().catch(() => {}); });
    const t1 = Date.now();
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !("entrada" in document.documentElement.dataset), null, { timeout: 5000 });
    t.diagnostic(`${held} retenido: acaba en ${Date.now() - t1} ms`);
    // Sin la fuente el titular ocupa otra caja (tipografía de reserva), pero se ve y nada queda puesto.
    const { styled, hidden } = await final(page);
    assert.deepEqual({ styled, hidden }, { styled: 0, hidden: 0 }, `${held}: titular visible y sin estilos`);
    gate.resolve(); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800);
    assert.deepEqual(await final(page), still, `${held}: sigue quieta cuando llega lo retenido`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Quien ya ha entrado no la ve; «?entrada» la enseña igual.
  const back = await open({}, () => localStorage.setItem("oiksys:ha-entrado", "1"));
  await back.page.goto(origin + "/");
  assert.equal(await playing(back.page), false);
  assert.deepEqual(await final(back.page), still);
  await back.page.goto(origin + "/?entrada");
  assert.equal(await playing(back.page), true);
  await back.context.close();
});
