// A question about a client, without a browser: what whoever asks and whoever answers have in front when an answer is lost, when
// somebody else was first and when they may no longer. The store is a small one that follows docs/contracts/oiksys-requests-v1.md;
// the real one has tests/requests.test.mjs, and the pages, tests/requests-page.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { answersRead, createAnswers, createAsking, frontOf, lineOf, requestRows, titleOf, TOLD } from "../public/_frame/v1/requests.js";
import Q from "../public/_frame/v1/es-requests.js";

const BEA = { id: "bea", display_name: "Bea Ejemplo" }, OLGA = { id: "olga", display_name: "Olga Ejemplo" }, LUIS = { id: "luis", display_name: "Luis Pardo" };
const HOTEL = { id: "cl_hotel", name: "Hotel Cala Surna" }, AT = "2026-12-28T20:40:00.000Z", NOW = Date.parse("2026-12-29T09:00:00.000Z"), SCHEMA = "oiksys.requests.v1";
const ASKED = "¿Cómo paga?", SAID = { title: "Cómo paga", text: "A 30 días." }, tick = () => new Promise((done) => setTimeout(done));
const MORE = { choice: "new", text_id: null };
const no = (status, code) => ({ status, body: { error: { code } } });

/** One question and the texts of the hotel. `way.next`: what happens to the next write: "lost before", "lost after" or an answer. */
function company({ may = { edit: true, confirm: true } } = {}) {
  const way = { next: [], writes: [], reads: [], refuse: null }, all = new Map(), withdrawn = new Set(), texts = [];
  let n = 0;
  const known = () => texts.map(({ id, text }) => id + text).join(" "), cited = ({ source }) => texts.find(({ id }) => id === source);
  const view = (one, who) => {
    const asked = one.asked_by.id === who.id, open = !one.answered, draft = one.draft && (may.confirm || one.draft.by.id === who.id) && !asked ? one.draft : null, words = Boolean(open && draft && may.confirm && !asked);
    const approve = { new: words && may.new !== false, replaces: words && may.edit && texts.length > 0, still_right: open && may.confirm && !asked && texts.length > 0 };
    return { id: one.id, kind: "question", state: one.answered ? "answered" : one.draft ? "drafted" : "waiting", client: HOTEL, area: { id: "admin", name: "Administrador" }, question: one.question, about: null, asked_by: one.asked_by, asked_at: AT,
      drafted_by: one.draft?.by ?? null, drafted_at: one.draft ? AT : null, draft: draft && { id: draft.id, title: draft.title, text: draft.text, ...(cited(draft) ? { source: { text: cited(draft), changed: false } } : {}) }, can_be_answered: open ? true : null,
      answer: one.answered ? { by: one.answered.by, at: AT, choice: one.answered.choice, version: 1, text: texts.find(({ id }) => id === one.answered.text_id) ?? null, deleted: null } : null,
      may: { draft: open && may.edit && !asked && (!one.draft || Boolean(draft)), discard: Boolean(open && one.draft && may.confirm && !asked), approve, delete: asked },
      ...(Object.values(approve).includes(true) ? { review: { known: known(), readers: 4, texts: [...texts] } } : {}) };
  };
  const listed = (one) => { const { draft, can_be_answered, may, answer, review, ...rest } = view(one, OLGA); return { ...rest, your_turn: false, answered: one.answered ? { by: one.answered.by, at: AT, text_id: one.answered.text_id } : null, can_answer: one.answered ? [] : [OLGA] }; };
  function write(who, url, body, method) {
    const [, id, step] = /requests\/([^/]+)(?:\/(\w+))?$/.exec(url), one = all.get(id), kept = () => ({ status: 200, body: { schema_version: SCHEMA, request: view(all.get(id), who) } });
    if (withdrawn.has(id)) return no(404, "not_found");
    if (method === "PUT" && !step) {
      if (one && one.question !== body.question) return no(409, "different_request");
      if (!one) all.set(id, { id, question: body.question, asked_by: who, draft: null, answered: null });
      return kept();
    }
    if (!one) return no(404, "not_found");
    if (method === "DELETE" && !step) { all.delete(id); withdrawn.add(id); return { status: 200, body: { schema_version: SCHEMA, deleted: true } }; }
    if (one.answered) return step === "approve" && one.answered.by.id === who.id && one.answered.draft_id === body.draft_id ? kept() : no(409, "already_answered");
    if (step === "draft" && method === "PUT") {
      if (one.draft?.by.id === who.id && one.draft.title === body.title && one.draft.text === body.text) return kept();
      if ((one.draft?.id ?? null) !== body.draft_id) return no(409, "draft_changed");
      one.draft = { id: `draft-${++n}`, title: body.title, text: body.text, by: who };
      return kept();
    }
    if ((one.draft?.id ?? null) !== body.draft_id) return no(409, "draft_changed");
    if (step === "draft") { one.draft = null; return kept(); }
    if (body.known !== known()) return no(409, "context_changed");
    if (body.choice === "new") texts.push({ id: `text-${++n}`, title: one.draft.title, text: one.draft.text });
    if (body.choice === "replaces") Object.assign(texts.find(({ id }) => id === body.text_id), { title: one.draft.title, text: one.draft.text });
    Object.assign(one, { answered: { by: who, choice: body.choice, draft_id: body.draft_id, text_id: body.text_id ?? texts.at(-1).id }, draft: null });
    return kept();
  }
  const as = (who, tab) => ({
    drafts: { get: (key) => tab.get(key) ?? null, set: (key, value) => (value ? tab.set(key, value) : tab.delete(key)) },
    read: async (url) => {
      way.reads.push(url);
      const status = way.refuse?.(url);
      if (status) throw Object.assign(new Error("refused"), { status });
      if (url.endsWith("/request-areas")) return { schema_version: SCHEMA, areas: way.areas ?? [{ id: "admin", name: "Administrador", people: [OLGA] }, { id: "management", name: "Gerencia", people: [LUIS] }] };
      if (url.includes("?client=")) return { schema_version: SCHEMA, mine: [...all.values()].map(listed), more_mine: 0, to_answer: [], to_send: [] };
      const one = all.get(url.split("/").at(-1));
      if (!one) throw Object.assign(new Error("not found"), { status: 404 });
      return { schema_version: SCHEMA, request: view(one, who) };
    },
    send: async (url, body, method) => {
      way.writes.push(`${method} ${url.split("/").slice(5).join("/")}`);
      const turn = way.next.shift();
      if (turn === "lost before" || typeof turn === "object") { if (turn === "lost before") throw new Error("lost"); return turn; }
      const answer = write(who, url, body, method);
      if (turn === "lost after") throw new Error("lost");
      return structuredClone(answer);
    } });
  return { way, all, texts, as, write, ask: (id = "one", question = ASKED) => write(BEA, `/api/bff/v1/requests/${id}`, { question }, "PUT") };
}
/** The panel of Olga, with one question open. */
async function panel(store, tab = new Map(), who = OLGA) {
  const done = [], left = [], told = [], answers = createAnswers({ ...store.as(who, tab), finished: (...what) => done.push(what), left: (id) => left.push(id), told: (id) => told.push(id) });
  answers.open("one");
  await tick();
  return { answers, tab, done, left, told, now: () => answers.state(), write: (text = SAID.text) => { answers.write(); answers.type({ text }); return answers.draft(); } };
}

