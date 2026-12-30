// What is said about a question before it is answered, without a browser: the box where a person writes or sends what their agent
// prepared, when an answer is lost, when somebody writes meanwhile and when it is over. The store is a small one that follows
// docs/contracts/oiksys-requests-v1.md, «The conversation»; the real one has tests/requests-talk.test.mjs, and the pages, tests/talk-page.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAnswers, createAsking, frontOf, requestRows } from "../public/_frame/v1/requests.js";
import { callOf, drawnOf, whereOf } from "../public/_frame/v1/talk.js";

const ASKER = { id: "asker", display_name: "Lucía Ramos" }, ANSWERER = { id: "answerer", display_name: "Marta Ruiz" };
const SHOP = { id: "cl_shop", name: "Panadería Calamiga" }, AT = "2026-12-30T10:00:00.000Z", NOW = Date.parse("2026-12-30T12:00:00.000Z"), SCHEMA = "oiksys.requests.v1";
const ASKED = "¿Se puede publicar el día 2?", WHICH = "¿La de roscones o la de desayunos?", THAT = "La de roscones.", YES = "Sí, si aprueba la foto antes del 31.";
const tick = () => new Promise((done) => setTimeout(done)), no = (status, code) => ({ status, body: { error: { code } } });

/** One question of Lucía, that Marta can answer. `way.next`: what happens to the next write: "lost before", "lost after" or an answer. */
function company({ said = [], texts = [] } = {}) {
  const messages = [], prepared = {}, gone = new Set(), way = { next: [], writes: [] }, one = { seen: null, draft: null, answered: null, out: false };
  let n = 0, ids = 0;
  const say = (by, text, id = `m${++n}`) => { messages.push({ id, by, text, at: AT, program: null }); one.seen = null; return id; };
  for (const [by, text] of said) say(by, text);
  const last = () => messages.at(-1) ?? null, turn = () => (one.answered ? null : last() && last().by.id !== ASKER.id && !one.seen ? "asker" : "area");
  const view = (who) => {
    const asked = who.id === ASKER.id, open = !one.answered, draft = !asked && one.draft, approve = { new: Boolean(open && draft), replaces: false, still_right: open && !asked && texts.length > 0 };
    return structuredClone({ id: "one", kind: "question", state: one.answered ? "answered" : one.draft ? "drafted" : "waiting", client: SHOP, area: { id: "accounts", name: "Cuentas" }, question: ASKED, about: null, asked_by: ASKER, asked_at: AT, asked_program: null,
      drafted_by: one.draft && ANSWERER, drafted_at: one.draft && AT, drafted_program: null, draft: draft ? { id: draft.id, title: draft.title, text: draft.text } : null, can_be_answered: open || null, answer: one.answered,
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
      const row = { ...view(who), last: last() && structuredClone(last()), answered: null, your_turn: (turn() === "asker") === (who.id === ASKER.id) };
      return { schema_version: SCHEMA, mine: who.id === ASKER.id ? [row] : [], more_mine: 0, to_answer: who.id === ANSWERER.id ? [row] : [], to_send: [], to_reply: [] };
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
  const store = company(), answerer = await panel(store, ANSWERER), asker = await panel(store, ASKER);
  assert.deepEqual([answerer.box().text, answerer.box().open, answerer.answers.writing("one")], ["", false, false]);
  await answerer.says(` ${WHICH}\r\n`);
  assert.deepEqual([store.words(), answerer.stays, answerer.done, answerer.answers.held(), answerer.now().request.turn, answerer.box().text, [...answerer.tab]], [[["answerer", WHICH]], ["one"], [], "one", "asker", "", []]);
  answerer.answers.leave();
  assert.deepEqual([answerer.left, answerer.answers.held()], [["one"], null], "one that stayed only because it was open goes with it");

  await asker.answers.look();
  assert.equal(asker.now().problem, "said", "what arrives while she looks is said");
  await asker.says(THAT);
  assert.deepEqual([store.words().at(-1), asker.done, asker.stays, asker.now().problem], [["asker", THAT], ["said"], [], null]);
});

test("«Visto» writes nothing, and gives the turn back", async () => {
  const store = company({ said: [[ANSWERER, WHICH]] }), asker = await panel(store, ASKER);
  store.say(ANSWERER, "Espera, ya lo veo.");
  await asker.talk.seen();
  assert.deepEqual([store.one.seen, asker.done, asker.box().problem, asker.now().request.messages.length], [null, [], { kind: "said" }, 2], "not of what she has not read");
  store.way.next.push("lost before");
  await asker.talk.seen();
  assert.deepEqual([asker.box().problem, asker.now().busy], [{ kind: "unsureSeen" }, null]);
  await asker.talk.seen();
  assert.deepEqual([store.one.seen, asker.done, store.messages.length, asker.now().request.turn], [AT, ["seen"], 2, "area"]);
});

test("a message whose answer is lost is sent once, whether it had arrived or not, also after loading the page again", async () => {
  for (const lost of ["lost before", "lost after"]) {
    const store = company(), answerer = await panel(store, ANSWERER);
    store.way.next.push(lost);
    await answerer.says(WHICH);
    assert.deepEqual([answerer.box().problem, answerer.box().text, answerer.now().busy, answerer.done], [{ kind: "unknown" }, WHICH, null, []], lost);
    await answerer.talk.say();
    assert.deepEqual([store.words(), answerer.box().problem, answerer.box().text], [[["answerer", WHICH]], null, ""], lost);

    store.way.next.push(lost);
    await answerer.says("Es para el cartel.");
    const again = await panel(store, ANSWERER, answerer.tab);
    assert.equal(again.box().text, lost === "lost after" ? "" : "Es para el cartel.", "what is there already is not to be sent again");
    if (lost === "lost before") await again.talk.say();
    assert.deepEqual([store.words().length, [...again.tab]], [2, []], lost);
  }
});

test("somebody writes meanwhile: nothing goes, what they said is in front, and pressing again sends it", async () => {
  const store = company(), answerer = await panel(store, ANSWERER);
  answerer.talk.type(WHICH);
  store.say(ASKER, "Es la del día 2.");
  await answerer.talk.say();
  assert.deepEqual([store.words(), answerer.box().problem, answerer.box().text, answerer.now().request.messages.length], [[["asker", "Es la del día 2."]], { kind: "said" }, WHICH, 1]);
  // What was drawn where they pressed is not what is there now.
  const before = drawnOf(answerer.now());
  store.say(ASKER, "O la del 3.");
  await answerer.answers.look();
  await answerer.talk.say(before);
  assert.equal(store.messages.length, 2);
  await answerer.talk.say(drawnOf(answerer.now()));
  assert.deepEqual([store.words().at(-1), answerer.box().problem], [["answerer", WHICH], null]);
});

test("what is missing or too long is said before anything goes, and a refused character too", async () => {
  const store = company(), answerer = await panel(store, ANSWERER);
  await answerer.says("  \n ");
  assert.deepEqual([answerer.box().problem.kind, store.way.writes], ["noMessage", []]);
  await answerer.says("a".repeat(1003));
  assert.deepEqual([answerer.box().problem, store.way.writes], [{ kind: "longMessage", over: 3 }, []]);
  store.way.next.push(no(400, "invalid_request"));
  await answerer.says("algo");
  assert.deepEqual([answerer.box().problem, answerer.box().text], [{ kind: "invalid" }, "algo"]);
  answerer.talk.type("algo más");
  assert.equal(answerer.box().problem, null);
});

test("what their agent prepared is in the box, and goes as it is or with their words, or is thrown away", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), id = store.prepares(ANSWERER, YES), answerer = await panel(store, ANSWERER);
  assert.deepEqual([answerer.box().text, answerer.box().id, answerer.box().open, answerer.answers.writing("one"), store.view(ASKER).prepared_message], [YES, id, true, false, null]);
  await answerer.talk.say();
  assert.deepEqual([store.words().at(-1), store.messages.at(-1).id, answerer.box().ready], [["answerer", YES], id, null]);

  store.say(ASKER, "¿Y si no?");
  const other = store.prepares(ANSWERER, "Entonces el 7.");
  await answerer.answers.look();
  answerer.talk.type("Entonces el día 7.");
  assert.deepEqual([[...answerer.tab.keys()], answerer.answers.writing("one")], [["say:one"], true]);
  const loaded = await panel(store, ANSWERER, answerer.tab);
  assert.deepEqual([loaded.box().text, loaded.box().id, loaded.box().beside], ["Entonces el día 7.", other, false], "half written, it waits in that tab, in the place of the one of the agent");
  loaded.talk.type("Entonces el 7.");
  assert.deepEqual([...loaded.tab], [], "written back as it was, there is nothing of theirs to keep");
  loaded.talk.type("Entonces, el día 7.");
  await loaded.talk.say();
  assert.deepEqual([store.words().at(-1), store.messages.at(-1).id], [["answerer", "Entonces, el día 7."], other]);

  store.prepares(ANSWERER, "Gracias.");
  await loaded.answers.look();
  store.way.next.push("lost after");
  await loaded.talk.drop();
  assert.deepEqual([loaded.box().problem, loaded.box().text], [{ kind: "unsureDropped" }, "Gracias."]);
  await loaded.talk.drop();
  assert.deepEqual([store.view(ANSWERER).prepared_message, loaded.box().text, loaded.box().open, store.messages.length], [null, "", true, 5]);
});

