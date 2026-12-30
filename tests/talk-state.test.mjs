// What is said about a question before it is answered, without a browser: the box where a person writes or sends what their agent
// prepared, when an answer is lost, when somebody writes meanwhile and when it is over. The store is a small one that follows
// docs/contracts/oiksys-requests-v1.md, «The conversation»; the real one has tests/requests-talk.test.mjs, and the pages, tests/talk-page.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAnswers, createAsking, frontOf, requestRows } from "../public/_frame/v1/requests.js";
import { drawnOf } from "../public/_frame/v1/talk.js";

const LUCIA = { id: "lucia", display_name: "Lucía Ramos" }, MARTA = { id: "marta", display_name: "Marta Ruiz" };
const SHOP = { id: "cl_shop", name: "Panadería Calamiga" }, AT = "2026-12-30T10:00:00.000Z", NOW = Date.parse("2026-12-30T12:00:00.000Z"), SCHEMA = "oiksys.requests.v1";
const ASKED = "¿Se puede publicar el día 2?", WHICH = "¿La de roscones o la de desayunos?", THAT = "La de roscones.", YES = "Sí, si aprueba la foto antes del 31.";
const tick = () => new Promise((done) => setTimeout(done)), no = (status, code) => ({ status, body: { error: { code } } });

/** One question of Lucía, that Marta can answer. `way.next`: what happens to the next write: "lost before", "lost after" or an answer. */
function company({ said = [], texts = [] } = {}) {
  const messages = [], prepared = {}, gone = new Set(), way = { next: [], writes: [] }, one = { seen: null, draft: null, answered: null, out: false };
  let n = 0, ids = 0;
  const say = (by, text, id = `m${++n}`) => { messages.push({ id, by, text, at: AT, program: null }); one.seen = null; return id; };
  for (const [by, text] of said) say(by, text);
  const last = () => messages.at(-1) ?? null, turn = () => (one.answered ? null : last() && last().by.id !== LUCIA.id && !one.seen ? "asker" : "area");
  const view = (who) => {
    const asked = who.id === LUCIA.id, open = !one.answered, draft = !asked && one.draft, approve = { new: Boolean(open && draft), replaces: false, still_right: open && !asked && texts.length > 0 };
    return structuredClone({ id: "one", kind: "question", state: one.answered ? "answered" : one.draft ? "drafted" : "waiting", client: SHOP, area: { id: "accounts", name: "Cuentas" }, question: ASKED, about: null, asked_by: LUCIA, asked_at: AT, asked_program: null,
      drafted_by: one.draft && MARTA, drafted_at: one.draft && AT, drafted_program: null, draft: draft ? { id: draft.id, title: draft.title, text: draft.text } : null, can_be_answered: open || null, answer: one.answered,
      turn: turn(), messages, seen_at: one.seen, prepared_message: open && prepared[who.id] ? { ...prepared[who.id], program: "Claude Code", at: AT, behind: false } : null,
      may: { draft: open && !asked, discard: Boolean(open && draft), approve, delete: asked, write: open && messages.length < 40, seen: turn() === "asker" && asked },
      ...(Object.values(approve).includes(true) ? { review: { known: `${texts.join()}.${last()?.id ?? ""}`, readers: 3, texts: texts.map((text) => ({ id: text, version: 1, title: text, text })) } } : {}) });
  };
  function write(who, url, body, method) {
    const [, step, message] = /requests\/one\/(\w+)(?:\/([\w-]+))?$/.exec(url), kept = () => ({ status: 200, body: { schema_version: SCHEMA, request: view(who) } }), mine = prepared[who.id]?.id === message;
    if (one.out) return no(404, "not_found");
    if (step === "messages" && method === "DELETE") { if (messages.some(({ id }) => id === message)) return no(409, "already_sent"); if (mine) { delete prepared[who.id]; gone.add(message); } return kept(); }
    const before = messages.find(({ id }) => id === message);
    if (before) return before.text === body.text ? kept() : no(409, "different_message");
    if (gone.has(message)) return no(409, "message_gone");
    if (one.answered) return no(409, "already_answered");
    if (step === "approve") { if (body.known !== view(who).review.known) return no(409, "conversation_changed"); one.answered = { by: who, at: AT, choice: body.choice, version: 1, text: null, deleted: null }; return kept(); }
    if ((last()?.id ?? null) !== body.last) return no(409, "conversation_changed");
    if (step === "seen") { one.seen = AT; return kept(); }
    say(who, body.text, message);
    if (mine) delete prepared[who.id];
    return kept();
  }
  const as = (who, tab = new Map()) => ({ uuid: () => `own-${who.id}-${++ids}`,
    drafts: { get: (key) => tab.get(key) ?? null, set: (key, value) => (value ? tab.set(key, value) : tab.delete(key)) },
    read: async (url) => {
      if (one.out) throw Object.assign(new Error("not found"), { status: 404 });
      if (url.endsWith("/request-areas")) return { schema_version: SCHEMA, areas: [] };
      if (!url.includes("?client=")) return { schema_version: SCHEMA, request: view(who) };
      const row = { ...view(who), last: last() && structuredClone(last()), answered: null, your_turn: (turn() === "asker") === (who.id === LUCIA.id) };
      return { schema_version: SCHEMA, mine: who.id === LUCIA.id ? [row] : [], more_mine: 0, to_answer: who.id === MARTA.id ? [row] : [], to_send: [], to_reply: [] };
    },
    send: async (url, body, method) => {
      const next = way.next.shift();
      if (next === "lost before") throw new Error("lost");
      if (typeof next === "object") return next;
      if (typeof next === "function") next();
      const answer = write(who, url, body, method);
      way.writes.push(`${method} ${url.split("/").slice(6).join("/")} ${answer.status}`);
      if (next === "lost after") throw new Error("lost");
      return structuredClone(answer);
    } });
  /** What an agent of that person prepares: it takes the place of the one before. */
  const prepares = (who, text) => { if (prepared[who.id]) gone.add(prepared[who.id].id); prepared[who.id] = { id: `ready-${++n}`, text }; return prepared[who.id].id; };
  return { way, one, messages, texts, say, view, as, prepares, words: () => messages.map(({ by, text }) => [by.id, text]) };
}
/** The panel of that person, with the question open. */
async function panel(store, who, tab = new Map()) {
  const done = [], left = [], stays = [], answers = createAnswers({ ...store.as(who, tab), finished: (id, what) => done.push(what), left: (id) => left.push(id), stays: (id) => stays.push(id) });
  answers.open("one");
  await tick();
  return { answers, talk: answers.talk, tab, done, left, stays, now: () => answers.state(), box: () => answers.state().box, says: (text) => { answers.talk.type(text); return answers.talk.say(); } };
}

