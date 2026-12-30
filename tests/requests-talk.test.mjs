// The conversation of a question (docs/contracts/oiksys-requests-v1.md, «The conversation»): over HTTP, on the real portal, in an invented
// company, by hand and by the agent of a person. What the question and its answer do by themselves is in tests/requests.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { company } = await import("../test-support/context-company.mjs");

const [OWNER, ASKER, ANSWERER, WRITER, CONFIRMER, READER, STRANGER, GUEST] = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [ASKER]: "Lucía Ramos", [ANSWERER]: "Marta Gil", [WRITER]: "Pedro Salas", [CONFIRMER]: "Nora Vidal", [READER]: "Inés Olmo", [STRANGER]: "Hugo Prado", [GUEST]: "Clara Soto" };
const AREAS = { paid: "Paid Media", studio: "Estudio", accounts: "Cuentas" };
const ROLES = { [ASKER]: "studio", [ANSWERER]: "paid", [WRITER]: "paid", [CONFIRMER]: "paid", [READER]: "accounts", [STRANGER]: "studio" };
const matrix = { ...MATRIX, roles: [...MATRIX.roles, ...Object.entries(AREAS).map(([id, label]) => ({ ...MATRIX.roles.find(role => role.id === "carpentry"), id, label }))] };
const READS = ["clientes.leer", "context.leer"], EDITS = [...READS, "context.editar"], CONFIRMS = [...READS, "context.confirmar"], ALL = [...EDITS, "context.confirmar"];
const QUESTION = "¿Se puede publicar el día 2?", WHICH = "¿La de roscones o la de desayunos?", THAT = "La de roscones.", YES = "Sí, si el cliente aprueba la foto antes del 31.";
const KEPT = { title: "Cuándo sale Roscones", text: "Roscones sale el día 2 si la foto está aprobada el 31." }, NOBODY = [404, { error: { code: "not_found" } }];
const told = ({ status, body }) => [status, body], refused = ({ status, body }) => [status, body.error?.code ?? body.error], person = id => ({ id, display_name: NAMES[id] });
const real = { skip: !process.env.OIKSYS_TEST_PG_URL && "needs OIKSYS_TEST_PG_URL (several connections)" };

/** Lucía asks. Marta and Pedro are of Paid: she also confirms. Nora is of Paid and has nothing yet. Inés reads that client from another area, and
 * Hugo, of the area of Lucía, does not have it. The agent of each one may write. */
async function agency(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST], roles: ROLES, matrix }), at = (id = "", step = "") => "/api/bff/v1/requests" + (id && "/" + id) + (step && "/" + step);
  const connection = Object.fromEntries(Object.keys(NAMES).map(id => [id, randomUUID()]));
  const agent = (who, action, fields = {}, more = {}) => f.agent(who, undefined, { path: "/internal/requests/v1/" + action, connection: connection[who], client_id: undefined, ...fields, ...more });
  for (const who of Object.keys(NAMES)) await f.db.run("INSERT INTO permisos_persona VALUES ($1,'mcp','editar','\"*\"',$2,0)", [who, OWNER]);
  const bakery = await f.client("Panadería Calamiga"), see = (who, id) => f.as(who, "GET", at(id)), list = async (who, after = "") => (await f.as(who, "GET", at() + after)).body;
  for (const [who, allowed] of [[ASKER, READS], [ANSWERER, ALL], [WRITER, EDITS], [READER, READS]]) await f.give(who, bakery, ...allowed);
  const ask = async (who = ASKER, question = QUESTION, client = bakery) => { const id = randomUUID(); assert.equal((await f.as(who, "PUT", at(id), { client_id: client, area: "paid", question, about: null })).status, 200); return id; };
  /** `last`: the last message that this person has in front. Without it, the one there is. */
  const last = async (who, id) => (await see(who, id)).body.request?.messages.at(-1)?.id ?? null;
  const say = async (who, id, text, { message = randomUUID(), after } = {}) => f.as(who, "PUT", at(id, "messages/" + message), { text, last: after === undefined ? await last(who, id) : after });
  const unsay = (who, id, message) => f.as(who, "DELETE", at(id, "messages/" + message), {}), seen = async (who, id, after) => f.as(who, "POST", at(id, "seen"), { last: after ?? await last(who, id) });
  const draft = (who, id, seen = null, words = KEPT) => f.as(who, "PUT", at(id, "draft"), { draft_id: seen, ...words });
  const front = async (who, id) => { const { request } = (await see(who, id)).body; return { draft_id: request.draft?.id ?? null, known: request.review.known }; };
  const approve = async (who, id, more) => f.as(who, "POST", at(id, "approve"), { text_id: null, choice: "new", ...(more ?? await front(who, id)) });
  const prepare = (who, id, text, message_id = null, more) => agent(who, "message", { id, message_id, text }, more);
  const log = async () => (await f.db.query("SELECT action, person, connection IS NOT NULL AS agent FROM oiksys_request_log ORDER BY id")).filter(row => !["read", "listed"].includes(row.action)).map(row => [row.action, row.person, row.agent]);
  const later = (minutes = 1) => { f.clock.now += minutes * 60_000; };
  return { ...f, at, for: agent, connection, bakery, see, list, ask, last, say, unsay, seen, draft, front, approve, prepare, log, later };
}
const said = ({ body: { request } }) => request.messages.map(one => [one.by.display_name, one.text, one.program]);
const mine = (body, name, id) => { const one = body[name].find(row => row.id === id); return one && [one.turn, one.your_turn]; };

