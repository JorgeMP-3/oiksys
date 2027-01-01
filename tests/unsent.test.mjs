// What a person corrects in Inicio and has not sent (docs/contracts/oiksys-unsent-v1.md), over a change that their agent prepared: the portal, Tareas, its way out
// and an invented Plane are the real ones of an installation. Over a question, in tests/unsent-questions.test.mjs. That the agent hears nothing is in
// tests/agent-home.test.mjs, and what the page does with it in tests/unsent-page.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { agency, GIVE, grant, people } from "../test-support/agency.mjs";
import { companyWithTasks } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) }), limit = { timeout: 120_000 };
const LIST = "/api/bff/v1/proposals", UNSENT = "/api/bff/v1/unsent", B = "Cubiertas Benimar", SIX = "Llamar a las seis.", SEVEN = "Llamar a las siete.", TITLE = "Enviar el presupuesto";
const code = ({ status, body }) => [status, body.error?.code ?? body.error ?? null], NOT_THERE = [404, "not_found"];

/** The agency with one task for Lucía, that the agent of Mateo prepared and he has not decided. What he says yes to waits: here nothing is made. */
async function open(t) {
  const all = await agency(t, start, { hold: 60_000 }), { company, member, owner, agent, lists, connect } = all, { db } = company;
  await connect(owner, people[0]);
  const give = async (more = {}) => { const { status, body } = await company.prepare(agent, { client: B, to: "Lucía Roble", title: TITLE, due: "2027-01-08", text: SIX, ...more }, GIVE); assert.equal(status, 200, JSON.stringify(body)); return (await lists()).findLast(({ state }) => state === "prepared"); };
  const keep = (one, words, who = member, more = {}) => who.api(UNSENT, "PUT", { thing: "change:" + one.id, mark: randomUUID(), words, ...more });
  const kept = async (who = member) => { const { status, body } = await who.api(UNSENT); assert.equal(status, 200, JSON.stringify(body)); return body.unsent; };
  const decide = (one, decision, more = {}, who = member) => who.api(LIST, "POST", { id: one.id, decision, ...(decision === "approve" ? { seen: one.seen } : {}), ...more });
  const rows = () => db.query("SELECT person, thing, words FROM oiksys_unsent");
  return { ...all, db, give, keep, kept, decide, rows };
}

test("what he corrected is there in any page of his and of nobody else, and the words of the agent do not go over it", limit, async (t) => {
  const { company, member, owner, give, keep, kept, decide, lists, made, rows } = await open(t), one = await give(), mine = { subject: TITLE, text: SEVEN, seen: one.seen }, mark = randomUUID();
  assert.deepEqual([await kept(), (await keep(one, mine, member, { mark })).body], [[], { kept: true }]);
  const [{ at, ...there }, ...more] = await kept();
  assert.deepEqual([there, more, Number.isNaN(Date.parse(at))], [{ thing: "change:" + one.id, words: mine, mark }, [], false]);
  // Nobody else has it, not even whoever administers, and nobody writes over it.
  assert.deepEqual([await kept(owner), code(await keep(one, { text: "x" }, owner)), code(await keep({ id: randomUUID() }, mine))], [[], NOT_THERE, NOT_THERE]);
  // The list says what the agent prepared, as before: whoever reads it for the agent has nothing else.
  assert.deepEqual(await lists(), [one]);
  // From a page that does not know it, with the words of the agent or, as one of before, without any.
  for (const words of [{ subject: TITLE, text: SIX }, {}]) assert.deepEqual(code(await decide(one, "approve", words)), [409, "changed"]);
  assert.deepEqual([(await lists())[0].state, (await kept()).length, made(company.cafe ?? Object.keys(company.plane.projects)[1]).length], ["prepared", 1, 0]);
  // The last ones are the ones that count, from whatever page they come.
  const [, last] = [await keep(one, { ...mine, text: "Otra cosa." }), await keep(one, mine)];
  assert.deepEqual([last.status, (await kept()).map(({ words }) => words.text)], [200, [SEVEN]]);
  // Theirs go with the yes, and nothing of them is kept apart.
  assert.equal((await decide(one, "approve", { subject: TITLE, text: SEVEN })).status, 200);
  assert.deepEqual([await rows(), code(await keep(one, mine))], [[], NOT_THERE]);
});