test("Marta asks back and goes on with it open, and Lucía answers and it leaves her list", async () => {
  const store = company(), marta = await panel(store, MARTA), lucia = await panel(store, LUCIA);
  assert.deepEqual([marta.box().text, marta.box().open, marta.answers.writing("one")], ["", false, false]);
  await marta.says(` ${WHICH}\r\n`);
  assert.deepEqual([store.words(), marta.stays, marta.done, marta.answers.held(), marta.now().request.turn, marta.box().text, [...marta.tab]], [[["marta", WHICH]], ["one"], [], "one", "asker", "", []]);
  marta.answers.leave();
  assert.deepEqual([marta.left, marta.answers.held()], [["one"], null], "one that stayed only because it was open goes with it");

  await lucia.answers.look();
  assert.equal(lucia.now().problem, "said", "what arrives while she looks is said");
  await lucia.says(THAT);
  assert.deepEqual([store.words().at(-1), lucia.done, lucia.stays, lucia.now().problem], [["lucia", THAT], ["said"], [], null]);
});

test("«Visto» writes nothing, and gives the turn back", async () => {
  const store = company({ said: [[MARTA, WHICH]] }), lucia = await panel(store, LUCIA);
  store.say(MARTA, "Espera, ya lo veo.");
  await lucia.talk.seen();
  assert.deepEqual([store.one.seen, lucia.done, lucia.box().problem, lucia.now().request.messages.length], [null, [], { kind: "said" }, 2], "not of what she has not read");
  store.way.next.push("lost before");
  await lucia.talk.seen();
  assert.deepEqual([lucia.box().problem, lucia.now().busy], [{ kind: "unsureSeen" }, null]);
  await lucia.talk.seen();
  assert.deepEqual([store.one.seen, lucia.done, store.messages.length, lucia.now().request.turn], [AT, ["seen"], 2, "area"]);
});

