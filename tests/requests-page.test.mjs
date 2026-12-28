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
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const LIST = "/next/clientes/", HOME = "/next/", ENGINES = browsers().filter(({ name }) => ["webkit, phone", "chromium, computer"].includes(name));
// When to give up, and not how long it should take: the whole suite runs several of these at once.
const LIMIT = 240_000;
const folder = await tempDir({ after }, "requests-page-"), EMPTY = "Hotel Cala Surna", KNOWN = "Óptica Nortelia";

const button = (at, name, exact = true) => at.getByRole("button", { name, exact }), form = (page) => page.locator(".ok-ask"), closed = (page) => form(page).waitFor({ state: "detached" });
const block = (page) => page.locator('[data-block="context"]'), panel = (page) => page.locator(".ok-panel.is-request"), row = (page, question) => page.locator(".ok-list-area .ok-row", { hasText: question });
const leaves = (page) => page.locator(".ok-ask-end").getByRole("button", { name: "Cerrar" }).click();
const focused = (page) => page.evaluate(() => document.activeElement?.textContent ?? "");

for (const { name, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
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
    page.setDefaultTimeout(20_000);
    await page.addLocatorHandler(page.locator(".is-late button"), (late) => late.click());
    await page.goto(`${demo.address}${LIST}?rol=${role}`);
    await page.locator(".ok-client").first().waitFor();
    return { page, api: apiOf(page) };
  }
  async function client(page, called) {
    if (!page.url().includes(LIST)) await page.goto(demo.address + LIST);
    if (!page.url().includes("cliente=")) await page.locator(".ok-client a", { hasText: called }).click();
    await page.waitForURL(/cliente=/);
    return new URL(page.url()).searchParams.get("cliente");
  }
  async function asks(page, called, question, whom = "Olga Ejemplo") {
    const id = await client(page, called);
    await block(page).getByRole("button", { name: /^(Preguntar|Preguntar otra cosa|Seguir escribiendo)$/ }).click();
    await form(page).locator("textarea").fill(question);
    await form(page).getByRole("radio", { name: whom }).check();
    await button(form(page), "Preguntar").click();
    await closed(page);
    await block(page).locator(".ok-asked", { hasText: question }).waitFor();
    return id;
  }
  async function opens(page, question) {
    await page.goto(demo.address + HOME);
    await row(page, question).locator(".ok-row-main").click();
    await panel(page).getByRole("heading", { level: 2, name: question }).waitFor();
    // Until it has been read there is nothing to do with it.
    await panel(page).getByText("Bea Ejemplo, hoy a las").waitFor();
  }
  async function writes(page, text, title) {
    await button(panel(page), "Escribir la respuesta").click();
    if (title) await form(page).locator("input").fill(title);
    await form(page).locator("textarea").fill(text);
    await button(form(page), "Ver cómo queda").click();
    await closed(page);
    await button(panel(page), "Aprobar").waitFor();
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
    assert.match(await row(olga.page, QUESTION).innerText(), new RegExp(`${EMPTY}.*Pregunta Bea Ejemplo`, "s"));
    await opens(olga.page, QUESTION);
    await writes(olga.page, ANSWER);
    const kept = panel(olga.page).locator(".ok-kept-text"), approve = button(panel(olga.page), "Aprobar");
    assert.equal(await focused(olga.page), "Esto es lo que se guardará");
    assert.deepEqual([await kept.locator("b").innerText(), await kept.locator("p").innerText()], [QUESTION, ANSWER]);
    // Bea, Olga, Luis and León read what is known of that client.
    await panel(olga.page).getByText(`Quedará en «Lo que sabemos» de ${EMPTY}, confirmado con tu nombre. Hoy lo pueden leer 4 personas.`).waitFor();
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
    assert.deepEqual([await row(olga.page, QUESTION).count(), await panel(olga.page).count()], [0, 0]);

    await page.goto(`${demo.address}${HOME}?ver=llegado`);
    const told = row(page, QUESTION);
    assert.match(await told.innerText(), /Contesta Olga Ejemplo/);
    await told.locator(".ok-row-main").click();
    await panel(page).getByText(/^Contestó Olga Ejemplo, hoy a las /).waitFor();
    assert.equal(await panel(page).locator(".ok-known-text").innerText(), ANSWER);
    await page.goBack();
    await panel(page).waitFor({ state: "detached" });
    await page.locator(".ok-list-area[aria-busy=false]").waitFor();
    assert.equal(await row(page, QUESTION).count(), 0, "read, it goes with the ones that were seen");
    await client(page, EMPTY);
    await block(page).getByText(`Contesta a tu pregunta: «${QUESTION}»`).waitFor();
    assert.match(await block(page).locator(".ok-known").innerText(), /Confirmado\s+No\. A 30 días, por transferencia\.\nA 45 ya lo pidieron\.\s+Lo escribió Olga Ejemplo, .+ Lo confirmó Olga Ejemplo, /);
    await nothing(id);
  });

  open("with something already written, whoever approves says where it goes, and nothing is chosen for them", "accounts", async ({ page, as }) => {
    const QUESTION = "¿Cómo paga ahora?", olga = await as("admin"), id = await asks(page, KNOWN, QUESTION), at = `/api/bff/v1/clients/${id}/context`;
    const texts = async () => (await olga.api(at)).body.texts.map(({ title, text }) => [title, text]);
    for (const [title, text] of [["Cómo paga", "A 30 días."], ["Quién decide", "Elena, la dueña."]]) assert.equal((await olga.api(`${at}/${crypto.randomUUID()}`, "PUT", { version: 0, title, text })).status, 200);
    await opens(olga.page, QUESTION);
    // What is written comes first: it may be enough.
    assert.deepEqual(await panel(olga.page).locator(".ok-known-before b").allInnerTexts(), ["Cómo paga", "Quién decide"]);
    await writes(olga.page, "A 45 días desde enero.", "Cómo paga");
    const where = panel(olga.page).getByRole("radio");
    assert.deepEqual([await where.count(), await panel(olga.page).getByRole("radio", { checked: true }).count()], [3, 0]);
    await button(panel(olga.page), "Aprobar").click();
    await panel(olga.page).getByText("Elige dónde va.").waitFor();
    await panel(olga.page).getByRole("radio", { name: /En lugar de «Cómo paga»\s*Ahora dice: A 30 días\./ }).check();
    // Somebody else writes meanwhile: it is read again before anything is approved.
    assert.equal((await olga.api(`${at}/${crypto.randomUUID()}`, "PUT", { version: 0, title: "Horario", text: "Cierra en agosto." })).status, 200);
    await button(panel(olga.page), "Aprobar").click();
    await panel(olga.page).getByText(/^Mientras lo mirabas ha cambiado/).waitFor();
    assert.deepEqual([await where.count(), await panel(olga.page).getByRole("radio", { checked: true }).count(), (await texts()).length], [4, 0, 3]);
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
    await form(olga.page).getByText(/^Esta pregunta ya no está pendiente\./).waitFor();
    assert.equal(await form(olga.page).locator("textarea").inputValue(), "La encargada.");
    await leaves(olga.page);
    await olga.page.getByText("Esto ya no está pendiente. Puede que alguien lo haya resuelto.").waitFor();
    assert.deepEqual([await panel(olga.page).count(), await row(olga.page, QUESTION).count()], [0, 0]);
  });
});