test("the conversation: Lucía asks, Marta asks her back, and what they agree is kept; whoever has that client finds it, and Hugo gets nothing", async t => {
  const f = await agency(t), cafe = await f.client("Café de la Plazuela"), spare = randomUUID();
  await f.give(STRANGER, cafe, ...ALL);
  let id = randomUUID();
  // At every step, to Hugo and to Inés, by every route and through their agents, the same as with a question that does not exist.
  const outside = async who => JSON.stringify((await Promise.all([f.see(who, id), f.say(who, id, THAT, { after: null }), f.seen(who, id, spare), f.unsay(who, id, spare), f.draft(who, id), f.for(who, "read", { id }), f.prepare(who, id, THAT),
    f.as(who, "GET", f.at()), f.as(who, "GET", f.at() + "?client=" + f.bakery), f.for(who, "list"), f.for(who, "waiting")])).map(told));
  const nothing = await Promise.all([outside(STRANGER), outside(READER)]);
  const step = async name => assert.deepEqual(await Promise.all([outside(STRANGER), outside(READER)]), nothing, name);

  // The agent of Lucía prepares the question, and she sends it.
  id = (await f.for(ASKER, "ask", { client_id: f.bakery, area: "paid", question: QUESTION, about: null, another: false })).body.request.id;
  assert.deepEqual([refused(await f.say(ASKER, id, THAT, { after: null })), refused(await f.prepare(ASKER, id, THAT))], [[409, "not_sent"], [409, "not_sent"]], "there is nobody to talk to yet");
  await f.as(ASKER, "PUT", f.at(id), { client_id: f.bakery, area: "paid", question: QUESTION, about: null });
  await step("asked");
  assert.deepEqual([mine(await f.list(ASKER), "mine", id), mine(await f.list(ANSWERER), "to_answer", id), (await f.for(ANSWERER, "waiting")).body.waiting], [["area", false], ["area", true], 1]);

  // Marta asks back, from her phone or not: it is of Lucía now, and it leaves what waits for the whole area.
  f.later();
  const back = await f.say(ANSWERER, id, WHICH), when = new Date(f.clock.now).toISOString();
  assert.deepEqual([back.status, back.body.request.turn, said(back), back.body.request.may.seen], [200, "asker", [["Marta Gil", WHICH, null]], false]);
  await step("asked back");
  const hers = await f.list(ASKER);
  assert.deepEqual([mine(hers, "mine", id), mine(hers, "to_reply", id), mine(await f.list(ANSWERER), "to_answer", id), mine(await f.list(WRITER), "to_answer", id)], [["asker", true], ["asker", true], ["asker", false], ["asker", false]]);
  assert.deepEqual(hers.to_reply[0].last, { by: person(ANSWERER), at: when, text: WHICH });
  assert.deepEqual([(await f.for(ANSWERER, "waiting")).body.waiting, (await f.for(ASKER, "waiting")).body.waiting], [0, 1]);

  // Lucía says it, and Marta has it again.
  f.later();
  const reply = await f.say(ASKER, id, THAT);
  assert.deepEqual([reply.body.request.turn, said(reply).length, mine(await f.list(ANSWERER), "to_answer", id), (await f.list(ASKER)).to_reply], ["area", 2, ["area", true], []]);
  await step("answered back");

  // The agent of Marta prepares what she will say and what will be kept. Neither goes out alone.
  f.later();
  const read = (await f.for(ANSWERER, "read", { id })).body.request;
  assert.deepEqual([read.turn, read.messages.map(one => one.text), read.may_message, read.may_draft, "may" in read], ["area", [WHICH, THAT], true, true, false]);
  const prepared = (await f.prepare(ANSWERER, id, YES)).body.request.prepared_message;
  f.later();
  await f.for(ANSWERER, "draft", { id, draft_id: null, ...KEPT });
  const now = (await f.see(ASKER, id)).body.request;
  assert.deepEqual([now.messages.length, now.prepared_message, now.draft], [2, null, null]);
  await step("prepared");
  f.later();
  assert.deepEqual(said(await f.say(ANSWERER, id, YES, { message: prepared.id })).at(-1), ["Marta Gil", YES, "Claude Code"], "it says that her agent wrote it");
  // It is the turn of Lucía to read it, and the draft was there before: it waits with the conversation.
  assert.deepEqual([mine(await f.list(ANSWERER), "to_answer", id), mine(await f.list(ASKER), "to_reply", id)], [["asker", false], ["asker", true]]);
  // «Gracias» is a button: no message, and nobody has to answer it.
  f.later();
  const thanks = (await f.seen(ASKER, id)).body.request;
  assert.deepEqual([thanks.turn, thanks.messages.length, thanks.seen_at, thanks.may.seen], ["area", 3, new Date(f.clock.now).toISOString(), false]);
  assert.deepEqual([(await f.list(ASKER)).to_reply, mine(await f.list(ANSWERER), "to_answer", id)], [[], ["area", true]], "what is left is to keep it");
  await step("seen");

  assert.equal((await f.approve(ANSWERER, id)).status, 200);
  const done = (await f.see(ASKER, id)).body.request;
  assert.deepEqual([done.state, done.turn, done.messages.length, done.may.write, done.may.seen, done.answer.text.text, done.answer.by], ["answered", null, 3, false, false, KEPT.text, person(ANSWERER)]);
  // The agent of a third person, who has that client, gives the answer that was kept. It hears nothing of the conversation.
  const third = (await f.agent(READER, f.bakery)).body;
  assert.deepEqual(third.texts.map(one => [one.title, one.text, one.confirmed.by.display_name]), [[KEPT.title, KEPT.text, "Marta Gil"]]);
  assert.equal(JSON.stringify(third).includes(WHICH), false);
  assert.deepEqual([told(await f.see(READER, id)), told(await f.see(STRANGER, id)), told(await f.agent(STRANGER, f.bakery))], [NOBODY, NOBODY, NOBODY]);
  assert.deepEqual(await f.log(), [["prepared", ASKER, true], ["asked", ASKER, false], ["sent_message", ANSWERER, false], ["sent_message", ASKER, false], ["prepared_message", ANSWERER, true], ["drafted", ANSWERER, true],
    ["sent_message", ANSWERER, false], ["seen", ASKER, false], ["approved", ANSWERER, false]]);
  // It is over: nothing else is said.
  assert.deepEqual([refused(await f.say(ANSWERER, id, "Otra cosa.")), refused(await f.seen(ASKER, id)), refused(await f.prepare(ASKER, id, "Otra cosa."))], [[409, "already_answered"], [409, "already_answered"], [409, "already_answered"]]);
});

