// What an agent did with what is only of its person (docs/contracts/oiksys-agent-reads-v1.md#what-is-only-of-its-person): in the company of
// tests/outside-mcp.test.mjs, Mateo finds that his agent read a channel and what became of each message, and whoever administers finds nothing, not even
// that there is something. The mail is in tests/mail-replies.test.mjs. OIKSYS_SHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { validate } from "../devkit/tests/schema.mjs";
import { companyWithChat, manifest, READ, SAY, talking } from "../test-support/company-with-chat.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after }), shots = process.env.OIKSYS_SHOTS, OWN = "/api/bff/v1/agent-reads", ALL = "/api/admin/agent-reads", HOUR = 3_600_000;
if (shots) await mkdir(shots, { recursive: true });
const { personalAsked, personalChanges } = await import("../src/agent-record.mjs");
const { paths } = JSON.parse(await readFile(new URL("../openapi/bff.v1.json", import.meta.url), "utf8")), schemaOf = (path) => paths[path].get.responses[200].content["application/json"].schema;
const [CHANNEL, MESSAGE] = manifest.agent_operations.map((one) => one.purpose), WORDS = "El cartel está mañana", flat = (text) => text.replace(/\s+/g, " ").trim();

/** Mateo's agent reads twice, once where there is no such channel, and prepares a message for each way it can end. An hour before it read of a client, that Lucía sees too. */
async function morning(t) {
  const f = await talking(t, start), { chat, owner, member, mine, read, prepare, list, approve, ended, permit, db } = f, before = Date.now() - HOUR;
  const { body: client } = await owner.api("/api/admin/client-registry", "POST", { name: "Panadería Sol" });
  await permit(...[owner, member].flatMap(({ id }) => ["clientes", "context"].map((app) => [id, app, "leer"])));
  await db.run("INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, 'Claude Code', $3, '[]', $4)", [member.id, mine.id, client.id, before]);
  chat.write("C01", "nora", "¿Cuándo está el cartel de Reyes?", Date.now() - 60_000);
  assert.deepEqual([(await read(mine, "Obrador Lumbre")).body.status, (await read(mine, "Nóminas")).body.status], ["complete", "no_match"]);
  const send = async (text, decision, fault) => {
    assert.equal((await prepare(mine, "Obrador Lumbre", text)).status, 200);
    const one = (await list()).find(({ state, parts }) => state === "prepared" && parts[0].text === text);
    if (decision === "discard") return member.api("/api/bff/v1/proposals", "POST", { id: one.id, decision });
    if (!decision) return one;
    if (fault) chat.faults = { slack_send_message: fault };
    assert.equal((await approve(one)).status, 200);
    return ended(one.id);
  };
  await send(WORDS + " 1", "approve"); await send(WORDS + " 2", "approve", 403); await send(WORDS + " 3", "discard"); await send(WORDS + " 4", "approve", "cut"); await send(WORDS + " 5");
  const ask = async (who, url) => { const { status, body, text } = await who.api(url); assert.equal(status, 200, text); return body; };
  return { ...f, client, before, own: (search = "") => ask(member, OWN + search), all: (search = "") => ask(owner, ALL + search), ask };
}

