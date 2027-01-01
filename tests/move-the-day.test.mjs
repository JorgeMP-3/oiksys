// «Pásame la más urgente al lunes» (docs/contracts/oiksys-proposals-v1.md, «Another day»): the agent of Mateo prepares it, he reads each task with the day that
// it has and the new one, and says yes once. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, at, FINISH, grant, MOVE, work } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { task, uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });
const ended = ({ state }) => state === "ended", MONDAY = "2027-01-04", TODAY = "2027-01-01";
const found = (plane, item) => { const [project, id] = item.split("."); return plane.projects[project].tasks.find((one) => one.id === id); };
const changes = (plane) => plane.asked.filter(({ method }) => method !== "GET").map(({ method, key, text }) => [method, key, JSON.parse(text)]);
const listed = async (who) => Object.fromEntries((await who.api("/api/tareas/v1/lista")).body.items.map(({ id, due }) => [id, due]));
/** The tasks of Mateo, and three more in the first client that somebody will touch after he has read the list. */
function tasks() {
  const all = work();
  for (const [n, name] of [[74, "Fotos del patio"], [75, "Cerrar el presupuesto"], [76, "Vallas del solar"]]) all[bookshop].tasks.push(task(n, { name, assignees: [memberThere], state: "En curso", target_date: TODAY }));
  return all;
}

test("replacing a task with its namesake changes the number on the card and only that task moves", { timeout: 90_000 }, async (t) => {
  const projects = work(), project = projects[bookshop];
  project.short = "OBRA";
  const twin = (id, created) => task(id, { created, name: "Enviar el informe", assignees: [memberThere], target_date: TODAY });
  project.tasks.push(twin(91, 12), twin(92, 13));
  const { company, member, agent, lists, decide, until } = await agency(t, start, { projects, hold: 400 }), { plane } = company;
  const prepare = (id, more) => company.prepare(agent, { tasks: [{ item: at(bookshop, id), due: MONDAY }] }, MOVE, more);
  const first = await prepare(91);
  assert.equal(first.status, 200);
  assert.doesNotMatch(JSON.stringify(first.body), /OBRA|notes/);
  const [before] = await lists();
  assert.equal((await prepare(92, { replaces: before.id })).status, 200);
  const [after] = await lists();
  assert.equal(before.id, after.id);
  assert.deepEqual([before, after].map(card => card.parts[0].items[0]), [12, 13].map(n => ({
    title: "Enviar el informe", who: [], due: MONDAY, was: TODAY, labels: [], notes: [`OBRA-${n} en Plane`],
  })));
  assert.equal(plane.asked.filter(({ path }) => path.includes("/work-items/")).length, 2, "one read per card, no search by name");
  assert.equal((await decide(member, before, "approve")).status, 409);
  assert.deepEqual(changes(plane), []);
  assert.equal((await decide(member, after, "approve")).status, 200);
  assert.equal((await until(ended)).parts[0].state, "done");
  assert.deepEqual([91, 92].map(id => found(plane, at(bookshop, id)).target_date), [TODAY, MONDAY]);
  assert.deepEqual(changes(plane), [["PATCH", "plane_api_mateo", { target_date: MONDAY }]]);
});

test("a task whose Plane number is unavailable gets no ambiguous card", async t => {
  const { company, agent, lists } = await agency(t, start, { projects: work() });
  for (const short of ["", "  ", "OBRA\u202e"]) {
    company.plane.projects[bookshop].short = short;
    const asked = await company.prepare(agent, { tasks: [{ item: at(bookshop, 70), due: MONDAY }] }, MOVE);
    assert.deepEqual([asked.status, await lists(), changes(company.plane)], [503, [], []]);
  }
});

