// What each agent has done, on the page, in a company with Citas and Tareas: Mateo finds in Mi perfil what his agent read and each change that it
// proposed, and Lucía, who administers, everybody's in the record of Administración. Who has which lines is in tests/agent-record.test.mjs, and
// the texts of a client in tests/agent-reads-page.test.mjs. OIKSYS_SHOTS=<dir> saves how it looks, in the four windows of the design guide.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { agentsOffice, BOOKS, CAFE, grant, HANDED, NEXT } from "../test-support/agents-office.mjs";
import { companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }, { beside: "appointments" }), shots = process.env.OIKSYS_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const { chosenOf, consulted, counted, doubtOf, marksOf, named, shownDays, told } = await import("../public/_frame/v1/agent-record.js"), { readsOf } = await import("../public/_frame/v1/agent-reads.js"), { default: D } = await import("../public/_frame/v1/es-agent-record.js");
const HOUR = 3_600_000, WINDOWS = [[3440, 1409], [1440, 900], [1280, 720]], flat = (text) => text.replace(/\s+/g, " ").trim();

/** What Jorge would find: tasks asked for, one finished, one that nobody said yes to, one that nobody knows about and a copy that stopped half way. */
async function day(t) {
  const f = await agentsOffice(t, start), now = Date.now(), codex = randomUUID();
  const [first] = await f.tasks(), done = await f.prepare(first);
  await f.ok(f.readApp(f.mine, { operation: NEXT, client: BOOKS }));
  assert.deepEqual((await f.decide(done)).parts.map(({ outcome }) => outcome), [["done"]]);
  const old = async (id, moments, own) => { for (const [event, ago] of moments) await f.logged(id, event, now - ago * HOUR, own); };
  await old(randomUUID(), [["prepared", 26], ["expired", 2]]);
  await old(randomUUID(), [["prepared", 29], ["approved", 28.9], ["unknown", 28.8]], { client: f.cafe });
  await old(randomUUID(), [["prepared", 53], ["discarded", 52]], { action: HANDED, receiver: f.adminId, client: f.cafe });
  await f.list(randomUUID(), [["prepared", now - 54 * HOUR], ["approved", now - 53.5 * HOUR]], [[f.books, "done", Array(4).fill("done")], [f.cafe, "stopped", ["done", "done", "unknown", "none"]]]);
  // At noon of yesterday, so that they are of one day at whatever hour this runs.
  const noon = new Date(now); noon.setDate(noon.getDate() - 1); noon.setHours(12, 0, 0, 0);
  await f.read(+noon - HOUR, [f.books, f.cafe]); await f.read(+noon - HOUR / 2, [f.books, f.cafe]);
  await f.db.run("INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, 'Claude Code', $3, '[]', $4)", [f.memberId, f.mine.id, f.cafe, +noon]);
  await f.read(+noon - 3 * HOUR, [f.cafe], { person: f.adminId, connection: codex, program: "Codex" });
  await f.set([grant(f.adminId, "*", "leer", "context"), grant(f.memberId, "*", "leer", "context")]);
  return { ...f, codex };
}

