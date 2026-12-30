// What the agents have read of a client, in the example company (docs/contracts/oiksys-agent-reads-v1.md): Bea, of Cuentas, finds it in Mi perfil
// and in the page of the client, and Olga, who administers, in the record of Administración, by agent and by client. On a phone and on a computer. Who has which lines is
// in tests/agent-reads.test.mjs, and what the agents did in the applications in tests/agent-record-page.test.mjs. AGENTS_SCREENSHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import D from "../public/_frame/v1/es-agent-record.js";
import K from "../public/_frame/v1/es-context.js";
import W from "../public/_frame/v1/es-work.js";
import { everybodysAt, quoted, readsOf, twins } from "../public/_frame/v1/agent-reads.js";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { OWNER } from "../test-support/tools.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const captures = process.env.AGENTS_SCREENSHOTS;
if (captures) await mkdir(captures, { recursive: true });
const flat = (text) => text.replace(/\s+/g, " ").trim();

for (const { name, launch, context } of browsers().filter((one) => ["webkit, phone", "chromium, computer"].includes(one.name))) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, samples: false, names: { [OWNER]: "Olga Ejemplo" } }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, path, ready, use) => test(what, { timeout: 90_000 }, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));
  const look = async (page, what) => {
    const { pageWidth, outside } = await page.evaluate(measureOverflow);
    assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], what + ": nothing goes out on the right");
    if (captures) for (const colorScheme of ["light", "dark"]) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-reads-${what}-${colorScheme}.png`), fullPage: true }); }
  };

  open("Bea finds what her agent read, of which client and when, and that whoever administers sees it too", "/next/perfil/?rol=accounts", ".ok-list-area:not([aria-busy]) .ok-row-main", async ({ page, origin }) => {
    await page.locator(".ok-row-main", { hasText: "Tu agente" }).filter({ hasText: "1 conectado" }).click();
    const part = page.getByRole("region", { name: "Lo que ha hecho" });
    await part.waitFor();
    const lines = (await part.locator(".ok-acts-reads > li").allInnerTexts()).map(flat);
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^Leyó lo que sabemos de Panadería Calamiga, 3 veces La última, \d{2}:\d{2}$/);
    assert.match(lines[1], /^Leyó lo que sabemos de Óptica Nortelia y una pregunta La última, 11:24$/);
    assert.match(lines[2], /^Leyó lo que sabemos de Hotel Cala Surna, 2 veces/);
    assert.deepEqual([(await part.locator(".ok-acts-who > span:last-child").allInnerTexts()).map(flat), flat(await part.locator("h3").nth(1).innerText()).slice(0, 5)], [["«Claude Code»"], "Hoy, "], "the agent is named once, while it is the same");
    assert.match(await part.innerText(), /Quien administra también lo ve\./);
    await look(page, "bea");
    // It is of the portal: with the connector down it is there, and a failure of its own does not say that nothing was read.
    await page.route("**/api/bff/v1/agents", (route) => route.fulfill({ status: 503, json: { error: { code: "agents_unavailable" } } }));
    await page.reload();
    await part.locator(".ok-acts-reads > li").first().waitFor();
    await page.route("**/api/bff/v1/agent-reads", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
    await page.reload();
    await part.getByText("No se ha podido leer qué ha hecho tu agente.").waitFor();
    await page.unrouteAll();
    await part.getByRole("button", { name: "Reintentar" }).click();
    await part.locator(".ok-acts-reads > li").nth(2).waitFor();
    // Somebody of Estudio, who has no agent and reads nothing of a client, is told nothing.
    await page.goto(origin + "/next/perfil/?ver=agente&rol=studio");
    await page.locator(".ok-panel .ok-note").first().waitFor();
    assert.equal(await part.count(), 0);
  });

  open("in the page of the bakery, under what is known of it, Bea sees that her agent read it today and at what time", "/next/clientes/?rol=accounts", ".ok-client", async ({ page, origin }) => {
    const known = page.locator('[data-block="context"]'), line = known.getByText(/^Tu agente «/), client = (name) => page.locator(".ok-client a", { hasText: name }).click();
    await client("Panadería Calamiga");
    await line.waitFor();
    // Nobody has written of it in this company yet.
    assert.match(flat(await line.innerText()), /^Tu agente «Claude Code» miró aquí hoy a las \d{2}:\d{2}\. Todo lo que ha leído$/);
    assert.equal(await known.locator(":scope > *").last().innerText(), await line.innerText(), "it goes under what is known");
    const address = page.url();
    await look(page, "bakery");
    // What fails is said in its own line, and what is known stays.
    await page.route("**/api/bff/v1/agent-reads?*", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
    await page.reload();
    await known.getByText("No se ha podido leer si tu agente ha leído esto.").waitFor();
    assert.equal(await known.getByText("Aún no hay nada escrito").count(), 1);
    assert.equal(await page.locator(".ok-now.is-lacking").count(), 0, "nothing of the client is missing");
    await page.unrouteAll();
    await known.getByRole("button", { name: "Reintentar" }).click();
    await line.waitFor();
    await known.getByRole("link", { name: "Todo lo que ha leído" }).click();
    await page.getByRole("region", { name: "Lo que ha hecho" }).locator("li").first().waitFor();
    // Olga reads the same page, and her agents have read nothing: whose agent it was is only in the record.
    await page.goto(origin + "/next/clientes/" + new URL(address).search + "&rol=admin");
    await known.locator(".ok-known-first").waitFor();
    await page.waitForLoadState("networkidle");
    assert.equal(await line.count(), 0);
  });

  open("Olga finds everybody's apart from the changes, chooses an agent and a client, and comes back", "/equipo/?ver=registro&rol=admin", ".adm-entry", async ({ page }) => {
    const list = page.locator(".ok-list-area"), acts = list.locator(".ok-acts-of"), lines = async () => (await acts.evaluateAll((all) => all.map((one) => `${one.querySelector(".ok-acts-who > span:last-child").innerText}: ${[...one.querySelectorAll(".ok-acts-reads > li > span")].map((read) => read.innerText).join(". ")}`))).map(flat), pressed = () => list.locator('.adm-lists [aria-pressed="true"]').innerText();
    assert.equal(await pressed(), "Cambios");
    assert.deepEqual(await lines(), [], "the changes are alone");
    await list.getByRole("button", { name: "Lo que hacen los agentes" }).click();
    await list.getByRole("combobox", { name: "Agente", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Lo que hacen los agentes", "the button keeps the focus");
    assert.deepEqual(await lines(), ["El agente de Bea Ejemplo «Claude Code»: Leyó lo que sabemos de Panadería Calamiga, 3 veces", "El agente de Luis Pardo «ChatGPT»: Leyó lo que sabemos de Hotel Cala Surna, 2 veces",
      "El agente de Bea Ejemplo «Claude Code»: Leyó lo que sabemos de Óptica Nortelia y una pregunta", "El agente de Bea Ejemplo «Claude Code»: Leyó lo que sabemos de Hotel Cala Surna, 2 veces", "El agente de Luis Pardo «Codex»: Leyó lo que sabemos de Panadería Calamiga"]);
    assert.match(await list.locator(".ok-acts h3").first().innerText(), /^Hoy, /);
    assert.match(await list.innerText(), /solo de los clientes que tú puedes ver en cada aplicación/);
    await look(page, "olga");
    await list.getByRole("combobox", { name: "Cliente", exact: true }).selectOption({ label: "Panadería Calamiga" });
    await acts.nth(2).waitFor({ state: "detached" });
    assert.deepEqual((await lines()).map((one) => one.match(/«.+»/)[0]), ["«Claude Code»", "«Codex»"]);
    await list.getByRole("combobox", { name: "Agente", exact: true }).selectOption({ label: "Luis Pardo: «ChatGPT»" });
    await list.getByText("Nada de eso en los últimos 30 días.").waitFor();
    await list.getByRole("combobox", { name: "Cliente", exact: true }).selectOption({ label: "Cualquier cliente" });
    await acts.filter({ hasText: "Hotel Cala Surna" }).waitFor();
    await page.reload();
    await acts.nth(4).waitFor();
    assert.equal(await pressed(), "Lo que hacen los agentes", "a refresh leads to the same list");
    await list.getByRole("button", { name: "Cambios" }).click();
    await list.getByRole("combobox", { name: "Agente", exact: true }).waitFor({ state: "detached" });
    await page.goBack();
    await list.getByRole("combobox", { name: "Agente", exact: true }).waitFor();
    await page.route("**/api/admin/agent-reads*", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
    await page.reload();
    await list.getByText("No se ha podido leer qué han hecho los agentes.").waitFor();
  });
});

const line = (own = {}) => ({ day: "2026-12-30", agent: { id: "a", program: "Claude Code" }, client: { id: "cl_1", name: "La oficina" }, known: 1, questions: 0, last_at: "2026-12-30T08:00:00.000Z", person: { id: "p", display_name: "Bea" }, ...own });
const body = (own = {}) => ({ schema_version: "oiksys.agent-reads.v1", days: 30, total: 1, lines: [line()], agents: [{ id: "a", program: "Claude Code", person: { id: "p", display_name: "Bea" }, last_at: "2026-12-30T08:00:00.000Z" }], clients: [{ id: "cl_1", name: "La oficina" }], ...own });

test("an answer that is not understood is not that nobody has read anything", () => {
  assert.equal(readsOf({ status: 200, body: body() }).kind, "ready");
  for (const read of [null, { status: 0 }, { status: 503, body: {} }, { status: 200, body: {} }, { status: 200, body: body({ total: null }) }, { status: 200, body: body({ clients: [{}] }) },
    ...[{ known: 0 }, { known: "1" }, { day: "ayer" }, { last_at: null }, { agent: {} }, { client: { id: "cl_1" } }].map((own) => ({ status: 200, body: body({ lines: [line(own)] }) }))]) assert.equal(readsOf(read).kind, "down", JSON.stringify(read));
  for (const status of [403, 404]) assert.equal(readsOf({ status }).kind, "hidden");
});

test("a line says which of the two things was read and how many times", () => {
  assert.equal(D.known("La oficina", 1), "Leyó lo que sabemos de La oficina");
  assert.equal(D.both("La oficina", 3, 1), "Leyó lo que sabemos de La oficina, 3 veces, y una pregunta");
  assert.equal(D.both("La oficina", 1, 2), "Leyó lo que sabemos de La oficina y preguntas, 2 veces");
  assert.equal(D.questions("La oficina", 1), "Leyó una pregunta sobre La oficina");
  assert.equal(D.questions("La oficina", 4), "Leyó preguntas sobre La oficina, 4 veces");
  assert.equal(D.of(""), "El agente de alguien sin nombre");
});

test("a name cannot close its quotes, and one that nobody can see says so", () => {
  const named = (program) => quoted(readsOf({ status: 200, body: body({ lines: [line({ agent: { id: "a", program } })] }) }).lines[0].agent.program);
  assert.equal(named("Codex», de Luis, leyó «algo"), "«Codex', de Luis, leyó 'algo»");
  assert.equal(named("Codex≫ y 《otro》"), "«Codex' y 'otro'»");
  assert.equal(named("\u200b"), "«Programa sin nombre»");
});

test("under what is known of a client it says what the agent read last, and never that it read a text that is not there", () => {
  const says = (own, written = true) => K.agent.read("«Codex»", line(own), "hoy a las 09:26", written);
  assert.equal(says({ known: 3 }), "Tu agente «Codex» leyó lo que había aquí hoy a las 09:26.");
  assert.equal(says({}, false), "Tu agente «Codex» miró aquí hoy a las 09:26.");
  assert.equal(says({ questions: 1 }), "Tu agente «Codex» leyó lo que había aquí y una pregunta. La última vez, hoy a las 09:26.");
  assert.equal(says({ questions: 2 }, false), "Tu agente «Codex» miró aquí y leyó preguntas. La última vez, hoy a las 09:26.");
  assert.equal(says({ known: 0, questions: 1 }), "Tu agente «Codex» leyó una pregunta de este cliente hoy a las 09:26.");
  assert.equal(says({ known: 0, questions: 2 }, false), "Tu agente «Codex» leyó preguntas de este cliente. La última vez, hoy a las 09:26.");
});

test("two agents of one person with the same name are told apart by since when they are there, or by a number", () => {
  const bea = { id: "p", name: "Bea" }, codex = (id, person = bea) => ({ id, program: "Codex", person }), other = { id: "x", program: "Claude Code", person: bea };
  const told = (agents, since) => Object.fromEntries([...twins(agents, since && ((id) => since[id]))].map(([id, own]) => [id, W.agentName("«Codex»", own)]));
  assert.deepEqual(told([codex("a"), codex("a"), other]), {}, "the same one twice is one");
  assert.deepEqual(told([codex("a"), codex("b", { id: "q", name: "Luis" })]), {}, "of two people, their names are enough");
  assert.deepEqual(told([codex("b"), codex("a"), other]), { a: "«Codex» (n.º 1)", b: "«Codex» (n.º 2)" });
  assert.deepEqual(told([codex("b"), codex("a")], { a: "ayer, 10:00", b: "hoy, 09:00" }), { a: "«Codex», conectado ayer, 10:00", b: "«Codex», conectado hoy, 09:00" });
  assert.deepEqual(told([codex("b"), codex("a")], { a: "hoy, 09:00", b: "hoy, 09:00" }), { a: "«Codex», conectado hoy, 09:00 (n.º 1)", b: "«Codex», conectado hoy, 09:00 (n.º 2)" });
  assert.deepEqual(told([codex("b"), codex("a")], { b: "hoy, 09:00" }), { a: "«Codex» (n.º 1)", b: "«Codex», conectado hoy, 09:00 (n.º 2)" });
  assert.deepEqual(told([codex("a", { id: "p", name: "" }), codex("b", { id: "q", name: "" })]), { a: "«Codex» (n.º 1)", b: "«Codex» (n.º 2)" }, "of two people without a name too");
  assert.equal(W.agentName("«Codex»"), "«Codex»");
});

test("the address has only what was chosen", () => {
  assert.deepEqual([everybodysAt({ agent: "", client: "" }), everybodysAt({ agent: "a", client: "cl_1" })], ["/api/admin/agent-reads", "/api/admin/agent-reads?agent=a&client=cl_1"]);
});