test("each task is read with its client, its day and the new one, one yes moves them, and what has changed meanwhile is left and says why", { timeout: 120_000 }, async (t) => {
  const { company, member, a, b, agent, lists, decide, until } = await agency(t, start, { projects: tasks() }), { plane } = company;
  const items = [at(bookshop, 70), at(bookshop, 71), at(bookshop, 72), at(bookshop, 74), at(bookshop, 75), at(bookshop, 76), at(cafe, 80)], [first, none, shared, other, over, gone, second] = items;
  const asked = await company.prepare(agent, { tasks: items.map((item) => ({ item, due: MONDAY })) }, MOVE);
  assert.deepEqual([asked.status, asked.body.things, asked.body.subject], [200, 7, "Medir el alero"], JSON.stringify(asked.body));
  assert.equal(changes(plane).length, 0, "preparing changes nothing");
  const [one] = await lists();
  const line = (number, title, was, note = " en Plane") => ({ title, who: [], due: MONDAY, was, labels: [], notes: [number + note] });
  assert.deepEqual(one.parts.map(({ client, items: [item] }) => [client.id, item]), [[a, line("P301-70", "Medir el alero", "2027-01-08")], [a, line("P301-71", "Pedir la chapa", null)],
    [a, line("P301-72", "Fotos de la obra", null, " · Nuevo día para todos")],
    [a, line("P301-74", "Fotos del patio", TODAY)], [a, line("P301-75", "Cerrar el presupuesto", TODAY)], [a, line("P301-76", "Vallas del solar", TODAY)], [b, line("P302-80", "Llamar al perito", null)]]);
  // After he has read it: one gets another day, one is finished and one is given to somebody else.
  const moved = (item, more) => Object.assign(found(plane, item), { updated_at: "2026-12-31T09:00:00.000000Z", ...more });
  moved(other, { target_date: "2027-01-02" }); moved(over, { state: "Hecha" }); moved(gone, { assignees: [ownerThere] });
  assert.equal((await decide(member, one, "approve")).status, 200);
  const end = await until(ended);
  assert.deepEqual(end.parts.map(({ state, reason, outcome }) => [state, reason, outcome[0]]),
    [["done", null, "done"], ["done", null, "done"], ["done", null, "done"], ["stopped", "other_day", "none"], ["stopped", "is_over", "none"], ["stopped", "not_theirs", "none"], ["done", null, "done"]]);
  // Only the day leaves, with the key of Mateo, and of nobody else anything changes.
  assert.deepEqual(changes(plane), Array(4).fill(["PATCH", "plane_api_mateo", { target_date: MONDAY }]));
  assert.deepEqual(items.map((item) => found(plane, item).target_date), [MONDAY, MONDAY, MONDAY, "2027-01-02", TODAY, TODAY, MONDAY]);
  assert.deepEqual([found(plane, shared).assignees, found(plane, first).state, found(plane, first).name], [[memberThere, ownerThere], "En curso", "Medir el alero"]);
  const his = await listed(member);
  assert.deepEqual([his[first], his[none], his[second], his[other], his[gone]], [MONDAY, MONDAY, MONDAY, "2027-01-02", undefined], "«Mis tareas» says the new day");
  const home = (await member.api("/api/tareas/v1/inicio")).body.items.find(({ id }) => id === first);
  assert.equal(home.due, MONDAY, "and so does Inicio");
  // What he read stays in Mi perfil, with both days.
  const card = (await member.api("/api/bff/v1/proposal-card?id=" + one.id)).body;
  assert.deepEqual(card.parts.slice(0, 2).map(({ items: [{ title, was, due, result }] }) => [title, was, due, result]), [["Medir el alero", "2027-01-08", MONDAY, "done"], ["Pedir la chapa", null, MONDAY, "done"]]);
});

