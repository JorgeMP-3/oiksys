import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

// The animated entrance of the front page (#182): it is skipped at once, lasts little, «Entrar» works from the start,
// once per browser session, never for whoever has already signed in, still with reduced motion and with no layout
// jumps.
test("Front page: the animated entrance is short, can be skipped and is not in the way", { skip: !browserModule }, async t => {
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
  // What is seen at the end: where each thing is and that nothing is left with styles of GSAP (except the
  // transform-origin it leaves on the SVGs, which moves nothing without a transform).
  const final = page => page.evaluate(() => ({
    boxes: ["h1", ".nx-nexus", ".actions"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }),
    styled: [...document.querySelectorAll(".nx-hero *")].filter(el => el.style.cssText.replace(/transform-origin:[^;]*;?/, "").trim() || (el.matches(".nx-tile, .nx-hub, .nx-wave, .nx-halo-flash") && el.hasAttribute("transform"))).length,
    hidden: [...document.querySelectorAll(".nx-stage-wide, [data-entrada-linea], [data-entrada-aparece]")].filter(el => getComputedStyle(el).visibility !== "visible").length,
  }));

  // Still: with reduced motion there is no entrance or «Saltar»; it is the reference of the final state.
  const quiet = await open({ reducedMotion: "reduce" });
  await quiet.page.goto(origin + "/");
  assert.equal(await playing(quiet.page), false);
  assert.equal(await quiet.page.locator("[data-entrada-saltar]").isVisible(), false);
  const still = await final(quiet.page);
  assert.equal(still.hidden, 0);
  await quiet.context.close();

  // First visit: «Saltar» and «Entrar» from the first moment; it ends by itself in less than 5 s, with no jumps.
  const first = await open();
  const t0 = Date.now();
  await first.page.goto(origin + "/", { waitUntil: "commit" });
  await first.page.locator("[data-entrada-saltar]").waitFor({ state: "visible" });
  const enter = first.page.locator("[data-entrada-foco]");
  assert.equal(await enter.evaluate(a => { const r = a.getBoundingClientRect(); return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, "nada tapa «Entrar»");
  await first.page.waitForFunction(() => !("entrada" in document.documentElement.dataset));
  const took = Date.now() - t0;
  t.diagnostic(`la entrada dura ${took} ms (con la carga)`);
  assert.ok(took < 5000, `dura ${took} ms`);
  assert.deepEqual(await final(first.page), still, "acaba exactamente en la portada quieta");
  assert.equal(await first.page.evaluate(() => window.shifts), 0, "CLS 0");
  assert.equal(await first.page.locator("[data-entrada-saltar]").isVisible(), false);
  // In the same browser session it does not come back.
  await first.page.reload();
  assert.equal(await playing(first.page), false);
  assert.deepEqual(first.errors, []);
  await first.context.close();

  // It is skipped at once with Esc, with Enter, with any key, with a click and with «Saltar».
  for (const how of ["Escape", "Enter", "a", "click", "button"]) {
    const { context, page, errors } = await open();
    await page.goto(origin + "/");
    await page.waitForTimeout(400);
    assert.equal(await playing(page), true, `${how}: aún entrando`);
    if (how === "click") await page.mouse.click(40, 860);
    // «Saltar»: the pointerdown already skips it and hides it before the click; a real click on it.
    else if (how === "button") { const b = await page.locator("[data-entrada-saltar]").boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    else await page.keyboard.press(how);
    await page.waitForTimeout(50);
    assert.equal(await playing(page), false, `${how}: saltada`);
    assert.deepEqual(await final(page), still, `${how}: en la portada quieta`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Asking for reduced motion halfway stops it: no active tween and the front page still.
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

  // With the font or GSAP held back, the headline is seen all the same and the entrance ends before 5 s. GSAP arriving
  // late does not start it again.
  for (const held of ["**/*.woff2", "**/vendor/gsap/**"]) {
    const { context, page, errors } = await open(), gate = Promise.withResolvers();
    await page.route(held, async route => { await gate.promise; await route.continue().catch(() => {}); });
    const t1 = Date.now();
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !("entrada" in document.documentElement.dataset));
    const ended = Date.now() - t1;
    t.diagnostic(`${held} retenido: acaba en ${ended} ms`);
    assert.ok(ended < 5000, `${held} retenido: dura ${ended} ms`);
    // Without the font the headline takes another box (fallback font), but it is seen and nothing is left behind.
    const { styled, hidden } = await final(page);
    assert.deepEqual({ styled, hidden }, { styled: 0, hidden: 0 }, `${held}: titular visible y sin estilos`);
    gate.resolve(); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800);
    assert.deepEqual(await final(page), still, `${held}: sigue quieta cuando llega lo retenido`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Whoever has already signed in does not see it; «?entrada» shows it all the same.
  const back = await open({}, () => localStorage.setItem("oiksys:ha-entrado", "1"));
  await back.page.goto(origin + "/");
  assert.equal(await playing(back.page), false);
  assert.deepEqual(await final(back.page), still);
  await back.page.goto(origin + "/?entrada");
  assert.equal(await playing(back.page), true);
  await back.context.close();
});