test("a message whose answer is lost is sent once, whether it had arrived or not, also after loading the page again", async () => {
  for (const lost of ["lost before", "lost after"]) {
    const store = company(), marta = await panel(store, MARTA);
    store.way.next.push(lost);
    await marta.says(WHICH);
    assert.deepEqual([marta.box().problem, marta.box().text, marta.now().busy, marta.done], [{ kind: "unknown" }, WHICH, null, []], lost);
    await marta.talk.say();
    assert.deepEqual([store.words(), marta.box().problem, marta.box().text], [[["marta", WHICH]], null, ""], lost);

    store.way.next.push(lost);
    await marta.says("Es para el cartel.");
    const again = await panel(store, MARTA, marta.tab);
    assert.equal(again.box().text, lost === "lost after" ? "" : "Es para el cartel.", "what is there already is not to be sent again");
    if (lost === "lost before") await again.talk.say();
    assert.deepEqual([store.words().length, [...again.tab]], [2, []], lost);
  }
});

test("somebody writes meanwhile: nothing goes, what they said is in front, and pressing again sends it", async () => {
  const store = company(), marta = await panel(store, MARTA);
  marta.talk.type(WHICH);
  store.say(LUCIA, "Es la del día 2.");
  await marta.talk.say();
  assert.deepEqual([store.words(), marta.box().problem, marta.box().text, marta.now().request.messages.length], [[["lucia", "Es la del día 2."]], { kind: "said" }, WHICH, 1]);
  // What was drawn where they pressed is not what is there now.
  const before = drawnOf(marta.now());
  store.say(LUCIA, "O la del 3.");
  await marta.answers.look();
  await marta.talk.say(before);
  assert.equal(store.messages.length, 2);
  await marta.talk.say(drawnOf(marta.now()));
  assert.deepEqual([store.words().at(-1), marta.box().problem], [["marta", WHICH], null]);
});

test("what is missing or too long is said before anything goes, and a refused character too", async () => {
  const store = company(), marta = await panel(store, MARTA);
  await marta.says("  \n ");
  assert.deepEqual([marta.box().problem.kind, store.way.writes], ["noMessage", []]);
  await marta.says("a".repeat(1003));
  assert.deepEqual([marta.box().problem, store.way.writes], [{ kind: "longMessage", over: 3 }, []]);
  store.way.next.push(no(400, "invalid_request"));
  await marta.says("algo");
  assert.deepEqual([marta.box().problem, marta.box().text], [{ kind: "invalid" }, "algo"]);
  marta.talk.type("algo más");
  assert.equal(marta.box().problem, null);
});

test("what their agent prepared is in the box, and goes as it is or with their words, or is thrown away", async () => {
  const store = company({ said: [[MARTA, WHICH], [LUCIA, THAT]] }), id = store.prepares(MARTA, YES), marta = await panel(store, MARTA);
  assert.deepEqual([marta.box().text, marta.box().id, marta.box().open, marta.answers.writing("one"), store.view(LUCIA).prepared_message], [YES, id, true, false, null]);
  await marta.talk.say();
  assert.deepEqual([store.words().at(-1), store.messages.at(-1).id, marta.box().ready], [["marta", YES], id, null]);

  store.say(LUCIA, "¿Y si no?");
  const other = store.prepares(MARTA, "Entonces el 7.");
  await marta.answers.look();
  marta.talk.type("Entonces el día 7.");
  assert.deepEqual([[...marta.tab.keys()], marta.answers.writing("one")], [["say:one"], true]);
  const loaded = await panel(store, MARTA, marta.tab);
  assert.deepEqual([loaded.box().text, loaded.box().id, loaded.box().beside], ["Entonces el día 7.", other, false], "half written, it waits in that tab, in the place of the one of the agent");
  loaded.talk.type("Entonces el 7.");
  assert.deepEqual([...loaded.tab], [], "written back as it was, there is nothing of theirs to keep");
  loaded.talk.type("Entonces, el día 7.");
  await loaded.talk.say();
  assert.deepEqual([store.words().at(-1), store.messages.at(-1).id], [["marta", "Entonces, el día 7."], other]);

  store.prepares(MARTA, "Gracias.");
  await loaded.answers.look();
  store.way.next.push("lost after");
  await loaded.talk.drop();
  assert.deepEqual([loaded.box().problem, loaded.box().text], [{ kind: "unsureDropped" }, "Gracias."]);
  await loaded.talk.drop();
  assert.deepEqual([store.view(MARTA).prepared_message, loaded.box().text, loaded.box().open, store.messages.length], [null, "", true, 5]);
});

