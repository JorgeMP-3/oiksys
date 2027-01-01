// «Lo que sabemos», in the page of a client, as three people use it: one who writes and confirms, one who only reads and one
// without the permission. With the real store behind, in Safari on a phone (WebKit) and in Chromium on a computer. What the
// store decides is in tests/context.test.mjs, and each answer that can be lost, in tests/clients-context.test.mjs.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { OWNER } from "../test-support/tools.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const LIST = "/next/clientes/", ENGINES = browsers().filter(({ name }) => ["webkit, phone", "chromium, computer"].includes(name));
// When to give up, and not how long it should take: the whole suite runs several of these at once.
const LIMIT = 240_000;
const NAMES = { [OWNER]: "Olga Ejemplo" };
const dataDir = join(await tempDir({ after }, "context-page-"), "data");
// One start after another. A test that is cut can leave one on its way: the end waits for it and closes it, and no other begins.
let demo = null, turn = Promise.resolve(), over = false;
const stop = async () => { const last = demo; demo = null; await last?.close(); };
const start = () => (turn = turn.then(async () => { await stop(); if (!over) demo = await startExample({ port: 0, signIn: true, person: OWNER, names: NAMES, dataDir }); }));
before(start);
after(async () => { over = true; await turn.catch(() => {}); await stop(); });

const block = (page) => page.locator('[data-block="context"]'), form = (page) => page.locator(".ok-ask"), words = (page) => form(page).locator("textarea"), texts = (page) => block(page).locator(".ok-known");
// Something new is written under what there is, where it is read: its name is asked for with the first letter.
const fresh = (page) => block(page).locator(".ok-known-new, .ok-first-quick"), said = (page) => fresh(page).locator("textarea"), named = (page) => fresh(page).locator("input");
const button = (at, name, exact = true) => at.getByRole("button", { name, exact });
/** The page of a client, once its block says something. */
async function client(page, name) {
  const link = name === "La oficina" ? ".ok-directory-office-title" : ".ok-client a";
  await page.locator(link, { hasText: name }).press("Enter");
  await block(page).locator(".ok-known, .ok-known-half, .ok-known-first, .ok-office-empty, .ok-first-cues, .ok-problem").first().waitFor();
}
const closed = (page) => form(page).waitFor({ state: "detached" });
const noted = async (page, text, title) => { await said(page).fill(text); await named(page).fill(title); };
// Everybody who writes in this company may confirm: this is the button that leaves it for later.
const LATER = "Guardar sin confirmar", BOTH = "Guardar y confirmar";
const keep = async (page, name = LATER) => { await button(fresh(page), name).click(); await named(page).waitFor({ state: "detached" }); };
/** What can be done with a text, besides confirming it, is in its menu. */
async function act(page, title, name) {
  const opener = button(block(page), `Más acciones: ${title}`);
  // A menu closes when what is under it moves: nobody scrolls and presses in the same instant, and a test does.
  await opener.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await opener.click();
  await page.getByRole("menuitem", { name, exact: true }).or(page.locator(".ok-choices-list").getByRole("button", { name, exact: true })).filter({ visible: true }).click();
}
async function change(page, title, text) { await act(page, title, "Cambiar"); await words(page).fill(text); }
const save = async (page, name = LATER) => { await button(form(page), name).click(); await closed(page); };

