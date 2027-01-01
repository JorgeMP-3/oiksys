// The same portal, applications and invented Plane as in agent-home.test.mjs. A single company, with the clocks of Madrid.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { bookshop, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { task } from "../test-support/invented-plane.mjs";

const closers = [], together = { after: close => closers.push(close) }, start = await companyWithApplications(together);
const { activityDates } = await import("../src/agent-activity.mjs");
const { readsOf } = await import("../public/_frame/v1/agent-reads.js");
const { saidOf } = await import("../public/_frame/v1/agent-record.js");
const ID = "oiksys-activity.read@1", BOOKS = "Librería Papel de Río", BAKERY = "Obrador Lumbre", TASKS = "Tareas de Plane";
let f, mine, other, activity, book, bakery, project;
const ask = (filter = {}, agent = mine) => f.wire.ask(agent, "app-reads/v1/activity", { filter });
const read = async filter => f.ok(await ask(filter));
const stored = () => f.db.query("SELECT clients FROM oiksys_app_reads WHERE operation=$1 ORDER BY at", [ID]);
before(async () => {
  f = await agencyWithAgents(together, start, { hold: 0 });
  book = f.clients[BOOKS]; bakery = f.clients[BAKERY]; project = f.plane.projects[bookshop];
  await f.give("marta", [book, bakery], "clientes.leer");
  await f.give("marta", [book], "plane-tasks.leer");
  await f.give("luis", "*", "mcp.leer", "mcp.editar");
  await f.give("luis", [bakery], "clientes.leer", "appointments.leer", "appointments.editar");
  mine = await f.connect("marta", []); other = await f.connect("luis", ["appointments.make@1"]);
  activity = (await f.lines("marta", mine)).reads.find(row => row.id === ID);
});
after(async () => { for (const close of closers.reverse()) await close(); });

test("Monday to Sunday, including a change of year. Only a period or two real dates and unambiguous options", () => {
  assert.deepEqual(activityDates({ period: "week" }, "2027-01-03"), { from: "2026-12-28", to: "2027-01-03", others: false, limit: 50 });
  assert.deepEqual(activityDates({ period: "yesterday" }, "2027-01-01"), { from: "2026-12-31", to: "2026-12-31", others: false, limit: 50 });
  for (const filter of [null, [], { from_date: "2026-01-01" }, { to_date: "2026-01-01" }, { from_date: "2026-02-29", to_date: "2026-03-01" },
    { from_date: "2026-10-25", to_date: "2026-10-24" }, { period: "today", from_date: "2026-10-25", to_date: "2026-10-25" },
    { period: "tomorrow" }, { request_words: "yes" }, { limit: 0 }, { limit: 51 }, { client: "a\u200bb" }, { other_agents: "all" }, { person: "Luis" }]) {
    assert.throws(() => activityDates(filter, "2027-01-03"), { status: 400 });
  }
});

test("only an administrator can opt in, separately, on this connection. The internal sources never appear in read_app", async () => {
  assert.equal(activity.allowed, false);
  assert.ok(!(await f.lines("luis", other)).reads.some(row => row.id === ID));
  assert.equal((await f.api.luis(`/api/bff/v1/agents/${other.id}/reads/${activity.stamp}`, "PUT")).status, 404);
  assert.equal((await ask({}, other)).status, 403);
  assert.equal((await ask()).status, 404);
  assert.equal((await ask({ limit: 0 })).status, 400);
  await f.consent(mine, activity.purpose);
  assert.deepEqual(await stored(), []);
  assert.doesNotMatch(JSON.stringify(f.ok(await f.wire.ask(mine, "app-reads/v1/list"))), /\.activity@1/);
  assert.equal((await f.wire.ask(mine, "app-reads/v1/read", { operation: "plane-tasks.activity@1" })).status, 404);
  assert.equal((await ask({ client: "Inexistente" })).body.reason, "no_client");
});