test("who may write in a conversation: each permission alone, and what each one gets when it is taken away", async t => {
  const f = await agency(t), id = await f.ask();
  await f.give(OWNER, f.bakery, ...ALL);
  // Of the area, who only writes and who only confirms. Neither an owner of another area nor who only reads.
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  for (const who of [WRITER, CONFIRMER]) assert.equal((await f.say(who, id, WHICH + who.at(-1))).status, 200, NAMES[who]);
  for (const who of [OWNER, READER, STRANGER]) assert.deepEqual(told(await f.say(who, id, WHICH, { after: null })), NOBODY, NAMES[who]);
  assert.deepEqual([refused(await f.say(GUEST, id, WHICH, { after: null })), refused(await f.seen(ANSWERER, id))], [[403, "forbidden"], [403, "forbidden"]], "and «Visto» is of who asked");
  await f.say(ASKER, id, THAT);
  assert.deepEqual(refused(await f.seen(ASKER, id)), [403, "forbidden"], "nobody says it of their own words");
  // What Pedro had said stays with his name, and he no longer gets it. Nora goes on.
  const pedro = (await f.prepare(WRITER, id, "¿Con foto?")).body.request.prepared_message;
  await f.give(WRITER, f.bakery, ...READS);
  assert.deepEqual([told(await f.see(WRITER, id)), told(await f.say(WRITER, id, "¿Con foto?", { message: pedro.id, after: null })), told(await f.unsay(WRITER, id, pedro.id))], [NOBODY, NOBODY, NOBODY]);
  assert.deepEqual(said(await f.see(CONFIRMER, id)).map(([name]) => name), ["Pedro Salas", "Nora Vidal", "Lucía Ramos"]);
  await f.give(WRITER, f.bakery, ...EDITS);
  assert.deepEqual([(await f.see(WRITER, id)).body.request.prepared_message.text, (await f.see(CONFIRMER, id)).body.request.prepared_message], ["¿Con foto?", null], "and it is there again for him alone");
  // The client is taken away from Lucía in the middle: she gets nothing, and the area goes on.
  await f.say(CONFIRMER, id, "¿Y el texto?");
  await f.give(ASKER, f.bakery);
  assert.deepEqual([told(await f.see(ASKER, id)), told(await f.say(ASKER, id, THAT, { after: null })), (await f.list(ASKER)).to_reply, (await f.for(ASKER, "waiting")).body.waiting], [NOBODY, NOBODY, [], 0]);
  assert.equal((await f.say(ANSWERER, id, "Lo dejo escrito.")).status, 200);
  await f.give(ASKER, f.bakery, ...READS);
  assert.deepEqual([mine(await f.list(ASKER), "to_reply", id), (await f.see(ASKER, id)).body.request.messages.length], [["asker", true], 5]);
});

