// One request, as three people use it: Bea, who reads what is known of a client, asks; Olga, who writes and confirms, answers
// in «Te toca»; and Marta, who has that client and not what is known of it, sees nothing at any step. With the real store
// behind, in Safari on a phone (WebKit) and in Chromium on a computer. What the store decides is in tests/requests.test.mjs, and
// each answer that can be lost, in tests/requests-state.test.mjs.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { OWNER } from "../test-support/tools.mjs";
import { apiOf, browsers, homeReady, openOn, PATIENCE, patient, showsLate } from "../test-support/work-browser.mjs";

const LIST = "/next/clientes/", HOME = "/next/", ENGINES = browsers().filter(({ name }) => ["webkit, phone", "chromium, computer"].includes(name));
// When to give up, and not how long it should take: the whole suite runs several of these at once.
const LIMIT = 240_000;
const folder = await tempDir({ after }, "requests-page-"), EMPTY = "Hotel Cala Surna", KNOWN = "Óptica Nortelia", QUICK = "Panadería Calamiga";

const button = (at, name, exact = true) => at.getByRole("button", { name, exact }), form = (page) => page.locator(".ok-ask"), closed = (page) => form(page).waitFor({ state: "detached" });
const block = (page) => page.locator('[data-block="context"]'), panel = (page) => page.locator(".ok-panel.is-request"), row = (page, question) => page.locator(".ok-list-area .ok-row", { hasText: question });
/** Two quick presses in the middle of a button, as many people do, with so many milliseconds between them; or one on each of two. */
const middle = async (one) => { const { x, y, width, height } = await one.boundingBox(); return [x + width / 2, y + height / 2]; };
const presses = async (page, touch, between, ...where) => { for (const [n, at] of where.entries()) { if (n && between) await page.waitForTimeout(between); await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at)); } };
/** The same from inside the page, `[x, y, milliseconds after the one before]`: a busy machine puts more time between two presses from outside than any person. */
const quickly = (page, ...steps) => page.evaluate(async (all) => {
  for (const [x, y, ms] of all) { if (ms) await new Promise((done) => setTimeout(done, ms)); document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y })); }
}, steps);
/** Whoever goes on pressing in the same place once the notice of a change has come, with so many milliseconds before each press. From inside too: with a second between two of them, which a busy machine takes by itself, they are new ones, and press what is there now. */
const pressesOn = (page, [x, y], gaps) => page.evaluate(async ([x, y, gaps]) => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  while (!document.querySelector(".ok-changed")) await wait(10);
  for (const ms of gaps) { await wait(ms); document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y })); }
}, [x, y, gaps]);
// Nobody fills a form in half a second. A press in the same place as the one that opened it would be taken for its second one (twice.js).
const calm = (page) => page.waitForTimeout(600);
// What has changed has to be read: in the same place, a press waits longer.
const reads = (page) => page.waitForTimeout(1100);
const leaves = (page) => page.locator(".ok-ask-end").getByRole("button", { name: "Cerrar" }).click();
const focused = (page) => page.evaluate(() => document.activeElement?.textContent ?? "");