test("Inicio lists what this person can take further, and for a week the answers to what they asked", () => {
  const base = { state: "waiting", client: HOTEL, question: ASKED, asked_by: BEA, asked_at: AT, drafted_by: null, drafted_at: null, answered: null, your_turn: true }, answered = { by: OLGA, at: AT, text_id: "t" };
  const body = { schema_version: SCHEMA, more_to_answer: 0, to_send: [], to_answer: [{ ...base, id: "a" }, { ...base, id: "b", your_turn: false }, { ...base, id: "c", state: "drafted", drafted_by: OLGA, drafted_at: AT }],
    mine: [{ ...base, id: "d", your_turn: false }, { ...base, id: "e", state: "answered", answered }, { ...base, id: "f", state: "answered", answered }, { ...base, id: "g", state: "answered", answered: { ...answered, at: new Date(NOW - TOLD).toISOString() } }] };
  const rows = requestRows(body, { me: "olga", read: (id) => id === "f", now: NOW });
  assert.deepEqual(rows.map(({ key, kind, title, context, waits, unread }) => [key, kind, title, context, waits ?? false, unread]), [
    ["requests:a", "decision", ASKED, "Hotel Cala Surna · Pregunta Bea Ejemplo", true, false], ["requests:c", "decision", ASKED, "Hotel Cala Surna · Hay una respuesta sin aprobar", true, false]]);
  assert.deepEqual(requestRows(body, { me: "bea", read: (id) => id === "f", now: NOW }).slice(2).map(({ key, kind, context, unread }) => [key, kind, context, unread]), [
    ["requests:e", "notice", "Hotel Cala Surna · Contesta Olga Ejemplo", true], ["requests:f", "notice", "Hotel Cala Surna · Contesta Olga Ejemplo", false]]);
  // Over what waits until it is opened, here or on another device, and while the page where it was opened is there.
  const over = (o, mine = body.mine) => requestRows({ ...body, mine }, { me: "bea", read: () => false, now: NOW, ...o }).filter(({ reply }) => reply).map(({ id, reply, unread }) => [id, reply, unread]);
  assert.deepEqual([over({ read: (id) => id === "f" }), over({ read: () => true }), over({ read: () => true, kept: (id) => id === "f" }), over({}, [{ ...base, id: "e", state: "answered", answered: { ...answered, read: true } }])],
    [[["e", "Olga te ha contestado", true]], [], [["f", "Olga te ha contestado", false]], []]);
  // Whose face goes with it: whoever asks, or whoever answered.
  assert.deepEqual([rows, requestRows(body, { me: "bea", read: () => false, now: NOW }).slice(2)].map((some) => some.map(({ face }) => face)), [[BEA, BEA], [OLGA, OLGA]]);
  assert.deepEqual([rows.more, requestRows({ ...body, more_to_answer: 3 }, { me: "olga", read: () => false, now: NOW }).more], [[], [{ id: "requests" }]]);
  // An answer of another shape could not be read: it is not that nobody asks anything.
  for (const other of [null, {}, { ...body, schema_version: "other" }, { ...body, mine: null }]) assert.throws(() => requestRows(other, { me: "olga", read: () => false }), { status: 502 });
  assert.deepEqual([lineOf("  ¿Cómo paga? "), lineOf("Uno\nDos"), lineOf("Uno.\nDos"), lineOf("x".repeat(200), 10)], ["¿Cómo paga?", "Uno…", "Uno…", "xxxxxxxxxx…"]);
  // With only the last letters left out it is whole, and longer it ends with a word.
  const long = "¿Quién lleva la cuenta de Autoescuela Timón en la agencia y puede llamar para confirmar las fotos de los coches antes del viernes 8 de enero?";
  assert.deepEqual([long.length > 140, lineOf(long), lineOf(long, 60), lineOf(long, 57)], [true, long, "¿Quién lleva la cuenta de Autoescuela Timón en la agencia y…", "¿Quién lleva la cuenta de Autoescuela Timón en la agencia…"]);
  // Who can answer: each name once, and whoever has none, or the same one, is counted.
  assert.deepEqual([["Ana"], ["Ana", "Luis", "Eva"], ["Ana", "Luis", "Eva", "León"], ["Ana", "Ana"], ["Ana", "", ""], ["", ""]].map((all) => Q.ask.names(all)), ["Ana", "Ana, Luis o Eva", "Ana, Luis y 2 más", "Ana y 1 más", "Ana y 2 más", "alguien del equipo"]);
  assert.equal(Q.ask.names([""], "Administración"), "Administración");
});

test("the title of an answer is what was asked, and what cannot be cut stays as it is", () => {
  for (const [question, title] of [
    ["¿Cómo pagan? Quiero preparar el presupuesto de febrero.", "Cómo pagan"], ["Hola, ¿cómo pagan?\nEs para febrero.", "Cómo pagan"], ["¿Cómo pagan? ¿Y cuándo?", "Cómo pagan"], ["¿¿Cómo pagan??", "Cómo pagan"], ["Cómo pagan? Es para febrero", "Cómo pagan"],
    ["¿Con quién hablo de los pedidos?", "Con quién hablo de los pedidos"], ["¿De qué color es el logo?", "De qué color es el logo"], ["¿Dónde se recoge?", "Dónde se recoge"],
    // Without its marks, a question of yes or no is a statement, and the answer may be the opposite.
    ["¿Les podemos ofrecer 45 días? Es para hoy.", "¿Les podemos ofrecer 45 días?"], ["Pagan el IVA aparte? Gracias", "¿Pagan el IVA aparte?"], ["¿Pagan el I.V.A. aparte?", "¿Pagan el I.V.A. aparte?"], ["¿Quieren verlo?", "¿Quieren verlo?"],
    // Without its accent it may be a statement too, and with more in it than what is asked, a proposal.
    ["¿Cuando llamen les ofrecemos el 10 %?", "¿Cuando llamen les ofrecemos el 10 %?"], ["¿Que les decimos que sí?", "¿Que les decimos que sí?"], ["¿Como siempre?", "¿Como siempre?"], ["Como pagan? Es para febrero", "¿Como pagan?"], ["¿Donde siempre?", "¿Donde siempre?"],
    ["¿Qué les decimos, que sí?", "¿Qué les decimos, que sí?"], ["¿Qué tal un 10 %?", "¿Qué tal un 10 %?"], ["¿Por qué no les ofrecemos el 10 %?", "¿Por qué no les ofrecemos el 10 %?"], ["¿Cómo que pagan tarde?", "¿Cómo que pagan tarde?"], ["¿Qué te parece si les ofrecemos el 10 %?", "¿Qué te parece si les ofrecemos el 10 %?"],
    ["Buenas. Como pagan?", "Buenas. Como pagan?"], ["Necesito el teléfono de la encargada", "Necesito el teléfono de la encargada"], ["¿?", "¿?"],
    [`¿Qué ${"x".repeat(76)}? Gracias`, "Qué " + "x".repeat(76)], [`¿Qué ${"x".repeat(77)}?`, ""], ["Uno.\nDos.", ""]]) assert.equal(titleOf(question), title, question);
});

test("a question is answered in two steps, and nothing is approved before it has been in front", async () => {
  const store = company();
  store.ask();
  const one = await panel(store);
  assert.deepEqual([one.now().request.state, one.now().place], ["waiting", null]);
  one.answers.write();
  assert.deepEqual([one.now().form.title, one.now().form.text], [SAID.title, ""], "what is asked is the title");
  await one.answers.draft();
  assert.deepEqual([one.now().form.problem.kind, store.way.writes], ["noText", []]);
  one.answers.type({ text: "x".repeat(2003) });
  await one.answers.draft();
  assert.deepEqual(one.now().form.problem, { kind: "longText", over: 3 });
  one.answers.type({ text: " A 30 días.\r\n" });
  assert.equal(one.now().form.problem, null);
  await one.answers.draft();
  assert.deepEqual([one.now().form, one.now().request.draft.text, one.now().place, one.done, one.tab.size, one.answers.eyes()], [null, "A 30 días.", { choice: "new", text_id: null }, [], 0, "ok-kept"]);
  await one.answers.approve();
  assert.deepEqual([one.done, store.texts.map(({ title, text }) => ({ title, text }))], [[["one", "answered"]], [SAID]]);
  assert.deepEqual(store.way.writes, ["PUT one/draft", "POST one/approve"]);
});

