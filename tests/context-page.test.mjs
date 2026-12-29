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
const button = (at, name, exact = true) => at.getByRole("button", { name, exact });
/** The page of a client, once its block says something. */
async function client(page, name) {
  await page.locator(".ok-client a", { hasText: name }).click();
  await block(page).locator(".ok-known, .ok-known-half, .ok-known-first, .ok-problem").first().waitFor();
}
const closed = (page) => form(page).waitFor({ state: "detached" });
async function write(page, opener, text, title) {
  await button(block(page), opener).click();
  if (title) await form(page).locator("input").fill(title);
  await words(page).fill(text);
}
const save = async (page, name = "Guardar") => { await button(form(page), name).click(); await closed(page); };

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
    await button(block(page), "Escribir").click();
    assert.deepEqual([await form(page).locator("input").inputValue(), await words(page).inputValue()], ["", ""]);
    await form(page).locator("input").fill("Cómo paga");
    await words(page).fill("A 30 días.\nLa factura, a compras.");
    await save(page);
    await block(page).getByText("Falta confirmarlo.").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Cómo paga", "the focus goes to what has just been written");
    await page.reload();
    await texts(page).waitFor();
    assert.match(await texts(page).innerText(), /Sin confirmar\s+A 30 días\.\nLa factura, a compras\./);
    await button(block(page), "Confirmar: Cómo paga").click();
    await block(page).getByText(/^Lo escribió Olga Ejemplo, .+ Lo confirmó Olga Ejemplo, hoy a las \d\d:\d\d\.$/).waitFor();
    assert.equal(await block(page).getByText("Confirmado", { exact: true }).count(), 1);
    // It goes before any figure, and second in the index.
    assert.deepEqual((await page.locator(".ok-blocks > *").evaluateAll((all) => all.map((one) => one.dataset.block ?? one.className))).slice(0, 2), ["context", "ok-period"]);
    assert.equal(await page.locator(".ok-jump a").nth(1).innerText(), "Lo que sabemos");
  });

  open("whoever may only read sees the text, who wrote it and who confirmed it, and can only ask", "accounts", async ({ page }) => {
    await client(page, BAKERY);
    assert.match(await block(page).innerText(), /Confirmado\s+A 30 días\.\nLa factura, a compras\.\s+Lo escribió Olga Ejemplo, .+ Lo confirmó Olga Ejemplo, /);
    assert.deepEqual(await block(page).getByRole("button").allInnerTexts(), ["Preguntar"]);
  });

  open("whoever has no permission has no block, and nothing says that it failed", "paid", async ({ page }) => {
    const refused = page.waitForResponse((answer) => answer.url().endsWith("/context"));
    await page.locator(".ok-client a", { hasText: "Óptica Nortelia" }).click();
    assert.equal((await refused).status(), 403);
    await page.waitForLoadState("networkidle");
    assert.deepEqual([await block(page).count(), await page.getByText("Lo que sabemos").count()], [0, 0]);
  });

  open("what is half written stays: the page loaded again, no network, going back and Escape", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    await write(page, "Escribir", "A 45 días", "Cómo paga");
    await page.reload();
    await words(page).waitFor();
    assert.equal(await words(page).inputValue(), "A 45 días");
    // The form comes back before the block is read. Without the network that reading fails, and the block says that and not this.
    await block(page).locator(".ok-known-first").waitFor();
    await page.context().setOffline(true);
    await button(form(page), "Guardar").click();
    await form(page).getByText(/no se sabe si se ha guardado/).waitFor();
    assert.equal(await words(page).inputValue(), "A 45 días");
    await page.context().setOffline(false);
    await words(page).press("Escape");
    await closed(page);
    await block(page).getByText("Tienes a medias «Cómo paga». No se sabe si se guardó.").waitFor();
    await button(block(page), "Seguir escribiendo: Cómo paga").click();
    await page.goBack();
    await closed(page);
    await client(page, OPTICIAN);
    await button(block(page), "Seguir escribiendo: Cómo paga").click();
    await save(page);
    assert.deepEqual([await texts(page).count(), await block(page).locator(".ok-known-half").count()], [1, 0]);
  });

  open("the store keeps it and the answer is lost: it is found, and it is there once", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    await page.route("**/context/*", async (route) => { if (route.request().method() !== "PUT") return route.continue(); await route.fetch(); await route.abort(); });
    await write(page, "Escribir otra cosa", "Elena, la dueña.", "Quién decide");
    await save(page);
    assert.deepEqual(await texts(page).locator("h4").allInnerTexts(), ["Cómo paga", "Quién decide"]);
  });

  open("two people change the same text: the second one sees what the other wrote and keeps their own", "admin", async ({ page, api }) => {
    await client(page, OPTICIAN);
    await write(page, "Cambiar: Cómo paga", "A 60 días");
    const at = `/api/bff/v1/clients/${new URL(page.url()).searchParams.get("cliente")}/context`, [{ id, version }] = (await api(at)).body.texts;
    // The other one does it from another place, with another session.
    const other = await browser.newContext(context), theirs = await other.newPage();
    await theirs.goto(`${demo.address}${LIST}?rol=management`);
    await client(theirs, OPTICIAN);
    await write(theirs, "Cambiar: Cómo paga", "A 90 días");
    await save(theirs);
    await other.close();
    await button(form(page), "Guardar").click();
    await form(page).getByText(/^Mientras escribías, este texto ha cambiado\. Lo escribió Luis Pardo, hoy a las \d\d:\d\d\. Lo que has escrito/).waitFor();
    assert.deepEqual([await form(page).locator(".ok-known-before .ok-known-text").innerText(), await words(page).inputValue()], ["A 90 días", "A 60 días"]);
    assert.equal((await api(at)).body.texts[0].text, "A 90 días", "nothing is written over it yet");
    await save(page, "Guardar lo mío");
    const [now] = (await api(at)).body.texts;
    assert.deepEqual([now.id, now.version, now.text], [id, version + 2, "A 60 días"]);
  });

  open("a change takes the confirmation off, and deleting says which text it is and that it does not come back", "admin", async ({ page }) => {
    await client(page, OPTICIAN);
    await button(block(page), "Confirmar: Cómo paga").click();
    await block(page).getByText("Confirmado", { exact: true }).waitFor();
    await write(page, "Cambiar: Cómo paga", "A 15 días");
    await form(page).getByText(/deja de estar confirmado/).waitFor();
    // The key that says «siguiente» goes on to the text, and saves nothing.
    await form(page).locator("input").press("Enter");
    assert.deepEqual([await page.evaluate(() => document.activeElement.tagName), await words(page).inputValue()], ["TEXTAREA", "A 15 días"]);
    await save(page);
    assert.match(await texts(page).first().innerText(), /Sin confirmar\s+A 15 días[\s\S]+Lo último confirmado\s+A 60 días\s+Lo confirmó Olga Ejemplo/);
    await button(block(page), "Borrar: Cómo paga").click();
    assert.match(await form(page).innerText(), new RegExp(`¿Borrar «Cómo paga»\\?[\\s\\S]+no se puede recuperar[\\s\\S]+${OPTICIAN}\\s+A 15 días`));
    await button(form(page), "Cancelar").click();
    await closed(page);
    assert.equal(await texts(page).count(), 2);
    // A change half written goes with it, and the question says so.
    assert.equal(await page.getByText(/a medias también se pierde/).count(), 0);
    await write(page, "Cambiar: Cómo paga", "A 20 días");
    // On a computer there are two, and both close.
    await button(form(page), "Cerrar").first().click();
    await closed(page);
    await button(block(page), "Borrar: Cómo paga").click();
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
      await write(page, "Escribir otra cosa", text, title);
      await save(page);
      assert.equal(await inSight(`Confirmar: ${title}`), true, title);
      await button(block(page), `Confirmar: ${title}`).click();
      await texts(page).filter({ hasText: title }).getByText("Confirmado", { exact: true }).waitFor();
    }
    await write(page, "Cambiar: Qué no le gusta", "Que le llamen por la mañana. Mejor después de las seis.");
    await save(page);
    const changed = texts(page).filter({ hasText: "Qué no le gusta" });
    assert.match(await changed.innerText(), /Falta confirmarlo\. Puedes hacerlo tú, y sustituirá a lo de abajo\.\s+Lo último confirmado\s+Que le llamen por la tarde/);
    assert.equal(await inSight("Confirmar: Qué no le gusta"), true, "with the earlier one under it");
    await button(block(page), "Confirmar: Qué no le gusta").click();
    await changed.getByText("Confirmado", { exact: true }).waitFor();
    assert.doesNotMatch(await changed.innerText(), /Lo último confirmado|sustituirá/);
  });

  open("still loading, nothing written and not read are three things", "admin", async ({ page }) => {
    let free, down = false;
    await page.route("**/context", async (route) => { if (down) return route.fulfill({ status: 503, json: { error: "request_failed" } }); await new Promise((go) => { free = go; }); await route.continue(); });
    await page.locator(".ok-client a", { hasText: "Academia Trazal" }).click();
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
    await client(page, "La oficina");
    await write(page, "Escribir", "A Marta, antes del día 5.", "Quién pide el papel");
    await save(page);
  });
  await start();
  await look("admin", async ({ page }) => {
    await client(page, "La oficina");
    assert.match(await texts(page).innerText(), /Quién pide el papel[^]*A Marta, antes del día 5\./);
  });
});