for (const { name, wide, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  // Each engine has a company of its own: the story begins with a client nobody has written about.
  before(async () => {
    demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Olga Ejemplo" }, dataDir: join(folder, name.split(",")[0]) });
    browser = await launch();
  });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (title, role, use) => test(title, { timeout: LIMIT }, (t) => openOn(t, { browser, context, origin: demo.address, path: `${LIST}?rol=${role}`, ready: ".ok-client" }, (tools) => use({ ...tools, as: (other) => as(t, other) })));
  /** Somebody else, in a browser of their own. */
  async function as(t, role) {
    const own = await browser.newContext(context), page = await own.newPage();
    t.after(() => own.close());
    page.setDefaultTimeout(PATIENCE);
    await showsLate(page);
    await patient(page);
    await page.goto(`${demo.address}${LIST}?rol=${role}`);
    await page.locator(".ok-client").first().waitFor();
    return { page, api: apiOf(page) };
  }
  async function client(page, called) {
    if (!page.url().includes(LIST)) await page.goto(demo.address + LIST);
    if (!page.url().includes("cliente=")) await page.locator(".ok-client a", { hasText: called }).press("Enter");
    await page.waitForURL(/cliente=/);
    return new URL(page.url()).searchParams.get("cliente");
  }
  async function asks(page, called, question, whom = "Olga Ejemplo") {
    const id = await client(page, called);
    await block(page).getByRole("button", { name: /^(Preguntar|Preguntar otra cosa|Seguir escribiendo)$/ }).click();
    await form(page).locator("textarea").fill(question);
    // Where the button was: a press there in half a second would be the second one of that button (twice.js).
    await calm(page);
    await form(page).getByRole("radio", { name: whom }).check();
    await calm(page);
    await button(form(page), "Preguntar").click();
    await closed(page);
    await block(page).locator(".ok-asked", { hasText: question }).waitFor();
    return id;
  }
  async function opens(page, question) {
    await page.goto(demo.address + HOME);
    // The rows of each application come at their own time, and on a busy machine the list still grows under the press.
    await homeReady(page);
    await row(page, question).locator(".ok-row-main").click();
    await panel(page).getByRole("heading", { level: 2, name: question }).waitFor();
    // Until it has been read there is nothing to do with it.
    await panel(page).getByText("Bea Ejemplo, hoy a las").waitFor();
  }
  async function writes(page, text, title) {
    await button(panel(page), "Escribir la respuesta").click();
    if (title) await form(page).locator("input").fill(title);
    await form(page).locator("textarea").fill(text);
    await calm(page);
    await button(form(page), "Ver cómo queda").click();
    await closed(page);
    await button(panel(page), "Aprobar").waitFor();
    await calm(page);
  }

  open("Bea asks, Olga reads exactly what will be kept and approves it, Bea finds it, and Marta sees nothing at any step", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Les podemos ofrecer pagar a 45 días?", ANSWER = "No. A 30 días, por transferencia.\nA 45 ya lo pidieron.";
    const olga = await as("admin"), outsider = await as("studio");
    const nothing = async (id) => {
      const list = (await outsider.api("/api/bff/v1/requests")).body, mine = (await outsider.api(`/api/bff/v1/requests?client=${id}`)).body;
      assert.deepEqual([list.mine, list.to_answer, mine.mine, mine.to_answer, (await outsider.api(`/api/bff/v1/clients/${id}/request-areas`)).status], [[], [], [], [], 403]);
      await outsider.page.goto(demo.address + HOME);
      await outsider.page.locator(".ok-list-area[aria-busy=false]").waitFor();
      assert.equal(await row(outsider.page, QUESTION).count(), 0);
      await outsider.page.goto(`${demo.address}${LIST}?cliente=${id}`);
      await outsider.page.locator("#ok-client-title").waitFor();
      await outsider.page.waitForLoadState("networkidle");
      assert.deepEqual([await block(outsider.page).count(), await outsider.page.getByText(QUESTION).count()], [0, 0]);
    };
    const id = await client(page, EMPTY);
    await block(page).getByText("Aún no hay nada escrito").waitFor();
    await button(block(page), "Preguntar").click();
    // People, with their role under them, and nobody chosen beforehand.
    await form(page).getByRole("radio", { name: /Olga Ejemplo\s*Administrador/ }).waitFor();
    assert.equal(await form(page).getByRole("radio", { checked: true }).count(), 0);
    await button(form(page), "Preguntar").click();
    await form(page).getByText("Escribe la pregunta.").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "TEXTAREA");
    await form(page).locator("textarea").fill(QUESTION);
    await button(form(page), "Preguntar").click();
    await form(page).getByText("Elige a quién se lo preguntas.").waitFor();
    await form(page).getByRole("radio", { name: "Olga Ejemplo" }).check();
    await button(form(page), "Preguntar").click();
    await closed(page);
    await block(page).getByText(/^Lo preguntaste hoy a las \d\d:\d\d\. Lo puede contestar Olga Ejemplo\.$/).waitFor();
    assert.deepEqual([await focused(page), await block(page).getByText("Aún no hay nada escrito").count()], [QUESTION, 0]);
    await nothing(id);

    await olga.page.goto(demo.address + HOME);
    assert.match(await row(olga.page, QUESTION).innerText(), new RegExp(`Pregunta Bea Ejemplo.*${EMPTY}`, "s"));
    await opens(olga.page, QUESTION);
    await writes(olga.page, ANSWER);
    const kept = panel(olga.page).locator(".ok-kept-text"), approve = button(panel(olga.page), "Aprobar");
    assert.equal(await focused(olga.page), "Esto es lo que se guardará");
    assert.deepEqual([await kept.locator("b").innerText(), await kept.locator("p").innerText()], [QUESTION, ANSWER]);
    // Bea, Olga, Luis, León and Hugo, who is invited to Cuentas, read what is known of that client.
    await panel(olga.page).getByText(`Quedará en «Lo que sabemos» de ${EMPTY}, confirmado con tu nombre. Hoy lo pueden leer 5 personas.`).waitFor();
    await panel(olga.page).getByText("De este cliente no hay nada escrito todavía.").waitFor();
    // All of it comes before the button, that covers nothing.
    const below = await approve.evaluate((one) => { const top = one.getBoundingClientRect().top; return [...one.closest(".ok-panel").querySelectorAll(".ok-kept-text, .ok-kept ~ p, .ok-kept > p")].every((other) => other.getBoundingClientRect().bottom <= top); });
    assert.equal(below, true);
    await nothing(id);
    await page.reload();
    await block(page).getByText("Falta aprobar la respuesta").waitFor();
    assert.equal(await page.getByText("ya lo pidieron").count(), 0, "whoever asked does not read it before it is approved");

    await approve.click();
    await olga.page.locator(".ok-done", { hasText: "Contestado" }).waitFor();
    assert.deepEqual([await row(olga.page, QUESTION).count(), await panel(olga.page).filter({ hasText: QUESTION }).count()], [0, 0]);

    await page.goto(`${demo.address}${HOME}?ver=llegado`);
    const told = row(page, QUESTION);
    assert.match(await told.innerText(), /Contesta Olga Ejemplo/);
    await told.locator(".ok-row-main").click();
    await panel(page).getByText(/^Contestó Olga Ejemplo, hoy a las /).waitFor();
    assert.equal(await panel(page).locator(".ok-known-text").innerText(), ANSWER);
    assert.equal(await told.count(), 1, "opening a reply leaves it unread");
    await page.locator(".ok-lead-do").getByRole("button", { name: /^Visto/ }).click();
    await panel(page).waitFor({ state: "detached" });
    await page.locator(".ok-list-area[aria-busy=false]").waitFor();
    // Read, it goes with the ones that were seen, once the list has been read again.
    await row(page, QUESTION).waitFor({ state: "detached" });
    await client(page, EMPTY);
    await block(page).getByText(`Contesta a tu pregunta: «${QUESTION}»`).waitFor();
    assert.match(await block(page).locator(".ok-known").innerText(), /No\. A 30 días, por transferencia\.\nA 45 ya lo pidieron\.\s+[^]*Lo confirmó Olga hoy/);
    await nothing(id);
  });

  open("with something already written, one more text comes marked, and nothing of what there is changes unless somebody chooses it", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Cómo paga ahora?", olga = await as("admin"), id = await asks(page, KNOWN, QUESTION), at = `/api/bff/v1/clients/${id}/context`;
    const texts = async () => (await olga.api(at)).body.texts.map(({ title, text }) => [title, text]);
    for (const [title, text] of [["Cómo paga", "A 30 días."], ["Quién decide", "Elena, la dueña."]]) assert.equal((await olga.api(`${at}/${crypto.randomUUID()}`, "PUT", { version: 0, title, text })).status, 200);
    await opens(olga.page, QUESTION);
    // What is written comes first: it may be enough.
    assert.deepEqual(await panel(olga.page).locator(".ok-known-before b").allInnerTexts(), ["Cómo paga", "Quién decide"]);
    await writes(olga.page, "A 45 días desde enero.", "Cómo paga");
    const where = panel(olga.page).getByRole("radio"), marked = panel(olga.page).getByRole("radio", { checked: true }), others = panel(olga.page).locator(".ok-pick-more > summary");
    // The notes that there are take one line, and one press would finish.
    assert.deepEqual([await where.count(), await marked.count(), await panel(olga.page).getByRole("radio", { name: "Como un texto más" }).isChecked(), await others.innerText()], [1, 1, true, "Cambiar una nota que ya hay"]);
    await others.click();
    await panel(olga.page).getByRole("radio", { name: /En lugar de «Cómo paga»\s*Ahora dice: A 30 días\./ }).check();
    // Folded again, its line says which one was chosen. It is read again, and it is still that one.
    assert.equal(await others.innerText(), "Cambiar una nota que ya hay: «Cómo paga»");
    const again = olga.page.waitForResponse((answer) => /\/requests\/[^/?]+$/.test(answer.url()));
    await olga.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await again;
    assert.deepEqual([await where.count(), await panel(olga.page).getByRole("radio", { name: /En lugar de «Cómo paga»/ }).isChecked()], [3, true]);
    // Somebody else writes meanwhile: it is read again before anything is approved.
    assert.equal((await olga.api(`${at}/${crypto.randomUUID()}`, "PUT", { version: 0, title: "Horario", text: "Cierra en agosto." })).status, 200);
    await button(panel(olga.page), "Aprobar").click();
    await panel(olga.page).getByText(/^Mientras lo mirabas ha cambiado/).waitFor();
    assert.deepEqual([await where.count(), await button(panel(olga.page), "Aprobar").count(), (await texts()).length], [0, 0, 3]);
    await reads(olga.page);
    await button(panel(olga.page), "He leído el cambio").click();
    await reads(olga.page);
    // They had chosen, and they choose again: one more text is not what they asked for.
    assert.deepEqual([await where.count(), await marked.count()], [4, 0]);
    await others.click();
    await button(panel(olga.page), "Aprobar").click();
    await panel(olga.page).getByText("Elige dónde va.").waitFor();
    // What there is to choose comes to sight, unfolded, and nothing of it is chosen.
    assert.deepEqual([await where.first().evaluate((it) => { const { left, top, width, height } = it.getBoundingClientRect(); return it.closest("fieldset").contains(document.elementFromPoint(left + width / 2, top + height / 2)); }), await where.count(), await marked.count()], [true, 4, 0]);
    await panel(olga.page).getByRole("radio", { name: /En lugar de «Cómo paga»/ }).check();
    // The answer to the approval is lost: it says so, and pressing again repeats nothing.
    await olga.page.route("**/approve", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
    await button(panel(olga.page), "Aprobar").click();
    await panel(olga.page).getByText(/^No se sabe si se ha guardado\./).waitFor();
    await button(panel(olga.page), "Aprobar").click();
    await olga.page.locator(".ok-done", { hasText: "Contestado" }).waitFor();
    assert.deepEqual((await texts()).sort(), [["Cómo paga", "A 45 días desde enero."], ["Horario", "Cierra en agosto."], ["Quién decide", "Elena, la dueña."]]);
  });

  open("a text that is there already answers, and nothing is written", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién decide allí?", olga = await as("admin"), id = await asks(page, KNOWN, QUESTION);
    await opens(olga.page, QUESTION);
    await button(panel(olga.page), "Esto ya lo contesta: Quién decide").click();
    await olga.page.locator(".ok-done", { hasText: "Contestado" }).waitFor();
    await page.reload();
    await block(page).getByText(`Contesta a tu pregunta: «${QUESTION}»`).waitFor();
    const { body } = await olga.api(`/api/bff/v1/clients/${id}/context`);
    assert.deepEqual([body.texts.length, body.texts.find(({ title }) => title === "Quién decide").confirmed.by.display_name], [3, "Olga Ejemplo"]);
  });

  open("the note that the answer comes from is in sight: one press answers with it as it is, and its own words are not written twice", "accounts", async ({ page, as }) => {
    const olga = await as("admin"), own = panel(olga.page), id = await client(page, KNOWN), at = `/api/bff/v1/clients/${id}/context`, texts = async () => (await olga.api(at)).body.texts.map(({ title, text, version }) => [title, text, version]).sort();
    assert.equal((await olga.api(`${at}/${crypto.randomUUID()}`, "PUT", { version: 0, title: "Encargos", text: "Se cierran el 4 de enero. Lo dijo Elena." })).status, 200);
    const note = (await olga.api(at)).body.texts.find(({ title }) => title === "Encargos"), before = await texts();
    for (const [question, text, same] of [["¿Hasta cuándo se puede encargar?", "Hasta el 4 de enero.", false], ["¿Cuándo se cierran los encargos?", "Se cierran el 4 de enero. Lo dijo Elena.", true]]) {
      await asks(page, KNOWN, question);
      const one = "/api/bff/v1/requests/" + (await olga.api("/api/bff/v1/requests")).body.to_answer.find((it) => it.question === question).id;
      assert.equal((await olga.api(one + "/draft", "PUT", { draft_id: null, title: "Cuándo se cierran", text, source: { id: note.id, version: note.version } })).status, 200);
      await opens(olga.page, question);
      await calm(olga.page);
      if (same) {
        await own.getByText("Ya está escrito así en «Encargos»: no se escribe otra vez.").waitFor();
        assert.equal(await own.getByRole("radio").count(), 0);
        await button(own, "Aprobar").click();
      } else {
        assert.deepEqual(await own.getByRole("radio").evaluateAll((them) => them.filter((it) => it.checkVisibility()).map((it) => [it.closest("label").innerText.replace(/\s+/g, " "), it.checked])), [["Como un texto más", true], ["En lugar de «Encargos»", false]]);
        await own.getByText("Ahora dice: Se cierran el 4 de enero. Lo dijo Elena.").waitFor();
        await button(own, "Esto ya lo contesta: Encargos").click();
      }
      await olga.page.locator(".ok-done", { hasText: "Contestado" }).waitFor();
      const { answer } = (await olga.api(one)).body.request;
      assert.deepEqual([answer.choice, answer.text.id, await texts()], ["still_right", note.id, before]);
    }
  });

  open("what is half written stays, going away and loading the page again, and a question can be withdrawn", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién abre el local?", olga = await as("admin");
    await client(page, KNOWN);
    await button(block(page), "Preguntar").click();
    await form(page).locator("textarea").fill("¿Quién abre");
    await form(page).getByRole("radio", { name: "Olga Ejemplo" }).check();
    await leaves(page);
    await closed(page);
    await page.reload();
    await button(block(page), "Seguir escribiendo").click();
    assert.equal(await form(page).locator("textarea").inputValue(), "¿Quién abre");
    await form(page).getByRole("radio", { name: "Olga Ejemplo", checked: true }).waitFor();
    await leaves(page);
    await closed(page);
    await asks(page, KNOWN, QUESTION);
    await opens(olga.page, QUESTION);
    await button(panel(olga.page), "Escribir la respuesta").click();
    await form(olga.page).locator("textarea").fill("La encargada.");
    await leaves(olga.page);
    await closed(olga.page);
    await olga.page.reload();
    await button(panel(olga.page), "Seguir escribiendo").click();
    assert.equal(await form(olga.page).locator("textarea").inputValue(), "La encargada.");
    // Bea withdraws it while Olga writes: what Olga wrote can still be copied, and closing takes the question away.
    await button(block(page), `Retirar: ${QUESTION}`).click();
    await button(form(page), "Retirar").click();
    await page.locator(".ok-done", { hasText: "Pregunta retirada" }).waitFor();
    assert.equal(await block(page).locator(".ok-asked").count(), 0);
    await button(form(olga.page), "Ver cómo queda").click();
    await form(olga.page).getByText(/^Esta pregunta ya no está, o ya no la ves\./).waitFor();
    assert.equal(await form(olga.page).locator("textarea").inputValue(), "La encargada.");
    await leaves(olga.page);
    await olga.page.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.").waitFor();
    assert.deepEqual([await panel(olga.page).count(), await row(olga.page, QUESTION).count()], [0, 0]);
  });

  open("the page of a client that stays open says by itself that somebody has answered, and does not read while something is written", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Abren los lunes?", ANSWER = "Sí, de 9 a 14.", olga = await as("admin"), id = await client(page, QUICK), waits = block(page).locator(".ok-asked", { hasText: QUESTION });
    await page.clock.install();
    await page.reload();
    await asks(page, QUICK, QUESTION);
    await waits.getByText("Esperando respuesta").waitFor();
    let reads = 0;
    page.on("request", (request) => { reads += request.url().includes("/requests?client=") ? 1 : 0; });
    // With a question half written nothing is read, however long it takes.
    await button(block(page), "Preguntar otra cosa").click();
    await form(page).locator("textarea").fill("¿Y los sábados?");
    await page.clock.fastForward(120_000);
    assert.equal(reads, 0);
    await leaves(page);
    await closed(page);
    const mine = (await olga.api("/api/bff/v1/requests")).body.to_answer.find((one) => one.question === QUESTION), at = `/api/bff/v1/requests/${mine.id}`;
    const drafted = (await olga.api(`${at}/draft`, "PUT", { draft_id: null, title: QUESTION, text: ANSWER })).body.request;
    await page.clock.fastForward(31_000);
    await waits.getByText("Falta aprobar la respuesta").waitFor();
    assert.equal((await olga.api(`${at}/approve`, "POST", { draft_id: drafted.draft.id, known: drafted.review.known, choice: "new", text_id: null })).status, 200);
    await page.clock.fastForward(31_000);
    await block(page).getByText(`Contesta a tu pregunta: «${QUESTION}»`).waitFor();
    assert.deepEqual([await waits.count(), await block(page).getByText(ANSWER).count(), new URL(page.url()).searchParams.get("cliente")], [0, 1, id]);
    // What was half written is still there, for a question that nobody has answered.
    await button(block(page), "Seguir escribiendo").waitFor();
  });

  open("two quick presses do each thing once, and nothing of what comes under the finger; two different ones do both", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién recoge el pan?", TEXT = "Horario", olga = await as("admin"), desk = olga.page, touch = Boolean(context.hasTouch), sent = [];
    const twice = async (at, one) => { await one.scrollIntoViewIfNeeded(); const where = await middle(one); await quickly(at, [...where, 0], [...where, 180]); await calm(at); };
    const id = await client(page, QUICK);
    assert.equal((await olga.api(`/api/bff/v1/clients/${id}/context/${crypto.randomUUID()}`, "PUT", { version: 0, title: TEXT, text: "De siete a tres." })).status, 200);
    // That Bea has had in sight an answer from before is told by itself (oiksys-requests-v1.md, «That it was answered»): no press sends it.
    for (const one of [page, desk]) one.on("request", (own) => own.method() !== "GET" && own.url().includes("/requests/") && !own.url().endsWith("/opened") && sent.push(own.method() + own.url().replace(/.*\/requests\/[^/]+/, "")));

    await block(page).getByText(TEXT, { exact: true }).or(button(block(page), "Preguntar")).first().waitFor();
    await twice(page, button(block(page), "Preguntar"));
    assert.deepEqual([await form(page).count(), await form(page).getByRole("radio", { checked: true }).count(), sent], [1, 0, []]);
    await form(page).locator("textarea").fill(QUESTION);
    await form(page).getByRole("radio", { name: "Olga Ejemplo" }).check();
    await twice(page, button(form(page), "Preguntar"));
    await closed(page);
    await block(page).locator(".ok-asked").waitFor();
    assert.deepEqual([await block(page).locator(".ok-asked").count(), sent], [1, ["PUT"]]);

    // On a phone the question takes the place of the list: the row is where the button that answers it without another question will be.
    await opens(desk, QUESTION);
    const answers = button(panel(desk), `Esto ya lo contesta: ${TEXT}`), [x, y] = await middle(answers);
    // On a busy machine two presses may be further apart than those of a person: then they were not quick, and it is done again.
    await desk.route("**/approve", (route) => route.abort());
    for (const between of [0, 200]) for (let gap = 1000, tries = 0; gap > 450; tries++) {
      assert.ok(tries < 5, "the machine is too slow to press twice quickly");
      sent.splice(1);
      await desk.goto(demo.address + HOME);
      await row(desk, QUESTION).waitFor();
      // Whoever has not touched anything sees each thing go to its place while it is read.
      await homeReady(desk);
      let at = await middle(row(desk, QUESTION));
      if (touch) { await desk.evaluate((by) => scrollBy(0, by), at[1] - y); at = [x, (await middle(row(desk, QUESTION)))[1]]; assert.ok(Math.abs(at[1] - y) < 8, `the row is ${at[1] - y} from the button`); }
      await desk.evaluate(() => { globalThis.pressed = []; addEventListener("pointerdown", ({ timeStamp }) => globalThis.pressed.push(timeStamp), { capture: true }); });
      await presses(desk, touch, between, at, at);
      await answers.waitFor();
      await calm(desk);
      const [first, second] = await desk.evaluate(() => globalThis.pressed);
      gap = second - first;
      if (gap <= 450) assert.deepEqual([await form(desk).count(), sent.length], [0, 1], `${between} ms: reading it answers nothing`);
    }
    sent.splice(1);
    await desk.unroute("**/approve");

    await twice(desk, button(panel(desk), "Escribir la respuesta"));
    // Long enough to bring «Aprobar» to the bottom of the usable page, just above the phone bar.
    await form(desk).locator("textarea").fill(Array.from({ length: 24 }, (_, n) => `Día ${n + 1}: lo recoge la encargada.`).join("\n"));
    await twice(desk, button(form(desk), "Ver cómo queda"));
    await closed(desk);
    assert.deepEqual(sent, ["PUT", "PUT/draft"]);
    await twice(desk, button(panel(desk), "Descartar"));
    assert.deepEqual([await form(desk).count(), sent.length], [1, 2]);
    await twice(desk, button(form(desk), "Descartar"));
    await button(panel(desk), "Escribir la respuesta").waitFor();
    assert.deepEqual([await form(desk).count(), sent], [0, ["PUT", "PUT/draft", "DELETE/draft"]]);
    await button(panel(desk), "Escribir la respuesta").click();
    await form(desk).locator("textarea").fill(Array.from({ length: 24 }, (_, n) => `Día ${n + 1}: lo recoge la encargada.`).join("\n"));
    await calm(desk);
    await button(form(desk), "Ver cómo queda").click();
    const approve = button(panel(desk), "Aprobar"), where = panel(desk).getByRole("radio", { name: "Como un texto más" });
    await approve.waitFor();
    await calm(desk);
    if (touch) {
      const { y: foot } = await desk.locator(".ok-bar").boundingBox(), { y, height } = await approve.boundingBox();
      await desk.evaluate((by) => scrollBy(0, by), y + height - foot + 8);
      const bottom = await approve.evaluate((it) => it.getBoundingClientRect().bottom);
      assert.ok(bottom <= foot && foot - bottom < 16, `«Aprobar» ends at ${bottom}, the bar starts at ${foot}`);
    } else await where.evaluate((it) => it.scrollIntoView({ block: "center" }));
    const last = await middle(approve);
    await desk.evaluate(() => { globalThis.samePage = true; });
    // Where it goes, and at once the button, twice.
    await quickly(desk, [...await middle(where), 0], [...last, 0], [...last, 180]);
    await desk.locator(".ok-done", { hasText: "Contestado" }).waitFor();
    await calm(desk);
    assert.deepEqual([sent.slice(4), await panel(desk).count(), new URL(desk.url()).pathname, await desk.evaluate(() => globalThis.samePage)], [["POST/approve"], 0, HOME, true]);
  });

  open("what changes while it is in front is said before anything of it is approved or thrown away, and a form that is open stays", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién firma los pedidos?", olga = await as("admin"), desk = olga.page, other = await as("admin"), sent = [];
    await asks(page, QUICK, QUESTION);
    await opens(desk, QUESTION);
    await writes(desk, "La encargada.");
    const one = "/api/bff/v1/requests/" + new URL(desk.url()).searchParams.get("abre").split(":")[1], kept = panel(desk).locator(".ok-kept-text p"), read = button(panel(desk), "He leído el cambio"), approve = button(panel(desk), "Aprobar");
    // What she has half written is kept for her as she writes (docs/contracts/oiksys-unsent-v1.md): that is not sending it.
    desk.on("request", (own) => own.method() !== "GET" && !own.url().endsWith("/api/bff/v1/unsent") && sent.push(own.method()));
    // From another place, while this page looks at it; and the page reads again by itself, as on coming back to its tab. It ends when the page has
    // what came: a finger that is lifted before that approves what was in front, and it is the server that refuses it.
    let wrote = "";
    const change = async (text) => { wrote = text; const { draft } = (await other.api(one)).body.request; assert.equal((await other.api(one + "/draft", "PUT", { draft_id: draft.id, title: "Pedidos", text })).status, 200); };
    // The reading that brings it, or that says that the question is gone, and not one that was already on its way.
    const back = async () => { const again = desk.waitForResponse(async (answer) => answer.url().endsWith(one) && (answer.status() === 404 || (await answer.text().catch(() => "")).includes(wrote))); await desk.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await (await again).finished(); await desk.evaluate(() => new Promise((done) => setTimeout(done, 100))); };
    // Who wrote it: another device of hers, somebody else, or her agent.
    let by = {};
    await desk.route("**" + one, async (route) => { const response = await route.fetch(), body = await response.json(); await route.fulfill({ response, json: { ...body, request: { ...body.request, ...by } } }); });
    const says = async (text, who) => { await read.waitFor(); await panel(desk).getByText(who ? `${who} ha cambiado la respuesta mientras la mirabas. Esto es lo que hay ahora.` : "Has escrito una respuesta en otro sitio. Esto es lo que hay ahora.").waitFor(); assert.deepEqual([await kept.innerText(), await approve.count(), await button(panel(desk), "Descartar").count(), await panel(desk).getByRole("radio").count(), sent], [text, 0, 0, 0, []]); };
    const goesOn = async () => { await reads(desk); await read.click(); await approve.waitFor(); await reads(desk); };

    await change("El dueño.");
    await back();
    await says("El dueño.");
    await goesOn();
    // It changes with the finger on the button: what is on the screen is still the one of before, for the second that a press may
    // take (`unmoved`). On a busy machine the reading may take longer than that: then it is drawn, the button goes, and nothing is approved.
    await panel(desk).getByRole("radio", { name: "Como un texto más" }).check();
    await approve.scrollIntoViewIfNeeded();
    await change("Nadie.");
    by = { drafted_by: { id: crypto.randomUUID(), display_name: "Luis Pardo" } };
    await desk.mouse.move(...await middle(approve));
    await desk.evaluate(() => {
      const at = globalThis.held = {}, text = () => document.querySelector(".ok-kept-text p")?.innerText, before = text();
      addEventListener("pointerdown", () => { at.down = performance.now(); }, { capture: true, once: true });
      new MutationObserver(() => { if (text() !== before) at.drawn ??= performance.now(); }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await desk.mouse.down();
    await back();
    const { down, drawn = Infinity } = await desk.evaluate(() => globalThis.held);
    assert.ok(drawn - down > 990, `it was drawn ${drawn - down} ms after the press began`);
    await desk.mouse.up();
    await says("Nadie.", "Alguien");
    await goesOn();
    // It changes with the question of throwing it away in front.
    await button(panel(desk), "Descartar").click();
    await form(desk).getByText("Nadie.").waitFor();
    await change("Todos.");
    by = { drafted_program: "Claude Code" };
    await back();
    await read.waitFor({ state: "attached" });
    await calm(desk);
    await button(form(desk), "Descartar").click();
    await closed(desk);
    await says("Todos.", "Tu agente");
    await goesOn();
    // Bea takes the question back while Olga writes: the form stays, with her words alone and what happened, until she closes it.
    await button(panel(desk), "Cambiar").click();
    await form(desk).locator("textarea").fill("Los dos, y siempre juntos.");
    await button(block(page), `Retirar: ${QUESTION}`).click();
    await calm(page);
    await button(form(page), "Retirar").click();
    await page.locator(".ok-done", { hasText: "Pregunta retirada" }).waitFor();
    await back();
    await form(desk).getByText("Esta pregunta ya no está, o ya no la ves. Lo que has escrito sigue aquí: cópialo antes de cerrar.").waitFor();
    assert.deepEqual([await form(desk).locator("textarea").inputValue(), await row(desk, QUESTION).count(), await row(desk, "Lo que estabas escribiendo").count(), sent], ["Los dos, y siempre juntos.", 0, 1, []]);
    await calm(desk);
    await leaves(desk);
    await closed(desk);
    await desk.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.").waitFor();
    assert.deepEqual([await row(desk, QUESTION).count(), await panel(desk).count()], [0, 0]);
  });

  open("whoever presses again while the answer is on its way approves nothing of what comes with it", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Cómo pagan allí?", olga = await as("admin"), desk = olga.page, other = await as("admin"), touch = Boolean(context.hasTouch), sent = [];
    const id = await asks(page, EMPTY, QUESTION), at = `/api/bff/v1/clients/${id}/context`, one = async () => (await other.api(at)).body.texts[0], write = async (was, text) => assert.equal((await other.api(`${at}/${was.id}`, "PUT", { version: was.version, title: "Cómo paga", text })).status, 200);
    await write(await one(), "A 30 días.");
    await opens(desk, QUESTION);
    desk.on("request", (own) => own.method() !== "GET" && sent.push(own.method()));
    // The answer takes more than a second, and somebody changes the text before it is approved.
    await desk.route("**/approve", async (route) => { await write(await one(), "A 120 días."); const response = await route.fetch(); await new Promise((done) => setTimeout(done, 1200)); await route.fulfill({ response }); });
    const where = await middle(button(panel(desk), "Esto ya lo contesta: Cómo paga"));
    const on = pressesOn(desk, where, [400, 700]);
    await presses(desk, touch, 0, where);
    await panel(desk).getByText(/^Mientras lo mirabas ha cambiado/).waitFor();
    await on;
    await reads(desk);
    const { text, confirmed } = await one(), asked = new URL(desk.url()).searchParams.get("abre").split(":")[1];
    assert.deepEqual([sent, text, confirmed, (await other.api("/api/bff/v1/requests/" + asked)).body.request.state], [["POST"], "A 120 días.", null, "waiting"]);
    await desk.unroute("**/approve");
    await button(panel(desk), "He leído el cambio").click();
    await reads(desk);
    await button(panel(desk), "Esto ya lo contesta: Cómo paga").click();
    await desk.locator(".ok-done", { hasText: "Contestado" }).waitFor();
  });

  open("at the end of a long answer that comes back shorter, pressing on in the same place approves nothing", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Qué hay que llevar?", olga = await as("admin"), desk = olga.page, other = await as("admin"), touch = Boolean(context.hasTouch), lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}.`).join("\n");
    await asks(page, EMPTY, QUESTION);
    await opens(desk, QUESTION);
    const one = "/api/bff/v1/requests/" + new URL(desk.url()).searchParams.get("abre").split(":")[1], approve = button(panel(desk), "Aprobar"), read = button(panel(desk), "He leído el cambio");
    const put = async (text) => { const { draft } = (await other.api(one)).body.request; assert.equal((await other.api(one + "/draft", "PUT", { draft_id: draft?.id ?? null, title: "Qué llevar", text })).status, 200); }, state = async () => (await other.api(one)).body.request.state;
    for (const [from, to] of [[20, 12], [12, 9]]) {
      await put(lines(from, "Antes"));
      await opens(desk, QUESTION);
      // On a computer the yes is in sight before anything is moved, however long the answer is.
      if (wide && from === 20) for (const [width, height] of [[1440, 900], [1280, 720], [context.viewport.width, context.viewport.height]]) {
        await desk.setViewportSize({ width, height });
        assert.equal(await approve.evaluate((it) => { const { left, right, top, bottom } = it.getBoundingClientRect(); return scrollY === 0 && top > 0 && bottom <= innerHeight && [top + 2, bottom - 2].every((y) => it.contains(document.elementFromPoint((left + right) / 2, y))); }), true, `${width} × ${height}`);
      }
      await panel(desk).getByRole("radio", { name: "Como un texto más" }).check();
      await approve.evaluate((it) => it.scrollIntoView({ block: "end" }));
      await calm(desk);
      const where = await middle(approve);
      await put(lines(to, "Ahora"));
      const on = pressesOn(desk, where, [600, 600]);
      await presses(desk, touch, 0, where);
      await read.waitFor();
      await on;
      await calm(desk);
      assert.deepEqual([await state(), await read.count(), await approve.count()], ["drafted", 1, 0], `${from} → ${to}`);
      // It is read from its beginning, and the notice and its button are in sight above it.
      const [notice, first] = await Promise.all([read, panel(desk).locator(".ok-kept-text")].map((it) => it.boundingBox()));
      assert.ok(notice.y > 0 && notice.y + notice.height < first.y && first.y < (await desk.evaluate(() => innerHeight)) - 40, JSON.stringify([notice, first]));
    }
    await read.click();
    await reads(desk);
    await panel(desk).getByRole("radio", { name: "Como un texto más" }).check();
    await approve.click();
    await desk.locator(".ok-done", { hasText: "Contestado" }).waitFor();
  });

  open("whoever withdraws a question that has just been answered finds the answer", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién abre los lunes?", olga = await as("admin");
    await asks(page, EMPTY, QUESTION);
    const { id } = (await olga.api("/api/bff/v1/requests")).body.to_answer.find(({ question }) => question === QUESTION), one = "/api/bff/v1/requests/" + id;
    assert.equal((await olga.api(one + "/draft", "PUT", { draft_id: null, title: "Los lunes", text: "La encargada." })).status, 200);
    const { draft, review } = (await olga.api(one)).body.request;
    assert.equal((await olga.api(one + "/approve", "POST", { draft_id: draft.id, known: review.known, choice: "new", text_id: null })).status, 200);
    await button(block(page), `Retirar: ${QUESTION}`).click();
    await calm(page);
    await button(form(page), "Retirar").click();
    await page.locator(".ok-done", { hasText: "Ya tiene respuesta" }).waitFor();
    await block(page).getByText(`Contesta a tu pregunta: «${QUESTION}»`).waitFor();
    // What is known and what they had asked are two answers, and the second one may come later.
    await block(page).locator(".ok-asked").waitFor({ state: "detached" });
    assert.deepEqual([await block(page).getByText("La encargada.").count(), await block(page).locator(".ok-asked").count(), (await olga.api(one)).body.request.state], [1, 0, "answered"]);
  });

  open("whoever presses again because the yes takes long does not approve the question that comes in its place", "accounts", async ({ page, as }) => {
    const ASKED = ["¿Qué día cierran?", "¿Qué día reparten?"], olga = await as("admin"), desk = olga.page, other = await as("admin"), touch = Boolean(context.hasTouch), sent = [];
    // Two clients with nothing written, and two answers of the same size: the yes of the second one comes exactly where the first one was.
    for (const [n, question] of ASKED.entries()) {
      await page.goto(demo.address + LIST);
      const at = `/api/bff/v1/clients/${await client(page, [EMPTY, QUICK][n])}/context`;
      for (const { id, version } of (await olga.api(at)).body.texts) assert.equal((await olga.api(`${at}/${id}`, "DELETE", { version })).status, 200);
      await page.reload();
      await asks(page, [EMPTY, QUICK][n], question);
    }
    const waits = async () => (await other.api("/api/bff/v1/requests")).body.to_answer.filter(({ question }) => ASKED.includes(question));
    for (const { id, question } of await waits()) assert.equal((await other.api(`/api/bff/v1/requests/${id}/draft`, "PUT", { draft_id: null, title: question.slice(1, -1), text: "El lunes." })).status, 200);
    // Only these questions wait for her, so that when one goes the other one leads, and after that one nothing does: a text that another walk has left without confirming would.
    await desk.route((url) => !/^\/(api\/bff\/v1\/(requests\/|unsent$)|auth\/)/.test(url.pathname), (route) => (route.request().resourceType() === "fetch" ? route.abort() : route.continue()));
    await desk.route((url) => url.pathname === "/api/bff/v1/requests", async (route) => { const response = await route.fetch(), body = await response.json(); await route.fulfill({ response, json: { ...body, to_answer: body.to_answer.filter(({ question }) => ASKED.includes(question)) } }); });
    await desk.goto(demo.address + HOME);
    await homeReady(desk);
    const title = desk.locator("#ok-lead-title"), led = async () => (await title.innerText()).replace(/\s+/g, " ");
    if (touch) await desk.locator(".ok-list-area .ok-row-main").first().click();
    await title.waitFor();
    const approve = button(panel(desk), "Aprobar"), first = await led();
    assert.ok(ASKED.includes(first), first);
    await approve.waitFor();
    desk.on("request", (own) => own.method() !== "GET" && own.url().includes("/requests/") && sent.push(own.method()));
    await desk.route("**/approve", async (route) => { const response = await route.fetch(); await new Promise((done) => setTimeout(done, 1200)); await route.fulfill({ response }); });
    await approve.scrollIntoViewIfNeeded();
    await calm(desk);
    const at = await middle(approve);
    // The second press comes as soon as there is something else to press there. On a phone the list comes back instead, and it is a second after.
    const again = desk.evaluate(([x, y, most]) => new Promise((done) => {
      const now = () => document.querySelector("#ok-lead-title, #ok-panel-title")?.textContent, before = now();
      let since = null;
      const timer = setInterval(() => {
        const one = document.elementFromPoint(x, y), key = one?.closest("a, button, label")?.textContent.trim() ?? "";
        if (now() !== before) since ??= performance.now();
        if (since === null || (!key && performance.now() - since < most)) return;
        clearInterval(timer);
        one?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y }));
        done([key, Math.round(performance.now() - since)]);
      }, 20);
    }), [...at, touch ? 1_000 : 30_000]);
    await presses(desk, touch, 0, at);
    const [key, ms] = await again;
    await calm(desk);
    if (!touch) assert.equal(key, "Aprobar", "the yes of the other one is under the finger");
    assert.deepEqual([sent, (await waits()).length], [["POST"], 1], `«${key}», ${ms} ms after`);
    // Once it has been read, the same place is for it.
    if (touch) return;
    await reads(desk);
    await desk.mouse.click(...at);
    await panel(desk).waitFor({ state: "detached" });
    assert.deepEqual([sent, (await waits()).length], [["POST", "POST"], 0]);
  });

  open("the keyboard goes on in what has just been read, and closing a form shows what changed behind it", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Quién lleva las llaves?", olga = await as("admin"), desk = olga.page, other = await as("admin"), lines = (word) => Array.from({ length: 30 }, (_, n) => `${word} ${n + 1}.`).join("\n");
    await asks(page, EMPTY, QUESTION);
    await opens(desk, QUESTION);
    await writes(desk, lines("Antes"));
    const one = "/api/bff/v1/requests/" + new URL(desk.url()).searchParams.get("abre").split(":")[1], read = button(panel(desk), "He leído el cambio");
    const change = async (word) => { const { draft } = (await other.api(one)).body.request; assert.equal((await other.api(one + "/draft", "PUT", { draft_id: draft.id, title: "Llaves", text: lines(word) })).status, 200); const again = desk.waitForResponse((answer) => answer.url().endsWith(one)); await desk.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await again; };
    await change("Ahora");
    await read.waitFor();
    await read.focus();
    await desk.keyboard.press("Enter");
    await read.waitFor({ state: "detached" });
    assert.equal(await focused(desk), "Esto es lo que se guardará");
    // From there, Tab goes to what can be done with it.
    await desk.keyboard.press("Tab");
    assert.ok(await panel(desk).evaluate((it) => it.contains(document.activeElement) && document.activeElement.matches("a, button, input")));

    const edit = button(panel(desk), "Cambiar");
    await edit.scrollIntoViewIfNeeded();
    await edit.click();
    await form(desk).locator("textarea").waitFor();
    await change("Después");
    await calm(desk);
    await leaves(desk);
    await closed(desk);
    await read.waitFor();
    const seen = await panel(desk).locator("#ok-changed").evaluate((it) => { const { top, bottom } = it.getBoundingClientRect(); return [top >= 0 && bottom <= innerHeight, document.activeElement === it]; });
    assert.deepEqual(seen, [true, true]);
  });

  open("an answer that is further down is not taken as read until it is in sight", "accounts", async ({ page, as }) => {
    const ASKED = ["¿Dónde se aparca?", "¿Dónde se descarga?"], olga = await as("admin"), id = await client(page, KNOWN), told = () => page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([key]) => key.startsWith("ok:answers-read:"))?.[1] ?? "[]"));
    const made = [];
    for (const question of ASKED) {
      await asks(page, KNOWN, question);
      const { id: one } = (await olga.api("/api/bff/v1/requests")).body.to_answer.find((it) => it.question === question), at = "/api/bff/v1/requests/" + one;
      assert.equal((await olga.api(at + "/draft", "PUT", { draft_id: null, title: question.slice(1, -1), text: Array.from({ length: 40 }, (_, n) => `Paso ${n + 1}.`).join("\n") })).status, 200);
      const { draft, review } = (await olga.api(at)).body.request;
      assert.equal((await olga.api(at + "/approve", "POST", { draft_id: draft.id, known: review.known, choice: "new", text_id: null })).status, 200);
      made.push(one);
    }
    await page.goto(`${demo.address}${LIST}?cliente=${id}`);
    const lines = page.locator("[data-ok-answer]"), mine = (one) => page.locator(`[data-ok-answer="${one}"]`);
    for (const one of made) await mine(one).waitFor({ state: "attached" });
    await page.waitForLoadState("networkidle");
    const inSight = (one) => mine(one).evaluate((it) => { const { top, bottom } = it.getBoundingClientRect(); return top < innerHeight && bottom > 0; }), before = [];
    for (const one of made) before.push(await inSight(one));
    assert.ok(before.includes(false), "one of the two is out of the screen");
    assert.deepEqual(made.map((one, n) => [before[n], before[n]]), await Promise.all(made.map(async (one, n) => [before[n], (await told()).includes(one)])));
    for (const one of made) { await mine(one).scrollIntoViewIfNeeded(); await page.waitForFunction((which) => Object.entries(localStorage).some(([key, value]) => key.startsWith("ok:answers-read:") && value.includes(which)), one); }
    assert.equal(await lines.count() >= 2, true);
  });
});