for (const { name, wide, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  // Both use the same company, each with its own clients.
  const [BAKERY, OPTICIAN] = wide ? ["Panadería Calamiga", "Gimnasio Ritmara"] : ["Hotel Cala Surna", "Óptica Nortelia"];
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, role, use) => test(title, { timeout: LIMIT }, (t) => openOn(t, { browser, context, origin: demo.address, path: `${LIST}?rol=${role}`, ready: ".ok-client" }, use));

  open("who administers writes how a client pays, finds it again and confirms it", "admin", async ({ page }) => {
    await client(page, BAKERY);
    await block(page).getByText("Aún no hay nada escrito").waitFor();
    // Nothing is filled in: in the page of the office itself, «Cómo paga» was the title of something else.
    assert.deepEqual([await said(page).inputValue(), await named(page).count()], ["", 0]);
    await said(page).pressSequentially("A");
    assert.equal(await named(page).inputValue(), "");
    // What lacks its name says so, and nothing is sent.
    assert.deepEqual(await fresh(page).getByRole("button").allInnerTexts(), [BOTH, LATER, "Descartar"]);
    await button(fresh(page), BOTH).click();
    await fresh(page).getByText("Escribe un título.").waitFor();
    await noted(page, "A 30 días.\nLa factura, a compras.", "Cómo paga");
    await keep(page);
    await block(page).getByText("Lo escribiste hoy, falta confirmarlo").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Cómo paga", "the focus goes to what has just been written");
    await page.reload();
    await texts(page).waitFor();
    assert.match(await texts(page).innerText(), /Cómo paga\s+A 30 días\.\nLa factura, a compras\.\s+[^]*falta confirmarlo/);
    await button(block(page), "Confirmar: Cómo paga").click();
    const by = block(page).getByText("Lo confirmaste hoy", { exact: true });
    await by.waitFor();
    // The hour is there for whoever stops on it.
    assert.match(await by.getAttribute("title"), /^hoy a las \d\d:\d\d$/);
    // On a computer it is beside the work, in sight without going down.
    if (wide) assert.ok((await texts(page).boundingBox()).y < 600);
  });

  open("whoever may only read sees the text, who wrote it and who confirmed it, and can only ask", "accounts", async ({ page }) => {
    await client(page, BAKERY);
    assert.match(await block(page).innerText(), /Cómo paga\s+A 30 días\.\nLa factura, a compras\.\s+[^]*Lo confirmó Olga hoy/);
    assert.equal(await fresh(page).count(), 0);
    assert.deepEqual(await block(page).getByRole("button").allInnerTexts(), ["Preguntar"]);
  });

  open("whoever has no permission has no block, and nothing says that it failed", "paid", async ({ page }) => {
    const refused = page.waitForResponse((answer) => answer.url().endsWith("/context"));
    await page.locator(".ok-client a", { hasText: "Óptica Nortelia" }).press("Enter");
    assert.equal((await refused).status(), 403);
    await page.waitForLoadState("networkidle");
    assert.deepEqual([await block(page).count(), await page.getByText("Lo que sabemos").count()], [0, 0]);
  });

  open("what is half written stays: the page loaded again, no network, going back and Escape", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    const half = async () => { await named(page).waitFor(); return [await said(page).inputValue(), await named(page).inputValue()]; };
    // The gym has no work or notes. Its first note gets a title from a cue and is confirmed separately. Which of the two it is is known here, and not
    // counted on the page: it says so only when it has read everything, and until then it shows the other form, with the same words in it.
    const first = wide;
    if (first) await button(block(page), "Cómo pagan").click();
    await noted(page, "A 45 días", "Cómo paga");
    await page.reload();
    assert.deepEqual(await half(), ["A 45 días", "Cómo paga"]);
    await page.context().setOffline(true);
    await button(fresh(page), first ? "Guardar" : BOTH).click();
    await fresh(page).getByText(/no se sabe si se ha guardado/).waitFor();
    assert.deepEqual(await half(), ["A 45 días", "Cómo paga"]);
    await page.context().setOffline(false);
    // In another client there is nothing of it, and here it goes on.
    await page.goBack();
    await client(page, "Academia Trazal");
    assert.deepEqual([await said(page).inputValue(), await named(page).count()], ["", 0]);
    await page.goBack();
    await client(page, OPTICIAN);
    assert.deepEqual(await half(), ["A 45 días", "Cómo paga"]);
    await keep(page, first ? "Guardar" : LATER);
    assert.deepEqual([await texts(page).count(), await said(page).inputValue()], [1, ""]);
    // A change of a text that there is already is written over the page, and Escape leaves it half written.
    await change(page, "Cómo paga", "A 50 días");
    await words(page).press("Escape");
    await closed(page);
    await block(page).getByText("Tienes un cambio a medias.").waitFor();
    await button(block(page), "Seguir escribiendo: Cómo paga").click();
    assert.equal(await words(page).inputValue(), "A 50 días");
    await words(page).press("Escape");
    await closed(page);
    await button(block(page), "Descartar: Cómo paga").click();
    await button(form(page), "Descartar").click();
    await closed(page);
    assert.equal(await block(page).locator(".ok-known-half").count(), 0);
  });

  open("the store keeps it and the answer is lost: it is found, and it is there once", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    await page.route("**/context/*", async (route) => { if (route.request().method() !== "PUT") return route.continue(); await route.fetch(); await route.abort(); });
    await noted(page, "Elena, la dueña.", "Quién decide");
    await keep(page);
    assert.deepEqual(await texts(page).locator("h4").allInnerTexts(), ["Cómo paga", "Quién decide"]);
  });

  open("two people change the same text: the second one sees what the other wrote and keeps their own", "admin", async ({ page, api }) => {
    await client(page, OPTICIAN);
    await change(page, "Cómo paga", "A 60 días");
    const at = `/api/bff/v1/clients/${new URL(page.url()).searchParams.get("cliente")}/context`, [{ id, version }] = (await api(at)).body.texts;
    // The other one does it from another place, with another session.
    const other = await browser.newContext(context), theirs = await other.newPage();
    await theirs.goto(`${demo.address}${LIST}?rol=management`);
    await client(theirs, OPTICIAN);
    await change(theirs, "Cómo paga", "A 90 días");
    await save(theirs);
    await other.close();
    await button(form(page), BOTH).click();
    await form(page).getByText(/^Mientras escribías, este texto ha cambiado\. Lo escribió Luis Pardo, hoy a las \d\d:\d\d\. Lo que has escrito/).waitFor();
    assert.deepEqual([await form(page).locator(".ok-known-before .ok-known-text").innerText(), await words(page).inputValue()], ["A 90 días", "A 60 días"]);
    assert.equal((await api(at)).body.texts[0].text, "A 90 días", "nothing is written over it yet");
    assert.equal(await form(page).getByRole("button", { name: /confirmar/i }).count(), 0, "nobody confirms over it with the same press");
    await save(page, "Guardar lo mío");
    const [now] = (await api(at)).body.texts;
    assert.deepEqual([now.id, now.version, now.text, now.confirmed], [id, version + 2, "A 60 días", null]);
  });

  open("a change takes the confirmation off, and deleting says which text it is and that it does not come back", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    await button(block(page), "Confirmar: Cómo paga").click();
    await block(page).getByText("Lo confirmaste hoy", { exact: true }).waitFor();
    await change(page, "Cómo paga", "A 15 días");
    // The key that says «siguiente» goes on to the text, and saves nothing.
    await form(page).locator("input").press("Enter");
    assert.deepEqual([await page.evaluate(() => document.activeElement.tagName), await words(page).inputValue()], ["TEXTAREA", "A 15 días"]);
    await save(page);
    assert.match(await texts(page).first().innerText(), /A 15 días[\s\S]+falta confirmarlo[\s\S]+Lo último confirmado\s+A 60 días\s+Lo confirmó Olga Ejemplo/);
    await act(page, "Cómo paga", "Borrar");
    assert.match(await form(page).innerText(), new RegExp(`¿Borrar «Cómo paga»\\?[\\s\\S]+no se puede recuperar[\\s\\S]+${OPTICIAN}\\s+A 15 días`));
    await button(form(page), "Cancelar").click();
    await closed(page);
    assert.equal(await texts(page).count(), 2);
    // A change half written goes with it, and the question says so.
    assert.equal(await page.getByText(/a medias también se pierde/).count(), 0);
    await change(page, "Cómo paga", "A 20 días");
    // On a computer there are two, and both close.
    await button(form(page), "Cerrar").first().click();
    await closed(page);
    await act(page, "Cómo paga", "Borrar");
    await form(page).getByText(/El cambio que tienes a medias también se pierde\./).waitFor();
    await button(form(page), "Borrar").click();
    await block(page).getByText(/^Olga Ejemplo borró un texto, hoy a las /).waitFor();
    assert.deepEqual(await texts(page).locator("h4").allInnerTexts(), ["Quién decide"]);
  });

  open("what has just been saved can be confirmed where it is, over the bar that says so, also with the earlier one under it", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    // Its corners and its middle are its own: nothing covers them.
    const inSight = (label) => button(block(page), label).evaluate((one) => {
      const { left, right, top, bottom } = one.getBoundingClientRect(), own = (x, y) => document.elementFromPoint(x, y)?.closest("button") === one;
      return Boolean(document.querySelector(".ok-done")) && [[left + 4, top + 4], [right - 4, bottom - 4], [(left + right) / 2, (top + bottom) / 2]].every(([x, y]) => own(x, y));
    });
    const long = Array.from({ length: 24 }, (_, i) => `${i + 1}. Un paso de los que se olvidan, escrito entero.`).join("\n");
    for (const [title, text] of [["Quién recoge", "Marcos, por la puerta de atrás y antes de las dos de la tarde."], ["Qué no le gusta", "Que le llamen por la tarde. Escríbele, y contesta esa misma noche."], ["Cómo se cierra", long]]) {
      await noted(page, text, title);
      await keep(page);
      assert.equal(await inSight(`Confirmar: ${title}`), true, title);
      await button(block(page), `Confirmar: ${title}`).click();
      await texts(page).filter({ hasText: title }).getByText("Lo confirmaste hoy", { exact: true }).waitFor();
    }
    await change(page, "Qué no le gusta", "Que le llamen por la mañana. Mejor después de las seis.");
    await save(page);
    const changed = texts(page).filter({ hasText: "Qué no le gusta" });
    assert.match(await changed.innerText(), /falta confirmarlo\s+Lo último confirmado\s+Que le llamen por la tarde/);
    assert.equal(await inSight("Confirmar: Qué no le gusta"), true, "with the earlier one under it");
    await button(block(page), "Confirmar: Qué no le gusta").click();
    await changed.getByText("Lo confirmaste hoy", { exact: true }).waitFor();
    assert.doesNotMatch(await changed.innerText(), /Lo último confirmado/);
  });

  open("still loading, nothing written and not read are three things", "admin", async ({ page }) => {
    let free, down = false;
    await page.route("**/context", async (route) => { if (down) return route.fulfill({ status: 503, json: { error: "request_failed" } }); await new Promise((go) => { free = go; }); await route.continue(); });
    await page.locator(".ok-client a", { hasText: "Academia Trazal" }).press("Enter");
    await page.locator('[data-block="context"][aria-busy="true"]').waitFor();
    assert.doesNotMatch(await block(page).innerText(), /nada escrito|No se ha podido/);
    free();
    await block(page).getByText("Aún no hay nada escrito").waitFor();
    down = true;
    await page.reload();
    await block(page).getByText("No se ha podido leer lo que sabemos de este cliente.").waitFor();
    assert.equal(await block(page).getByText("Aún no hay nada escrito").count(), 0);
    await page.unroute("**/context");
    await button(block(page), "Reintentar").click();
    await block(page).getByText("Aún no hay nada escrito").waitFor();
  });
});