test("each one has what their agent did with what is only theirs, and nobody else learns that there is any", { timeout: 120_000 }, async (t) => {
  const f = await morning(t), { mine, member, owner, client } = f, body = await f.own(), { personal } = body, app = { id: "canales", name: "Canales" }, agent = { id: mine.id, program: "Claude Code" };
  validate(body, schemaOf(OWN));
  assert.deepEqual(personal.asked.lines.map(({ day: _, last_at: __, ...one }) => one), [{ agent, app, read: READ, purpose: CHANNEL, times: 2 }]);
  assert.deepEqual(personal.changes.lines.map((one) => [one.change, one.purpose, one.state, one.yes_at !== null]), [
    [SAY, MESSAGE, "waiting", false], [SAY, MESSAGE, "unknown", true], [SAY, MESSAGE, "discarded", false], [SAY, MESSAGE, "refused", true], [SAY, MESSAGE, "done", true]]);
  assert.deepEqual([body.total, body.asked.total, body.changes.total, personal.asked.total, personal.changes.total], [1, 0, 0, 1, 5], "it is apart from what is of a client");
  // Neither where, nor what anybody wrote.
  assert.doesNotMatch(JSON.stringify(body), /Obrador|N[óo]minas|cartel|marta|C01/i);
  const cards = "/api/bff/v1/proposal-card", [waiting, unknown, discarded] = personal.changes.lines;
  const index = await f.ask(member, cards), path = cards + "?id=" + unknown.id, message = await f.ask(member, path);
  assert.deepEqual(validate(index, schemaOf(cards)), []);
  assert.deepEqual(validate(message, schemaOf(cards)), []);
  assert.deepEqual(new Set(index.available), new Set(personal.changes.lines.filter(one => one !== discarded).map(one => one.id)));
  assert.deepEqual([message.decision, message.parts[0].result, message.parts[0].text], ["yes", "unknown", WORDS + " 4"]);
  assert.doesNotMatch(JSON.stringify(message), /C01|seal|target|before|seen/);
  assert.equal((await f.ask(member, cards + "?id=" + waiting.id)).decision, "unanswered");
  assert.equal((await owner.api(path)).status, 404);

  // Whoever administers has what is of the client, with the moment of that, and nothing that says that there is more.
  const everybody = await f.all(), seen = new Date(f.before).toISOString();
  validate(everybody, schemaOf(ALL));
  for (const all of [everybody, await f.all("?agent=" + mine.id), await f.all("?client=" + client.id)]) {
    assert.doesNotMatch(JSON.stringify(all), /personal|canales/i);
    assert.deepEqual([all.total, all.asked.total, all.changes.total, all.agents.map((one) => [one.id, one.last_at])], [1, 0, 0, [[mine.id, seen]]]);
  }
  // Nor in the record of what they themselves did, that is only of them.
  assert.deepEqual((await f.ask(owner, OWN)).personal, { asked: { total: 0, lines: [] }, changes: { total: 0, lines: [] } });
  assert.equal((await member.api(ALL)).status, 403);

  // Of one client there is nothing personal, and of another agent there is nothing.
  const none = { asked: { total: 0, lines: [] }, changes: { total: 0, lines: [] } };
  assert.deepEqual([(await f.own("?client=" + client.id)).personal, (await f.own("?agent=" + client.id.replace(/.*/, "00000000-0000-4000-8000-000000000000"))).personal], [none, none]);
  assert.deepEqual((await f.own("?agent=" + mine.id)).personal, personal);

  // It already happened: it stays when the agent is disconnected and when the program is taken away from them.
  assert.equal((await member.api("/api/bff/v1/agents/" + mine.id, "DELETE")).status, 200);
  const { version } = (await owner.api("/api/admin/permisos")).body;
  assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes: ["leer", "escribir"].map((action) => ({ kind: "persona", user_id: member.id, app: "canales", action, clients: null })) })).status, 200);
  // What was waiting for their yes is not in Inicio any more, and that is said.
  personal.changes.lines[0].closed = true;
  assert.deepEqual((await f.own()).personal, personal);
});

test("what is of a client, or of a program that is not installed, is never taken for something personal", () => {
  const read = { person: "p", agent: "a", at: 0, day: "2026-12-30", times: 1, clients: "[]" }, change = { id: "c", state: "waiting", prepared: 0, yes: null, at: 0 }, part = { client_id: null, things: 1, over: false, made: 0, unknown: 0, at: null };
  assert.deepEqual(personalAsked([{ ...read, operation: READ, clients: '["cl_a"]' }, ...["mail.written-by@1", "plane-tasks.mine@1", "oiksys.search@1"].map((operation) => ({ ...read, operation }))]), []);
  assert.deepEqual(personalChanges([{ ...change, action: SAY }, { ...change, action: SAY, parts: [] }, { ...change, action: SAY, parts: [part, { ...part, client_id: "cl_a" }] }, { ...change, action: "mail.reply@1", parts: [part] }]), []);
  // One of a version that the card has no more is still of its person.
  assert.deepEqual([personalAsked([{ ...read, operation: "canales.channel@7" }]).length, personalChanges([{ ...change, action: "canales.say@7", parts: [part] }]).length], [1, 1]);
});