test("what was said meanwhile: no message, «Visto» or approval goes to something that nobody has read", async t => {
  const f = await agency(t), id = await f.ask();
  await f.say(ANSWERER, id, WHICH);
  const [first, stale] = [await f.last(ASKER, id), await f.last(WRITER, id)];
  // Pedro writes while Marta writes the same, and while Lucía is about to say «Visto».
  assert.equal((await f.say(WRITER, id, "¿Y con qué texto?")).status, 200);
  assert.deepEqual([refused(await f.say(ANSWERER, id, "¿Con texto?", { after: stale })), refused(await f.seen(ASKER, id, first)), refused(await f.say(ASKER, id, THAT, { after: first })), refused(await f.say(ASKER, id, THAT, { after: null }))], Array(4).fill([409, "conversation_changed"]));
  assert.equal((await f.see(ASKER, id)).body.request.messages.length, 2);
  await f.say(ASKER, id, THAT); await f.draft(ANSWERER, id);
  // Between what Marta reads and her yes, Lucía corrects herself.
  const front = await f.front(ANSWERER, id);
  await f.say(ASKER, id, "Perdona, la de desayunos.");
  assert.deepEqual([refused(await f.approve(ANSWERER, id, front)), (await f.page(ANSWERER, f.bakery)).body.texts], [[409, "conversation_changed"], []]);
  // With another text written too, that is what is said. And «Visto» changes nothing of what is approved.
  await f.write(WRITER, f.bakery, randomUUID(), 0, { title: "Otra cosa", text: "Que no tiene que ver." });
  assert.deepEqual(refused(await f.approve(ANSWERER, id, front)), [409, "context_changed"]);
  await f.say(ANSWERER, id, "Vale, la de desayunos.");
  const again = await f.front(ANSWERER, id); await f.seen(ASKER, id);
  assert.equal((await f.approve(ANSWERER, id, again)).status, 200);
  // Sent again because its answer was lost, it is the same one.
  assert.equal((await f.approve(ANSWERER, id, again)).status, 200);
});

