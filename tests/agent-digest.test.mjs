// The same closing report with and without permission for the words of a request.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { bookshop } from "../test-support/company-with-tasks.mjs";
import { task } from "../test-support/invented-plane.mjs";

const closers = [], together = { after: close => closers.push(close) }, start = await companyWithApplications(together);
const BAKERY = "Obrador Lumbre", HIDDEN = "Cocinas Brizal";
let f, mine, other, bakery, book, hidden;
const ask = (filter = {}, agent = mine) => f.wire.ask(agent, "app-reads/v1/activity", { filter });
const read = async filter => f.ok(await ask(filter));

before(async () => {
  f = await agencyWithAgents(together, start);
  bakery = f.clients[BAKERY]; book = f.clients["Librería Papel de Río"]; hidden = f.clients[HIDDEN];
  await f.give("marta", [book, bakery, hidden], "clientes.leer");
  await f.give("luis", "*", "mcp.leer", "mcp.editar");
  await f.give("luis", [book, bakery, hidden], "clientes.leer", "context.leer", "context.editar", "context.confirmar");
  mine = await f.connect("marta", []);
  other = await f.connect("luis", []);
  const permission = (await f.lines("marta", mine)).reads.find(row => row.id === "oiksys-activity.read@1");
  await f.consent(mine, permission.purpose);
});
after(async () => { for (const close of closers.reverse()) await close(); });

test("forty later discards cannot displace three deliveries, even with identical titles and times", async () => {
  const yesterday = Date.parse(f.visits.today()) - 12 * 3600_000;
  const change = async (client, events) => {
    const id = randomUUID();
    for (const [event, at] of events) await f.db.run(`INSERT INTO oiksys_task_proposal_log
      (proposal_id, person_id, connection_id, program, action, client_id, item, revision, event, at)
      VALUES ($1,$2,$3,'Claude Code','plane-tasks.finish@1',$4,$5,'r',$6,$7)`,
    [id, other.person_id, other.id, client, bookshop + "." + task(5).id, event, at]);
  };
  for (let i = 0; i < 3; i++) await change(book, [["prepared", yesterday], ["approved", yesterday + 1], ["done", yesterday + 2]]);
  for (let i = 0; i < 40; i++) await change(book, [["prepared", yesterday], ["discarded", yesterday + 3]]);
  await change(bakery, [["prepared", yesterday], ["discarded", yesterday + 3]]);
  await change(book, [["prepared", yesterday + 4], ["discarded", Date.now()]]);
  const filter = { period: "yesterday", client: book };
  const full = await read(filter);
  assert.deepEqual(full.failed, []);
  assert.deepEqual(full.lines.map(row => row.action), ["Hecho", "Hecho", "Hecho", "Preparó"]);
  assert.equal(full.lines.at(-1).section, "waiting");
  assert.deepEqual(full.discarded, { count: 40, url: "/equipo/?ver=registro" });
  assert.equal(full.more, false);
  assert.deepEqual(full.omitted, []);
  const few = await read({ ...filter, limit: 3 });
  assert.deepEqual(few.lines.map(row => row.action), ["Hecho", "Hecho", "Hecho"]);
  assert.deepEqual(few.omitted, [{ source: "Qué ha hecho cada agente", count: 1 }]);
  assert.equal(few.discarded.count, 40);
  // A busy setup day used to give a false impression that the earlier work was missing too.
  await f.db.run(`INSERT INTO settings_audit (actor_id, key, new_value, changed_at)
    SELECT $1, 'sample', 'true', $2::bigint + n FROM generate_series(1, 167) n`, [mine.person_id, yesterday]);
  const whole = await read({ period: "yesterday" });
  assert.deepEqual(whole.failed, []);
  assert.equal(whole.more, false);
  assert.equal(whole.discarded.count, 41);
  assert.equal(whole.lines.filter(row => row.action === "Hecho").length, 3);
  assert.equal(whole.lines.at(-1).section, "administration");
  const changes = whole.lines.filter(row => row.action === "Cambios de configuración");
  assert.equal(changes.length, 1);
  assert.equal(changes[0].count, 167);
  assert.equal(changes[0].by, undefined);
  const cut = await read({ period: "yesterday", limit: 3 });
  const events = whole.lines.filter(row => row.source === "Registro").reduce((total, row) => total + (row.count ?? 1), 0);
  assert.equal(cut.omitted.find(row => row.source === "Registro").count, events);
});

