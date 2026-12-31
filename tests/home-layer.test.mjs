// A piece from Inicio to Campañas and back, in the invented agency with the real portal and the real applications: Marta sees it in
// large, asks for a change, takes it back, approves it once however many times she presses, and it is still so when she opens it
// again. What Campañas refuses comes back and says why, and «Más tarde» is hers alone.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, homeReady, openOn, patient } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), HOME = "/next/", POSTER = "Cartel de Reyes", ENGINES = browsers().filter(({ name }) => ["chromium, computer", "chromium, phone"].includes(name));

for (const { name, wide, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, company;
  before(async () => { company = await start(); await firstWeek(company); browser = await launch(); });
  after(async () => { await browser?.close(); await company?.close(); });

  const open = (title, who, use) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "[data-ok-home]" }, async (tools) => {
    const { page, writes } = tools, lead = page.locator(".ok-lead"), layer = page.locator(".ok-layer[open]");
    const press = (what, at = layer) => at.getByRole("button", { name: what }).first();
    // Without the names, that come from another place, a button is called something else.
    await patient(page);
    await use({ ...tools, lead, layer, press, row: (what) => page.locator('.ok-turn[data-key^="app:campaigns:"]:not([data-later])', { hasText: what }), decided: () => writes.filter((path) => path.startsWith("/api/campanas/")),
      read: async (place) => (await place.innerText()).replace(/\s+/g, " ").trim(),
      go: async (query = "") => { await page.goto(company.address + HOME + query); await homeReady(page); },
      // A press that comes right after another one is taken for its second one.
      calm: () => page.waitForTimeout(700),
      // On a computer, a press on the one that is in front already opens it.
      large: async (what) => { const one = page.locator('.ok-turn[data-key^="app:campaigns:"] .ok-row-main', { hasText: what }).first(); if (!wide || (await one.getAttribute("aria-current")) !== "true") await one.click(); await lead.getByRole("heading", { name: what }).waitFor(); await page.waitForTimeout(100); await press("Verlo en grande", lead).click(); await layer.locator(".ok-layer-pics img").last().waitFor(); } });
  }));
  const stateOf = (title) => company.pieces.home({ reads: { has: () => true }, can: { edit: new Set(), approve: { has: () => true } }, person: "" }).items.some((one) => one.title === title);

  open("what somebody needs tomorrow leads, with what was asked for and by whom", "dueno", async ({ page, go, lead, read }) => {
    await go();
    const said = await read(lead);
    assert.match(said, /^Obrador Lumbre Cartel de Reyes, para mañana .*El precio, a 18 €\. Y el roscón, más grande\. Lo pidió Bea Soto .* Nora Vidal espera tu visto bueno .*Verlo en grande/);
    assert.match(await read(page.locator(".ok-turns-top")), /^Te esperan (\S+) cosas$/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // The large picture, and not the small one.
    await page.waitForFunction(() => { const one = document.querySelector(".ok-lead-sheets .is-new"); return one?.complete && one.naturalWidth > 600; });
  });

  open("a change half written is still there after closing and after loading the page again, and once sent it can be taken back", "dueno", async ({ page, go, large, layer, press, calm, decided }) => {
    await go();
    await large(POSTER);
    await press("Pedir un cambio").click();
    await layer.locator("textarea").fill("El precio, más grande");
    await calm();
    await press(/^Volver/).click();
    await press("Seguir con tu cambio").waitFor();
    await press(/^Cerrar/).click();
    await layer.waitFor({ state: "detached" });
    // The address without what is open: on a phone, that covers the list.
    await go();
    await large(POSTER);
    await press("Seguir con tu cambio").click();
    assert.equal(await layer.locator("textarea").inputValue(), "El precio, más grande");
    await calm();
    await press(/^Enviar a Nora/).click();
    await press("Deshacer").click();
    assert.equal(await layer.locator("textarea").inputValue(), "El precio, más grande", "the words come back too");
    await page.waitForTimeout(6_500);
    assert.deepEqual([decided(), stateOf(POSTER)], [[], true], "nothing was sent");
  });

  open("«Más tarde» asks for when, is still so after loading again, and brings it back", "dueno", async ({ page, go, lead, row, press, read }) => {
    await go();
    const count = await read(page.locator("#ok-turns"));
    await press(/^Más tarde/, lead).click();
    await page.getByRole(wide ? "menuitem" : "button", { name: /^Mañana/ }).click();
    await page.locator(".ok-done", { hasText: "Te lo vuelvo a enseñar mañana, a las 9:00" }).waitFor();
    assert.equal(await row(POSTER).count(), 0);
    assert.notEqual(await read(page.locator("#ok-turns")), count);
    await go();
    const away = page.locator(".ok-turn[data-later]", { hasText: POSTER });
    assert.match(await read(away), /Vuelve mañana, a las 9:00/);
    await away.locator(".ok-row-main").click();
    await press("Traerlo de vuelta", lead).click();
    if (!wide) await page.locator("[data-ok-back]").click();
    await row(POSTER).waitFor();
    assert.equal(await read(page.locator("#ok-turns")), count);
  });

  open("two quick presses approve it once, it stays in front with the next one offered, and it is done when the page opens again", "dueno", async ({ page, go, large, layer, press, row, decided, read, calm }) => {
    await go();
    await large(POSTER);
    await press("Aprobar").dblclick();
    const mine = layer.locator(".ok-layer-hist [data-now]");
    await mine.waitFor();
    assert.match(await read(mine), /Aprobar Enviando…$/, "nobody is told that it is approved before Campañas has said so");
    assert.doesNotMatch(await read(layer), /Aprobada|Ábrela/);
    assert.deepEqual([await layer.getByRole("heading", { name: POSTER }).count(), decided()], [1, []], "in front, and not sent yet");
    const next = layer.locator(".ok-layer-next");
    assert.match(await read(next), /^Siguiente \S/);
    await layer.locator(".ok-layer-said b", { hasText: "Aprobada" }).waitFor();
    assert.match(await read(mine), /Aprobada Ahora mismo$/);
    assert.equal(decided().length, 1);
    await calm();
    await press(/^Cerrar/).click();
    await go();
    assert.deepEqual([await row(POSTER).count(), stateOf(POSTER)], [0, false]);
    await page.locator(".ok-recent li", { hasText: POSTER }).getByText("Aprobada hoy").waitFor();
  });

  open("what Campañas refuses comes back to the list with the reason, and nothing is said to be done", "dueno", async ({ page, go, large, layer, press, row, lead }) => {
    await go();
    await large("Horario de enero");
    await page.route("**/api/campanas/v1/inicio", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 409, json: { error: { code: "changed", message: "Esta pieza ya tiene otra versión. Mírala antes de decidir." } } }) : route.continue()));
    await press("Aprobar").click();
    await press("Deshacer").waitFor();
    await press(/^Cerrar/).click();
    await layer.waitFor({ state: "detached" });
    await row("Horario de enero").waitFor({ state: "detached" });
    await row("Horario de enero").waitFor();
    await page.locator(".ok-home").getByText("Alguien lo ha cambiado antes. Esto es lo que hay ahora.").first().waitFor();
    assert.equal(await page.locator(".ok-done", { hasText: "Aprobada" }).count(), 0);
    assert.equal(stateOf("Horario de enero"), true);
    assert.ok(await lead.count());
  });

  open("who uploaded it sees what was asked for, and has nothing to approve", "nora", async ({ page, go, large, layer }) => {
    await go();
    const mine = page.locator('.ok-turn[data-key^="app:campaigns:"]');
    await mine.first().waitFor();
    await large("");
    assert.deepEqual([await layer.getByRole("button", { name: "Aprobar" }).count(), await layer.getByRole("button", { name: "Pedir un cambio" }).count(), await layer.getByRole("link", { name: "Abrir en Campañas" }).count()], [0, 0, 1]);
    if (wide) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
});