test("the agent changes what it had prepared: it is said, nothing goes that they have not read, and what they were writing stays", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), answerer = await panel(store, ANSWERER);
  store.prepares(ANSWERER, YES);
  await answerer.answers.look();
  assert.deepEqual([answerer.box().text, answerer.box().problem], [YES, null]);
  store.prepares(ANSWERER, "No.");
  await answerer.talk.say();
  assert.deepEqual([store.messages.length, answerer.box().text, answerer.box().problem, answerer.now().busy], [2, "No.", { kind: "another" }, null], "the one that was in front is not there any more");
  store.prepares(ANSWERER, YES);
  await answerer.answers.look();
  assert.deepEqual([answerer.box().text, answerer.box().problem], [YES, { kind: "another" }], "also when it is read by itself");

  answerer.talk.type("Sí, y avisa a Pedro.");
  store.prepares(ANSWERER, "Mejor el 3.");
  await answerer.answers.look();
  assert.deepEqual([answerer.box().text, answerer.box().beside, answerer.box().ready.text], ["Sí, y avisa a Pedro.", true, "Mejor el 3."]);
  await answerer.talk.say();
  assert.deepEqual([store.messages.length, answerer.box().text, answerer.box().problem], [2, "Sí, y avisa a Pedro.", { kind: "another" }]);
  await answerer.talk.say();
  assert.deepEqual([store.words().at(-1), answerer.box().text], [["answerer", "Sí, y avisa a Pedro."], "Mejor el 3."], "theirs goes, and the one of the agent is still to be sent");

  answerer.talk.type("Otra cosa.");
  store.prepares(ANSWERER, "El 3, a las 10.");
  await answerer.answers.look();
  answerer.talk.use();
  assert.deepEqual([answerer.box().text, answerer.box().beside, [...answerer.tab]], ["El 3, a las 10.", false, []]);
});

