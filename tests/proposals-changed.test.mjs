// An agent changes what it prepared, or takes it back, while nobody has said yes (docs/contracts/oiksys-proposals-v1.md, «Changing it and taking it back»). The portal, Tareas, its way out
// and an invented Plane are the real ones of an installation. With a letter, and what its agent reads of it in Inicio, in tests/mail-changed.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { agency, at, FINISH, GIVE, HAND, people, work } from "../test-support/agency.mjs";
import { bookshop, companyWithTasks } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after }), limit = { timeout: 120_000 }, LIST = "/api/bff/v1/proposals", UNSENT = "/api/bff/v1/unsent";
// The words of the page, that read the installation as the portal does.
const { changeRows, whyIn, withdrawnIn } = await import("../public/_frame/v1/proposals-model.js"), { kindOf } = await import("../public/_frame/v1/es-proposals.js");
const code = ({ status, body }) => [status, body.error?.code ?? body.error ?? null, body.became ?? body.reason ?? body.field ?? null], CHANGED = [409, "changed", null], NO_CHANGE = [404, "not_found", "no_change"];
const good = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body; };
const logOf = async (db, id) => (await db.query("SELECT event, reason FROM oiksys_proposal_log WHERE proposal_id=$1 AND part_id IS NULL ORDER BY id", [id])).map(({ event, reason }) => [event, reason].filter(Boolean).join(" "));

test("after a yes nothing is changed nor taken back, also in its seconds, and only whoever prepared it does either", limit, async (t) => {
  const { company, wire, agent, member, owner, connect, lists } = await agency(t, start, { projects: work(), hold: 60_000 }), other = await connect(owner, people[0]);
  const finish = (input = {}, more = {}, who = agent) => company.prepare(who, { tasks: [{ item: at(bookshop, 70) }], ...input }, FINISH, more);
  const { id } = good(await finish()), [old] = await lists(), decide = (one, decision) => member.api(LIST, "POST", { id: one.id, decision, ...(decision === "approve" ? { seen: one.seen } : decision === "discard" ? { at: one.at } : {}) });
  // Another agent, of the same person or of somebody else, and one that is of nobody: it is not there. What is not a name is not read.
  const second = Object.assign(await wire.connect(company.db, member.id), { areas: { ...agent.areas, mcp: "write" } });
  for (const who of [other, second]) assert.deepEqual(code(await company.withdraw(who, id)), NO_CHANGE);
  assert.deepEqual([code(await company.withdraw(agent, randomUUID())), code(await company.withdraw(agent, "x")), code(await company.withdraw(agent, id, { more: 1 }))], [NO_CHANGE, [400, "invalid_request", "change"], [400, "invalid_request", null]]);
  assert.deepEqual([code(await finish({}, { replaces: randomUUID() })), code(await finish({}, { replaces: null })), code(await finish({ tasks: [{ item: at(bookshop, 71) }] }, { replaces: id }, other))], [NO_CHANGE, [400, "invalid_request", "replaces"], NO_CHANGE]);
  assert.deepEqual(await lists(), [old]);

  // «Mejor no la des por hecha: pásasela a Lucía»: another change in the place of that one.
  const given = good(await company.prepare(agent, { tasks: [{ item: at(bookshop, 70), to: "Lucía Roble" }] }, HAND, { replaces: id })), [now, ...others] = await lists();
  assert.deepEqual([given.id, now.operation, others, code(await decide(old, "approve"))], [id, HAND, [], CHANGED]);

  // In the six seconds of a yes, and when it is taken back and waits again.
  good(await decide(now, "approve"));
  const same = { tasks: [{ item: at(bookshop, 71) }] };
  assert.deepEqual([code(await company.withdraw(agent, id)), code(await finish(same, { replaces: id }))], [[409, "decided", "yes"], [409, "decided", "yes"]]);
  assert.deepEqual((await lists()).map(({ state, operation }) => [state, operation]), [["approved", HAND]]);
  good(await decide(now, "undo"));
  good(await finish(same, { replaces: id }));
  const [last] = await lists();
  assert.deepEqual([last.operation, last.parts[0].items.map(({ title }) => title)], [FINISH, ["Pedir la chapa"]]);
  // A no of its person is theirs, and the record does not say that it was the agent.
  good(await decide(last, "discard"));
  assert.deepEqual([code(await company.withdraw(agent, id)), (await logOf(company.db, id)).at(-1)], [[409, "decided", "no"], "discarded"]);
});

