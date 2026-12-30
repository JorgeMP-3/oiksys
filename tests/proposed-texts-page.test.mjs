// What the agent of Olga proposes to be known of a client, in the page of that client, with the real store behind: she keeps one, takes one back, corrects
// another and throws one away, and Bea, who has the same client, sees only what was kept. In Safari on a phone (WebKit) and in Chromium on a phone and on a
// computer. Who may do what is in tests/proposed-texts.test.mjs, and each answer that can be lost in tests/proposed-texts-state.test.mjs.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { newClientId } from "../src/clients.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { BEA, OWNER } from "../test-support/tools.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const LIST = "/next/clientes/", ENGINES = browsers().filter(({ name }) => name !== "webkit, computer"), LIMIT = 240_000, folder = await tempDir({ after }, "proposed-texts-");
const HOTEL = newClientId(Buffer.alloc(16, 1)), id = (n) => `30000000-0000-4000-8000-00000000000${n}`;
const FACTS = [["Quién aprueba", "Las piezas las aprueba Irene Salas.", "Irene Salas", "2026-12-14"], ["Cómo hablarle", "Prefieren que se les hable de tú.", "Irene Salas", null],
  ["Los viernes", "Los viernes no se le llama porque tiene médico.", null, null], ["Las fotos", "Las fotos son siempre suyas.", null, "2026-12-09"]];
const block = (page) => page.locator(".ok-pt"), open = (page) => page.locator(".ok-pt-one.is-open"), lacks = (page) => page.locator(".ok-pt-lacks"), button = (at, name) => at.getByRole("button", { name, exact: true });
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
    const enter = async (at) => { await at.locator(".ok-client a", { hasText: "Hotel Cala Surna" }).click(); await lacks(at).waitFor(); };
    await enter(page);
    // One is open, with who said it and which day, and the others in their words.
    assert.match(await block(page).innerText(), /Tu agente propone 4 cosas\s+Solo lo ves tú\. Lo que guardes lo leerán \d+ personas y sus agentes\./);
    assert.match(await open(page).innerText(), /^Quién aprueba\s+Propuesta\s+Las piezas las aprueba Irene Salas\.\s+IS\s+Lo dijo Irene Salas, el 14 de diciembre\s+Sí, guardarlo\s*S?\s+Corregirlo\s*C?\s+Tirarlo\s*T?$/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing goes out at the side");
    // What nobody has written, of the things that are worth knowing of anybody. The others wait already.
    assert.deepEqual(await lacks(page).getByRole("button").allInnerTexts(), ["Cómo paga"]);
    assert.deepEqual([(await api(`/api/bff/v1/clients/${HOTEL}/context`)).body.texts, writes], [[], []], "nothing is known yet");

    // The first one is taken back in time, and nothing has gone.
    await calm(page);
    await button(page, "Sí, guardarlo: Quién aprueba").click();
    await block(page).getByText("Se guarda «Quién aprueba»").waitFor();
    assert.deepEqual([await open(page).locator("h5").innerText(), await page.evaluate(() => document.activeElement.textContent)], ["Cómo hablarle", "Cómo hablarle"], "the next one opens, and the focus is on its name and not on its yes");
    await button(page, "Deshacer: Quién aprueba").click();
    assert.equal(await open(page).locator("h5").innerText(), "Quién aprueba");
    await calm(page);
    assert.deepEqual(writes, []);
    // Kept, it is one more text of the client, with who said it.
    await button(page, "Sí, guardarlo: Quién aprueba").click(); await calm(page);
    await button(page, "Tirarlo: Cómo hablarle").click();
    const known = page.locator(".ok-known");
    await known.waitFor();
    assert.match(await known.innerText(), /Quién aprueba[\s\S]+Las piezas las aprueba Irene Salas\.[\s\S]+Lo confirmaste hoy\s+Lo dijo Irene Salas, el 14 de diciembre\./);
    // The one with a private reason is looked at twice, and corrected.
    await open(page).getByText("Puede ser algo privado. Léelo dos veces.").waitFor(); await calm(page);
    await button(page, "Corregirlo: Los viernes").click();
    await page.getByLabel("Qué hay que saber").fill("Los viernes no se le llama.");
    await page.getByLabel("Quién lo dijo").fill("Irene Salas");
    assert.equal(await open(page).getByText("Puede ser algo privado").count(), 0);
    await button(open(page), "Guardar lo mío").click();
    await open(page).getByText("Las fotos son siempre suyas.").waitFor();
    assert.match(await open(page).innerText(), /Se dijo el 9 de diciembre\. No se sabe quién/);
    // Whoever leaves the page does not lose what they had decided.
    await page.reload();
    await known.nth(1).waitFor();
    assert.deepEqual(await known.locator("h4").allInnerTexts(), ["Quién aprueba", "Los viernes"]);
    assert.match(await block(page).innerText(), /Tu agente propone una cosa/);
    // The last one went as the page was left, which this list does not always see. What the page shows now says that it arrived.
    assert.deepEqual([...new Set(writes)].map((path) => path.split("/").slice(-2).join("/")).slice(0, 2), [`${id(0)}/keep`, `proposed-texts/${id(1)}`]);
    const sent = writes.length;

    // One letter for each answer. Not while it is held down, nor where somebody writes, nor with its answers out of sight.
    await open(page).scrollIntoViewIfNeeded(); await calm(page);
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "s", repeat: true, bubbles: true })));
    await page.keyboard.press("c");
    assert.equal(await page.evaluate(() => document.activeElement.value), "Las fotos son siempre suyas.", "to correct it is to be in its words");
    await page.keyboard.type("st");
    await button(open(page), "Dejarlo como estaba").click();
    await page.keyboard.press("s");
    await block(page).getByText("Se guarda «Las fotos»").waitFor();
    await page.keyboard.press("Control+z");
    await open(page).getByText("Las fotos son siempre suyas.").waitFor();
    assert.equal(writes.length, sent, "and nothing of this one has gone");

    // What is missing is the way to write it.
    await button(lacks(page), "Cómo paga").click();
    const fresh = page.locator(".ok-known-new");
    assert.equal(await fresh.locator("input").inputValue(), "Cómo paga");
    assert.equal(await page.evaluate(() => document.activeElement.matches(".ok-known-new textarea")), true, "and they are already where it is written");
    await fresh.locator("textarea").fill("A 30 días.");
    await button(fresh, "Guardar").click();
    await lacks(page).getByRole("button", { name: "Cómo paga" }).waitFor({ state: "detached" });

    // Bea has the client and reads what was kept, and nothing of what still waits.
    const own = await browser.newContext(context), bea = await own.newPage(); t.after(() => own.close());
    bea.setDefaultTimeout(20_000);
    await bea.goto(`${demo.address}${LIST}?rol=accounts`);
    await enter(bea);
    await bea.locator(".ok-known").nth(2).waitFor();
    assert.deepEqual([await block(bea).count(), (await apiOf(bea)(`/api/bff/v1/clients/${HOTEL}/proposed-texts`)).body.waiting, (await apiOf(bea)("/api/bff/v1/proposed-texts")).body.clients], [0, [], []]);
    assert.equal(await lacks(bea).getByRole("button").count(), 0, "whoever may not write reads what is missing");
  }));
});