test("their agent prepares another one while «Descartar» is pressed: only the one that was in front is thrown away", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), answerer = await panel(store, ANSWERER), there = () => store.view(ANSWERER).prepared_message?.text ?? null;
  // In the box as it is, and beside what they are writing.
  for (const own of ["", "Mejor el 5."]) {
    store.prepares(ANSWERER, YES);
    await answerer.answers.look();
    if (own) answerer.talk.type(own);
    const drawn = drawnOf(answerer.now());
    store.prepares(ANSWERER, "No.");
    await answerer.answers.look();
    await answerer.talk.drop(drawn);
    assert.deepEqual([there(), answerer.box().ready.text, answerer.box().problem, answerer.box().text, answerer.now().busy], ["No.", "No.", { kind: "another" }, own || "No.", null]);
    // Now it is the one that they have in front.
    await answerer.talk.drop(drawnOf(answerer.now()));
    assert.deepEqual([there(), answerer.box().ready, answerer.box().problem, answerer.box().text], [null, null, null, own]);
  }
});

test("answered or taken away while they were writing: it says so, and their words can be copied until they close it", async () => {
  const store = company({ said: [[ANSWERER, WHICH]] }), asker = await panel(store, ASKER);
  asker.talk.type(THAT);
  store.one.answered = { by: ANSWERER, at: AT, choice: "new", version: 1, text: null, deleted: null };
  await asker.answers.look();
  assert.deepEqual([asker.now().request.state, asker.box().text, asker.answers.writing("one")], ["answered", THAT, true]);
  asker.talk.forget();
  assert.deepEqual([asker.box().text, asker.answers.writing("one"), [...asker.tab]], ["", false, []]);

  const other = company({ said: [[ANSWERER, WHICH]] }), hers = await panel(other, ASKER);
  hers.talk.type(THAT);
  other.one.out = true;
  await hers.talk.say();
  assert.deepEqual([hers.left, hers.now().busy, hers.box().text, hers.answers.writing("one")], [["one"], null, THAT, true]);
});