test("one request, one line with its approved answer. Only this connection's my_requests permission opens the words", async () => {
  async function answered(client, question, title, text) {
    const path = "/api/bff/v1/requests/" + randomUUID();
    f.ok(await f.api.marta(path, "PUT", { client_id: client, area: "member", question, about: null }));
    const { request } = f.ok(await f.api.luis(path + "/draft", "PUT", { draft_id: null, title, text }));
    return f.ok(await f.api.luis(path + "/approve", "POST", { choice: "new", text_id: null, known: request.review.known, draft_id: request.draft.id })).request;
  }
  const question = "¿Qué día cerramos el horario de enero con la imprenta?", answer = "El día 4, lunes. Lo mando yo a las diez.";
  const one = await answered(bakery, question, "Horario de enero", answer);
  await answered(hidden, "¿Qué se entrega el sábado?", "Secreto del sábado", "Entregamos el folleto.");
  await answered(book, "¿Lo tiene Cocinas Brizal?", "Otra respuesta", "Cocinas Brizal lo tiene.");
  const pending = randomUUID(), words = "¿Hasta cuándo se puede encargar el roscón? " + "Con más detalles. ".repeat(10);
  f.ok(await f.api.luis("/api/bff/v1/requests/" + pending, "PUT", { client_id: book, area: "admin", question: words, about: null }));
  await f.give("marta", [book, bakery], "clientes.leer");
  const visible = { request_words: true };
  assert.equal((await ask(visible, other)).status, 403);
  const closed = await read(visible);
  const line = closed.lines.find(row => row.area && row.client.id === bakery);
  assert.equal(line.action, "Contestó una petición");
  assert.doesNotMatch(JSON.stringify(closed), /horario de enero|sábado|folleto|Lo mando yo|Cocinas Brizal|Con más detalles/i);
  mine.areas.context = "write";
  mine.areas.mcp = "read";
  assert.doesNotMatch(JSON.stringify(await read(visible)), /horario de enero|Lo mando yo/i);
  mine.areas.mcp = "write";
  assert.doesNotMatch(JSON.stringify(await read({})), /horario de enero|Lo mando yo/i);
  const full = await read(visible);
  assert.deepEqual(full.failed, []);
  const rows = full.lines.filter(row => row.area && row.client.id === bakery);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].question, rows[0].answer, rows[0].asked_by, rows[0].by], [question, answer, "Marta Roble", "Luis Pardo"]);
  assert.equal(full.lines.filter(row => row.url.includes(one.answer.text.id)).length, 1);
  const waiting = full.lines.find(row => row.question?.includes("encargar el roscón"));
  assert.deepEqual([waiting.section, waiting.asked_by, waiting.question, waiting.answer], ["waiting", "Luis Pardo", words.slice(0, 179) + "…", undefined]);
  assert.doesNotMatch(JSON.stringify(full), /sábado|folleto|Cocinas Brizal|Horario de enero|Otra respuesta/);
  const log = await f.db.query("SELECT request_id FROM oiksys_request_log WHERE connection=$1 AND action='read'", [mine.id]);
  assert.deepEqual(log.map(row => row.request_id).sort(), [one.id, pending].sort());
  const seen = await f.db.query("SELECT versions FROM oiksys_context_reads WHERE connection_id=$1 AND client_id=$2", [mine.id, bakery]);
  assert.equal(seen.flatMap(row => JSON.parse(row.versions)).filter(([id]) => id === one.answer.text.id).length, 1);
  const path = "/api/bff/v1/clients/" + bakery + "/context/" + one.answer.text.id;
  f.ok(await f.api.marta(path, "PUT", { version: 1, title: "Horario de febrero", text: "Abrimos más tarde." }));
  const edited = await read({ ...visible, client: bakery });
  assert.equal(edited.lines.find(row => row.question === question).answer, answer);
  assert.equal(edited.lines.find(row => row.title === "Horario de febrero").section, "waiting");
  f.ok(await f.api.marta(path + "/confirm", "POST", { version: 2 }));
  const confirmed = await read({ ...visible, client: bakery });
  assert.equal(confirmed.lines.find(row => row.question === question).answer, undefined);
  assert.doesNotMatch(JSON.stringify(confirmed), /Lo mando yo|Abrimos más tarde/);
  assert.deepEqual(confirmed.lines.filter(row => row.title === "Horario de febrero").map(row => [row.action, row.written_by]), [["Confirmó", "Marta Roble"]]);
});

test("the agent taking back its own proposal is distinct from its person discarding it", async () => {
  const operation = "appointments.make@1", date = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
  const agent = await f.connect("luis", [operation]);
  const { id } = f.ok(await f.wire.ask(agent, "proposals/v1/prepare", { operation,
    input: { client: BAKERY, date, time: "16:30", reason: "Solo para quien decide" } }));
  f.ok(await f.wire.ask(agent, "proposals/v1/withdraw", { change: id }));
  const result = await read({ client: bakery });
  const rows = result.lines.filter(row => row.url.includes(agent.id));
  assert.deepEqual(rows.map(row => [row.action, row.section]), [["Lo retiró su agente", "unfulfilled"]]);
  assert.equal(result.discarded, undefined);
  assert.doesNotMatch(JSON.stringify(result), /Solo para quien decide/);
});
