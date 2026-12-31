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
import { apiOf, browsers, wholeIn, withoutFieldSizing } from "../test-support/work-browser.mjs";

const HOME = "/next/", LIST = "/next/clientes/", LIMIT = 240_000, folder = await tempDir({ after }, "talk-page-"), HOTEL = newClientId(Buffer.alloc(16, 1));
const engine = (name) => browsers().find((one) => one.name === name), PHONE = engine("webkit, phone"), COMPUTER = engine("chromium, computer");
const ASKED = "¿Se puede publicar el día 2?", WHICH = "¿La de roscones o la de desayunos?", THAT = "La de roscones.", YES = "Sí, si el cliente aprueba la foto antes del 31.", KEPT = { title: "Roscones", text: "Roscones sale el día 2 si la foto está aprobada el 31." };
const MOVED = "¿Podemos mover la sesión de fotos al jueves?", WHEN = "¿Por la mañana o por la tarde?", READY = "Por la tarde, desde las 16.", id = (n) => `20000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const button = (at, name) => at.getByRole("button", { name, exact: true }), form = (page) => page.locator(".ok-ask"), panel = (page) => page.locator(".ok-panel.is-request"), row = (page, words) => page.locator(".ok-list-area .ok-row", { hasText: words });
const said = (at) => at.locator(".ok-talk-one .ok-talk-text"), box = (at) => at.locator(".ok-talk-box textarea"), turn = (page) => panel(page).locator(".ok-talk-turn strong"), done = (page, words) => page.locator(".ok-done", { hasText: words }).waitFor();
// A press in the same place as the one that opened something would be taken for its second one (twice.js).
const calm = (page) => page.waitForTimeout(600);
// What has changed has to be read: in the same place, a press waits longer.
const reads = (page) => page.waitForTimeout(1100);

for (const [name, ASKERS, ANSWERERS] of [["Lucía on a phone and Marta on a computer", PHONE, COMPUTER], ["Lucía on a computer and Marta on a phone", COMPUTER, PHONE]]) describe(name, { skip: PHONE?.launch && COMPUTER?.launch ? false : "one of the two engines is not installed" }, () => {
  let demo, browsersOpen = [];
  before(async () => {
    const dataDir = join(folder, name.slice(0, 14).trim().replaceAll(" ", "-") + (ASKERS === PHONE ? "a" : "b")), now = Date.now(), min = 60_000, agent = { connection: id(90), program: "Claude Code" }, hand = { connection: null, program: null };
    await mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: {
      oiksys_requests: [{ id: id(1), question: ASKED, asked_connection: id(90), asked_program: "Claude Code", asked_at: now - 50 * min }, { id: id(2), question: MOVED, asked_connection: null, asked_program: null, asked_at: now - 90 * min }]
        .map((one) => ({ ...one, kind: "question", client_id: HOTEL, area: "admin", asked_by: BEA, seen_message: 0 })),
      oiksys_request_messages: [{ id: id(11), person: OWNER, body: WHEN, position: 1, sent: true, at: now - 40 * min, ...hand }, { id: id(12), person: BEA, body: READY, position: 2, sent: false, at: now - 5 * min, ...agent }].map((one) => ({ ...one, request_id: id(2) })) } }));
    demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Marta Ruiz", [BEA]: "Lucía Ramos" }, dataDir });
    browsersOpen = await Promise.all([ASKERS.launch(), ANSWERERS.launch()]);
  });
  after(async () => { await Promise.all(browsersOpen.map((one) => one.close())); await demo?.close(); });

  /** One person, in a browser of their own. Without errors by itself. */
  async function as(t, [at, role]) {
    const own = await browsersOpen[at].newContext((at ? ANSWERERS : ASKERS).context), page = await own.newPage(), errors = [];
    t.after(() => own.close());
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || errors.push(error.message));
    await page.addLocatorHandler(page.locator(".is-late button"), (late) => late.click());
    // Whoever asks has a browser that does not make a box as high as its text (whole-box.js).
    if (!at) await withoutFieldSizing(page);
    await page.goto(`${demo.address}${HOME}?rol=${role}`);
    await page.locator(".ok-list-area[aria-busy=false] .ok-row").first().waitFor(); // While it is still reading, a press on a row can be lost.
    return { page, errors, api: apiOf(page), wide: (at ? ANSWERERS : ASKERS).wide,
      home: async () => { await page.goto(demo.address + HOME); await page.locator(".ok-list-area[aria-busy=false]").waitFor(); },
      opens: async (words) => { await row(page, words).locator(".ok-row-main").click(); await panel(page).locator(".ok-talk, .ok-panel-do").first().waitFor(); await calm(page); } };
  }

  test("the story: she is asked back, answers, and what they agree is kept", { timeout: LIMIT }, async (t) => {
    const [asker, answerer, outsider] = await Promise.all([as(t, [0, "accounts"]), as(t, [1, "admin"]), as(t, [1, "studio"])]);
    // Marta asks back. It is a thing apart from the answer, that is what she owes.
    await answerer.opens(ASKED);
    assert.deepEqual([await box(panel(answerer.page)).count(), await button(panel(answerer.page), "Escribir la respuesta").count()], [0, 1]);
    await button(panel(answerer.page), "Preguntar a Lucía").click();
    await box(panel(answerer.page)).waitFor();
    assert.equal(await answerer.page.evaluate(() => document.activeElement.tagName), "TEXTAREA", "she writes at once");
    await button(panel(answerer.page), "Enviar").click();
    await panel(answerer.page).getByText("Escribe el mensaje.").waitFor();
    await box(panel(answerer.page)).fill(WHICH);
    await calm(answerer.page);
    await button(panel(answerer.page), "Enviar").click();
    await said(panel(answerer.page)).getByText(WHICH).waitFor();
    // It stays open while she is in it, and says for whom it waits.
    assert.match(await row(answerer.page, ASKED).evaluate((one) => one.textContent), /Le toca a Lucía/);
    assert.equal(await turn(answerer.page).innerText(), "Le toca a Lucía");
    // A question is not what answers it: only a reply is.
    await button(panel(answerer.page), "Escribir lo que se guarda").waitFor();
    assert.equal(await button(panel(answerer.page), "Esto lo contesta: guardarlo y terminar").count(), 0);

    // Lucía finds her question, with who has answered, and it says that it is her turn.
    await asker.home();
    assert.match(await row(asker.page, ASKED).evaluate((one) => one.textContent), /Marta te ha contestado.*Hotel Cala Surna/s);
    await asker.opens(ASKED);
    assert.deepEqual([await turn(asker.page).innerText(), await said(panel(asker.page)).allTextContents(), await button(panel(asker.page), "Visto").count(), await button(panel(asker.page), "Escribir la respuesta").count()], ["Te toca a ti", [WHICH], 1, 0]);
    assert.equal(await panel(asker.page).evaluate((one) => one.scrollWidth <= one.clientWidth), true, "nothing is cut");
    await box(panel(asker.page)).fill("La de");
    await asker.page.reload();
    await box(panel(asker.page)).waitFor();
    assert.equal(await box(panel(asker.page)).inputValue(), "La de", "half written, it waits in this tab");
    await box(panel(asker.page)).fill(THAT);
    await calm(asker.page);
    await button(panel(asker.page), "Enviar").click();
    await done(asker.page, "Mensaje enviado");
    assert.equal(await row(asker.page, ASKED).count(), 0, "it is not her turn");

    // It arrives to Marta by itself, with its mark, and she answers and writes what is kept without leaving it.
    await said(panel(answerer.page)).getByText(THAT).waitFor({ timeout: 40_000 });
    assert.equal(await panel(answerer.page).locator("[data-fresh]").count(), 1);
    await box(panel(answerer.page)).fill(YES);
    await calm(answerer.page);
    await button(panel(answerer.page), "Enviar").click();
    await said(panel(answerer.page)).getByText(YES).waitFor();
    await calm(answerer.page);
    await button(panel(answerer.page), "Esto lo contesta: guardarlo y terminar").click();
    assert.deepEqual(await said(form(answerer.page)).allTextContents(), [ASKED, WHICH, THAT, YES], "all that was said is in front while she writes");
    assert.equal(await form(answerer.page).locator("textarea").inputValue(), YES, "it begins with the reply that answers it");
    await form(answerer.page).locator("input").fill(KEPT.title);
    await form(answerer.page).locator("textarea").fill(KEPT.text);
    await calm(answerer.page);
    await button(form(answerer.page), "Ver cómo queda").click();
    await form(answerer.page).waitFor({ state: "detached" });
    assert.deepEqual([await panel(answerer.page).locator(".is-kept .ok-talk-answer").innerText(), await turn(answerer.page).innerText()], [KEPT.text, "Te toca a ti"]);
    await panel(answerer.page).getByText(/^Lo leerán las \d+ personas que llevan Hotel Cala Surna, y sus agentes\.$/).waitFor();
    // On a computer the yes is in sight however long the answer is; and in the widest window the page does not grow with it.
    if (answerer.wide) {
      const { page } = answerer, was = page.viewportSize(), words = panel(page).locator(".is-kept .ok-talk-answer"), long = (height) => words.evaluate((it, high) => { it.style.minHeight = high; }, height);
      await long("2400px");
      for (const [width, height] of [[1440, 900], [1280, 720], [3440, 1409]]) {
        await page.setViewportSize({ width, height });
        assert.deepEqual(await button(panel(page), "Guardarla y terminar").evaluate((it) => {
          for (const one of [document.scrollingElement, document.querySelector(".ok-home-lead")]) one.scrollTop = 0;
          const { left, right, top, bottom } = it.getBoundingClientRect();
          return [bottom <= innerHeight && it.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)), innerWidth < 2200 || document.scrollingElement.scrollHeight === innerHeight];
        }), [true, true], `${width} × ${height}`);
      }
      await long("");
      await page.setViewportSize(was);
    }

    // Lucía writes at the last moment, from the page of the client: the approval stops until Marta has read it.
    await asker.page.goto(`${demo.address}${LIST}?cliente=${HOTEL}`);
    const hers = asker.page.locator(".ok-said", { hasText: ASKED });
    assert.match(await hers.locator("header").innerText(), /Marta te ha contestado\./);
    await box(hers).waitFor();
    await box(hers).fill("Gracias, se lo digo hoy.");
    await calm(asker.page);
    await button(hers, "Enviar").click();
    await said(hers).getByText("se lo digo hoy").waitFor();
    await button(panel(answerer.page), "Guardarla y terminar").or(button(panel(answerer.page), "He leído el cambio")).first().click();
    await panel(answerer.page).getByText("Lucía ha escrito mientras lo mirabas").waitFor();
    const { body: before } = await answerer.api(`/api/bff/v1/clients/${HOTEL}/context`);
    assert.deepEqual(before.texts, [], "nothing is kept yet");
    await reads(answerer.page);
    if (await button(panel(answerer.page), "He leído el cambio").count()) await button(panel(answerer.page), "He leído el cambio").click();
    await reads(answerer.page);
    await button(panel(answerer.page), "Guardarla y terminar").click();
    await done(answerer.page, "Contestado");

    // It is among what is known, for her too, and whoever does not have that client learns nothing.
    await asker.page.reload();
    await asker.page.locator(".ok-known", { hasText: KEPT.text }).waitFor();
    assert.equal(await asker.page.locator(".ok-said", { hasText: ASKED }).count(), 0);
    // And what they said is folded under it, for whoever was in it.
    await asker.page.getByText("La conversación con Marta").click();
    await asker.page.locator(".ok-talk-recalled .ok-talk-text", { hasText: THAT }).waitFor();
    for (const [method, path, body] of [["GET", ""], ["PUT", `/messages/${id(77)}`, { text: "Hola.", last: null }], ["POST", "/seen", { last: id(11) }]]) {
      const [real, none] = await Promise.all([1, 60].map((n) => outsider.api(`/api/bff/v1/requests/${id(n)}${path}`, method, body)));
      assert.deepEqual([real.status, real], [404, none], method + path);
    }
    assert.deepEqual([asker.errors, answerer.errors, outsider.errors], [[], [], []]);
  });

  test("what the agent of Lucía prepared: only she has it, it is in the box, and it goes when she sends it", { timeout: LIMIT }, async (t) => {
    const [asker, answerer] = await Promise.all([as(t, [0, "accounts"]), as(t, [1, "admin"])]);
    const theirs = async () => { const { body } = await answerer.api(`/api/bff/v1/requests/${id(2)}`); return [body.request.messages.map(({ text, program }) => [text, program]), body.request.prepared_message]; };
    assert.match(await row(asker.page, MOVED).evaluate((one) => one.textContent), /Marta te ha contestado/);
    // With a photo, it is their photo: of whoever has answered, and of Lucía beside her agent.
    const photo = (person) => `/api/bff/v1/people/${person}/photo/1`, dot = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await asker.page.route("**/api/bff/v1/people?*", (route) => route.fulfill({ json: { people: [OWNER, BEA].map((id) => ({ id, photo: { src: photo(id), width: 1, height: 1 } })) } }));
    await asker.page.route("**/api/bff/v1/people/*/photo/*", (route) => route.fulfill({ contentType: "image/png", body: dot }));
    await asker.home();
    await row(asker.page, MOVED).locator(`.ok-turn-see img[src="${photo(OWNER)}"]`).waitFor({ state: "attached" });
    await asker.opens(MOVED);
    await panel(asker.page).getByText(/^Tu agente ha escrito tu respuesta\. Solo la ves tú$/).waitFor();
    await panel(asker.page).locator(`.ok-talk-agent img[src="${photo(BEA)}"]`).waitFor({ state: "attached" });
    assert.deepEqual([await panel(asker.page).locator(".is-ready .ok-talk-answer").innerText(), await theirs()], [READY, [[[WHEN, null]], null]]);
    await button(panel(asker.page), "Cambiarla").click();
    assert.equal(await box(panel(asker.page)).inputValue(), READY, "its words, to be changed before they go");
    await box(panel(asker.page)).fill(READY + " Traed las muestras de la carta y el logotipo grande.");
    assert.deepEqual(await wholeIn(box(panel(asker.page))).then(({ whole, measured }) => [whole, measured]), [true, true], "all of it is in sight before it goes");
    await box(panel(asker.page)).fill(READY);
    await calm(asker.page);
    await button(panel(asker.page), "Enviársela a Marta").click();
    await done(asker.page, "Mensaje enviado");
    assert.deepEqual(await theirs(), [[[WHEN, null], [READY, "Claude Code"]], null]);
    // «Visto» ends what asks for no reply, and Marta finds it waiting for the answer again.
    await answerer.api(`/api/bff/v1/requests/${id(2)}/messages/${id(70)}`, "PUT", { text: "Hecho.", last: id(12) });
    await asker.home();
    await asker.opens(MOVED);
    await button(panel(asker.page), "Visto").click();
    await done(asker.page, "Visto");
    await answerer.home();
    await answerer.opens(MOVED);
    // Whose turn it is goes with the name of what leads.
    await answerer.page.locator(".ok-lead-talk").getByText("Lucía lo ha visto").waitFor();
    assert.deepEqual([(await theirs())[0].length, asker.errors, answerer.errors], [3, [], []]);
  });

  // What the server answers without the client is in tests/requests-talk.test.mjs: here it answers that, and then as before.
  test("the client is taken away while they write: only their words stay, and it goes on when it is given back", { timeout: LIMIT }, async (t) => {
    const [asker, answerer] = await Promise.all([as(t, [0, "accounts"]), as(t, [1, "admin"])]), mine = "¿Con la foto del escaparate?", { page } = answerer, last = "¿Y el cartel de enero?";
    assert.equal((await asker.api(`/api/bff/v1/requests/${id(3)}`, "PUT", { client_id: HOTEL, area: "admin", question: last, about: null })).status, 200);
    await answerer.home();
    await answerer.opens(last);
    await button(panel(page), "Preguntar a Lucía").click();
    await box(panel(page)).fill(mine);
    await calm(page);
    const none = { status: 404, json: { error: { code: "not_found", message: "No existe." } } }, away = (url) => url.pathname.startsWith(`/api/bff/v1/requests/${id(3)}`) || url.pathname.includes(`/clients/${HOTEL}`), list = (url) => url.pathname === "/api/bff/v1/requests";
    const without = async (route) => { const answer = await route.fetch(), body = await answer.json(); await route.fulfill({ response: answer, json: { ...body, to_answer: body.to_answer.filter((one) => one.id !== id(3)) } }); };
    await page.route(away, (route) => route.fulfill(none));
    await page.route(list, without);
    const back = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await back();
    await panel(page).getByText("Lo que estabas escribiendo").waitFor();
    await panel(page).getByText(mine).waitFor();
    const seen = await panel(page).innerText() + await row(page, "Lo que estabas escribiendo").innerText();
    assert.deepEqual([last, "Hotel Cala Surna", "Lucía"].filter((one) => seen.includes(one)), [], "nothing of what was read");
    // One that is on its way has its answer already.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await back();
    await panel(page).getByText(last).first().waitFor();
    assert.equal(await box(panel(page)).inputValue(), mine);
    await calm(page);
    await button(panel(page), "Enviar").click();
    await said(panel(page)).getByText(mine).waitFor();
    assert.deepEqual(answerer.errors, []);
  });
});

test("whoever goes on typing after an answer puts nothing off and opens nothing, and whoever only decides needs nothing but the keys", { skip: COMPUTER?.launch ? false : "the engine is not installed", timeout: LIMIT }, async (t) => {
  const dataDir = join(folder, "typing"), now = Date.now(), min = 60_000, ASKS = [[1, BEA, ASKED], [2, BEA, MOVED]];
  await mkdir(dataDir, { recursive: true });
  // Marta is asked. Lucía has been asked back, so what she answers leaves her list.
  await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: {
    oiksys_requests: ASKS.map(([n, asked_by, question]) => ({ id: id(n), question, kind: "question", client_id: HOTEL, area: "admin", asked_by, seen_message: 0, asked_connection: null, asked_program: null, asked_at: now - n * 50 * min })),
    oiksys_request_messages: [{ id: id(12), request_id: id(2), person: OWNER, body: WHEN, position: 1, sent: true, at: now - 40 * min, connection: null, program: null }] } }));
  const demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Marta Ruiz", [BEA]: "Lucía Ramos" }, dataDir }), browser = await COMPUTER.launch();
  t.after(async () => { await browser.close(); await demo.close(); });
  for (const [role, asked, back] of [["admin", ASKED, "Preguntar a Lucía"], ["accounts", MOVED, null]]) {
    const own = await browser.newContext(COMPUTER.context), page = await own.newPage(), put = () => page.locator(".ok-row[data-later]").count();
    page.setDefaultTimeout(20_000);
    await page.goto(`${demo.address}${HOME}?rol=${role}`);
    await page.locator(".ok-list-area[aria-busy=false] .ok-row").first().waitFor(); await page.waitForLoadState("networkidle");
    await row(page, asked).locator(".ok-row-main").click(); await calm(page);
    if (back) await button(panel(page), back).click();
    await box(panel(page)).click(); await page.keyboard.type(back ? WHICH : THAT); await page.keyboard.press("Enter");
    // They wanted another line. It has an «m» before a space more than once, and it ends with Intro too.
    await page.keyboard.type("me falta una, y mándame otra. Como la de siempre", { delay: 60 });
    const at = page.url(), front = await page.locator(".ok-turn[data-open]").getAttribute("data-key");
    await page.keyboard.press("Enter"); await page.waitForTimeout(400);
    assert.deepEqual([await put(), await page.locator("[role=menu]:visible, dialog[open]").count(), page.url(), await page.locator(".ok-turn[data-open]").getAttribute("data-key")], [0, 0, at, front], role);
    // They have stopped. From there on, one after another with the keys alone.
    await page.waitForTimeout(2200);
    for (const n of [1, 2]) {
      const led = await page.locator(".ok-turn[data-open] b").innerText();
      await page.keyboard.press("m"); await page.keyboard.press("Enter");
      await done(page, `Te lo vuelvo a enseñar`); await page.locator(".ok-done", { hasText: led }).waitFor(); await reads(page);
      assert.notEqual(await page.locator(".ok-turn[data-open] b").innerText(), led, `${role}, ${n}: the next one leads`);
    }
    await own.close();
  }
});