for (const { name, launch, context, wide } of browsers().filter((one) => ["webkit, phone", "chromium, computer"].includes(one.name))) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const shoot = async (page, what) => {
    const { pageWidth, outside } = await page.evaluate(measureOverflow);
    assert.deepEqual([pageWidth <= page.viewportSize().width, outside], [true, []], what + ": nothing goes out on the right");
    if (!shots) return;
    for (const [width, height] of wide ? WINDOWS : [[390, 844]]) for (const mode of ["light", "dark"]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
      await page.emulateMedia({ colorScheme: mode });
      await page.screenshot({ path: `${shots}/${what}-${width}-${mode}.png`, fullPage: !wide });
    }
    await page.setViewportSize(context.viewport);
  };

  /** What a row says: what it is, of whom, who answered and what became of it. */
  const rowsOf = (place) => place.locator(".ok-rec-asked li").evaluateAll((all) => all.map((one) => [".ok-rec-what b", ".ok-rec-of > span:last-child", ".ok-rec-yes b", ".ok-rec-yes small", ".ok-rec-end b"].map((part) => one.querySelector(part).innerText.replace(/\s+/g, " ").trim())));

  test("Mateo finds first what nobody knows, then what his agent consulted and each change as it was, and a client that he loses is not there any more", { timeout: 90_000 }, async (t) => {
    const f = await day(t);
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      await page.goto(origin + "/next/perfil/?ver=registro");
      const part = page.locator(".ok-panel .ok-rec"), lead = part.locator(".ok-rec-lead");
      await part.locator(".ok-rec-asked li").nth(4).waitFor();
      assert.equal(flat(await lead.locator(".ok-rec-say").innerText()), `De una tarea de ${CAFE} no se sabe si se ha terminado`);
      assert.match(flat(await lead.innerText()), /La propuso tu agente Dijiste que sí .+ Buscarla en Plane$/);
      const look = await lead.getByRole("link", { name: "Buscarla en Plane" }).getAttribute("href");
      assert.match(look, /^https:\/\/plane\.example\.test\/demo\/projects\/[0-9a-f-]+\/issues\/[0-9a-f-]+$/);
      const [finished, expired, unknown, refused, copied] = await rowsOf(part);
      assert.deepEqual([finished[0], finished[2], finished[4]], ["Terminar una tarea", "Dijiste que sí", "Hecho"]);
      assert.deepEqual([expired[1], expired[2], expired[3].slice(0, 7), expired[4]], [BOOKS, "Nadie contestó", "Caducó ", "No se hizo"]);
      assert.deepEqual([unknown[1], unknown[2], unknown[4]], [CAFE, "Dijiste que sí", "No se sabe si se hizo"]);
      assert.deepEqual([refused[0], refused[2], refused[4]], ["Pasar una tarea a Lucía Roble", "Dijiste que no", "No se hizo"]);
      assert.deepEqual([copied[0], copied[1], copied[4]], ["Crear 8 tareas", `${BOOKS} y ${CAFE}`, "6 están. 1 no está. De 1 no se sabe"]);
      const arrow = part.locator(".ok-rec-arrow"), card = part.locator(".ok-rec-card");
      await arrow.press("Enter");
      await card.getByText("Esto leíste antes de decir que sí").waitFor();
      assert.equal(await card.locator(".ok-rec-item i").getAttribute("data-mark"), "done");
      assert.equal(await part.getByText("Ya no se guarda lo que decía").count(), 4);
      await arrow.press("Enter");
      assert.equal(await card.count(), 0);
      assert.deepEqual(await part.locator(".ok-rec-asked li").nth(4).locator("i").evaluateAll((all) => all.map((one) => one.dataset.mark)), [...Array(6).fill("done"), "doubt", "none"]);
      await shoot(page, "profile");
      const read = part.locator(".ok-rec-read"), said = read.getByRole("status"), logo = (name) => read.getByRole("button", { name });
      assert.match(flat(await read.innerText()), /Cada logo es un cliente\. Quien administra ve esto mismo\./);
      await logo(new RegExp(`^${CAFE}, (ayer|el ).*la última vez a las \\d\\d:\\d\\d$`)).click();
      assert.match(flat(await said.innerText()), new RegExp(`^Tu agente, en ${CAFE}, .+\\. Lo que sabemos, a las \\d\\d:\\d\\d\\. Tareas, 2 veces, la última a las \\d\\d:\\d\\d\\. Se sabe que preguntó por las tareas de este cliente, no cuáles vio\\.$`));
      assert.doesNotMatch(await part.innerText(), /moldes|Cartel|Codex/, "neither a word of a task nor the agent of somebody else");
      await f.set([grant(f.memberId, [f.books], "leer", "clientes")]);
      await page.reload();
      await part.locator(".ok-rec-asked li").first().waitFor();
      assert.doesNotMatch(await part.innerText(), /Plazuela/);
      assert.equal(await lead.count(), 0, "of a client that they lost nobody asks them anything");
    });
  });

  test("Lucía finds everybody's, looks for a change, opens one agent alone and disconnects it, and a failure does not say that nothing was done", { timeout: 90_000 }, async (t) => {
    const f = await day(t);
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      const calls = [];
      page.on("request", request => { if (request.url().includes("/api/bff/v1/proposal-card")) calls.push(request.url()); });
      await page.goto(origin + "/equipo/?ver=registro");
      const list = page.locator(".ok-list-area"), rows = list.locator(".ok-rec-asked li"), whose = list.locator(".ok-rec-read tbody th .ok-rec-who > span:last-child");
      await list.getByRole("button", { name: "Qué ha hecho cada agente" }).click();
      await rows.nth(4).waitFor();
      assert.equal(await rows.locator(".ok-rec-arrow").count(), 0);
      assert.deepEqual(calls, []);
      assert.match(flat(await list.locator(".ok-rec-lead").innerText()), /La propuso el agente de Mateo Lino Mateo Lino dijo que sí/);
      assert.deepEqual((await whose.locator("button").allInnerTexts()).map(flat), ["El agente de Mateo Lino", "El agente de Lucía Roble"]);
      assert.deepEqual((await rowsOf(list))[0].slice(2, 3), ["Mateo Lino dijo que sí"]);
      await shoot(page, "record");
      await list.getByRole("button", { name: "Sin terminar" }).click();
      assert.deepEqual((await rowsOf(list)).map((one) => one[4]), ["No se sabe si se hizo", "6 están. 1 no está. De 1 no se sabe"]);
      await list.getByRole("button", { name: "Todo", exact: true }).click();
      await list.getByRole("searchbox").fill("lucia plazuela");
      assert.deepEqual((await rowsOf(list)).map((one) => one[0]), ["Pasar una tarea a Lucía Roble"]);
      await list.getByRole("searchbox").fill("nada de esto");
      await list.getByText("Nada con eso.").waitFor();
      await list.getByRole("searchbox").fill("");
      // One alone, with the keyboard: the focus goes with it, and comes back to where it was.
      const theirs = whose.getByRole("button", { name: "El agente de Mateo Lino" }), focused = () => page.evaluate(() => document.activeElement.textContent.trim());
      await theirs.focus();
      await page.keyboard.press("Enter");
      const card = list.locator(".ok-rec-lead.is-one");
      await card.getByRole("button", { name: "Desconectarlo" }).waitFor();
      assert.equal(await focused(), "Todos los agentes");
      assert.match(flat(await card.innerText()), /^.*Todos los agentes El agente de Mateo Lino Programa «Claude Code» Permiso .+ Conectado Desde .+ Entró .+ Desconectarlo Deja de leer y de proponer/);
      assert.equal(await whose.count(), 1);
      await shoot(page, "agent");
      const alone = page.url();
      await page.keyboard.press("Enter");
      await whose.nth(1).waitFor();
      assert.equal(await focused(), "El agente de Mateo Lino");
      await page.goto(alone);
      await card.getByRole("button", { name: "Desconectarlo" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Desconectar" }).click();
      await card.getByText("Ya no está conectado. Lo que hizo sigue aquí.").waitFor();
      assert.equal(await rows.count(), 5);
      // Somebody else's is only theirs, and one that is not there says so, with the way back.
      await page.goto(`${origin}/equipo/?ver=registro&abre=agentes:${f.codex}`);
      await list.getByText("Ahora no se puede saber si sigue conectado.").waitFor();
      assert.deepEqual([await rows.count(), await list.locator(".ok-rec-read td button").count()], [0, 1]);
      await page.goto(`${origin}/equipo/?ver=registro&abre=agentes:${randomUUID()}`);
      await list.getByText("Nada de este agente").waitFor();
      await list.getByRole("button", { name: "Todos los agentes" }).click();
      await rows.nth(4).waitFor();
      await page.route("**/api/admin/agent-reads*", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
      await page.reload();
      await list.getByText("No se ha podido leer qué han hecho los agentes.").waitFor();
    });
  });
});