test("whoever may not have changes prepared any more has none taken back either, and what waited is as it was when they may again", limit, async (t) => {
  const { company, agent, member, lists, set } = await agency(t, start, { projects: work() }), write = (clients) => set([{ kind: "persona", user_id: member.id, app: "mcp", action: "editar", clients }]);
  const { id } = good(await company.prepare(agent, { tasks: [{ item: at(bookshop, 70) }] }, FINISH)), [old] = await lists();
  await write([]);
  assert.deepEqual(code(await company.withdraw(agent, id)).slice(0, 2), [404, "not_found"]);
  assert.deepEqual(await logOf(company.db, id), ["prepared"]);
  await write("*");
  assert.deepEqual((await lists()).map((one) => [one.id, one.seen]), [[id, old.seen]]);
  assert.equal(good(await company.withdraw(agent, id)).result, "withdrawn");
});

test("what its person corrected by hand is there over the new one, and it is not lost without a word when it is taken back. No agent hears of it", limit, async (t) => {
  const { company, agent, member, owner, connect, lists } = await agency(t, start, { projects: work(), hold: 60_000 }), { db } = company;
  await connect(owner, people[0]);
  const give = (input = {}, more = {}) => company.prepare(agent, { client: "Cubiertas Benimar", to: "Lucía Roble", title: "Enviar el presupuesto", due: "2027-02-08", text: "Llamar a las seis.", ...input }, GIVE, more);
  const his = { subject: "Llamar antes que nadie", text: "Mejor a las siete." }, kept = async () => good(await member.api(UNSENT)).unsent.map(({ thing, words }) => [thing, words.text]);
  const keep = async (one) => good(await member.api(UNSENT, "PUT", { thing: "change:" + one.id, mark: randomUUID(), words: { ...his, seen: one.seen } })), decide = (one, decision, more = {}) => member.api(LIST, "POST", { id: one.id, decision, ...(decision === "approve" ? { seen: one.seen } : {}), ...more });
  const { id } = good(await give()), [old] = await lists();
  await keep(old);
  // One without words that he can correct does not take its place, whether he has written any or not.
  assert.deepEqual(code(await company.prepare(agent, { tasks: [{ item: at(bookshop, 70) }] }, FINISH, { replaces: id })), [409, "refused", "other_kind"]);
  good(await give({ text: "A las seis." }, { replaces: id }));
  const [now] = await lists();
  assert.deepEqual([now.parts[0].text, now.changed, await kept()], ["A las seis.", true, [["change:" + id, his.text]]]);
  // The words of the agent do not go over his, and his go once he has seen what there is now.
  assert.deepEqual([code(await decide(now, "approve", { subject: now.subject, text: now.parts[0].text })), code(await decide(old, "approve", his))], [CHANGED, CHANGED]);

  // Taken back: no agent hears anything else than when there is nothing of his over it, and he reads what he had written until he says so.
  const answer = await company.withdraw(agent, id), [left, ...others] = await lists();
  assert.deepEqual([good(answer), others, await kept()], [{ result: "withdrawn", operation: GIVE }, [], []]);
  assert.deepEqual([left.state, left.subject, left.parts[0].items[0].title, left.parts[0].text, left.parts[0].reason, left.parts[0].outcome, left.waited], ["ended", his.subject, his.subject, his.text, "withdrawn", ["none"], true]);
  const [row] = changeRows({ proposals: [left] }, "Europe/Madrid");
  assert.ok(withdrawnIn(row.list) && /retirado/.test(whyIn(kindOf(GIVE), "withdrawn")), row.title);
  assert.deepEqual([(await logOf(db, id)).at(-1), code(await company.withdraw(agent, id)), code(await decide({ id, seen: now.seen }, "approve", his))], ["expired withdrawn", [409, "decided", "withdrawn"], [404, "not_found", null]]);
  good(await decide(left, "read"));
  assert.deepEqual(await lists(), []);
});