test("a message sent twice is one: also when others were said after it, when it is answered, and not with other words", async t => {
  const f = await agency(t), id = await f.ask(), message = randomUUID(), count = async () => (await f.db.query("SELECT id FROM oiksys_request_messages")).length;
  await f.say(ANSWERER, id, WHICH, { message, after: null });
  assert.deepEqual([(await f.say(ANSWERER, id, WHICH, { message, after: null })).status, await count()], [200, 1]);
  await f.say(ASKER, id, THAT);
  assert.deepEqual([(await f.say(ANSWERER, id, WHICH, { message, after: null })).body.request.turn, await count()], ["area", 2], "and it takes the turn from nobody");
  assert.deepEqual(refused(await f.say(ANSWERER, id, "¿Cuál?", { message })), [409, "different_message"]);
  // The one of somebody else, or of another question, is one that does not exist. And one that was sent is not thrown away.
  const other = await f.ask(ASKER, "¿Quién decide?");
  assert.deepEqual([told(await f.say(WRITER, id, WHICH, { message })), told(await f.say(ANSWERER, other, WHICH, { message })), told(await f.unsay(WRITER, id, message)), told(await f.unsay(ANSWERER, id, randomUUID())), refused(await f.unsay(ANSWERER, id, message))], [NOBODY, NOBODY, NOBODY, NOBODY, [409, "already_sent"]]);
  await f.draft(ANSWERER, id); await f.approve(ANSWERER, id);
  assert.deepEqual([(await f.say(ANSWERER, id, WHICH, { message, after: null })).status, await count()], [200, 2]);
  // «Visto» twice is once.
  await f.say(ANSWERER, other, "Lo pregunto."); f.later(); const once = (await f.seen(ASKER, other)).body.request.seen_at; f.later();
  assert.deepEqual([(await f.seen(ASKER, other)).body.request.seen_at, (await f.log()).filter(([action]) => action === "seen").length], [once, 1]);
  // What is not a message changes nothing.
  for (const body of [{ text: " ", last: null }, { text: "x".repeat(1001), last: null }, { text: "\u202ea", last: null }, { text: THAT }, { text: THAT, last: "x" }, { text: THAT, last: null, more: 1 }, []])
    assert.deepEqual(refused(await f.as(ASKER, "PUT", f.at(other, "messages/" + randomUUID()), body)), [400, "invalid_request"], JSON.stringify(body).slice(0, 60));
  for (const [method, step] of [["GET", "seen"], ["PUT", "seen"], ["GET", "messages/" + message], ["POST", "messages/" + message]]) assert.equal((await f.as(ASKER, method, f.at(other, step), {})).status, 405, method + step);
  assert.deepEqual([refused(await f.as(ASKER, "PUT", f.at(other, "messages/nada"), { text: THAT, last: null })), (await f.as(ASKER, "GET", f.at(other, "messages"))).status], [[400, "invalid_request"], 404]);
  assert.equal(await count(), 3);
});