for (const { name, launch, context, wide } of browsers().filter((one) => ["webkit, phone", "chromium, computer"].includes(one.name))) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const shoot = async (page, what) => {
    const { pageWidth, outside } = await page.evaluate(measureOverflow);
    assert.deepEqual([pageWidth <= page.viewportSize().width, outside], [true, []], what + ": nothing goes out on the right");
    if (!shots) return;
    for (const [width, height] of wide ? [[3440, 1409], [1440, 900]] : [[390, 844]]) for (const mode of ["light", "dark"]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
      await page.emulateMedia({ colorScheme: mode });
      await page.screenshot({ path: `${shots}/${what}-${width}-${mode}.png`, fullPage: !wide });
    }
    await page.setViewportSize(context.viewport);
  };

  test("Mateo finds first the message that nobody knows about, then each one and what his agent read, and Lucía finds only what is of a client", { timeout: 150_000 }, async (t) => {
    const f = await morning(t);
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      await page.goto(origin + "/next/perfil/?ver=registro");
      const part = page.locator(".ok-panel .ok-rec"), rows = part.locator(".ok-rec-asked li"), lead = part.locator(".ok-rec-lead"), textsOf = async (all) => (await all.allInnerTexts()).map(flat);
      await rows.nth(4).waitFor();
      assert.equal(flat(await lead.locator(".ok-rec-say").innerText()), "De un mensaje de Canales no se sabe si salió");
      assert.match(flat(await lead.innerText()), /Lo preparó tu agente Dijiste que sí .+ No se volverá a enviar\. Compruébalo en Canales\.$/);
      assert.deepEqual(await textsOf(rows.locator(".ok-rec-what b")), Array(5).fill("Enviar un mensaje"));
      assert.deepEqual(await textsOf(rows.locator(".ok-rec-of > span:last-child")), Array(5).fill("Canales Solo lo ves tú"));
      assert.deepEqual(await textsOf(rows.locator(".ok-rec-yes b")), ["Falta tu sí", "Dijiste que sí", "Dijiste que no", "Dijiste que sí", "Dijiste que sí"]);
      assert.deepEqual(await textsOf(rows.locator(".ok-rec-end > b")), ["Aún no ha salido", "No se sabe si salió", "No enviado", "No enviado", "Enviado"]);
      const arrow = i => rows.nth(i).locator(".ok-rec-arrow"), card = part.locator(".ok-rec-card");
      await arrow(0).waitFor();
      assert.equal(await arrow(2).count(), 0);
      assert.match(await rows.nth(2).innerText(), /Ya no se guarda lo que decía/);
      await arrow(0).press("Enter");
      await card.getByText("Esto proponía, y nadie lo contestó").waitFor();
      assert.equal(await card.locator(".ok-rec-words").textContent(), WORDS + " 5");
      await rows.nth(1).locator(".ok-rec-what b").click();
      await card.getByText("Esto leíste antes de decir que sí").waitFor();
      assert.equal(await card.locator(".ok-rec-words").textContent(), WORDS + " 4");
      assert.equal(await arrow(0).getAttribute("aria-expanded"), "false");
      assert.equal(await card.locator("button, textarea, input").count(), 0);
      await arrow(1).press("Escape");
      assert.equal(await card.count(), 0);
      // Chromium can count a tap on a different row or page as the previous press. Only a repeat on this row is ignored.
      await arrow(0).dispatchEvent("click", { detail: 2 });
      await arrow(0).dispatchEvent("click", { detail: 3 });
      await card.getByText("Esto proponía, y nadie lo contestó").waitFor();
      await arrow(0).press("Escape");
      const read = part.locator(".ok-rec-read"), said = read.getByRole("status");
      assert.match(flat(await read.locator("header").innerText()), /Cada logo es un cliente, y quien administra también lo ve\. Cada icono es algo solo tuyo, y quien administra no lo ve\.$/);
      await read.getByRole("button", { name: /^Panadería Sol, / }).click();
      assert.match(flat(await said.innerText()), /^Tu agente, en Panadería Sol, .+ Lo que sabemos, a las /);
      await read.getByRole("button", { name: /^Canales, hoy, / }).press("Enter");
      assert.match(flat(await said.innerText()), /^Tu agente, en Canales, hoy\. Leer lo que se ha dicho .+, 2 veces, la última a las \d\d:\d\d\. Se sabe que lo pidió, no si leyó algo\.$/);
      await shoot(page, "own");
      await part.getByRole("searchbox").fill("mensaje canales");
      assert.equal(await rows.count(), 5);
    });
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      await page.goto(origin + "/equipo/?ver=registro");
      const list = page.locator(".ok-list-area");
      await list.getByRole("button", { name: "Qué ha hecho cada agente" }).click();
      await list.getByRole("button", { name: /^Panadería Sol, / }).waitFor();
      assert.equal(await list.locator(".ok-rec td button").count(), 1);
      assert.doesNotMatch(await list.innerText(), /Canales|mensaje|Solo lo ves tú/);
    });
  });
});