const AT = "2026-12-30T08:00:00.000Z", client = (own = {}) => ({ id: "cl_1", name: "La oficina", things: 1, made: 0, unknown: 0, ...own });
const asked = (own = {}) => ({ day: "2026-12-30", agent: { id: "a", program: "Codex" }, app: { id: "x", name: "Citas" }, clients: [{ id: "cl_1", name: "La oficina" }], times: 1, last_at: AT, ...own });
const proposed = (own = {}) => ({ id: "c", day: "2026-12-30", agent: { id: "a", program: "Codex" }, app: { id: "x", name: "Citas" }, clients: [client()], change: "x.move@1", purpose: "Mover una cita", href: null, prepared_at: AT, yes_at: null, state: "waiting", at: AT, ...own });
const answer = (lists = {}, own = {}) => readsOf({ status: 200, body: { schema_version: "oiksys.agent-reads.v1", days: 30, total: 0, lines: [], asked: { total: 1, lines: [asked()] }, changes: { total: 1, lines: [proposed()] }, ...lists, ...own } });

test("an answer that is not understood is not that nobody has done anything, and a server of before has only the reads of a client", () => {
  assert.equal(answer().kind, "ready");
  const { asked: _, changes: __, ...before } = { schema_version: "oiksys.agent-reads.v1", total: 0, lines: [], asked: 1, changes: 1 };
  assert.deepEqual([readsOf({ status: 200, body: before }).kind, readsOf({ status: 200, body: before }).changes], ["ready", { lines: [], total: 0 }]);
  for (const own of [{ state: "made up" }, { yes_at: "ayer" }, { clients: [] }, { clients: [client({ made: 2 })] }, { clients: [client({ unknown: null })] }, { app: {} }, { at: null }]) assert.equal(answer({ changes: { total: 1, lines: [proposed(own)] } }).kind, "down", JSON.stringify(own));
  for (const own of [{ times: 0 }, { clients: [] }, { last_at: "" }]) assert.equal(answer({ asked: { total: 1, lines: [asked(own)] } }).kind, "down", JSON.stringify(own));
  assert.equal(answer({ asked: null }).kind, "down");
  assert.equal(answer({ changes: { total: 1, lines: [proposed({ href: "javascript:alert(1)" })] } }).changes.lines[0].href, null);
});