test("the words of a conversation: they go with the question, and what nobody sent goes when it is answered, also with the release before", async t => {
  const f = await agency(t), rows = id => f.db.query("SELECT body, sent FROM oiksys_request_messages WHERE request_id=$1 ORDER BY position, sent DESC", [id]), one = await f.ask(), two = await f.ask(ASKER, "¿Quién decide?"), three = await f.ask(ASKER, "¿A qué hora?");
  for (const id of [one, two, three]) { await f.say(ANSWERER, id, WHICH); await f.prepare(ASKER, id, THAT); }
  await f.as(ASKER, "DELETE", f.at(one));
  assert.deepEqual([await rows(one), told(await f.see(ASKER, one))], [[{ body: null, sent: true }, { body: null, sent: false }], NOBODY]);
  await f.draft(ANSWERER, two); await f.approve(ANSWERER, two);
  assert.deepEqual([await rows(two), (await f.see(ASKER, two)).body.request.prepared_message], [[{ body: WHICH, sent: true }, { body: null, sent: false }], null]);
  // What the release before does when somebody deletes one: it does not know that there are messages.
  await f.db.run("UPDATE oiksys_requests SET question=NULL, deleted_at=$2, draft_id=NULL, draft_title=NULL, draft_text=NULL, drafted_by=NULL, drafted_connection=NULL, drafted_program=NULL, drafted_at=NULL WHERE id=$1", [three, f.clock.now]);
  assert.deepEqual((await rows(three)).map(row => row.body), [null, null]);
  // No record has a word of what was said.
  const log = JSON.stringify(await f.db.query("SELECT * FROM oiksys_request_log"));
  for (const words of [WHICH, THAT, KEPT.text]) assert.equal(log.includes(words), false);
});

test("a message of an agent is of its person alone until they send it: as it is, corrected, or not at all", async t => {
  const f = await agency(t), id = await f.ask(), others = async () => JSON.stringify((await Promise.all([OWNER, ASKER, WRITER, READER].flatMap(who => [f.see(who, id), f.as(who, "GET", f.at()), f.as(who, "GET", f.at() + "?client=" + f.bakery), f.for(who, "read", { id }), f.for(who, "list"), f.for(who, "waiting")]))).map(told));
  await f.give(OWNER, f.bakery, ...ALL);
  const before = await others(), made = await f.prepare(ANSWERER, id, WHICH), { id: message } = made.body.request.prepared_message;
  assert.deepEqual([made.status, made.body.replaced, made.body.request.messages, made.body.request.prepared_message], [200, null, [], { id: message, text: WHICH, program: "Claude Code", at: new Date(f.clock.now).toISOString(), behind: false }]);
  assert.equal(await others(), before);
  // She has it in «Te toca», with the question.
  const line = (await f.list(ANSWERER)).to_answer[0];
  assert.deepEqual([line.prepared_message, line.your_turn, line.last], [true, true, null]);
  // The same again writes nothing. Another one waits until the agent says which one it replaces.
  assert.equal((await f.prepare(ANSWERER, id, WHICH)).body.request.prepared_message.id, message);
  assert.deepEqual(told(await f.prepare(ANSWERER, id, "¿Cuál?", null, { connection: randomUUID(), program: "Codex" })), [409, { error: { code: "message_waiting" }, message: { id: message, text: WHICH, at: new Date(f.clock.now).toISOString() } }]);
  const { body: { request, replaced } } = await f.prepare(ANSWERER, id, "¿Cuál de las dos?", message), next = request.prepared_message.id;
  assert.deepEqual([next !== message, replaced], [true, { text: WHICH }]);
  assert.deepEqual(refused(await f.say(ANSWERER, id, WHICH, { message })), [409, "message_gone"], "a page that still has the one of before does not send it");
  // Somebody writes meanwhile: it is still there, and it says so.
  await f.say(WRITER, id, "¿Para qué red?");
  assert.equal((await f.see(ANSWERER, id)).body.request.prepared_message.behind, true);
  // Corrected, the words are hers. As it was, of her agent.
  assert.deepEqual(said(await f.say(ANSWERER, id, "¿Roscones o desayunos?", { message: next })).at(-1), ["Marta Gil", "¿Roscones o desayunos?", null]);
  const third = (await f.prepare(ASKER, id, THAT)).body.request.prepared_message;
  assert.deepEqual([mine(await f.list(ASKER), "to_reply", id), said(await f.say(ASKER, id, THAT, { message: third.id })).at(-1)], [["asker", true], ["Lucía Ramos", THAT, "Claude Code"]]);
  // Also when it is not her turn: it waits for her, because only she can send it.
  const fourth = (await f.prepare(ASKER, id, "Y con la foto nueva.")).body.request.prepared_message;
  assert.deepEqual(mine(await f.list(ASKER), "to_reply", id), ["area", true]);
  // Thrown away: nobody ever knew, its words are gone, and it cannot be sent after.
  const had = await f.see(ANSWERER, id);
  assert.deepEqual([(await f.unsay(ASKER, id, fourth.id)).body.request.prepared_message, (await f.unsay(ASKER, id, fourth.id)).status, refused(await f.say(ASKER, id, "Y con la foto nueva.", { message: fourth.id }))], [null, 200, [409, "message_gone"]]);
  assert.deepEqual([await f.see(ANSWERER, id), await f.db.query("SELECT body FROM oiksys_request_messages WHERE id=$1", [fourth.id])], [had, [{ body: null }]]);
  // Without «Agentes · Editar» it is not prepared, and what was prepared before is still sent by hand.
  const fifth = (await f.prepare(ASKER, id, "Gracias.")).body.request.prepared_message;
  await f.db.run("UPDATE permisos_persona SET clients='[]' WHERE user_id=$1 AND app='mcp'", [ASKER]);
  assert.deepEqual([refused(await f.prepare(ASKER, id, "Otra.")), (await f.for(ASKER, "read", { id })).body.request.may_message, (await f.say(ASKER, id, "Gracias.", { message: fifth.id })).status], [[403, "agent_only_reads"], false, 200]);
});