test("nothing is prepared for a task that is not theirs, is over or has that day already, nor to take a day away or to put an hour", { timeout: 90_000 }, async (t) => {
  const { company, member, a, agent, set, lists } = await agency(t, start, { projects: tasks() }), one = (item, due = MONDAY) => ({ item, due });
  const said = async (...all) => { const { status, body } = await company.prepare(agent, { tasks: all }, MOVE); return [status, body.error?.code, body.reason ?? body.field ?? null].join(" "); };
  // Somebody else's, one that is not there, and the identifier of something that is not a task, as a piece of Campañas.
  assert.deepEqual([await said(one(at(bookshop, 73))), await said(one(at(bookshop, 999))), await said(one(at(uuid(3, 9), 70))), await said(one(uuid(7, 70)))], ["409 refused not_theirs", "409 refused not_theirs", "404 not_found ", "400 invalid_request tasks.0.item"]);
  assert.deepEqual([await said(one(at(cafe, 81))), await said(one(at(bookshop, 70), "2027-01-08")), await said(one(at(bookshop, 70)), one(at(bookshop, 70), "2027-01-05"))], ["409 refused is_over", "409 refused same_day", "409 refused repeated"]);
  for (const due of [null, "", "2027-01-04T10:00", "2027-02-30", "lunes"]) assert.equal(await said(one(at(bookshop, 70), due)), "400 invalid_request tasks.0.due", String(due));
  assert.equal(await said({ item: at(bookshop, 70) }), "400 invalid_request tasks.0.due");
  // One wrong one, and nothing is prepared of the others.
  assert.equal(await said(one(at(bookshop, 70)), one(at(bookshop, 73))), "409 refused not_theirs");
  await set([grant(member.id, [a], "terminar")]);
  assert.deepEqual([await said(one(at(bookshop, 70)), one(at(cafe, 80))), await said(one(at(bookshop, 70)))], ["409 refused no_permission", "200  "]);
  assert.equal((await lists()).length, 1);
  // A permission that is taken away meanwhile hides what waits.
  await set([{ ...grant(member.id, [], "terminar"), clients: [] }]);
  assert.deepEqual([await lists(), changes(company.plane)], [[], []]);
});

test("its line in the permissions of the agent is its own: the one of finishing does not give it", { timeout: 90_000 }, async (t) => {
  const { company, member, agent } = await agency(t, start, { projects: tasks() });
  const mine = async () => (await member.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === agent.id).proposals, line = (await mine()).find(({ id }) => id === MOVE);
  assert.deepEqual([line.purpose, line.allowed], ["Preparar un cambio de día de tareas mías", true]);
  assert.equal((await member.api(`/api/bff/v1/agents/${agent.id}/proposals/${line.stamp}`, "DELETE")).status, 200);
  const sent = (operation, more) => company.prepare(agent, { tasks: [{ item: at(bookshop, 70), ...more }] }, operation);
  const refused = await sent(MOVE, { due: MONDAY });
  assert.deepEqual([refused.status, refused.body.reason, refused.body.purpose], [404, "not_allowed", line.purpose]);
  assert.equal((await sent(FINISH)).status, 200);
});

test("an answer that is lost is looked for and the day is sent once, and the one that somebody puts right after it stays", { timeout: 120_000 }, async (t) => {
  const { company, member, agent, lists, decide, until } = await agency(t, start, { projects: tasks() }), { plane } = company, [first, second] = [at(bookshop, 70), at(bookshop, 74)];
  // Both are saved and nobody hears it. Of the second one, somebody puts another day before anybody has looked again.
  plane.fault = ({ method, path }) => {
    if (method !== "PATCH") return null;
    if (path.includes(uuid(7, 74))) setTimeout(() => Object.assign(found(plane, second), { target_date: "2027-01-07", updated_at: "2027-01-01T11:00:00.000000Z" }), 300);
    return "lost";
  };
  assert.equal((await company.prepare(agent, { tasks: [first, second].map((item) => ({ item, due: MONDAY })) }, MOVE)).status, 200);
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  const end = await until(ended);
  assert.deepEqual(end.parts.map(({ state, reason, outcome }) => [state, reason, outcome]), [["done", null, ["done"]], ["stopped", "other_day", ["unknown"]]]);
  assert.deepEqual([[first, second].map((item) => found(plane, item).target_date), changes(plane).length], [[MONDAY, "2027-01-07"], 2]);
});