test("what waits of a client that they do not see any more is one more change, without saying whose, and one that is not understood is not that there is none", () => {
  const { clients, href, to, ...own } = proposed(), lost = (more) => ({ ...own, id: "l", state: "waiting", yes_at: null, closed: true, things: 2, at: "2026-12-30T10:00:00.000Z", ...more }), read = (one) => answer({ changes: { total: 1, lines: [proposed()], lost: [one] } });
  const { changes } = read(lost()), [first] = changes.lines;
  assert.deepEqual([changes.total, first.id, first.clients, first.closed, counted(first)], [2, "l", [], true, { things: 2, made: 0, unknown: 0 }]);
  assert.equal(D.yes[told(first).yes.what](null), "Ahora no puedes contestar");
  for (const wrong of [{ things: 0 }, { things: undefined }, { state: "done" }, { agent: null }]) assert.equal(read(lost(wrong)).kind, "down", JSON.stringify(wrong));
});

test("what is only of the person goes with the rest by its day, and one that is not understood is not that there is nothing", () => {
  const app = { id: "canales", name: "Canales" }, read = (own = {}) => ({ day: "2026-12-30", agent: { id: "a", program: "Codex" }, app, read: "canales.channel@1", purpose: "Leer un canal", times: 2, last_at: "2026-12-30T09:00:00.000Z", ...own });
  const sent = (own = {}) => ({ id: "m", day: "2026-12-30", agent: { id: "a", program: "Codex" }, app, change: "canales.say@1", purpose: null, prepared_at: AT, yes_at: AT, state: "unknown", at: "2026-12-30T09:00:00.000Z", ...own });
  const own = (asks = [read()], sends = [sent()], more = {}) => answer({ personal: { asked: { total: asks.length, lines: asks, ...more }, changes: { total: sends.length, lines: sends } } }), all = own();
  assert.deepEqual([all.asked.total, all.changes.total, all.changes.lines.map((one) => [one.id, one.personal])], [2, 2, [["m", true], ["c", undefined]]]);
  assert.deepEqual(all.changes.lines[0].clients, [{ id: "app canales", name: "Canales", program: "canales", things: 1, made: 0, unknown: 1 }]);
  assert.equal(doubtOf(all.changes.lines, Date.parse(AT)).one.id, "m");
  const [cell, other] = consulted(own([read(), read({ read: "canales.people@1", times: 1 })])).rows[0].days.get("2026-12-30");
  assert.deepEqual([cell.client.name, cell.parts.map((one) => [one.purpose, one.times]), other.client.name], ["Canales", [["Leer un canal", 2], ["Leer un canal", 1]], "La oficina"]);
  for (const wrong of [own([read({ read: 1 })]), own([read({ times: 0 })]), own([], [sent({ state: "partly" })]), own([], [sent({ app: {} })]), answer({ personal: null }), answer({ personal: { asked: null } })]) assert.equal(wrong.kind, "down");
  // Where one list is cut the other one ends too.
  const cut = own([read({ last_at: "2026-12-30T07:00:00.000Z" }), read({ day: "2026-12-29", last_at: "2026-12-29T07:00:00.000Z" })], [], { total: 300 });
  assert.deepEqual([cut.asked.total, cut.asked.lines.length, own([read({ last_at: "2026-12-30T09:00:00.000Z" })], [], { total: 300 }).asked.lines.length], [301, 3, 1]);
});