test("a yes that is taken back leaves the change as the agent wrote it, and his words over it", limit, async (t) => {
  const { company, give, keep, kept, decide, lists } = await open(t), one = await give(), his = { subject: "Llamar antes que nadie", text: SEVEN };
  await keep(one, his);
  assert.equal((await decide(one, "approve", his)).status, 200);
  const [going] = await lists();
  assert.deepEqual([going.subject, going.parts[0].text, await kept()], [his.subject, SEVEN, []]);
  assert.equal((await decide(one, "undo")).status, 200);
  const [back] = await lists();
  assert.deepEqual([back.state, back.subject, back.parts[0].items[0].title, back.parts[0].text, (await kept()).map(({ words }) => words)], ["prepared", TITLE, TITLE, SIX, [{ text: SEVEN, subject: his.subject, at: back.at }]]);
  assert.deepEqual(code(await decide(back, "approve", { subject: TITLE, text: SIX })), [409, "changed"]);
  // He goes back to the ones of the agent, and then they are the ones that go.
  assert.deepEqual((await keep(back, null)).body, { kept: false });
  assert.equal((await decide(back, "approve", { subject: TITLE, text: SIX })).status, 200);
  assert.equal((await decide(back, "undo")).status, 200);
  assert.deepEqual([(await lists())[0].parts[0].text, await kept()], [SIX, []], "a yes that corrected nothing leaves nothing");
  // With his words once more, what is sealed and what the program is asked for are his.
  assert.equal((await decide((await lists())[0], "approve", his)).status, 200);
  const [{ seals }] = await company.db.query("SELECT seals FROM oiksys_proposal_parts");
  assert.deepEqual(JSON.parse(seals).map(({ title, text }) => [title, text]), [[his.subject, SEVEN]]);
});

test("it goes with the change however it ends, and with whoever is not in the company any more", limit, async (t) => {
  const { db, member, owner, b, give, keep, kept, decide, rows, set, company } = await open(t), mine = { subject: TITLE, text: SEVEN };
  const thrown = await give();
  await keep(thrown, mine);
  assert.equal((await decide(thrown, "discard")).status, 200);
  assert.deepEqual(await rows(), []);
  // By the version before, that knows nothing of it.
  const old = await give({ title: "Otra tarea" });
  await keep(old, mine);
  await db.run("UPDATE oiksys_proposals SET result='expired' WHERE id=$1", [old.id]);
  assert.deepEqual(await rows(), []);
  // Without that client he does not have the change, nor what he wrote of it.
  const hidden = await give({ title: "Y otra" });
  await keep(hidden, mine);
  const clients = (await company.db.query("SELECT DISTINCT client_id FROM oiksys_proposal_parts WHERE client_id<>$1", [b])).map(({ client_id: id }) => id);
  await set([grant(member.id, clients, "leer", "clientes")]);
  assert.deepEqual([await kept(), (await rows()).length], [[], 1]);
  await set([grant(member.id, "*", "leer", "clientes")]);
  assert.equal((await kept()).length, 1);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  assert.deepEqual([await rows(), (await member.api(UNSENT)).status === 200, await kept(owner)], [[], false, []]);
});

test("what is not words of somebody is refused, a long one too, and twelve at once leave one", limit, async (t) => {
  const { member, give, keep, kept } = await open(t), one = await give(), bad = [400, "invalid_request"];
  for (const more of [{ thing: "change:nada" }, { thing: "other:" + one.id }, { thing: one.id }, { thing: `change:${one.id}:x` }, { mark: "x" }, { mark: null }, { words: "text" }, { words: [] }, { words: undefined }, { words: { text: "a".repeat(16_001) } }, { person: member.id }])
    assert.deepEqual(code(await keep(one, { text: SEVEN }, member, more)), bad, JSON.stringify(more).slice(0, 80));
  assert.equal((await keep(one, { text: "a".repeat(20_000) })).status, 413);
  assert.deepEqual([(await member.api(UNSENT + "?person=x")).status, (await member.api(UNSENT, "DELETE")).status, (await member.api(UNSENT, "PUT", { thing: "change:" + one.id, mark: randomUUID(), words: { text: "x" } }, { "x-csrf-token": "no" })).status], [400, 405, 403]);
  assert.deepEqual(await kept(), []);
  // The longest letter that somebody can write fits, with every sign, and comes back as it was.
  const long = { subject: "ñ".repeat(255), text: "«Sí»\n\u0000\u202e".repeat(292) };
  assert.equal((await keep(one, long)).status, 200);
  assert.deepEqual((await kept())[0].words, long);
  const all = await Promise.all(Array.from({ length: 12 }, (_, n) => keep(one, { text: `${SEVEN} ${n}` })));
  assert.deepEqual([[...new Set(all.map(({ status }) => status))], (await kept()).length], [[200], 1]);
});