test("the agent changes what it had prepared: it is said, nothing goes that they have not read, and what they were writing stays", async () => {
  const store = company({ said: [[MARTA, WHICH], [LUCIA, THAT]] }), marta = await panel(store, MARTA);
  store.prepares(MARTA, YES);
  await marta.answers.look();
  assert.deepEqual([marta.box().text, marta.box().problem], [YES, null]);
  store.prepares(MARTA, "No.");
  await marta.talk.say();
  assert.deepEqual([store.messages.length, marta.box().text, marta.box().problem, marta.now().busy], [2, "No.", { kind: "another" }, null], "the one that was in front is not there any more");
  store.prepares(MARTA, YES);
  await marta.answers.look();
  assert.deepEqual([marta.box().text, marta.box().problem], [YES, { kind: "another" }], "also when it is read by itself");

  marta.talk.type("Sí, y avisa a Pedro.");
  store.prepares(MARTA, "Mejor el 3.");
  await marta.answers.look();
  assert.deepEqual([marta.box().text, marta.box().beside, marta.box().ready.text], ["Sí, y avisa a Pedro.", true, "Mejor el 3."]);
  await marta.talk.say();
  assert.deepEqual([store.messages.length, marta.box().text, marta.box().problem], [2, "Sí, y avisa a Pedro.", { kind: "another" }]);
  await marta.talk.say();
  assert.deepEqual([store.words().at(-1), marta.box().text], [["marta", "Sí, y avisa a Pedro."], "Mejor el 3."], "theirs goes, and the one of the agent is still to be sent");

  marta.talk.type("Otra cosa.");
  store.prepares(MARTA, "El 3, a las 10.");
  await marta.answers.look();
  marta.talk.use();
  assert.deepEqual([marta.box().text, marta.box().beside, [...marta.tab]], ["El 3, a las 10.", false, []]);
});

test("answered or taken away while they were writing: it says so, and their words can be copied until they close it", async () => {
  const store = company({ said: [[MARTA, WHICH]] }), lucia = await panel(store, LUCIA);
  lucia.talk.type(THAT);
  store.one.answered = { by: MARTA, at: AT, choice: "new", version: 1, text: null, deleted: null };
  await lucia.answers.look();
  assert.deepEqual([lucia.now().request.state, lucia.box().text, lucia.answers.writing("one")], ["answered", THAT, true]);
  lucia.talk.forget();
  assert.deepEqual([lucia.box().text, lucia.answers.writing("one"), [...lucia.tab]], ["", false, []]);

  const other = company({ said: [[MARTA, WHICH]] }), hers = await panel(other, LUCIA);
  hers.talk.type(THAT);
  other.one.out = true;
  await hers.talk.say();
  assert.deepEqual([hers.left, hers.now().busy, hers.box().text, hers.answers.writing("one")], [["one"], null, THAT, true]);
});

test("a message that arrives stops the approval until they have read it, and one of theirs does not", async () => {
  const store = company({ said: [[MARTA, WHICH], [LUCIA, THAT]] }), marta = await panel(store, MARTA);
  store.one.draft = { id: "d1", title: "Roscones", text: "Sale el día 2." };
  await marta.answers.look();
  marta.answers.accept();
  await marta.says(YES);
  assert.deepEqual([marta.now().changed, marta.now().problem], [null, null]);
  store.say(LUCIA, "Perdona, la de desayunos.");
  await marta.answers.approve();
  assert.deepEqual([store.one.answered, marta.now().changed, marta.now().problem, marta.now().busy], [null, "said", "said", null]);
  await marta.answers.approve();
  assert.equal(store.one.answered, null, "pressing again is not reading it");
  // Writing back is not saying that what else changed has been read.
  store.texts.push("Paga a 30 días.");
  await marta.answers.look();
  await marta.says("Vale, la cambio.");
  assert.notEqual(marta.now().changed, null);
  marta.answers.accept(frontOf(marta.now().request));
  await marta.answers.approve();
  assert.deepEqual([store.one.answered?.choice, marta.done], ["new", ["answered"]]);
});