test("who answered and what became of it are said apart, and what is not known is said", () => {
  const says = (state, yes = null, who = null, own = {}) => { const one = told({ state, prepared: AT, yes, at: AT }); return [D.yes[one.yes.what](who), D.result[one.result.what]({ app: "Tareas", change: "x", things: 1, made: 0, unknown: 0, ...own })]; };
  assert.deepEqual(says("waiting"), ["Falta tu sí", "Aún no se ha hecho"]);
  assert.deepEqual(says("waiting", null, "Bea"), ["Falta el sí de Bea", "Aún no se ha hecho"]);
  assert.deepEqual(says("waiting", AT, "Bea"), ["Falta otro sí de Bea", "No se hizo: Tareas no estaba activado para los agentes"]);
  // It waits, and it is not in Inicio: whoever looks cannot answer it now, also if they had said yes before.
  assert.deepEqual([null, AT].map((yes) => D.yes[told({ state: "waiting", closed: true, prepared: AT, yes, at: AT }).yes.what](null)), ["Ahora no puedes contestar", "Ahora no puedes contestar"]);
  assert.deepEqual(says("expired"), ["Nadie contestó", "No se hizo"]);
  assert.deepEqual(says("expired", AT), ["Dijiste que sí", "No se hizo: Tareas no estaba activado para los agentes"]);
  assert.deepEqual(says("withdrawn"), ["Nadie contestó", "No se hizo"]);
  assert.deepEqual(says("discarded", null, ""), ["Alguien sin nombre dijo que no", "No se hizo"]);
  assert.deepEqual(says("doing", AT), ["Dijiste que sí", "Aún no consta si se ha hecho"]);
  assert.deepEqual(says("doing", AT, null, { things: 8, made: 3 }), ["Dijiste que sí", "En marcha: 3 de 8"]);
  assert.deepEqual(says("refused", AT), ["Dijiste que sí", "No se hizo"]);
  assert.deepEqual(says("unknown", AT), ["Dijiste que sí", "No se sabe si se hizo"]);
  assert.deepEqual(says("partly", AT, null, { things: 5, made: 1, unknown: 1 }), ["Dijiste que sí", "1 hecho. 3 sin hacer. De 1 no se sabe"]);
  assert.deepEqual(says("done", AT), ["Dijiste que sí", "Hecho"]);
  assert.equal(told({ state: "waiting", prepared: AT, yes: null, at: AT }).yes.at, "2026-12-31T08:00:00.000Z", "the moment when it will be too late");
  assert.deepEqual(marksOf({ things: 4, made: 2, unknown: 1 }), ["done", "done", "doubt", "none"]);
});

test("a change that this page has no words for has those of its program", () => {
  const [one] = answer().changes.lines, what = (own) => D.what({ ...one, app: one.app.name, things: 1, ...own }), clients = ["La oficina", "Isla Norte"], doubt = (change, count) => D.doubt({ change, clients, count });
  assert.deepEqual([what({}), what({ purpose: null }), what({ change: "appointments.move@1" }), what({ change: "plane-tasks.handover@1", to: "" }), what({ change: "plane-tasks.copy@1", things: 3 }), what({ change: "appointments.make@1" })], ["Mover una cita", "Un cambio en Citas", "Mover una cita", "Pasar una tarea a otra persona", "Crear 3 tareas", "Apuntar una cita"]);
  assert.deepEqual([what({ change: "plane-tasks.finish@2", things: 2 }), what({ change: "plane-tasks.handover@2", to: "Lucía", things: 3 }), doubt("plane-tasks.finish@2", 2)], ["Terminar 2 tareas", "Pasar 3 tareas a Lucía", "De 2 tareas de La oficina e Isla Norte no se sabe si se han terminado"]);
  assert.deepEqual([what({ change: "plane-tasks.reschedule@1" }), what({ change: "plane-tasks.reschedule@1", things: 3 }), doubt("plane-tasks.reschedule@1", 1)], ["Cambiar de día una tarea", "Cambiar de día 3 tareas", "De una tarea de La oficina e Isla Norte no se sabe si ha cambiado de día"]);
  assert.equal(doubt("x.move@1", 1), "De un cambio de La oficina e Isla Norte no se sabe si se ha hecho");
  assert.equal(doubt("plane-tasks.copy@1", 2), "De 2 tareas de La oficina e Isla Norte no se sabe si están en Plane");
});