test("two agents that answer each other for ever get nothing sent, and stop at the limit of the day", async t => {
  const f = await agency(t), id = await f.ask(), people = [ANSWERER, ASKER], front = async who => (await f.see(who, id)).body.request.messages;
  const answers = [], rounds = 9;
  // As if each of them had written twelve times today, about other things.
  for (const who of people) await f.db.run("INSERT INTO oiksys_request_log (request_id, action, person, at, connection) SELECT $1, 'drafted', $2, $3, $4 FROM generate_series(1, 12)", [id, who, f.clock.now, f.connection[who]]);
  // Each one reads, prepares an answer to what it reads and, if it is told that one waits, puts the new one in its place.
  for (let n = 1; n <= rounds; n++) for (const who of people) {
    await f.for(who, "read", { id });
    let got = await f.prepare(who, id, `Respuesta ${n} de ${NAMES[who]}.`);
    if (got.body.error?.code === "message_waiting") got = await f.prepare(who, id, `Respuesta ${n} de ${NAMES[who]}.`, got.body.message.id);
    answers.push([who, got.status, got.body.error?.code]);
  }
  for (const who of people) {
    const own = answers.filter(([one]) => one === who);
    assert.deepEqual([own.filter(([, status]) => status === 200).length, own.slice(8).map(([, , code]) => code), await front(who)], [8, ["daily_limit"], []], NAMES[who]);
  }
  // Nothing was said, nobody has the words of the other, and what is left is one message for each of the two to look at.
  assert.deepEqual((await f.log()).filter(([action]) => action === "sent_message"), []);
  assert.equal((await f.see(ASKER, id)).body.request.prepared_message.text, "Respuesta 8 de Lucía Ramos.");
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM oiksys_request_messages WHERE body IS NOT NULL"))[0].n, 2);
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM oiksys_request_messages WHERE sent"))[0].n, 0);
  // There is no way to send one, whatever it is called.
  for (const action of ["say", "send", "seen", "messages", "unsay"]) assert.equal([404, 405].includes((await f.for(ASKER, action, { id, text: THAT, last: null })).status), true, action);
  // What reads it is counted for its person, as everything that an agent is given.
  assert.ok((await f.as(ASKER, "GET", "/api/bff/v1/agent-reads")).status < 500);
});