test("whoever only writes sends it, and it leaves their list", async () => {
  const store = company({ may: { edit: true, confirm: false } });
  store.ask();
  const one = await panel(store);
  await one.write();
  assert.deepEqual([one.done, one.left], [[["one", "drafted"]], []]);
});

test("an answer that never came, before or after it was kept: it says so, and pressing again repeats nothing", async () => {
  for (const lost of ["lost before", "lost after"]) {
    const store = company();
    store.ask();
    const one = await panel(store);
    store.way.next.push(lost);
    await one.write();
    assert.deepEqual([one.now().form.problem.kind, one.now().form.text, one.tab.size], ["unknown", SAID.text, 1], lost);
    await tick();
    assert.equal(store.way.writes.length, 1, "nothing is sent again by itself");
    await one.answers.draft();
    assert.deepEqual([one.now().form, one.now().request.draft.id], [null, "draft-1"], lost);
    store.way.next.push(lost);
    await one.answers.approve();
    assert.deepEqual([one.now().problem, one.done], ["unknown", []], lost);
    await one.answers.approve();
    assert.deepEqual([one.done, store.texts.length], [[["one", "answered"]], 1], lost);
  }
});

test("somebody else writes the answer meanwhile: theirs is in front, and one's own is still there", async () => {
  const store = company();
  store.ask();
  const one = await panel(store);
  one.answers.write();
  one.answers.type({ text: "A 60 días." });
  store.write(LUIS, "/requests/one/draft", { draft_id: null, title: ASKED, text: "A 90 días." }, "PUT");
  await one.answers.draft();
  assert.deepEqual([one.now().form.problem.kind, one.now().form.text, one.now().request.draft.text, one.now().request.drafted_by], ["draft", "A 60 días.", "A 90 días.", LUIS]);
  one.answers.type({ text: "A 60." });
  assert.equal(one.now().form.problem.kind, "draft", "what somebody else wrote is still said");
  // Pressing again, before saying that they have read it, replaces nothing.
  await one.answers.draft();
  assert.deepEqual([one.now().form.text, store.all.get("one").draft.text], ["A 60.", "A 90 días."]);
  one.answers.accept();
  await one.answers.draft();
  assert.deepEqual([one.now().form, one.now().request.draft.text], [null, "A 60."]);
});

test("what is known changes while it is looked at: nothing is approved, and what they had chosen is chosen again", async () => {
  const store = company();
  store.ask();
  const one = await panel(store);
  await one.write();
  store.texts.push({ id: "pays", title: "Cómo paga", text: "A 15 días." });
  await one.answers.approve();
  assert.deepEqual([one.now().problem, one.now().place, one.now().request.review.texts.length, one.done], ["context", MORE, 1, []]);
  // The press of somebody who waits, on what has just come: it approves nothing, whatever it says.
  one.answers.choose("replaces", "pays");
  for (const place of [undefined, { choice: "new", text_id: null }, { choice: "still_right", text_id: "pays" }]) await one.answers.approve(place);
  assert.deepEqual([one.now().problem, one.now().place, store.way.writes.length, one.done], ["context", MORE, 2, []]);
  one.answers.accept();
  one.answers.choose("replaces", "pays");
  await one.answers.look();
  assert.deepEqual(one.now().place, { choice: "replaces", text_id: "pays" }, "with the same in front, what they chose stays");
  // They chose to change a note. With something else in front they do not get one more text in its place: they say it again, however often it is read.
  store.texts.push({ id: "hours", title: "Horario", text: "Cierra en agosto." });
  for (let n = 0; n < 2; n++) { await one.answers.look(); assert.equal(one.now().place, null); }
  one.answers.accept();
  await one.answers.approve();
  assert.deepEqual([one.now().problem, store.way.writes.length], ["choice", 2]);
  one.answers.choose("replaces", "pays");
  await one.answers.approve();
  assert.deepEqual([one.done, store.texts], [[["one", "answered"]], [{ id: "pays", ...SAID }, { id: "hours", title: "Horario", text: "Cierra en agosto." }]]);
});

test("one press finishes: one more text comes marked, and with the very words of its note nothing is written twice", async () => {
  const NOTE = { id: "pays", title: "Los pagos", text: "A 30 días." };
  const ready = async (draft, may) => { const store = company({ may: { edit: true, confirm: true, ...may } }); store.texts.push({ ...NOTE }, { id: "other", title: "Otra", text: "A 30 días." }); store.ask(); store.all.get("one").draft = { id: "draft-0", title: "Cómo paga", by: LUIS, ...draft }; return [store, await panel(store)]; };
  for (const [draft, may, place] of [
    [{ text: "A 45 días." }, {}, MORE],
    [{ text: "A 45 días.", source: "pays" }, {}, MORE],
    [{ text: "A 30 días." }, {}, MORE], // Nobody says that it comes from there: the same «Sí.» answers many things.
    [{ text: " A 30\n días. ", source: "pays" }, {}, { choice: "still_right", text_id: "pays" }],
    [{ text: "A 30 días.", source: "gone" }, {}, MORE],
    // Whoever may only change what there is goes on having to say what.
    [{ text: "A 30 días.", source: "pays" }, { new: false }, null],
  ]) {
    const [store, one] = await ready(draft, may), said = JSON.stringify([draft, may]);
    assert.deepEqual(one.now().place, place, said);
    await one.answers.approve();
    assert.deepEqual([one.now().problem, one.done.length, store.texts.length], place ? [null, 1, place === MORE ? 3 : 2] : ["choice", 0, 2], said);
    assert.deepEqual(store.texts[0], NOTE, "what was written is as it was");
  }
});

test("what changes by itself is said, and nothing of it is approved or thrown away before they say that they have read it", async () => {
  const store = company(), luis = (text) => store.write(LUIS, "/requests/one/draft", { draft_id: store.all.get("one").draft?.id ?? null, title: ASKED, text }, "PUT"), said = ({ problem, changed, request }) => [problem, changed, request.draft?.text ?? null];
  store.ask();
  const one = await panel(store);
  // Somebody writes an answer where there was none, and then another one.
  luis("A 30 días.");
  await one.answers.look();
  assert.deepEqual(said(one.now()), ["written", "written", "A 30 días."]);
  one.answers.accept();
  assert.deepEqual(said(one.now()), [null, null, "A 30 días."]);
  const read = one.now().front;
  luis("A 90 días, y sin recargo.");
  await one.answers.look();
  assert.deepEqual(said(one.now()), ["draft", "draft", "A 90 días, y sin recargo."]);
  for (const act of ["approve", "discard", "approve", "write"]) await one.answers[act]();
  assert.deepEqual([store.way.writes, store.texts, one.now().form], [[], [], null], "no press sends it");
  // Read again without another change, it is still not read.
  await one.answers.look();
  assert.equal(one.now().changed, "draft");
  // Another one comes while they press that they have read this one: it is not read either.
  const drawn = frontOf(one.now().request);
  luis("A 90 días.");
  await one.answers.look();
  one.answers.accept(drawn);
  assert.equal(one.now().changed, "draft");
  one.answers.accept(frontOf(one.now().request));
  assert.equal(one.now().changed, null);
  // A press on what was drawn before: the page knew more than what was on the screen.
  await one.answers.approve(undefined, read);
  await one.answers.discard(read);
  one.answers.write(read);
  assert.deepEqual([store.way.writes, one.now().form], [[], null]);
  // What could not be read for a while is compared with what they had in front, and not with nothing.
  store.way.refuse = () => 503;
  await one.answers.look(true);
  store.way.refuse = null;
  luis("A 120 días.");
  await one.answers.look();
  assert.deepEqual(said(one.now()), ["draft", "draft", "A 120 días."]);
  // It is as it was before: there is nothing to say.
  Object.assign(store.all.get("one").draft, { id: one.now().front.draft });
  await one.answers.look();
  assert.deepEqual(said(one.now()), [null, null, "A 120 días."]);
  await one.answers.approve();
  assert.deepEqual([store.way.writes, store.texts.map(({ text }) => text)], [["POST one/approve"], ["A 120 días."]]);
});