const engine = ENGINES.find((one) => one.launch);
test("a client that is only a name has it too, and all of it is there after another start", { skip: engine ? false : "the engine is not installed", timeout: LIMIT }, async (t) => {
  const browser = await engine.launch(), look = (role, use) => openOn(t, { browser, context: engine.context, origin: demo.address, path: `${LIST}?rol=${role}`, ready: ".ok-client" }, use);
  t.after(() => browser.close());
  await look("admin", async ({ page, api }) => {
    assert.equal((await api("/api/admin/client-registry", "POST", { name: "La oficina" })).status, 201);
    await page.reload();
    const proposed = page.waitForResponse((one) => /\/clients\/[^/]+\/proposed-texts$/.test(one.url()));
    await client(page, "La oficina");
    // It is the company itself: nobody approves, pays or is called there.
    await block(page).getByText("Se llena con lo que preguntáis").waitFor();
    await button(block(page), "Apuntar algo").click();
    assert.deepEqual([(await (await proposed).json()).missing, await page.getByText("Aún no sabemos").count(), await page.getByText("Nadie ha apuntado aún con quién hablar").count()], [[], 0, 0]);
    await noted(page, "A Marta, antes del día 5.", "Quién pide el papel");
    await keep(page, BOTH);
    await block(page).getByText("Lo confirmaste hoy", { exact: true }).waitFor();
    assert.equal(await block(page).getByRole("button", { name: /^Confirmar/ }).count(), 0);
  });
  await start();
  await look("admin", async ({ page }) => {
    await client(page, "La oficina");
    assert.match(await texts(page).innerText(), /Quién pide el papel[^]*A Marta, antes del día 5\./);
  });
});