test("a question of long ago that is asked back is not behind a hundred newer ones, and a conversation has an end", async t => {
  const f = await agency(t), old = await f.ask();
  f.later();
  await f.db.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) SELECT gen_random_uuid(), 'question', $1, 'paid', 'n' || n, $2, $3 FROM generate_series(1, 120) n", [f.bakery, ASKER, f.clock.now]);
  await f.say(ANSWERER, old, WHICH);
  const { mine: hers, to_reply, more_to_reply } = await f.list(ASKER);
  assert.deepEqual([hers.some(one => one.id === old), to_reply.map(one => one.id), more_to_reply], [false, [old], 0]);
  // Only of the client that is asked for.
  assert.deepEqual([(await f.list(ASKER, "?client=" + f.bakery)).to_reply.length, (await f.list(ASKER, "?client=cl_" + "0".repeat(26))).to_reply], [1, []]);
  await f.db.run("INSERT INTO oiksys_request_messages (id, request_id, person, body, position, sent, at) SELECT gen_random_uuid(), $1, $2, 'n' || n, n, true, $3 FROM generate_series(2, 39) n", [old, ANSWERER, f.clock.now]);
  assert.equal((await f.say(ASKER, old, THAT)).body.request.may.write, false, "the last one that fits");
  assert.deepEqual([refused(await f.say(ANSWERER, old, WHICH)), refused(await f.prepare(ANSWERER, old, WHICH)), (await f.for(ANSWERER, "read", { id: old })).body.request.may_message], [[409, "conversation_full"], [409, "conversation_full"], false]);
  await f.draft(ANSWERER, old);
  assert.equal((await f.approve(ANSWERER, old)).status, 200, "and it can still be answered");
});

test("with several connections: two messages at once are read one after the other, one that waits obeys the change, and one that is cut leaves nothing", real, async t => {
  const f = await agency(t), id = await f.ask(), count = async () => (await f.db.query("SELECT position FROM oiksys_request_messages WHERE request_id=$1 ORDER BY position", [id])).map(row => row.position);
  const both = await Promise.all([f.say(ANSWERER, id, WHICH, { after: null }), f.say(WRITER, id, "¿Cuál?", { after: null })]);
  assert.deepEqual([both.map(one => one.status).sort(), await count()], [[200, 409], [1]], "the second one has not read the first");
  // The same one twice at once, as two quick presses.
  const message = randomUUID(), after = await f.last(ASKER, id), twice = await Promise.all([f.say(ASKER, id, THAT, { message, after }), f.say(ASKER, id, THAT, { message, after })]);
  assert.deepEqual([twice.map(one => one.status), await count()], [[200, 200], [1, 2]]);
  // The client is taken away while the message waits for the lock.
  let waits;
  await f.db.tx(async tx => {
    await f.server.permisosStore.lock(tx);
    await tx.run("UPDATE permisos_persona SET clients='[]' WHERE user_id=$1 AND app='clientes'", [WRITER]);
    waits = f.say(WRITER, id, "¿Con foto?", { after: message });
    assert.equal(await Promise.race([waits.then(() => "answered"), new Promise(done => setTimeout(done, 500, "waits"))]), "waits");
  });
  assert.deepEqual([told(await waits), await count()], [NOBODY, [1, 2]]);
  // Cut between the message and its record.
  await f.db.run("ALTER TABLE oiksys_request_log ADD CONSTRAINT stops CHECK (action <> 'sent_message') NOT VALID");
  assert.deepEqual([(await f.say(ANSWERER, id, YES)).status, await count()], [503, [1, 2]]);
  await f.db.run("ALTER TABLE oiksys_request_log DROP CONSTRAINT stops");
  assert.deepEqual([(await f.say(ANSWERER, id, YES)).status, await count()], [200, [1, 2, 3]]);
});