test("a text that changes by itself does not answer, nor one that appears, before it is read", async () => {
  const store = company();
  store.ask();
  store.texts.push({ id: "pays", title: "Cómo paga", text: "A 15 días." });
  const one = await panel(store), place = { choice: "still_right", text_id: "pays" };
  store.texts[0].text = "A 120 días.";
  await one.answers.look();
  await one.answers.approve(place);
  assert.deepEqual([one.now().problem, store.way.writes], ["context", []]);
  one.answers.accept();
  await one.answers.approve(place);
  assert.deepEqual([one.done, store.way.writes], [[["one", "answered"]], ["POST one/approve"]]);
  // A draft that somebody threw away: what is left may answer too, and it is said why it is another thing.
  const other = company();
  other.ask();
  other.texts.push({ id: "pays", title: "Cómo paga", text: "A 15 días." });
  other.write(LUIS, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT");
  const two = await panel(other);
  other.all.get("one").draft = null;
  await two.answers.look();
  await two.answers.approve(place);
  assert.deepEqual([two.now().problem, other.way.writes], ["dropped", []]);
  // Whoever has nothing to approve is told nothing.
  const three = company({ may: { edit: true, confirm: false } });
  three.ask();
  const writer = await panel(three);
  three.write(LUIS, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT");
  await writer.answers.look();
  assert.deepEqual([writer.now().problem, writer.now().changed], [null, null]);
});

test("theirs never takes the place of what somebody else wrote since they began, without saying it first", async () => {
  const luis = (store, text = "Lo de Luis") => store.write(LUIS, "/requests/one/draft", { draft_id: store.all.get("one").draft?.id ?? null, title: ASKED, text }, "PUT");
  for (const how of ["read behind the form", "half written, taken up later", "half written, in another load of the page"]) {
    const store = company();
    store.ask();
    let one = await panel(store);
    one.answers.write();
    one.answers.type({ text: "Lo de Olga" });
    if (how !== "read behind the form") one.answers.close();
    luis(store);
    if (how === "half written, in another load of the page") one = await panel(store, new Map(one.tab)); else await one.answers.look();
    if (how === "half written, taken up later") one.answers.accept();
    if (how !== "read behind the form") one.answers.write();
    await one.answers.draft();
    assert.deepEqual([one.now().form.problem.kind, one.now().form.text, one.now().request.draft.text, store.way.writes], ["draft", "Lo de Olga", "Lo de Luis", []], how);
    // Pressing again replaces nothing, nor saying that one was read when another has come since.
    await one.answers.draft();
    const drawn = frontOf(one.now().request);
    luis(store, "Otra de Luis");
    await one.answers.look();
    one.answers.accept(drawn);
    await one.answers.draft();
    assert.deepEqual([one.now().form.problem.kind, one.now().request.draft.text, store.way.writes], ["draft", "Otra de Luis", []], how);
    one.answers.accept();
    // Read, closed and taken up again, it has been said already.
    one.answers.close();
    one.answers.accept();
    one.answers.write();
    await one.answers.draft();
    assert.deepEqual([one.now().form, one.now().changed, one.now().problem, one.now().request.draft.text, one.tab.size], [null, null, null, "Lo de Olga", 0], how);
  }
  // Their own, whose answer was lost and which the page has read since, is not of somebody else.
  const store = company();
  store.ask();
  const one = await panel(store);
  store.way.next.push("lost after");
  await one.write();
  await one.answers.look();
  await one.answers.draft();
  assert.deepEqual([one.now().form, one.now().request.draft.text], [null, SAID.text]);
  // The one that they were changing was thrown away: theirs takes the place of nothing.
  one.answers.write();
  one.answers.type({ text: "A 45 días." });
  store.all.get("one").draft = null;
  await one.answers.draft();
  assert.deepEqual([one.now().form.problem.kind, one.now().form.text], ["dropped", "A 45 días."]);
  await one.answers.draft();
  assert.deepEqual([one.now().form, one.now().request.draft.text], [null, "A 45 días."]);
});

test("while somebody writes, the question and the form stay until they close it, with what happened", async () => {
  const row = (id) => ({ key: "requests:" + id, id, source: "requests", kind: "decision", title: id, waits: true, actions: ["see"] });
  for (const [how, happens, kind] of [
    ["withdrawn, or of a client that they no longer see", (store) => store.all.clear(), "away"],
    ["answered by another", (store) => { store.write(LUIS, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT"); store.write(LUIS, "/requests/one/approve", { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST"); }, "gone"],
    ["no network", (store) => { store.way.refuse = () => 503; }, "unread"],
  ]) for (const sure of [false, true]) {
    const store = company(), tab = new Map(), as = store.as(OLGA, tab);
    store.ask();
    let query = "?abre=requests:one", answers = null;
    // As home.js joins them.
    const home = createHome({ sources: { requests: async () => { const status = store.way.refuse?.(); if (status) throw Object.assign(new Error("refused"), { status }); return [...store.all.values()].filter(({ answered }) => !answered).map(({ id }) => row(id)); } }, send: as.send,
      address: { search: () => query, push: (to) => { query = to; }, replace: (to) => { query = to; } }, writing: (key) => Boolean(answers?.writing(key.slice("requests:".length))) });
    answers = createAnswers({ ...as, finished: (id, what) => home.finished("requests:" + id, what), left: (id) => { home.bare("requests:" + id); return home.load("requests"); } });
    home.subscribe(() => { if (answers.state() && home.state().open !== "requests:" + answers.state().id) answers.leave(); });
    await home.start();
    answers.open("one");
    await tick();
    answers.write();
    answers.type({ text: "Una respuesta larga" });
    happens(store);
    for (let n = 0; n < 2; n++) await Promise.all([home.fresh(sure), answers.look(sure)]);
    const name = `${how}, ${sure}`, told = how === "no network" && !sure ? null : kind;
    assert.deepEqual([home.state().open, Boolean(home.find("requests:one")), answers.state()?.form?.text, answers.state()?.form?.problem?.kind ?? null], ["requests:one", true, "Una respuesta larga", told], name);
    // Out of their reach, nothing that was read stays: neither in the row nor in the form.
    assert.equal(home.find("requests:one").title, kind === "away" ? "Lo que estabas escribiendo" : "one", name);
    assert.equal(answers.state().request === null, kind === "away", name);
    // Nothing of what they wrote is lost by closing, and then the list says what is true.
    answers.close();
    await tick();
    await home.fresh(sure);
    if (how !== "no network") assert.deepEqual([home.state().open, home.find("requests:one"), home.state().gone, tab.size], [null, null, {}, 1], name);
    else assert.deepEqual([Boolean(home.find("requests:one")), tab.size], [!sure, 1], name);
  }
});

test("somebody changes it while the approval is on its way: what comes with the refusal is not approved by pressing again", async () => {
  for (const act of ["approve", "discard"]) {
    const store = company();
    store.ask();
    store.write(LUIS, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT");
    const one = await panel(store), early = [];
    // «Esto es lo que hay ahora» is never said over the words of before, not even while it is read again.
    one.answers.subscribe(() => one.now()?.problem === "draft" && one.now().request.draft.text === SAID.text && early.push(act));
    store.write(LUIS, "/requests/one/draft", { draft_id: "draft-1", title: ASKED, text: "A 90 días." }, "PUT");
    for (let n = 0; n < 3; n++) await one.answers[act]();
    assert.deepEqual([one.now().busy, early, one.answers.eyes(), one.answers.eyes()], [null, [], "ok-changed", null], act);
    assert.deepEqual([one.now().problem, one.now().changed, one.now().request.draft.text, store.way.writes.length, store.texts, one.done], ["draft", "draft", "A 90 días.", 1, [], []], act);
    one.answers.accept();
    await one.answers[act]();
    assert.equal(store.way.writes.length, 2, act);
  }
});

test("a text that is there may already answer, and a draft that is not worth it is thrown away", async () => {
  const store = company();
  store.ask();
  store.texts.push({ id: "pays", title: "Cómo paga", text: "A 15 días." });
  const one = await panel(store);
  await one.write("Otra cosa.");
  await one.answers.discard();
  assert.deepEqual([one.now().request.state, one.now().busy, one.done], ["waiting", null, []]);
  await one.answers.approve({ choice: "still_right", text_id: "pays" });
  assert.deepEqual([one.done, store.texts.map(({ text }) => text)], [[["one", "answered"]], ["A 15 días."]]);
});

test("somebody was first, or they may no longer: the list is read again, and what was being written can still be copied", async () => {
  const store = company();
  store.ask();
  const one = await panel(store), other = await panel(store, new Map(), LUIS);
  await one.write();
  await other.answers.look();
  other.answers.accept();
  await one.answers.approve();
  await other.answers.approve();
  assert.deepEqual([other.left, other.done, store.texts.length], [["one"], [], 1]);
  const late = company();
  late.ask();
  const two = await panel(late);
  two.answers.write();
  two.answers.type({ text: "Casi acabado." });
  late.all.clear();
  await two.answers.draft();
  assert.deepEqual([two.now().form.problem.kind, two.now().form.text, two.left], ["away", "Casi acabado.", ["one"]]);
  await two.answers.look();
  assert.equal(two.now().form.text, "Casi acabado.");
  two.answers.close();
  assert.deepEqual([two.now().form, two.now().busy], [null, null]);
});

test("the client is taken away while they write: only their own words stay, and they are there when it is given back", async () => {
  // What nobody has touched in the form is what was read: the title, that begins as the question, and what somebody had written.
  for (const [how, change, stays] of [["the text", { text: "Casi acabado." }, ["", "Casi acabado."]], ["the title", { title: "Cobros" }, ["Cobros", ""]], ["nothing", null, null]]) {
    const store = company(), tab = new Map(), one = (store.ask(), store.write(LUIS, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT"), await panel(store, tab)), kept = new Map(store.all);
    one.answers.write();
    if (change) one.answers.type(change);
    store.all.clear();
    await one.answers.look();
    const { kind, request, form, front, place } = one.now();
    assert.deepEqual([kind, request, form && [form.title, form.text], front, place, one.left], ["gone", null, stays, null, null, ["one"]], how);
    for (const read of [ASKED, SAID.title, SAID.text]) assert.equal(JSON.stringify([one.now(), [...tab.values()]]).includes(read), false, `${how}: «${read}» was read`);
    // Without the question, nothing is sent.
    await one.answers.draft();
    assert.deepEqual(store.way.writes, [], how);
    // Given back, what they wrote goes on over what there is now, also after closing it.
    for (const [id, own] of kept) store.all.set(id, own);
    if (change) {
      await one.answers.look();
      assert.deepEqual([one.now().kind, one.now().form.title, one.now().form.text, one.now().form.problem], ["ready", change.title ?? SAID.title, change.text ?? SAID.text, null], how);
      one.answers.close();
    }
    const again = await panel(store, tab);
    again.answers.write();
    assert.deepEqual([again.now().form.title, again.now().form.text], [change?.title ?? SAID.title, change?.text ?? SAID.text], how);
  }
});

test("what cannot be read says so and is asked for again, and what comes late is not of the question that is open now", async () => {
  const store = company();
  store.ask();
  store.ask("two", "¿Quién decide?");
  store.way.refuse = () => 503;
  const one = await panel(store);
  assert.deepEqual([one.now().kind, one.left], ["down", []]);
  store.way.refuse = null;
  await one.answers.look();
  assert.equal(one.now().kind, "ready");
  // Back from another tab it could not be read again: with `sure`, what was there does not stay.
  store.way.refuse = () => 503;
  await one.answers.look();
  assert.equal(one.now().kind, "ready");
  await one.answers.look(true);
  assert.deepEqual([one.now().kind, one.now().request], ["down", null]);
  store.way.refuse = null;
  one.answers.look();
  one.answers.open("two");
  await tick();
  assert.equal(one.now().request.question, "¿Quién decide?");
  // Theirs, answered: they have read it.
  store.write(OLGA, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT");
  store.write(OLGA, "/requests/one/approve", { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST");
  const bea = await panel(store, new Map(), BEA);
  assert.deepEqual([bea.now().request.answer.text.text, bea.told], [SAID.text, ["one"]]);
});

let made = 0;
/** The page of the hotel, as Bea has it. */
function page(store, tab = new Map()) {
  const done = [], told = [], known = [], asking = createAsking({ ...store.as(BEA, tab), done: (...what) => done.push(what), told: (id) => told.push(id), known: (client) => known.push([client, store.texts.length]), uuid: () => `id-${++made}`, now: () => NOW });
  return { asking, tab, done, told, known, fill: async (question = ASKED, area = "admin") => { asking.ask(HOTEL.id); await tick(); asking.type({ question }); if (area) asking.type({ area }); } };
}

test("the office opens a question to answer, never one prepared by the person's own agent", async () => {
  const store = company(), tab = new Map(), person = store.as(OLGA, tab), client = HOTEL.id;
  const question = "¿Cómo se usa el plotter?", text = "Pide la llave en recepción.";
  const office = () => createAsking({ ...person, done: () => {}, read: async (url) => {
    const body = await person.read(url);
    if (!url.includes("?client=")) return body;
    return { ...body, mine: [], to_send: [{ id: "agent", question, your_turn: true }], to_answer: body.mine.filter(one => !one.answered).map(one => ({ ...one, your_turn: true })) };
  } });
  const open = async () => { const asking = office(); await asking.seen(client, { kind: "ready" }, true); await tick(); return asking; };
  const empty = await open();
  assert.equal(empty.answers.state(), null);
  assert.deepEqual(empty.questions(client), []);
  store.ask("one", question);
  const first = await open();
  assert.equal(first.answers.state().form.inline, true);
  first.answers.type({ text });
  first.seen("cl_another", null);
  assert.equal(first.answers.state(), null);
  const { answers } = await open();
  assert.equal(answers.state().form.text, text);
  await Promise.all([answers.draft(), answers.draft()]);
  assert.deepEqual(store.texts, []);
  assert.equal(answers.state().request.draft.title, "Cómo se usa el plotter");
  await Promise.all([answers.approve(), answers.approve()]);
  assert.deepEqual(store.texts.map(one => one.text), [text]);
  assert.equal(store.way.writes.length, 2);
});

test("a question suggested by the search gives way to the words that were half written", async () => {
  const store = company(), { asking, tab } = page(store);
  await asking.ask(HOTEL.id, "plotter");
  assert.equal(asking.form().question, "plotter");
  asking.type({ question: "¿Dónde está el plotter?" });
  asking.close();
  const next = page(store, tab).asking;
  await next.ask(HOTEL.id, "impresora");
  assert.equal(next.form().question, "¿Dónde está el plotter?");
});

test("a question is asked once, to one of the areas that can answer, and is there with the others", async () => {
  const store = company(), one = page(store);
  await one.asking.seen(HOTEL.id, { kind: "ready", texts: [] });
  await one.fill("", null);
  assert.deepEqual([one.asking.form().area, one.asking.form().areas.list.length], [null, 2]);
  await one.asking.submit();
  assert.equal(one.asking.form().problem.kind, "noQuestion");
  one.asking.type({ question: ASKED });
  await one.asking.submit();
  assert.equal(one.asking.form().problem.kind, "noArea");
  one.asking.type({ area: "admin" });
  assert.equal(one.asking.form().problem, null);
  await one.asking.submit();
  assert.deepEqual([one.asking.form(), one.done, one.tab.size, one.asking.of(HOTEL.id).waiting.map(({ question, can_answer: people }) => [question, people])], [null, [["asked", ASKED, HOTEL.id]], 0, [[ASKED, [OLGA]]]]);
  assert.equal(store.way.reads.filter((url) => url.endsWith("/request-areas")).length, 2, "whether there is anybody, with the block, and who they are, in the form");
  assert.equal(one.asking.eyes(), "ok-q-" + [...store.all.keys()][0]);
  // The block says the same thing again when the page is drawn: it is not read each time.
  const block = { kind: "ready", texts: [] }, reads = () => store.way.reads.length;
  await one.asking.seen(HOTEL.id, block);
  const before = reads();
  one.asking.seen(HOTEL.id, block);
  assert.equal(reads(), before);
});

test("a question whose answer is lost is asked again with its own name, also after loading the page again", async () => {
  const store = company(), one = page(store);
  await one.fill();
  store.way.next.push("lost after");
  await one.asking.submit();
  await tick();
  assert.deepEqual([one.asking.form().problem.kind, one.asking.form().question, store.way.writes.length], ["unknown", ASKED, 1]);
  const again = page(store, one.tab);
  assert.equal(again.asking.half(HOTEL.id), true);
  again.asking.ask(HOTEL.id);
  await tick();
  assert.deepEqual([again.asking.form().question, again.asking.form().area], [ASKED, "admin"]);
  await again.asking.submit();
  assert.deepEqual([store.all.size, again.asking.form(), again.tab.size], [1, null, 0]);
  // With other words it is another question, and they know that the first one was sent.
  const two = page(store);
  await two.fill("¿Quién decide?");
  store.way.next.push("lost after");
  await two.asking.submit();
  two.asking.type({ question: "¿Quién firma?" });
  await two.asking.submit();
  assert.deepEqual([two.asking.form().problem.kind, store.all.size], ["different", 2]);
  await two.asking.submit();
  assert.deepEqual([two.asking.form(), store.all.size], [null, 3]);
});

test("a question that arrived and was withdrawn from another device is another one, and it is not said that the client is gone", async () => {
  for (const again of [false, true]) {
    const store = company(), first = page(store);
    await first.fill();
    store.way.next.push("lost after");
    await first.asking.submit();
    const [id] = store.all.keys();
    assert.equal(store.write(BEA, "/requests/" + id, {}, "DELETE").status, 200);
    // At once, or after closing it and loading the page again.
    const one = again ? page(store, first.tab) : first;
    if (again) { one.asking.ask(HOTEL.id); await tick(); }
    await one.asking.submit();
    const { problem, question, area, busy } = one.asking.form();
    // Nothing goes again by itself.
    assert.deepEqual([problem, question, area, busy, store.all.size, one.done], [{ kind: "withdrawn" }, ASKED, "admin", false, 0, []]);
    await one.asking.submit();
    assert.deepEqual([one.asking.form(), store.all.size, store.all.has(id), one.tab.size], [null, 1, false, 0]);
  }
  // Without the client, that is what is said; and with nobody to ask it of, only that it was not sent.
  for (const [status, kind, areas] of [[404, "gone", "down"], [403, "denied", "down"], [503, "down", "down"]]) {
    const store = company(), one = page(store);
    await one.fill();
    store.way.next.push(no(404, "not_found"));
    store.way.refuse = () => status;
    await one.asking.submit();
    const { problem, areas: { kind: read }, question, busy } = one.asking.form();
    assert.deepEqual([problem.kind, read, question, busy, one.asking.half(HOTEL.id)], [kind, areas, ASKED, false, true]);
  }
});

test("a question that has just been answered is not withdrawn: whoever asked gets to know that the answer is there", async () => {
  const store = company(), one = page(store), answer = () => { store.write(OLGA, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT"); store.write(OLGA, "/requests/one/approve", { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST"); };
  store.ask();
  await one.asking.load(HOTEL.id);
  const [mine] = one.asking.of(HOTEL.id).waiting;
  // While it cannot be read again, nothing is sent.
  store.way.refuse = () => 503;
  await one.asking.withdraw(HOTEL.id, mine);
  assert.deepEqual([one.asking.problem("one"), store.way.writes, store.all.size], ["down", [], 1]);
  store.way.refuse = null;
  answer();
  one.known.length = 0;
  await one.asking.withdraw(HOTEL.id, mine);
  const { waiting, answered } = one.asking.of(HOTEL.id);
  assert.deepEqual([one.done, store.way.writes, store.all.size, one.known, waiting, answered.map(({ id }) => id), one.asking.busy("one"), one.asking.problem("one")], [[["answered", ASKED, HOTEL.id]], [], 1, [[HOTEL.id, 1]], [], ["one"], false, null]);
  // It is answered between that reading and the deletion: the question goes, and the answer is read with what is known.
  const other = company(), two = page(other), { read } = other.as(BEA, new Map());
  other.ask();
  await two.asking.load(HOTEL.id);
  const late = createAsking({ ...other.as(BEA, new Map()), read: async (url) => { const body = await read(url); if (url.endsWith("/one")) { other.write(OLGA, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT"); other.write(OLGA, "/requests/one/approve", { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST"); } return body; }, done: () => {}, known: () => two.known.push(other.texts.length) });
  await late.withdraw(HOTEL.id, { id: "one", question: ASKED });
  assert.deepEqual([other.all.size, two.known], [0, [1]]);
  // The same when what was lost is the answer to the question, and it is sent again.
  const again = company(), three = page(again);
  await three.fill();
  again.way.next.push("lost after");
  await three.asking.submit();
  const [id] = again.all.keys();
  again.write(OLGA, `/requests/${id}/draft`, { draft_id: null, ...SAID }, "PUT");
  again.write(OLGA, `/requests/${id}/approve`, { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST");
  await three.asking.submit();
  assert.deepEqual([three.asking.form(), three.done, three.known, three.asking.of(HOTEL.id).waiting, three.asking.of(HOTEL.id).answered.map(({ id: one }) => one)], [null, [["answered", ASKED, HOTEL.id]], [[HOTEL.id, 1]], [], [id]]);
});

test("a page that stays open finds by itself the answer to what waits, and reading it takes nothing from anybody", async () => {
  const store = company(), one = page(store), lists = () => store.way.reads.filter((url) => url.includes("?client=")).length, state = () => { const { kind, waiting, answered } = one.asking.of(HOTEL.id); return [kind, waiting.map(({ id }) => id), answered.map(({ id }) => id)]; };
  const answer = (id) => { store.write(OLGA, `/requests/${id}/draft`, { draft_id: null, ...SAID }, "PUT"); store.write(OLGA, `/requests/${id}/approve`, { draft_id: store.all.get(id).draft.id, known: store.texts.map((text) => text.id + text.text).join(" "), choice: "new", text_id: null }, "POST"); };
  await one.asking.load(HOTEL.id);
  await one.asking.again(HOTEL.id);
  assert.equal(lists(), 1, "without anything that waits, nothing is read");
  store.ask();
  store.ask("two", "¿Quién decide?");
  await one.asking.load(HOTEL.id);
  await one.asking.again(HOTEL.id);
  assert.deepEqual([lists(), state(), one.known], [3, ["ready", ["one", "two"], []], []]);
  // It could not be read by itself: what is on screen stays, and nothing is said. Read because of something they did, it is said.
  store.way.refuse = () => 503;
  await one.asking.again(HOTEL.id);
  assert.deepEqual(state(), ["ready", ["one", "two"], []]);
  const quiet = one.asking.again(HOTEL.id);
  one.asking.load(HOTEL.id);
  await quiet;
  assert.deepEqual(state(), ["down", ["one", "two"], []]);
  store.way.refuse = null;
  // Answered: what is known of the client is read first, so that the question goes when its answer is there.
  answer("one");
  await one.asking.again(HOTEL.id);
  assert.deepEqual([one.known, state()[1]], [[[HOTEL.id, 1]], ["one", "two"]]);
  await one.asking.seen(HOTEL.id, { kind: "ready", texts: store.texts });
  assert.deepEqual([state(), one.done], [["ready", ["two"], ["one"]], []]);
  // Withdrawn in another tab, or of a client that is not theirs any more, it does not wait either.
  store.write(BEA, "/requests/two", {}, "DELETE");
  await one.asking.again(HOTEL.id);
  assert.equal(one.known.length, 2);
  store.way.refuse = () => 403;
  await one.asking.again(HOTEL.id);
  assert.equal(one.known.length, 3);
});

test("where nobody else can answer it is known before anything is written, and it is looked at again while it is so", async () => {
  const store = company(), one = page(store), areas = store.way.areas, asked = () => store.way.reads.filter((url) => url.endsWith("/request-areas")).length, block = () => ({ kind: "ready", texts: [] });
  // Until it is known, or if it cannot be read, they may ask.
  assert.equal(one.asking.alone(HOTEL.id), false);
  store.way.refuse = (url) => url.endsWith("/request-areas") && 503;
  await one.asking.seen(HOTEL.id, block());
  assert.deepEqual([one.asking.alone(HOTEL.id), one.asking.of(HOTEL.id).kind], [false, "ready"]);
  store.way.refuse = null;
  store.way.areas = [];
  await one.asking.seen(HOTEL.id, block());
  assert.deepEqual([one.asking.alone(HOTEL.id), asked()], [true, 2]);
  // The owner comes back to the tab after giving that permission.
  store.way.areas = areas;
  await one.asking.seen(HOTEL.id, block());
  await one.asking.seen(HOTEL.id, block());
  assert.deepEqual([one.asking.alone(HOTEL.id), asked()], [false, 3]);
  // There was somebody when the page opened, and not when the form did.
  store.way.areas = [];
  await one.fill(ASKED, null);
  assert.equal(one.asking.alone(HOTEL.id), true);
  one.asking.close();
  assert.equal(one.asking.half(HOTEL.id), true);
});

test("an area that can no longer answer is chosen again, and nobody takes the place of who they had chosen", async () => {
  const LEFT = [{ id: "management", name: "Gerencia", people: [LUIS] }], store = company(), one = page(store);
  await one.fill();
  store.way.next.push(no(409, "cannot_be_answered"));
  store.way.areas = LEFT;
  await one.asking.submit();
  assert.deepEqual([one.asking.form().problem.kind, one.asking.form().question, one.asking.form().area, one.asking.form().busy], ["area", ASKED, null, false]);
  // The same when it is known by reading, with what was half written, or after it was withdrawn from another place.
  const kept = page(store, new Map(one.tab));
  store.way.areas = [{ id: "admin", name: "Administrador", people: [OLGA] }, ...LEFT];
  await kept.fill();
  store.way.areas = LEFT;
  const again = page(store, kept.tab);
  await again.asking.ask(HOTEL.id);
  assert.deepEqual([again.asking.form().question, again.asking.form().area], [ASKED, null]);
  await again.asking.submit();
  assert.deepEqual([again.asking.form().problem.kind, store.all.size], ["noArea", 0]);
  // With one alone, and nobody chosen before, there is nothing to choose.
  const fresh = page(store);
  await fresh.asking.ask(HOTEL.id);
  assert.equal(fresh.asking.form().area, "management");
  store.way.refuse = (url) => url.endsWith("/request-areas") && 503;
  one.asking.close();
  one.asking.ask(HOTEL.id);
  await tick();
  assert.deepEqual([one.asking.form().areas.kind, one.asking.form().problem], ["down", null]);
  store.way.refuse = (url) => url.endsWith("/request-areas") && 403;
  await one.asking.areas();
  assert.equal(one.asking.form().problem.kind, "denied");
});

test("whoever presses before the names are there waits for them, and is not told that somebody has to be chosen", async () => {
  const early = async (areas) => {
    const store = company(), one = page(store), { read } = store.as(BEA, new Map());
    store.way.areas = areas;
    let free;
    const held = new Promise((done) => { free = done; }), asking = createAsking({ ...store.as(BEA, one.tab), read: async (url) => { if (url.endsWith("/request-areas")) await held; return read(url); }, done: () => {} });
    asking.ask(HOTEL.id);
    asking.type({ question: ASKED });
    const sent = asking.submit();
    await tick();
    assert.deepEqual([asking.form().busy, asking.form().problem, store.all.size], [true, null, 0]);
    free();
    await sent;
    return { store, asking };
  };
  // The only one there is answers it, and the question goes with that one press.
  const alone = await early([{ id: "management", name: "Gerencia", people: [LUIS] }]);
  assert.deepEqual([alone.asking.form(), alone.store.way.writes.length, alone.store.all.size], [null, 1, 1]);
  // Among several, they choose, and it is said once they can.
  const several = await early();
  assert.deepEqual([several.asking.form().problem.kind, several.asking.form().areas.list.length, several.asking.form().busy, several.store.all.size], ["noArea", 2, false, 0]);
  // What could not be read says so by itself, and pressing reads it again.
  const store = company(), one = page(store);
  store.way.refuse = () => 503;
  await one.asking.ask(HOTEL.id);
  one.asking.type({ question: ASKED });
  await one.asking.submit();
  assert.deepEqual([one.asking.form().areas.kind, one.asking.form().problem, one.asking.form().busy], ["down", null, false]);
  store.way.refuse = null;
  store.way.areas = [{ id: "admin", name: "Administrador", people: [OLGA] }];
  await one.asking.submit();
  assert.deepEqual([one.asking.form(), store.all.size], [null, 1]);
});

test("a question of a client that was taken away meanwhile is not said to be withdrawn: it is still there", async () => {
  const store = company(), one = page(store);
  store.ask();
  await one.asking.load(HOTEL.id);
  const [mine] = one.asking.of(HOTEL.id).waiting;
  one.known.length = 0;
  // Without the client, or only without what is known of it: the question answers the same.
  for (const status of [404, 403]) {
    store.way.refuse = (url) => (url.endsWith("/request-areas") ? status : 404);
    store.way.next.push(no(404, "not_found"));
    await one.asking.withdraw(HOTEL.id, mine);
    assert.deepEqual([one.done, store.all.size, one.asking.busy("one")], [[], 1, false], String(status));
  }
  assert.ok(one.known.length, "the page reads what became of the client");
  // Nobody knows which of the two it is: it is not said either.
  store.way.refuse = null;
  await one.asking.load(HOTEL.id);
  store.way.next.push(no(404, "not_found"));
  store.way.refuse = (url) => url.endsWith("/request-areas") && 503;
  await one.asking.withdraw(HOTEL.id, mine);
  assert.deepEqual([one.done, one.asking.problem("one"), store.all.size], [[], "unknown", 1]);
  // Withdrawn from another place, and the client in sight: it is withdrawn, as they asked.
  store.way.refuse = null;
  store.write(BEA, "/requests/one", {}, "DELETE");
  await one.asking.withdraw(HOTEL.id, mine);
  assert.deepEqual([one.done, store.all.size], [[["withdrawn", ASKED, HOTEL.id]], 0]);
});

test("after reading a change, and after closing a form over one, they go on where there is something to read", async () => {
  const store = company(), luis = (text) => store.write(LUIS, "/requests/one/draft", { draft_id: store.all.get("one").draft?.id ?? null, title: ASKED, text }, "PUT");
  store.ask();
  const one = await panel(store);
  luis("A 30 días.");
  await one.answers.look();
  assert.deepEqual([one.answers.eyes(), one.answers.eyes()], ["ok-changed", null]);
  one.answers.accept();
  assert.equal(one.answers.eyes(), "ok-kept");
  // Behind the form nothing moves. When it is closed, the notice is what comes first.
  one.answers.write();
  luis("A 90 días.");
  await one.answers.look();
  assert.equal(one.answers.eyes(), null);
  one.answers.close();
  assert.deepEqual([one.answers.eyes(), one.now().changed, one.now().form], ["ok-changed", "draft", null]);
  one.answers.accept();
  one.answers.write();
  one.answers.close();
  assert.equal(one.answers.eyes(), "ok-kept", "with nothing new, closing moves nothing");
});

test("one's own questions: withdrawn, answered, and what could not be read is not that there are none", async () => {
  const store = company(), one = page(store);
  store.ask();
  store.ask("two", "¿Quién decide?");
  await one.asking.load(HOTEL.id);
  const [, two] = one.asking.of(HOTEL.id).waiting;
  store.way.next.push("lost before");
  await one.asking.withdraw(HOTEL.id, two);
  assert.deepEqual([one.asking.problem("two"), one.asking.of(HOTEL.id).waiting.length], ["unknown", 2]);
  store.way.next.push("lost after");
  await one.asking.withdraw(HOTEL.id, two);
  await one.asking.withdraw(HOTEL.id, two);
  assert.deepEqual([one.asking.problem("two"), one.asking.of(HOTEL.id).waiting.map(({ id }) => id), one.done], [null, ["one"], [["withdrawn", "¿Quién decide?", HOTEL.id]]]);
  store.write(OLGA, "/requests/one/draft", { draft_id: null, ...SAID }, "PUT");
  store.write(OLGA, "/requests/one/approve", { draft_id: "draft-1", known: "", choice: "new", text_id: null }, "POST");
  store.way.refuse = () => 503;
  await one.asking.load(HOTEL.id);
  assert.deepEqual([one.asking.of(HOTEL.id).kind, one.asking.of(HOTEL.id).waiting.length], ["down", 1]);
  store.way.refuse = null;
  await one.asking.load(HOTEL.id);
  assert.deepEqual([one.asking.of(HOTEL.id).waiting, one.asking.of(HOTEL.id).answered.map(({ answered }) => answered.text_id)], [[], [store.texts[0].id]]);
  // Without the client nothing of it stays.
  store.way.refuse = () => 404;
  await one.asking.load(HOTEL.id);
  assert.deepEqual([one.asking.of(HOTEL.id).kind, one.asking.of(HOTEL.id).answered], ["ready", []]);
});

test("what is answered in its panel leaves the list, which goes on with the next one and is read again", async () => {
  const base = { state: "waiting", client: HOTEL, asked_by: BEA, asked_at: AT, drafted_by: null, drafted_at: null, answered: null, your_turn: true };
  let left = ["one", "two"], query = "?abre=requests:one", reads = 0;
  const rows = () => requestRows({ schema_version: SCHEMA, mine: [], to_send: [], more_to_answer: 0, to_answer: left.map((id) => ({ ...base, id, question: id })) }, { me: "olga", read: () => false, now: NOW });
  const home = createHome({ sources: { requests: async () => { reads++; return rows(); } }, send: async () => { throw new Error("nothing is sent from the list"); }, address: { search: () => query, push: (to) => { query = to; }, replace: (to) => { query = to; } } });
  await home.start();
  left = ["two"];
  await home.finished("requests:one", "answered");
  const { open, done, gone, focus } = home.state();
  assert.deepEqual([open, query, done, gone, focus.key, reads], [null, "", { key: "requests:one", action: "answered", title: "one" }, null, "requests:two", 2]);
  // Somebody answered it before: the list no longer has it, and says that it does not wait.
  home.go({ open: "requests:two" });
  left = [];
  await home.load("requests");
  assert.deepEqual([home.state().open, home.state().gone, home.state().done], [null, {}, null]);
});

test("a read that began before the answer does not put the question back", async () => {
  let held = null, reads = 0;
  const row = { key: "requests:one", source: "requests", kind: "decision", title: "one", waits: true, actions: ["see"] };
  const home = createHome({ sources: { requests: async () => { reads++; if (!held) return reads > 2 ? [] : [row]; await held.wait; return [row]; } }, send: async () => { throw new Error("nothing is sent from the list"); }, address: { search: () => "", push: () => {}, replace: () => {} } });
  await home.start();
  held = {};
  held.wait = new Promise((done) => { held.go = done; });
  const { go } = held, before = home.load("requests");
  held = null;
  await home.finished("requests:one", "answered");
  go();
  await before;
  assert.deepEqual([home.find("requests:one"), home.state().done.action], [null, "answered"]);
});

test("which answers have been read is of each person, in this browser, and only the last ones", () => {
  const kept = new Map(), store = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, bea = answersRead("bea", store);
  assert.deepEqual([bea.has("x"), bea.add("x"), bea.has("x"), bea.add("x"), answersRead("olga", store).has("x")], [false, true, true, false, false]);
  for (let n = 0; n < 120; n++) bea.add("n" + n);
  assert.deepEqual([JSON.parse([...kept.values()][0]).length, bea.has("x"), bea.has("n119")], [100, false, true]);
  // A browser that keeps nothing, or something that is not ours.
  assert.equal(answersRead("bea", { getItem: () => "{", setItem: () => { throw new Error("full"); } }).add("x"), true);
  assert.equal(answersRead("bea", { getItem: () => { throw new Error("private"); } }).has("x"), false);
});
