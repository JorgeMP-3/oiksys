// A question that goes back and forth, as its two people use it, with the real store behind: Lucía on a phone (Safari) and Marta on a
// computer (Chromium), then the other way round. What each agent prepared is there from before, as the last start left it. What the
// store decides is in tests/requests-talk.test.mjs, and each answer that can be lost, in tests/talk-state.test.mjs.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { newClientId } from "../src/clients.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { BEA, OWNER } from "../test-support/tools.mjs";
import { apiOf, browsers } from "../test-support/work-browser.mjs";

const HOME = "/next/", LIST = "/next/clientes/", LIMIT = 240_000, folder = await tempDir({ after }, "talk-page-"), HOTEL = newClientId(Buffer.alloc(16, 1));
const engine = (name) => browsers().find((one) => one.name === name), PHONE = engine("webkit, phone"), COMPUTER = engine("chromium, computer");
const ASKED = "¿Se puede publicar el día 2?", WHICH = "¿La de roscones o la de desayunos?", THAT = "La de roscones.", YES = "Sí, si el cliente aprueba la foto antes del 31.", KEPT = { title: "Roscones", text: "Roscones sale el día 2 si la foto está aprobada el 31." };
const MOVED = "¿Podemos mover la sesión de fotos al jueves?", WHEN = "¿Por la mañana o por la tarde?", READY = "Por la tarde, desde las 16.", id = (n) => `20000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const button = (at, name) => at.getByRole("button", { name, exact: true }), form = (page) => page.locator(".ok-ask"), panel = (page) => page.locator(".ok-panel.is-request"), row = (page, words) => page.locator(".ok-list-area .ok-row", { hasText: words });
const said = (at) => at.locator(".ok-talk-one .ok-talk-text"), box = (at) => at.locator(".ok-talk-box textarea"), done = (page, words) => page.locator(".ok-done", { hasText: words }).waitFor();
// A press in the same place as the one that opened something would be taken for its second one (twice.js).
const calm = (page) => page.waitForTimeout(600);

for (const [name, HERS, MARTAS] of [["Lucía on a phone and Marta on a computer", PHONE, COMPUTER], ["Lucía on a computer and Marta on a phone", COMPUTER, PHONE]]) describe(name, { skip: PHONE?.launch && COMPUTER?.launch ? false : "one of the two engines is not installed" }, () => {
  let demo, browsersOpen = [];
  before(async () => {
    const dataDir = join(folder, name.slice(0, 14).trim().replaceAll(" ", "-") + (HERS === PHONE ? "a" : "b")), now = Date.now(), min = 60_000, agent = { connection: id(90), program: "Claude Code" }, hand = { connection: null, program: null };
    await mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: {
      oiksys_requests: [{ id: id(1), question: ASKED, asked_connection: id(90), asked_program: "Claude Code", asked_at: now - 50 * min }, { id: id(2), question: MOVED, asked_connection: null, asked_program: null, asked_at: now - 90 * min }]
        .map((one) => ({ ...one, kind: "question", client_id: HOTEL, area: "admin", asked_by: BEA, seen_message: 0 })),
      oiksys_request_messages: [{ id: id(11), person: OWNER, body: WHEN, position: 1, sent: true, at: now - 40 * min, ...hand }, { id: id(12), person: BEA, body: READY, position: 2, sent: false, at: now - 5 * min, ...agent }].map((one) => ({ ...one, request_id: id(2) })) } }));
    demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Marta Ruiz", [BEA]: "Lucía Ramos" }, dataDir });
    browsersOpen = await Promise.all([HERS.launch(), MARTAS.launch()]);
  });
  after(async () => { await Promise.all(browsersOpen.map((one) => one.close())); await demo?.close(); });

  /** One person, in a browser of their own. Without errors by itself. */
  async function as(t, [at, role]) {
    const own = await browsersOpen[at].newContext((at ? MARTAS : HERS).context), page = await own.newPage(), errors = [];
    t.after(() => own.close());
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || errors.push(error.message));
    await page.addLocatorHandler(page.locator(".is-late button"), (late) => late.click());
    await page.goto(`${demo.address}${HOME}?rol=${role}`);
    await page.locator(".ok-list-area .ok-row").first().waitFor();
    return { page, errors, api: apiOf(page), wide: (at ? MARTAS : HERS).wide,
      home: async () => { await page.goto(demo.address + HOME); await page.locator(".ok-list-area[aria-busy=false]").waitFor(); },
      opens: async (words) => { await row(page, words).locator(".ok-row-main").click(); await panel(page).locator(".ok-talk, .ok-panel-do").first().waitFor(); await calm(page); } };
  }

  test("the story: she is asked back, answers, and what they agree is kept", { timeout: LIMIT }, async (t) => {
    const [lucia, marta, outsider] = await Promise.all([as(t, [0, "accounts"]), as(t, [1, "admin"]), as(t, [1, "studio"])]);
    // Marta asks back. It is a thing apart from the answer, that is what she owes.
    await marta.opens(ASKED);
    assert.deepEqual([await box(panel(marta.page)).count(), await button(panel(marta.page), "Escribir la respuesta").count()], [0, 1]);
    await button(panel(marta.page), "Preguntar a Lucía Ramos").click();
    await box(panel(marta.page)).waitFor();
    assert.equal(await marta.page.evaluate(() => document.activeElement.tagName), "TEXTAREA", "she writes at once");
    await button(panel(marta.page), "Enviar").click();
    await panel(marta.page).getByText("Escribe el mensaje.").waitFor();
    await box(panel(marta.page)).fill(WHICH);
    await calm(marta.page);
    await button(panel(marta.page), "Enviar").click();
    await said(panel(marta.page)).getByText(WHICH).waitFor();
    // It stays open while she is in it, and says for whom it waits.
    assert.match(await row(marta.page, ASKED).evaluate((one) => one.textContent), /Esperas a Lucía Ramos/);
    await button(panel(marta.page), "Escribir lo que se guarda").waitFor();

    // Lucía finds what she was asked, and not her own question again.
    await lucia.home();
    assert.match(await row(lucia.page, WHICH).evaluate((one) => one.textContent), /Hotel Cala Surna.*Marta Ruiz espera tu respuesta/s);
    assert.equal(await row(lucia.page, ASKED).count(), 0);
    await lucia.opens(WHICH);
    assert.deepEqual([await said(panel(lucia.page)).allTextContents(), await button(panel(lucia.page), "Visto").count(), await button(panel(lucia.page), "Escribir la respuesta").count()], [[ASKED, WHICH], 1, 0]);
    assert.equal(await panel(lucia.page).evaluate((one) => one.scrollWidth <= one.clientWidth), true, "nothing is cut");
    // What goes is read before its button.
    assert.equal(await panel(lucia.page).evaluate((one) => one.querySelector(".ok-talk-box textarea").getBoundingClientRect().bottom <= one.querySelector(".ok-talk-box [type=submit]").getBoundingClientRect().top), true);
    await box(panel(lucia.page)).fill("La de");
    await lucia.page.reload();
    await box(panel(lucia.page)).waitFor();
    assert.equal(await box(panel(lucia.page)).inputValue(), "La de", "half written, it waits in this tab");
    await box(panel(lucia.page)).fill(THAT);
    await calm(lucia.page);
    await button(panel(lucia.page), "Enviar").click();
    await done(lucia.page, "Mensaje enviado");
    assert.equal(await row(lucia.page, WHICH).count(), 0, "it is not her turn");

    // It arrives to Marta by itself, with its mark, and she answers and writes what is kept without leaving it.
    await said(panel(marta.page)).getByText(THAT).waitFor({ timeout: 40_000 });
    assert.equal(await panel(marta.page).locator("[data-fresh]").count(), 1);
    await box(panel(marta.page)).fill(YES);
    await calm(marta.page);
    await button(panel(marta.page), "Enviar").click();
    await said(panel(marta.page)).getByText(YES).waitFor();
    await calm(marta.page);
    await button(panel(marta.page), "Escribir lo que se guarda").click();
    assert.deepEqual(await said(form(marta.page)).allTextContents(), [ASKED, WHICH, THAT, YES], "all that was said is in front while she writes");
    await form(marta.page).locator("input").fill(KEPT.title);
    await form(marta.page).locator("textarea").fill(KEPT.text);
    await calm(marta.page);
    await button(form(marta.page), "Ver cómo queda").click();
    await form(marta.page).waitFor({ state: "detached" });
    assert.equal(await panel(marta.page).locator(".ok-kept-text p").innerText(), KEPT.text);

    // Lucía writes at the last moment, from the page of the client: the approval stops until Marta has read it.
    await lucia.page.goto(`${demo.address}${LIST}?cliente=${HOTEL}`);
    const hers = lucia.page.locator(".ok-asked", { hasText: ASKED });
    await hers.getByRole("button", { name: /Contestar/ }).click();
    await box(hers).fill("Gracias, se lo digo hoy.");
    await calm(lucia.page);
    await button(hers, "Enviar").click();
    await said(hers).getByText("se lo digo hoy").waitFor();
    await button(panel(marta.page), "Aprobar").or(button(panel(marta.page), "He leído el cambio")).first().click();
    await panel(marta.page).getByText("Lucía Ramos ha escrito mientras lo mirabas").waitFor();
    const { body: before } = await marta.api(`/api/bff/v1/clients/${HOTEL}/context`);
    assert.deepEqual(before.texts, [], "nothing is kept yet");
    await calm(marta.page);
    if (await button(panel(marta.page), "He leído el cambio").count()) await button(panel(marta.page), "He leído el cambio").click();
    await calm(marta.page);
    await button(panel(marta.page), "Aprobar").click();
    await done(marta.page, "Contestado");

    // It is among what is known, for her too, and whoever does not have that client learns nothing.
    await lucia.page.reload();
    await lucia.page.locator(".ok-known", { hasText: KEPT.text }).waitFor();
    assert.equal(await lucia.page.locator(".ok-asked", { hasText: ASKED }).count(), 0);
    for (const [method, path, body] of [["GET", ""], ["PUT", `/messages/${id(77)}`, { text: "Hola.", last: null }], ["POST", "/seen", { last: id(11) }]]) {
      const [real, none] = await Promise.all([1, 60].map((n) => outsider.api(`/api/bff/v1/requests/${id(n)}${path}`, method, body)));
      assert.deepEqual([real.status, real], [404, none], method + path);
    }
    assert.deepEqual([lucia.errors, marta.errors, outsider.errors], [[], [], []]);
  });

  test("what the agent of Lucía prepared: only she has it, it is in the box, and it goes when she sends it", { timeout: LIMIT }, async (t) => {
    const [lucia, marta] = await Promise.all([as(t, [0, "accounts"]), as(t, [1, "admin"])]);
    const theirs = async () => { const { body } = await marta.api(`/api/bff/v1/requests/${id(2)}`); return [body.request.messages.map(({ text, program }) => [text, program]), body.request.prepared_message]; };
    assert.match(await row(lucia.page, WHEN).evaluate((one) => one.textContent), /Lo preparó tu agente/);
    await lucia.opens(WHEN);
    await panel(lucia.page).getByText(/^Lo ha preparado tu agente \(Claude Code\), .*Solo lo ves tú\.$/).waitFor();
    assert.deepEqual([await box(panel(lucia.page)).inputValue(), await theirs()], [READY, [[[WHEN, null]], null]]);
    await button(panel(lucia.page), "Enviar").click();
    await done(lucia.page, "Mensaje enviado");
    assert.deepEqual(await theirs(), [[[WHEN, null], [READY, "Claude Code"]], null]);
    // «Visto» ends what asks for no reply, and Marta finds it waiting for the answer again.
    await marta.api(`/api/bff/v1/requests/${id(2)}/messages/${id(70)}`, "PUT", { text: "Hecho.", last: id(12) });
    await lucia.home();
    await lucia.opens("Hecho.");
    await button(panel(lucia.page), "Visto").click();
    await done(lucia.page, "Visto");
    await marta.home();
    await marta.opens(MOVED);
    await panel(marta.page).getByText(/^Lucía Ramos lo ha visto, hoy a las/).waitFor();
    assert.deepEqual([(await theirs())[0].length, lucia.errors, marta.errors], [3, [], []]);
  });
});