test("one that takes the place of another is not one more that waits, and it is one more of the day", limit, async (t) => {
  const { company, agent, member, owner, connect, lists } = await agency(t, start, { projects: work(), hold: 60_000 });
  await connect(owner, people[0]);
  const give = (n, more) => company.prepare(agent, { client: "Cubiertas Benimar", to: "Lucía Roble", title: "Tarea " + n, due: "2027-02-08", text: "Sin prisa." }, GIVE, more), ids = [];
  for (let n = 0; n < 10; n++) ids.push(good(await give(n)).id);
  assert.deepEqual(code(await give(10)), [429, "proposal_limit", "waiting_agent"]);
  good(await give(10, { replaces: ids[0] }));
  assert.deepEqual([(await lists()).length, (await lists()).some(({ subject }) => subject === "Tarea 0")], [10, false]);
  // Thirty more changes of the same one: with the eleven of before, one over the forty of a day.
  await company.db.run(`INSERT INTO oiksys_proposal_log (proposal_id, person_id, connection_id, program, operation, things, event, reason, at)
    SELECT $1, $2, $3, 'x', $4, 1, 'prepared', 'changed', $5 FROM generate_series(1, 29)`, [ids[0], member.id, agent.id, GIVE, company.now?.() ?? Date.now()]);
  assert.deepEqual(code(await give(11, { replaces: ids[0] })), [429, "proposal_limit", "day"]);
  assert.equal((await lists()).length, 10);
});

test("one that waits across midnight is one more of the day when it is changed, and not two", limit, async (t) => {
  const night = Date.parse("2027-01-11T22:59:50Z");
  t.mock.timers.enable({ apis: ["Date"], now: night });
  const { company, agent, member, owner, connect } = await agency(t, start, { projects: work(), hold: 60_000 });
  await connect(owner, people[0]);
  const give = (n, more) => company.prepare(agent, { client: "Cubiertas Benimar", to: "Lucía Roble", title: "Tarea " + n, due: "2027-02-08", text: "Sin prisa." }, GIVE, more), { id } = good(await give(0));
  t.mock.timers.setTime(night + 20_000);
  good(await give(1, { replaces: id }));
  await company.db.run(`INSERT INTO oiksys_proposal_log (proposal_id, person_id, connection_id, program, operation, things, event, reason, at)
    SELECT $1, $2, $3, 'x', $4, 1, 'prepared', 'changed', $5 FROM generate_series(1, 38)`, [id, member.id, agent.id, GIVE, Date.now()]);
  good(await give(2, { replaces: id }));
  assert.deepEqual(code(await give(3, { replaces: id })), [429, "proposal_limit", "day"]);
});

test("a title that its person was writing for a task when it was taken back is there, and not the one of the agent", limit, async (t) => {
  const { company, agent, member, owner, connect, lists } = await agency(t, start, { projects: work(), hold: 60_000 });
  await connect(owner, people[0]);
  const TITLE = "Enviar el presupuesto", give = async () => { good(await company.prepare(agent, { client: "Cubiertas Benimar", to: "Lucía Roble", title: TITLE, due: "2027-02-08", text: "" }, GIVE)); return (await lists()).at(-1); };
  const keep = (one, words) => member.api(UNSENT, "PUT", { thing: "change:" + one.id, mark: randomUUID(), words: { seen: one.seen, ...words } });
  const cards = async () => changeRows(good(await member.api(LIST)), "Europe/Madrid").map(({ list: { state, subject, parts: [{ text, items, client }] } }) => [state, subject, items[0].title, text, client.name]);
  for (const [words, left] of [[{ subject: "Llamar antes", text: "" }, [["ended", "Llamar antes", "Llamar antes", "", "Cubiertas Benimar"]]], [{ subject: TITLE, text: "" }, []], [{ subject: "", text: "A las seis." }, [["ended", "Sin título", "Sin título", "A las seis.", "Cubiertas Benimar"]]]]) {
    const one = await give();
    good(await company.withdraw(agent, one.id));
    assert.deepEqual([good(await keep(one, words)).over, await cards()], [true, left]);
    if (left.length) good(await member.api(LIST, "POST", { id: one.id, decision: "read" }));
  }
});