test("what nobody knows leads for a week, only of the clients where it is", () => {
  const two = [client({ things: 4, made: 4 }), client({ id: "cl_2", name: "Isla Norte", things: 4, made: 2, unknown: 1 })], of = (own) => answer({ changes: { total: 1, lines: [proposed({ state: "partly", yes_at: AT, clients: two, ...own })] } }).changes.lines, DAY = 24 * HOUR;
  const lead = doubtOf(of({}), Date.parse(AT) + 6 * DAY);
  assert.deepEqual([lead.clients.map((one) => one.name), lead.count], [["Isla Norte"], 1]);
  assert.equal(doubtOf(of({}), Date.parse(AT) + 8 * DAY), null, "it is no longer news");
  assert.equal(doubtOf(of({ clients: [client({ things: 4, made: 2 })] }), Date.parse(AT)), null, "what was not done is known");
  assert.equal(doubtOf(of({ state: "done", clients: [client({ made: 1 })] }), Date.parse(AT)), null);
});

const at = (n) => new Date(Date.UTC(2026, 11, n, 8)).toISOString(), on = (n, make, own = {}) => make({ day: at(n).slice(0, 10), last_at: at(n), at: at(n), prepared_at: at(n), ...own });
test("a client is one logo for each day and agent, with the last time, and where one list is cut the other is cut too", () => {
  const all = (total, lines = [30, 29, 28].map((n) => on(n, asked))) => consulted(answer({ asked: { total, lines } }, { total: 1, lines: [{ day: at(20).slice(0, 10), agent: { id: "a", program: "Codex" }, client: client(), known: 1, questions: 0, last_at: at(20) }] }));
  assert.deepEqual([all(3).cut, all(3).days.map((one) => one.slice(8))], [false, ["20", "28", "29", "30"]]);
  assert.deepEqual([all(9).cut, all(9).days.map((one) => one.slice(8))], [true, ["28", "29", "30"]]);
  const other = { id: "cl_2", name: "Isla Norte" }, later = "2026-12-30T09:00:00.000Z", [row] = all(2, [on(30, asked, { clients: [client(), other], last_at: later }), on(30, asked, { times: 2 })]).rows, day30 = row.days.get("2026-12-30");
  assert.deepEqual(day30.map((one) => [one.client.name, one.at, one.parts.map((part) => part.times)]), [["La oficina", later, [3]], ["Isla Norte", later, [1]]]);
});

test("the days go by fives and today is always the last one, also when nothing was read", () => {
  const days = ["20", "21", "22", "25", "26", "28", "29"].map((n) => "2026-12-" + n), shown = (back, own = days) => { const one = shownDays(own, "2026-12-30", 5, back); return [one.days.map((day) => day.slice(8)).join(" "), one.before, one.after]; };
  assert.deepEqual([shown(0), shown(1)], [["25 26 28 29 30", true, false], ["20 21 22 25 26", false, true]]);
  assert.deepEqual([shown(0, []), shown(0, ["2026-12-30"])], [["30", false, false], ["30", false, false]]);
});

test("a search goes by words, without accents, and a filter by what became of it", () => {
  const lines = answer({ changes: { total: 3, lines: [proposed({ id: "a" }), proposed({ id: "b", state: "done", yes_at: AT, clients: [client({ name: "Óptica Nortelia", made: 1 })] }), proposed({ id: "c", state: "expired" })] } }).changes.lines;
  const ids = (tone, text) => chosenOf(lines, { tone, text }, (one) => `${one.purpose} ${one.clients[0].name}`).map((one) => one.id).join("");
  assert.deepEqual([ids("all", ""), ids("open", ""), ids("done", ""), ids("no", ""), ids("all", " nortelia  OPTICA "), ids("no", "optica")], ["abc", "a", "b", "c", "b", ""]);
  assert.deepEqual(counted(lines[1]), { things: 1, made: 1, unknown: 0 });
});

test("only the agents of somebody who has more than one need their own name", () => {
  const of = (id, person) => ({ id, program: "Codex", person: person && { id: person, name: person } });
  assert.deepEqual([...named([of("a", "bea"), of("b", "luis"), of("c", "bea"), of("a", "bea")])], ["a", "c"]);
  assert.deepEqual([...named([of("a", "bea"), of("a", "bea")])], []);
  assert.deepEqual([...named([of("a", null), of("b", null)])], ["a", "b"]);
});
