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
const { stepsOf, daysOf, firstDays } = await import("../public/_frame/v1/agent-record.js"), { readsOf } = await import("../public/_frame/v1/agent-reads.js"), { default: D } = await import("../public/_frame/v1/es-agent-record.js");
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
  await f.read(now - 28 * HOUR, [f.books, f.cafe]); await f.read(now - 27.5 * HOUR, [f.books, f.cafe]);
  await f.db.run("INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, 'Claude Code', $3, '[]', $4)", [f.memberId, f.mine.id, f.cafe, now - 27 * HOUR]);
  await f.read(now - 30 * HOUR, [f.cafe], { person: f.adminId, connection: codex, program: "Codex" });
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

  test("Mateo finds what his agent read and each change as it was, and a client that he loses is not there any more", { timeout: 90_000 }, async (t) => {
    const f = await day(t);
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      await page.goto(origin + "/next/perfil/?ver=agente");
      const part = page.getByRole("region", { name: "Lo que ha hecho" }), changes = async () => (await part.locator(".ok-act").allInnerTexts()).map(flat);
      await part.locator(".ok-act").first().waitFor();
      await shoot(page, "profile-top");
      if (await part.locator("details > summary", { hasText: /día/ }).count()) await part.locator("details > summary", { hasText: /día/ }).click();
      const [finished, expired, unknown, refused, copied] = await changes();
      assert.match(finished, new RegExp(`^Terminar una tarea de (${BOOKS}|${CAFE}) Lo preparó \\d{2}:\\d{2} Dijiste que sí \\d{2}:\\d{2} Hecho \\d{2}:\\d{2}$`));
      assert.match(expired, new RegExp(`^Terminar una tarea de ${BOOKS} Lo preparó .+ Nadie dijo que sí Caducó a las 24 horas .*\\d{2}:\\d{2}$`));
      assert.match(unknown, new RegExp(`^Terminar una tarea de ${CAFE} Lo preparó .+ Dijiste que sí .+ No se sabe si se hizo$`));
      assert.match(refused, new RegExp(`^Pasar a Lucía Roble una tarea de ${CAFE} Lo preparó .+ Dijiste que no .+$`));
      assert.match(copied, new RegExp(`^Copiar una pieza a ${BOOKS} y ${CAFE} .+ A medias: 6 de 8 tareas creadas, y de 1 no se sabe .+ ${BOOKS}: 4 de 4 ${CAFE}: 2 de 4, y de 1 no se sabe$`));
      const text = flat(await part.innerText());
      for (const what of [`Preguntó en Citas por ${BOOKS}`, `Preguntó en Tareas por ${CAFE} y ${BOOKS}, 2 veces`, `Leyó lo que sabemos de ${CAFE}`, "no qué encontró"]) assert.ok(text.includes(what), `${what}\n${text}`);
      assert.doesNotMatch(text, /moldes|Cartel|Codex/, "neither a word of a task nor the agent of somebody else");
      assert.match(await part.locator(".ok-act a").first().getAttribute("href"), /^https:\/\/plane\.example\.test\/demo\/projects\/[0-9a-f-]+\/issues\/[0-9a-f-]+$/);
      await shoot(page, "profile");
      await f.set([grant(f.memberId, [f.books], "leer", "clientes")]);
      await page.reload();
      await part.locator(".ok-act").first().waitFor();
      assert.doesNotMatch(await part.innerText(), /Plazuela/);
    });
  });

  test("Lucía finds everybody's by days and by agents, chooses an agent and a client, and a failure does not say that nothing was done", { timeout: 90_000 }, async (t) => {
    const f = await day(t);
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async ({ page, origin }) => {
      await page.goto(origin + "/equipo/?ver=registro");
      const list = page.locator(".ok-list-area"), agents = async () => (await list.locator(".ok-acts-who").allInnerTexts()).map(flat);
      await list.getByRole("button", { name: "Lo que hacen los agentes" }).click();
      await list.locator(".ok-act").nth(4).waitFor();
      assert.ok((await agents()).some((one) => /El agente de Lucía Roble «Codex»$/.test(one)) && (await agents()).some((one) => /El agente de Mateo Lino «Claude Code»$/.test(one)), JSON.stringify(await agents()));
      assert.match(flat(await list.locator(".ok-act").first().innerText()), /Mateo Lino dijo que sí \d{2}:\d{2} Hecho/);
      await shoot(page, "record");
      await list.getByRole("combobox", { name: "Agente", exact: true }).selectOption({ label: "Lucía Roble: «Codex»" });
      await list.locator(".ok-act").first().waitFor({ state: "detached" });
      assert.deepEqual([(await agents()).length, flat(await list.locator(".ok-acts-reads").innerText()).replace(/ \S+$/, "")], [1, `Preguntó en Tareas por ${CAFE}`]);
      await list.getByRole("combobox", { name: "Cliente", exact: true }).selectOption({ label: BOOKS });
      await list.getByText("Nada de eso en los últimos 30 días.").waitFor();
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

test("the yes, the doing and the result are said one by one, and what is not known is said", () => {
  const says = (state, yes = null, who = null) => stepsOf({ state, prepared: AT, yes, at: AT }).slice(1).map(({ what, mark }) => `${mark}: ${D.steps[what]({ who, app: "Tareas", change: "x", things: 1, made: 0, unknown: 0 })}`);
  assert.deepEqual(says("waiting"), ["wait: Falta tu sí"]);
  assert.deepEqual(says("waiting", null, "Bea"), ["wait: Nadie ha dicho que sí todavía"]);
  assert.deepEqual(says("waiting", AT, "Bea"), ["yes: Bea dijo que sí", "no: No se hizo: Tareas no estaba activado para los agentes", "wait: Falta otro sí"]);
  assert.deepEqual(says("expired"), ["no: Nadie dijo que sí", "no: Caducó a las 24 horas"]);
  assert.deepEqual(says("expired", AT), ["yes: Dijiste que sí", "no: No se hizo: Tareas no estaba activado para los agentes", "no: Caducó a las 24 horas"]);
  assert.deepEqual(says("withdrawn"), ["no: Nadie dijo que sí", "no: Dejó de valer"]);
  assert.deepEqual(says("discarded", null, ""), ["no: Alguien sin nombre dijo que no"]);
  assert.deepEqual(says("doing", AT), ["yes: Dijiste que sí", "wait: Aún no consta si se ha hecho"]);
  assert.deepEqual(says("refused", AT), ["yes: Dijiste que sí", "no: No se hizo"]);
  assert.deepEqual(says("unknown", AT), ["yes: Dijiste que sí", "doubt: No se sabe si se hizo"]);
  assert.deepEqual(says("done", AT), ["yes: Dijiste que sí", "yes: Hecho"]);
});

test("a change that this page has no words for has those of its program", () => {
  const [one] = answer().changes.lines, title = (own) => D.title({ ...one, app: one.app.name, clients: ["La oficina", "Isla Norte"], ...own });
  assert.equal(title({}), "Mover una cita: La oficina e Isla Norte");
  assert.equal(title({ purpose: null }), "Un cambio en Citas: La oficina e Isla Norte");
  assert.equal(title({ change: "appointments.move@1", clients: ["La oficina"] }), "Mover una cita de La oficina");
  assert.equal(title({ change: "plane-tasks.handover@1", to: "" }), "Pasar a otra persona una tarea de La oficina e Isla Norte");
  assert.equal(title({ change: "plane-tasks.handover@2", to: "Lucía", things: 3 }), "Pasar a Lucía 3 tareas de La oficina e Isla Norte");
});

test("where one list is cut the others are cut too, so that no day looks empty when it is not", () => {
  const at = (n) => new Date(Date.UTC(2026, 11, n, 8)).toISOString(), on = (n, make) => make({ day: at(n).slice(0, 10), last_at: at(n), at: at(n), prepared_at: at(n) });
  const some = (total) => daysOf(answer({ asked: { total, lines: [30, 29, 28].map((n) => on(n, asked)) }, changes: { total: 3, lines: [30, 28, 20].map((n) => on(n, proposed)) } }));
  assert.deepEqual([some(3).cut, some(3).days.map((one) => one.day.slice(8))], [false, ["30", "29", "28", "20"]]);
  assert.deepEqual([some(9).cut, some(9).days.map((one) => one.day.slice(8))], [true, ["30", "29", "28"]]);
  assert.deepEqual([[1, 0], [2, 1], [3, 1], [99, 4]].map(([enough]) => firstDays(some(3).days, enough).map((part) => part.length)), [[1, 3], [1, 3], [2, 2], [4, 0]]);
});
