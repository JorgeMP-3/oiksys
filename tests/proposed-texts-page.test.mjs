// What the agent of Olga proposes to be known of a client, in the page of that client, with the real store behind: she keeps one, takes one back, corrects
// another and throws one away, and Bea, who has the same client, sees only what was kept. In Safari on a phone (WebKit) and in Chromium on a phone and on a
// computer. Who may do what is in tests/proposed-texts.test.mjs, and each answer that can be lost in tests/proposed-texts-state.test.mjs.
import assert from "node:assert/strict";
import { Server } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { newClientId } from "../src/clients.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { BEA, OWNER } from "../test-support/tools.mjs";
import { apiOf, browsers, openOn, wholeIn } from "../test-support/work-browser.mjs";

const LIST = "/next/clientes/", ENGINES = browsers().filter(({ name }) => name !== "webkit, computer"), LIMIT = 240_000, folder = await tempDir({ after }, "proposed-texts-");
const HOTEL = newClientId(Buffer.alloc(16, 1)), id = (n) => `30000000-0000-4000-8000-00000000000${n}`;
// The page says the year of a day only when it is not the one of today.
const FACTS = [["Quién aprueba", "Las piezas las aprueba Irene Salas.", "Irene Salas", "2026-12-14"], ["Cómo hablarle", "Prefieren que se les hable de tú.", "Irene Salas", null],
  ["Los viernes", "Los viernes no se le llama porque tiene médico.", null, null], ["Las fotos", "Las fotos son siempre suyas.", null, "2026-12-09"]];
const stage = (page) => page.locator(".ok-pt"), sentence = (page) => page.locator(".ok-pt-new .ok-pt-text"), title = (page) => page.locator("#ok-pt-now"), lacks = (page) => page.locator(".ok-pt-lacks"), here = (page) => page.locator(".ok-pt-here"), done = (page) => page.locator(".ok-done-place"), button = (at, name) => at.getByRole("button", { name, exact: true });
const known = (page) => page.locator(".ok-known"), marks = (page) => page.locator(".ok-cl-who .ok-pt-list button").evaluateAll((all) => all.map((one) => one.dataset.is ?? (one.ariaCurrent ? "open" : "")));
// With the server busy, what is sent as a page is left arrives when the next one has already read.
const late = { ms: 0 }, emit = Server.prototype.emit;
Server.prototype.emit = function (type, request, ...rest) {
  if (type !== "request" || !late.ms || !request.url.endsWith("/keep")) return emit.call(this, type, request, ...rest);
  setTimeout(() => emit.call(this, type, request, ...rest), late.ms);
  return true;
};
// Nothing decides about what has just opened, and a person does not press so soon.
const calm = (page) => page.waitForTimeout(1000);