test("a message that arrives stops the approval until they have read it, and one of theirs does not", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), answerer = await panel(store, ANSWERER);
  store.one.draft = { id: "d1", title: "Roscones", text: "Sale el día 2." };
  await answerer.answers.look();
  answerer.answers.accept();
  await answerer.says(YES);
  assert.deepEqual([answerer.now().changed, answerer.now().problem], [null, null]);
  store.say(ASKER, "Perdona, la de desayunos.");
  await answerer.answers.approve();
  assert.deepEqual([store.one.answered, answerer.now().changed, answerer.now().problem, answerer.now().busy], [null, "said", "said", null]);
  await answerer.answers.approve();
  assert.equal(store.one.answered, null, "pressing again is not reading it");
  // Writing back is not saying that what else changed has been read.
  store.texts.push("Paga a 30 días.");
  await answerer.answers.look();
  await answerer.says("Vale, la cambio.");
  assert.notEqual(answerer.now().changed, null);
  answerer.answers.accept(frontOf(answerer.now().request));
  await answerer.answers.approve();
  assert.deepEqual([store.one.answered?.choice, answerer.done], ["new", ["answered"]]);
});

test("Inicio lists what each one can do now: what they were asked back, what their agent prepared and who has written", () => {
  const base = { kind: "question", state: "waiting", client: SHOP, area: { id: "accounts", name: "Cuentas" }, question: ASKED, asked_by: ASKER, asked_at: AT, drafted_by: null, drafted_at: null, answered: null, your_turn: true, prepared_message: false, turn: "area", last: null };
  const from = (by, text) => ({ by, at: AT, text }), body = { schema_version: SCHEMA, mine: [], to_send: [], more_to_answer: 0,
    to_reply: [{ ...base, id: "a", turn: "asker", last: from(ANSWERER, WHICH) }, { ...base, id: "b", turn: "asker", last: from(ANSWERER, WHICH), prepared_message: true }, { ...base, id: "c", last: from(ASKER, THAT), prepared_message: true }],
    to_answer: [{ ...base, id: "d" }, { ...base, id: "e", last: from(ASKER, THAT) }, { ...base, id: "f", turn: "asker", last: from(ANSWERER, WHICH), prepared_message: true }, { ...base, id: "g", turn: "asker", last: from(ANSWERER, WHICH), your_turn: false }, { ...base, id: "h", turn: "asker", last: from(ANSWERER, WHICH), your_turn: false },
      { ...base, id: "i", turn: "asker", last: from(ANSWERER, YES), state: "drafted" }] };
  assert.deepEqual(requestRows(body, { me: "x", read: () => false, held: () => "h", now: NOW }).map(({ id, label, title, context }) => [id, label, title, context.replace(SHOP.name + " · ", "")]), [
    ["a", "Pregunta", ASKED, "Marta te ha contestado"], ["b", "Pregunta", ASKED, "Marta te ha contestado"], ["c", "Mensaje sin enviar", ASKED, "Tu agente ha escrito un mensaje"],
    ["d", "Pregunta", ASKED, "Pregunta Lucía Ramos"], ["e", "Pregunta", ASKED, "Lucía te ha contestado"], ["f", "Mensaje sin enviar", ASKED, "Tu agente ha escrito un mensaje"], ["h", "Pregunta", ASKED, "Le toca a Lucía"], ["i", "Pregunta", ASKED, "Queda guardar lo acordado"]]);
});