test("what the client page and Registro say today. The preparation and the yes go with the outcome", async () => {
  project.tasks = [task(86, { name: "Escaparate", state: "Hecha", completed_at: new Date().toISOString(), assignees: [memberThere] })];
  const date = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  f.ok(await f.wire.ask(other, "proposals/v1/prepare", { operation: "appointments.make@1",
    input: { client: BAKERY, date, time: "17:30", reason: "Palabras de la propuesta" } }));
  const own = async body => f.ok(await f.api.luis("/api/bff/v1/proposals", body && "POST", body));
  const { proposals: [one] } = await own();
  await own({ id: one.id, decision: "approve", seen: one.seen });
  for (const end = Date.now() + 15000; (await own()).proposals.some(row => row.state !== "ended");) {
    assert.ok(Date.now() < end);
    await new Promise(done => setTimeout(done, 100));
  }
  const id = randomUUID(), tomorrow = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  f.visits.make({ id, client: book, time: "09:00", date: tomorrow, reason: "Ilustraciones de enero" }, f.people.marta);
  f.visits.cancel({ id, revision: 0 }, f.people.marta);
  const [{ id: area }] = f.ok(await f.api.marta("/api/bff/v1/clients/" + bakery + "/request-areas")).areas;
  f.ok(await f.api.marta("/api/bff/v1/requests/" + randomUUID(), "PUT", { client_id: bakery, area, question: "Palabras de una petición", about: null }));
  const today = await read();
  assert.deepEqual([today.failed, today.from_date, today.to_date, today.time_zone], [[], f.visits.today(), f.visits.today(), "Europe/Madrid"]);
  assert.ok(today.lines.some(row => row.action === "Anuló" && row.for_day === tomorrow && row.url === "/citas/?item=" + id));
  assert.ok(today.lines.some(row => row.action === "Envió una petición" && row.client.id === bakery));
  assert.doesNotMatch(JSON.stringify(today), /Palabras de/);
  assert.ok(today.lines.some(row => row.title === "Cuentos a media tarde" && row.action === "Aprobó" && row.url.startsWith("/campanas/?item=")));
  assert.ok(today.lines.some(row => row.title === "Cartel de Reyes" && row.action === "Subió" && row.by === "Nora Vidal"));
  assert.ok(today.lines.some(row => row.title === "Historia del roscón" && row.action === "Pidió cambios en" && row.by === "Bea Soto"));
  assert.ok(today.lines.some(row => row.title === "Escaparate" && row.assigned_to[0] === "Luis" && row.by === undefined));
  assert.ok(today.lines.every(row => row.url && (!row.client || [book, bakery].includes(row.client.id))));
  assert.ok(today.lines.some(row => row.source === "Registro"));
  const screen = f.ok(await f.api.marta("/api/admin/agent-reads")).changes.lines.find(row => row.id === one.id);
  await f.db.run(`INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at)
    VALUES ($1,$2,'Personal','mail.read@1','[]',$3)`, [other.person_id, other.id, Date.now()]);
  const others = await read({ other_agents: true });
  assert.deepEqual(others.lines.map(row => row.action), ["Hecho"]);
  assert.deepEqual([others.lines[0].prepared_at, others.lines[0].approved_at, others.lines[0].at], [screen.prepared_at, screen.yes_at, screen.at]);
  assert.ok(others.lines.every(row => row.client.id === bakery && row.agent === screen.agent.program && row.by === screen.person.display_name && row.url.includes(other.id)));
  assert.doesNotMatch(JSON.stringify(others), /Personal|Palabras de la propuesta|times|things|total|known|mailto:/);
  assert.deepEqual(JSON.parse((await stored()).at(-1).clients), [bakery]);
  const limited = await read({ limit: 1, period: "week", client: "lúmbre" });
  assert.deepEqual([limited.lines.length, limited.more, limited.client.id], [1, true, bakery]);
  assert.ok(limited.omitted.some(row => row.source === "Peticiones" && row.count === 1));
});