test("Inicio lists what each one can do now: what they were asked back, what their agent prepared and who has written", () => {
  const base = { kind: "question", state: "waiting", client: SHOP, area: { id: "accounts", name: "Cuentas" }, question: ASKED, asked_by: LUCIA, asked_at: AT, drafted_by: null, drafted_at: null, answered: null, your_turn: true, prepared_message: false, turn: "area", last: null };
  const from = (by, text) => ({ by, at: AT, text }), body = { schema_version: SCHEMA, mine: [], to_send: [], more_to_answer: 0,
    to_reply: [{ ...base, id: "a", turn: "asker", last: from(MARTA, WHICH) }, { ...base, id: "b", turn: "asker", last: from(MARTA, WHICH), prepared_message: true }, { ...base, id: "c", last: from(LUCIA, THAT), prepared_message: true }],
    to_answer: [{ ...base, id: "d" }, { ...base, id: "e", last: from(LUCIA, THAT) }, { ...base, id: "f", last: from(MARTA, WHICH), prepared_message: true }, { ...base, id: "g", turn: "asker", last: from(MARTA, WHICH), your_turn: false }, { ...base, id: "h", turn: "asker", last: from(MARTA, WHICH), your_turn: false }] };
  assert.deepEqual(requestRows(body, { me: "x", read: () => false, held: () => "h", now: NOW }).map(({ id, label, title, context }) => [id, label, title, context.replace(SHOP.name + " · ", "")]), [
    ["a", "Pregunta", WHICH, "Marta Ruiz espera tu respuesta"], ["b", "Mensaje sin enviar", WHICH, "Lo preparó tu agente"], ["c", "Mensaje sin enviar", ASKED, "Lo preparó tu agente"],
    ["d", "Pregunta", ASKED, "Pregunta Lucía Ramos"], ["e", "Pregunta", ASKED, "Lucía Ramos ha contestado"], ["f", "Mensaje sin enviar", ASKED, "Lo preparó tu agente"], ["h", "Pregunta", ASKED, "Esperas a Lucía Ramos"]]);
});

test("in the page of the client it opens in its place, what is said stays in front, and going to another client closes it", async () => {
  const store = company({ said: [[MARTA, WHICH]] }), done = [], asking = createAsking({ ...store.as(LUCIA), done: (...what) => done.push(what) }), state = () => asking.answers.state();
  await asking.seen("cl_shop", { kind: "ready" });
  assert.deepEqual([asking.of("cl_shop").waiting.map(({ turn }) => turn), asking.of("cl_shop").open], [["asker"], null]);
  asking.show("cl_shop", "one");
  await tick();
  assert.deepEqual([asking.of("cl_shop").open, asking.of("cl_other").open], ["one", null]);
  asking.answers.talk.type(THAT);
  await asking.answers.talk.say();
  await tick();
  assert.deepEqual([done, state().request.messages.length, asking.of("cl_shop").waiting[0].turn], [[["said", ASKED, "cl_shop"]], 2, "area"]);
  store.say(MARTA, YES);
  await asking.again("cl_shop");
  await tick();
  assert.deepEqual([state().request.messages.length, asking.of("cl_shop").waiting[0].last.text], [3, YES]);

  // Answered while she was writing: it stays until she closes it.
  asking.answers.talk.type("Una cosa más.");
  store.one.out = true;
  await asking.load("cl_shop");
  assert.deepEqual([asking.of("cl_shop").waiting, asking.of("cl_shop").lost], [[], "one"]);
  asking.seen("cl_other", null);
  assert.equal(state(), null);

  // Whoever can answer sees there the ones that wait for who asked, and goes on with them.
  const other = company({ said: [[MARTA, WHICH]] }), marta = createAsking({ ...other.as(MARTA), done: (...what) => done.push(what) });
  await marta.seen("cl_shop", { kind: "ready" });
  assert.deepEqual(marta.of("cl_shop").theirs.map(({ id }) => id), ["one"]);
  marta.show("cl_shop", "one");
  await tick();
  marta.show("cl_shop", "one");
  assert.equal(marta.answers.state(), null);
});