test("in the page of the client it opens in its place, what is said stays in front, and going to another client closes it", async () => {
  const store = company({ said: [[ANSWERER, WHICH]] }), done = [], asking = createAsking({ ...store.as(ASKER), done: (...what) => done.push(what) }), state = () => asking.answers.state();
  await asking.seen("cl_shop", { kind: "ready" });
  await tick();
  assert.deepEqual([asking.of("cl_shop").talks.map(({ turn }) => turn), asking.of("cl_shop").waiting, asking.of("cl_shop").open], [["asker"], [], "one"], "the one that waits for them is open when they arrive");
  asking.show("cl_shop", "one");
  await asking.load("cl_shop");
  assert.equal(asking.of("cl_shop").open, null, "and what they close stays closed");
  asking.show("cl_shop", "one");
  await tick();
  assert.deepEqual([asking.of("cl_shop").open, asking.of("cl_other").open], ["one", null]);
  asking.answers.talk.type(THAT);
  await asking.answers.talk.say();
  await tick();
  assert.deepEqual([done, state().request.messages.length, asking.of("cl_shop").talks[0].turn], [[["said", ASKED, "cl_shop"]], 2, "area"]);
  store.say(ANSWERER, YES);
  await asking.again("cl_shop");
  await tick();
  assert.deepEqual([state().request.messages.length, asking.of("cl_shop").talks[0].last.text], [3, YES]);

  // Answered while she was writing: it stays until she closes it.
  asking.answers.talk.type("Una cosa más.");
  store.one.out = true;
  await asking.load("cl_shop");
  assert.deepEqual([asking.of("cl_shop").talks, asking.of("cl_shop").lost], [[], "one"]);
  asking.seen("cl_other", null);
  assert.equal(state(), null);

  // Whoever can answer sees there the ones that wait for who asked, and goes on with them.
  const other = company({ said: [[ANSWERER, WHICH]] }), answerer = createAsking({ ...other.as(ANSWERER), done: (...what) => done.push(what) });
  await answerer.seen("cl_shop", { kind: "ready" });
  assert.deepEqual([answerer.of("cl_shop").talks.map(({ id }) => id), answerer.of("cl_shop").open], [["one"], null]);
  answerer.show("cl_shop", "one");
  await tick();
  answerer.show("cl_shop", "one");
  assert.equal(answerer.answers.state(), null);
});

test("«Visto» without opening it is of what was in front, and what somebody has written since opens instead", async () => {
  const store = company({ said: [[ANSWERER, WHICH]] }), done = [], asking = createAsking({ ...store.as(ASKER), done: (what) => done.push(what) }), row = () => asking.of("cl_shop").talks[0];
  await asking.load("cl_shop");
  if (asking.of("cl_shop").open) asking.show("cl_shop", "one");
  const before = row();
  store.say(ANSWERER, "O la del 3.");
  await asking.saw("cl_shop", before);
  assert.deepEqual([store.one.seen, done, asking.of("cl_shop").open], [null, [], "one"]);
  asking.show("cl_shop", "one");
  store.way.next.push("lost before");
  await asking.saw("cl_shop", row());
  assert.deepEqual([store.one.seen, done, asking.problem("one"), asking.busy("one")], [null, [], "unsureSeen", false]);
  await asking.saw("cl_shop", row());
  assert.deepEqual([store.one.seen, done, asking.problem("one"), store.messages.length], [AT, ["seen"], null, 2]);
});

test("what was said is read again under what was kept, once", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), asking = createAsking({ ...store.as(ASKER), done: () => {} });
  store.one.answered = { by: ANSWERER, at: AT, choice: "new", version: 1, text: null, deleted: null };
  const reading = asking.recall("one");
  assert.equal(asking.recalled("one").kind, "loading");
  await reading;
  assert.deepEqual([asking.recalled("one").kind, asking.recalled("one").request.messages.map(({ text }) => text)], ["ready", [WHICH, THAT]]);
  store.one.out = true;
  await asking.recall("one");
  assert.equal(asking.recalled("one").kind, "ready");
  await asking.recall("one", true);
  assert.equal(asking.recalled("one").kind, "down");
});