test("a prepared handover has the same title as Registro, with the size and recipient but no task names", async () => {
  const operation = "plane-tasks.handover@2", to = "Marta Roble";
  await f.give("luis", [book, bakery], "clientes.leer");
  await f.give("luis", [book], "plane-tasks.leer", "plane-tasks.pasar");
  const agent = await f.connect("luis", [operation]), admin = await f.connect("marta", [activity.purpose]);
  const tasks = ["Revisar el catálogo", "Pedir los marcapáginas", "Montar el escaparate"].map((name, i) =>
    task(90 + i, { name, assignees: [memberThere] }));
  project.tasks.push(...tasks);
  const input = { tasks: tasks.map(({ id }) => ({ item: bookshop + "." + id, to })) };
  const prepared = f.ok(await f.wire.ask(agent, "proposals/v1/prepare", { operation, input }));
  const record = readsOf(await f.api.marta("/api/admin/agent-reads")).changes.lines.find(row => row.id === prepared.id);
  const title = saidOf(record, at => at).what;
  assert.equal(title, "Pasar 3 tareas a Marta Roble");
  const today = f.ok(await ask({}, admin));
  const line = today.lines.find(row => row.url.includes(agent.id) && row.action === "Preparó");
  assert.equal(line.title, title);
  assert.equal(line.section, "waiting");
  for (const { name } of tasks) assert.ok(!JSON.stringify(line).includes(name));
});

test("the 23-hour Sunday in Madrid. Go on after a closed task and a whole page. A Plane guest has a partial view", async () => {
  const filter = { from_date: "2026-03-29", to_date: "2026-03-29", client: book };
  const closed = (n, completed_at, more) => task(n, { state: "Hecha", completed_at, ...more });
  project.tasks = [...Array.from({ length: 270 }, (_, i) => closed(i + 10, "2026-03-28T22:59:59Z")),
    closed(301, "2026-03-28T23:00:00Z", { created_by: ownerThere }), closed(302, "2026-03-29T21:59:59Z"),
    closed(303, "2026-03-29T22:00:00Z"), closed(304, "2026-03-29T13:00:00Z", { state: "Cancelada" }), task(305)];
  const only = body => body.lines.filter(row => row.source === TASKS).map(row => row.title);
  const all = await read(filter);
  assert.deepEqual(only(all), ["Tarea 302", "Tarea 301"]);
  assert.ok(!all.partial.some(name => name.includes(TASKS)));
  project.members[ownerThere] = 5;
  const guest = await read(filter);
  assert.deepEqual(only(guest), ["Tarea 301"]);
  assert.ok(guest.partial.some(name => name.includes(TASKS) && name.includes(BOOKS)));
  project.members[ownerThere] = 20;
});

test("one failed source, another with the wrong client, and a disabled program each say so. No release after a cut", async () => {
  await f.turn("agent_program.appointments", false);
  f.wire.gateway = async url => url.includes("/campanas/") ? new Response("", { status: 503 }) : Response.json({
    operation: "plane-tasks.activity@1", partial: false, more: false, unread: [], items: [
      { client: bakery, title: "Not visible", at: Date.now(), id: bookshop + "." + task(5).id, short: "QA-5", assignees: [] }] });
  const result = await read();
  assert.deepEqual(result.disabled, ["Citas"]);
  assert.deepEqual(result.failed.sort(), ["Campañas", TASKS]);
  assert.ok(result.lines.length);
  assert.doesNotMatch(JSON.stringify(result), /Not visible/);
  const before = await stored();
  await f.turn("agent_program.appointments", true);
  f.wire.gateway = async (url, options) => {
    const response = await fetch(url, options);
    if (url.includes("/campanas/")) await f.consent(mine, activity.purpose, "DELETE");
    return response;
  };
  assert.equal((await ask()).status, 404);
  assert.deepEqual(await stored(), before);
  await f.consent(mine, activity.purpose);
  await f.turn("agent_program.oiksys-activity", false);
  assert.equal((await ask()).status, 409);
});