for (const { name, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  before(async () => {
    // As the last start left it (deploy/example/kept.mjs): four that her agent proposed a while ago.
    const dataDir = join(folder, name.replace(", ", "-")), at = Date.now() - 60_000;
    await mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: { oiksys_proposed_texts: FACTS.map(([title, body, said_by, said_on], place) =>
      ({ id: id(place), client_id: HOTEL, person: OWNER, connection: id(9), program: "Claude Code", at, place, title, body, said_by, said_on })) } }));
    demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Olga Ejemplo", [BEA]: "Bea Ejemplo" }, dataDir });
    browser = await launch();
  });
  after(async () => { await browser?.close(); await demo?.close(); });

  test("Olga decides about each one, and the others have only what she kept", { timeout: LIMIT }, (t) => openOn(t, { browser, context, origin: demo.address, path: `${LIST}?rol=admin`, ready: ".ok-client" }, async ({ page, writes, api }) => {
    const enter = async (at) => { await at.locator(".ok-client a", { hasText: "Hotel Cala Surna" }).press("Enter"); await at.locator(".ok-cl-known:not([aria-busy])").waitFor(); };
    await enter(page);
    // What waits for her about this client says so in its page, and opens the place where each one is decided.
    const way = page.locator('.ok-cl-main a[href*="propuestas=1"]').first();
    await way.waitFor();
    assert.match(await page.locator(".ok-cl-main").innerText(), /Tu agente propone cuatro datos de Hotel Cala Surna/);
    // A letter with the press that opens them is not for something that nobody has seen, however long ago the page read it.
    await calm(page); await way.click(); await page.keyboard.press("t");
    await sentence(page).waitFor();
    assert.deepEqual([await title(page).innerText(), await done(page).locator("p").count()], ["Quién aprueba", 0]);
    // One leads, with who said it and which day. The others are in sight, and where it would live, it has a dashed edge.
    assert.match(await stage(page).innerText(), /^OE\s+Tu agente propone cuatro datos de este cliente\s+Los dejó «Claude Code» .+\. Solo los ves tú\s+Seguir luego\s+Quién aprueba\s+Las piezas las aprueba Irene Salas\.\s+IS\s+Lo dijo Irene Salas, el 14\sde\sdiciembre(?:\sde\s2026)?\s+Sí, guardarlo\s*S?\s+Corregirlo\s*C?\s+Tirarlo\s*T?\s+Lo que guardes lo leerán \S+ personas, contigo, y sus agentes\.$/);
    assert.match(await here(page).innerText(), /^Quién aprueba\s+Las piezas las aprueba Irene Salas\.\s+Propuesta\. Solo la ves tú$/);
    assert.deepEqual([await marks(page), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)], [["open", "", "", ""], true], "nothing goes out at the side");
    // What nobody has written, of the things that are worth knowing of anybody. The others wait already.
    assert.deepEqual(await lacks(page).locator("li b").allInnerTexts(), ["Cómo paga", "Su carpeta"]);
    assert.deepEqual([(await api(`/api/bff/v1/clients/${HOTEL}/context`)).body.texts, writes], [[], []], "nothing is known yet");
    // It is the way to write it, at the foot of what is known. Half written, it waits for the end.
    await button(lacks(page), "Escribirlo: Cómo paga").click();
    const foot = page.locator(".ok-known-new");
    assert.deepEqual([await foot.locator("input").inputValue(), await page.evaluate(() => document.activeElement.matches(".ok-known-new textarea"))], ["Cómo paga", true]);
    await foot.locator("textarea").fill("A 30 días.");

    // The first one is taken back in time, and nothing has gone.
    await calm(page);
    await button(page, "Sí, guardarlo: Quién aprueba").click();
    await done(page).getByText("Se guarda «Quién aprueba»…").waitFor();
    assert.deepEqual([await title(page).innerText(), await page.evaluate(() => document.activeElement.textContent), (await marks(page))[0]], ["Cómo hablarle", "Cómo hablarle", "going"], "the next one opens, and the focus is on its name and not on its yes");
    await button(done(page), "Deshacer").click();
    assert.equal(await title(page).innerText(), "Quién aprueba");
    await calm(page);
    assert.deepEqual(writes, []);
    // Kept, it is one more text of the client, with who said it.
    await button(page, "Sí, guardarlo: Quién aprueba").click(); await calm(page);
    await button(page, "Tirarlo: Cómo hablarle").click();
    await known(page).waitFor();
    assert.match(await known(page).innerText(), /Quién aprueba[\s\S]+Las piezas las aprueba Irene Salas\.[\s\S]+Lo dijo Irene Salas, el 14\sde\sdiciembre(?:\sde\s2026)?/);
    // The one with a private reason is looked at twice, and corrected where it is.
    await stage(page).getByText("Puede ser algo privado. Léelo dos veces.").waitFor(); await calm(page);
    await button(page, "Corregirlo: Los viernes").click();
    await page.getByLabel("El dato").fill("Los viernes no se le llama.");
    await page.getByLabel("Quién lo dijo").fill("Irene Salas");
    assert.deepEqual([await stage(page).getByText("Puede ser algo privado").count(), await here(page).innerText().then((all) => all.includes("médico"))], [0, false]);
    await page.getByLabel("El dato").press("Enter");
    await stage(page).getByText("Las fotos son siempre suyas.").waitFor();
    assert.match(await stage(page).innerText(), /Se dijo el 9\sde\sdiciembre(?:\sde\s2026)?\. No se sabe quién/);
    // Whoever leaves the page does not lose what they had decided, and comes back to where they were.
    late.ms = 1500;
    await page.reload();
    await known(page).first().waitFor(); await sentence(page).waitFor();
    assert.deepEqual([await known(page).count(), await marks(page)], [1, ["open", ""]], "it has not arrived yet");
    // Nobody does anything: the page looks again by itself.
    await page.waitForFunction(() => document.querySelectorAll(".ok-known").length === 2 && document.querySelectorAll(".ok-cl-who .ok-pt-list button").length === 1);
    late.ms = 0;
    assert.deepEqual([(await known(page).locator("h4").allInnerTexts()).sort(), await marks(page)], [["Los viernes", "Quién aprueba"], ["open"]]);
    // The last one went as the page was left, which this list does not always see. What the page shows now says that it arrived.
    assert.deepEqual([...new Set(writes)].map((path) => path.split("/").slice(-2).join("/")).slice(0, 2), [`${id(0)}/keep`, `proposed-texts/${id(1)}`]);
    const sent = writes.length;

    // One letter for each answer. Not while it is held down, nor where somebody writes, nor with its answers out of sight.
    await page.locator(".ok-pt-do.is-new").scrollIntoViewIfNeeded(); await calm(page);
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "s", repeat: true, bubbles: true })));
    await page.keyboard.press("c");
    assert.equal(await page.evaluate(() => document.activeElement.value), "Las fotos son siempre suyas.", "to correct it is to be in its words");
    await page.keyboard.type("st"); await page.keyboard.press("Escape");
    await sentence(page).getByText("Las fotos son siempre suyas.", { exact: true }).waitFor(); await calm(page);
    // Whoever has just been writing may be going on: Tab says that they are not.
    await page.keyboard.press("t");
    assert.doesNotMatch(await done(page).innerText(), /Se tira/);
    await page.keyboard.press("Tab"); await page.keyboard.press("t");
    await done(page).getByText("Se tira «Las fotos»…").waitFor();
    assert.match(await stage(page).innerText(), /Lo último sale dentro de un momento[\s\S]+Falta saber cómo paga/);
    assert.equal(writes.length, sent, "and nothing of this one has gone");
    await page.keyboard.press("Control+z");
    await sentence(page).getByText("Las fotos son siempre suyas.", { exact: true }).waitFor(); await calm(page);
    await button(page, "Tirarlo: Las fotos").click();

    // At the end, what nobody has written, with the place to write it.
    await stage(page).getByText("Has tirado uno").waitFor();
    assert.match(await stage(page).innerText(), /Tirado: Las fotos son siempre suyas\./);
    assert.equal(await page.getByLabel("Nadie lo ha escrito aún.").inputValue(), "A 30 días.");
    await page.getByLabel("Nadie lo ha escrito aún.").press("Enter");
    // She threw away how to speak to them, so that is missing too.
    await stage(page).getByText("Falta saber cómo hablarle").waitFor();
    await page.getByLabel("Nadie lo ha escrito aún.").fill("De tú."); await page.keyboard.press("Enter");
    await stage(page).getByText("Ya sabemos lo que hacía falta").waitFor();
    // She may confirm: what she writes there is confirmed with the same press, as what she says yes to.
    assert.deepEqual((await api(`/api/bff/v1/clients/${HOTEL}/context`)).body.texts.filter(({ confirmed }) => !confirmed).map(({ title }) => title), []);
    await button(page, "Ver el cliente").click();
    await stage(page).waitFor({ state: "detached" });
    assert.deepEqual([new URL(page.url()).search.includes("propuestas"), await page.locator('.ok-cl-main a[href*="propuestas=1"]').count()], [false, 0], "nothing waits any more");

    // Bea has the client and reads what was kept, and nothing of what was proposed, nor by its address.
    const own = await browser.newContext(context), bea = await own.newPage(); t.after(() => own.close());
    bea.setDefaultTimeout(20_000);
    await bea.goto(`${demo.address}${LIST}?rol=accounts&cliente=${HOTEL}&propuestas=1`);
    await known(bea).nth(2).waitFor();
    assert.deepEqual([await stage(bea).count(), (await apiOf(bea)(`/api/bff/v1/clients/${HOTEL}/proposed-texts`)).body.waiting, (await apiOf(bea)("/api/bff/v1/proposed-texts")).body.clients], [0, [], []]);
    assert.equal(await lacks(bea).getByRole("button").count(), 0, "whoever may not write reads what is missing");
  }));

  test("whoever goes on typing decides about nothing, and whoever only decides needs nothing but the letters", { timeout: LIMIT }, async (t) => {
    const dataDir = join(folder, name.replace(", ", "-") + "-typing"), at = Date.now() - 60_000, TITLES = ["Las llamadas", "Las fotos", "El horario", "El reparto", "La factura", "Los carteles", "Las bolsas"];
    await mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: { oiksys_proposed_texts: TITLES.map((title, place) =>
      ({ id: id(place), client_id: HOTEL, person: OWNER, connection: id(9), program: "Claude Code", at, place, title, body: `Dato número ${place + 1}.`, said_by: null, said_on: null })) } }));
    const own = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Olga Ejemplo" }, dataDir });
    t.after(() => own.close());
    await openOn(t, { browser, context, origin: own.address, path: `${LIST}?rol=admin&cliente=${HOTEL}&propuestas=1`, ready: ".ok-pt", old: name.includes("phone") }, async ({ page, api }) => {
      const typed = (words) => page.keyboard.type(words, { delay: 60 }), waits = async () => (await api(`/api/bff/v1/clients/${HOTEL}/proposed-texts`)).body.waiting.map((one) => one.title);
      const open = async (n) => assert.equal(await title(page).innerText(), TITLES[n]), answers = () => page.locator(".ok-pt-do.is-new").scrollIntoViewIfNeeded(), stopped = () => page.waitForTimeout(2200);
      await sentence(page).waitFor(); await answers(); await calm(page);
      // Intro where they wanted another line, and on they go: longer than the next one takes to be heard, with an «s», a «c» and a «t» in it.
      await page.keyboard.press("c"); await page.getByLabel("El dato").fill("Se les llama por la tarde, menos los viernes. ".repeat(3));
      assert.deepEqual(await wholeIn(page.getByLabel("El dato")).then(({ whole, measured }) => [whole, measured]), [true, name.includes("phone")], "what is corrected is in sight, also in a browser without field-sizing");
      await page.getByLabel("El dato").fill("Se les llama por la tarde");
      await page.keyboard.press("Enter"); await typed("Los martes tampoco, hasta las tres");
      await open(1); assert.equal(await page.locator(".ok-pt-form").count(), 0);
      await page.waitForTimeout(6500);
      assert.deepEqual(await waits(), TITLES.slice(1), "only what they corrected is kept");
      // The one that they are correcting is decided in another window, and they had stopped to think for longer than that.
      await answers(); await page.keyboard.press("c"); await page.getByLabel("El dato").fill("Las fotos");
      assert.equal((await api(`/api/bff/v1/clients/${HOTEL}/proposed-texts/${id(1)}`, "DELETE", {})).status, 200);
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.locator(".ok-pt-form").waitFor({ state: "detached" }); await stopped(); await calm(page);
      await typed("son siempre suyas, y las sacan ellos");
      await open(2); assert.doesNotMatch(await done(page).innerText(), /Se (tira|guarda)/);
      assert.deepEqual([await page.locator(".ok-pt-form").count(), await waits()], [0, TITLES.slice(2)]);
      // They have stopped: a letter is an answer again. From there on, S, T, S, without the mouse or any other key.
      await stopped(); await answers();
      for (const [n, key] of [[2, "s"], [3, "t"], [4, "s"]]) { await open(n); await page.keyboard.press(key); await open(n + 1); await calm(page); }
      // An arrow, or a press anywhere, also says that they are not writing.
      await page.keyboard.press("c"); await page.getByLabel("El dato").press("Escape"); await calm(page);
      await page.keyboard.press("t"); await open(5);
      await page.keyboard.press("ArrowUp"); await page.keyboard.press("t"); await open(6);
      await page.waitForTimeout(6500);
      assert.deepEqual(await waits(), TITLES.slice(6));
    });
  });
});