test("on the page of a client that is taken away: of what was read nothing stays in the form, and it is there again when the client is", async () => {
  const YES_ = { title: "Roscones", text: YES }, READ = [ASKED, WHICH, THAT, ASKER.display_name, SHOP.name];
  for (const [how, lose] of [["the page has no client", (asking) => asking.seen(null, null)], ["what is known of it is closed", (asking) => asking.seen("cl_shop", { kind: "denied" })], ["the list has no question", (asking) => asking.load("cl_shop")]]) {
    const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), asking = createAsking({ ...store.as(ANSWERER), done: () => {} }), state = () => asking.answers.state();
    await asking.seen("cl_shop", { kind: "ready" });
    if (!state()) asking.show("cl_shop", "one");
    await tick();
    asking.answers.write(state().front, YES_);
    asking.answers.type({ text: "Sí, pero solo el 2." });
    assert.equal(READ.every((words) => JSON.stringify(state().request).includes(words)), true);
    store.one.out = true;
    await lose(asking);
    await tick();
    assert.deepEqual([state().kind, state().request, state().form.title, state().form.text, state().form.problem], ["gone", null, "", "Sí, pero solo el 2.", { kind: "away" }], how);
    assert.deepEqual(READ.filter((words) => JSON.stringify([state(), asking.of("cl_shop")]).includes(words)), [], how);
    store.one.out = false;
    await asking.seen(null, null);
    await asking.seen("cl_shop", { kind: "ready" });
    await tick();
    await asking.answers.look();
    assert.deepEqual([state().kind, state().request?.question, state().form.text, state().form.problem], ["ready", ASKED, "Sí, pero solo el 2.", null], how);
  }
  // Asking something from there: who can answer goes too, and the words stay.
  const store = company(), as = store.as(ASKER), asking = createAsking({ ...as, read: async (url) => (url.endsWith("/request-areas") && !store.one.out ? { schema_version: SCHEMA, areas: [{ id: "accounts", name: "Cuentas", people: [ANSWERER] }] } : as.read(url)), done: () => {} });
  await asking.seen("cl_shop", { kind: "ready" });
  await asking.ask("cl_shop");
  asking.type({ question: "¿Y el 3?" });
  store.one.out = true;
  await asking.seen(null, null);
  await tick();
  assert.deepEqual([asking.form().question, asking.form().areas.list, asking.form().problem], ["¿Y el 3?", [], { kind: "gone" }]);
  store.one.out = false;
  await asking.seen("cl_shop", { kind: "ready" });
  await tick();
  assert.deepEqual([asking.form().question, asking.form().areas.list.length, asking.form().area], ["¿Y el 3?", 1, "accounts"]);
});

test("whose turn it is, with whom they speak, and when what is left is to keep what was agreed", async () => {
  const at = (store, who) => { const { asks, mine, keep, other, theirs } = whereOf(store.view(who), who.id); return [asks, mine, keep, other?.id ?? null, theirs]; }, store = company();
  assert.deepEqual([at(store, ASKER), at(store, ANSWERER)], [[true, false, false, null, false], [false, true, false, "asker", false]]);
  store.say(ANSWERER, WHICH);
  assert.deepEqual([at(store, ASKER), at(store, ANSWERER)], [[true, true, false, "answerer", true], [false, false, false, "asker", false]]);
  store.say(ASKER, THAT);
  store.one.draft = { id: "d1", title: "Roscones", text: YES };
  assert.deepEqual([at(store, ASKER), at(store, ANSWERER)], [[true, false, false, "answerer", false], [false, true, true, "asker", true]]);
  // A line of a list only has the last message, that here is of whoever asked: with whom they speak is not known, and the face beside it is theirs.
  const { messages, can_answer: _, ...line } = store.view(ASKER), inList = whereOf({ ...line, last: messages.at(-1) }, ASKER.id);
  assert.deepEqual([inList.other, inList.face.id, whereOf(store.view(ASKER), ASKER.id).face.id, whereOf(store.view(ANSWERER), ANSWERER.id).face.id], [null, "asker", "answerer", "asker"]);
  // Two people with the same first name are called by all of theirs.
  assert.deepEqual([callOf(ASKER, [ASKER, ANSWERER], "alguien"), callOf(ASKER, [{ id: "z", display_name: "Lucía Gil" }], "alguien"), callOf({ id: "y", display_name: null }, [], "alguien")], ["Lucía", "Lucía Ramos", "alguien"]);
});

test("what is written without a pause goes, though it was drawn before, and the reply that answers it is what is kept to begin with", async () => {
  const store = company({ said: [[ANSWERER, WHICH], [ASKER, THAT]] }), answerer = await panel(store, ANSWERER), drawn = drawnOf(answerer.now());
  answerer.talk.type(YES);
  await answerer.talk.say(drawn);
  assert.deepEqual(store.words().at(-1), ["answerer", YES]);
  answerer.answers.write(undefined, { title: "Roscones", text: YES });
  assert.deepEqual([answerer.now().form.title, answerer.now().form.text], ["Roscones", YES]);
});
