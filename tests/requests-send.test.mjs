// The question that an agent has prepared, in Inicio and without a browser: what its person has in front when an answer is lost,
// when it was sent from another place and when nobody can answer it. What the portal decides is in tests/requests-agent.test.mjs,
// and the page, in tests/requests-page.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import Q from "../public/_frame/v1/es-requests.js";
import { createHome } from "../public/_frame/v1/home-state.js";
import { requestRows } from "../public/_frame/v1/requests.js";
import { createSending } from "../public/_frame/v1/requests-send.js";

const SCHEMA = "oiksys.requests.v1", HOTEL = { id: "cl_hotel", name: "Hotel Cala Surna" }, AT = "2026-12-28T20:40:00.000Z", ASKER = { id: "lucia", display_name: "Lucía Ramos" }, ANSWERER = { id: "marta", display_name: "Marta Gil" };
const QUESTION = "¿Cómo pagan?", PATH = "/api/bff/v1/requests/one", tick = () => new Promise((done) => setTimeout(done));
const AREAS = [{ id: "paid", name: "Paid Media", people: [ANSWERER] }, { id: "studio", name: "Estudio", people: [] }];

/** A portal with one question that waits to be sent. `next`: what happens to the next write: "lost before", "lost after" or an answer. */
function desk(tab = new Map()) {
  const it = { state: "prepared", question: QUESTION, area: "paid", can: true, next: [], writes: [], refuse: null, areas: AREAS, done: [], left: 0, tab };
  const view = () => ({ id: "one", kind: "question", state: it.state, client: HOTEL, area: { id: it.area, name: "Paid Media" }, question: it.question, about: null, asked_by: ASKER, asked_at: AT, asked_program: "Claude Code", drafted_by: null, drafted_at: null,
    can_be_answered: it.can, may: {}, ...(it.state === "prepared" ? { to_send: { people: it.can ? [ANSWERER] : [], about_title: null } } : {}) });
  const no = (status, code) => ({ status, body: { error: { code } } }), yes = (body) => ({ status: 200, body: { schema_version: SCHEMA, ...body } });
  function write(body, method) {
    if (it.state === "gone") return no(404, "not_found");
    if (method === "DELETE") { assert.deepEqual(body, { state: "prepared" }); if (it.state !== "prepared") return no(409, "already_sent"); it.state = "gone"; return yes({ deleted: true }); }
    if (it.state !== "prepared") return body.question === it.question && body.area === it.area ? yes({ request: view() }) : no(409, "different_request");
    if (!it.can && body.area === "paid") return no(409, "cannot_be_answered");
    Object.assign(it, { state: "waiting", question: body.question, area: body.area });
    return yes({ request: view() });
  }
  it.sending = createSending({
    drafts: { get: (key) => tab.get(key) ?? null, set: (key, value) => (value ? tab.set(key, value) : tab.delete(key)) }, finished: (...what) => it.done.push(what), left: () => it.left++,
    read: async (url) => {
      if (it.refuse) throw Object.assign(new Error("refused"), { status: it.refuse });
      if (url.endsWith("/request-areas")) return { schema_version: SCHEMA, areas: it.areas };
      if (it.state === "gone") throw Object.assign(new Error("not found"), { status: 404 });
      return { schema_version: SCHEMA, request: view() };
    },
    send: async (url, body, method) => {
      assert.equal(url, PATH);
      it.writes.push([method, body.question, body.area]);
      const turn = it.next.shift();
      if (turn === "lost before") throw new Error("lost");
      if (typeof turn === "object") return turn;
      const answer = write(body, method);
      if (turn === "lost after") throw new Error("lost");
      return answer;
    } });
  return Object.assign(it, { now: () => it.sending.state(), open: async () => { it.sending.open("one"); await tick(); return it; } });
}

test("Inicio lists it apart from what others ask, for its person alone, and says that it has not been sent", () => {
  const base = { id: "one", state: "prepared", client: HOTEL, question: QUESTION, asked_by: ASKER, asked_at: AT, drafted_at: null, answered: null, your_turn: false };
  const body = { schema_version: SCHEMA, mine: [], to_answer: [{ ...base, id: "two", state: "waiting", your_turn: true, asked_by: ANSWERER }], more_to_answer: 0, to_send: [base], more_to_send: 0 }, rows = requestRows(body, { me: "lucia", read: () => false });
  assert.deepEqual(rows.map(({ key, kind, label, title, context, prepared }) => [key, kind, label, title, context, prepared ?? false]), [
    ["requests:one", "decision", "Pregunta sin enviar", QUESTION, "Hotel Cala Surna · La preparó tu agente", true], ["requests:two", "decision", "Pregunta", QUESTION, "Hotel Cala Surna · Pregunta Marta Gil", false]]);
  assert.deepEqual([rows.more, requestRows({ ...body, more_to_send: 1 }, { me: "lucia", read: () => false }).more], [[], [{ id: "requests" }]]);
  assert.throws(() => requestRows({ ...body, to_send: undefined }, { me: "lucia", read: () => false }), { status: 502 }, "that it is not known is not that nothing waits");
});

test("sent as it is: once, and when the answer is lost it says so and pressing again repeats nothing", async () => {
  const it = await desk().open();
  assert.deepEqual([it.now().kind, it.now().request.question, it.writes], ["ready", QUESTION, []], "opening it sends nothing");
  it.next = ["lost before"]; await Promise.all([it.sending.send(), it.sending.send()]);
  assert.deepEqual([it.writes.length, it.now().problem, it.now().busy, it.done], [1, "unknown", null, []]);
  it.next = ["lost after"]; await it.sending.send();
  assert.deepEqual([it.state, it.now().problem], ["waiting", "unknown"]);
  await it.sending.send();
  assert.deepEqual([it.done, it.writes.at(-1)], [[["one", "sent", QUESTION]], ["PUT", QUESTION, "paid"]]);
  for (const [status, kind] of [[400, "invalid"], [403, "denied"]]) {
    const other = await desk().open(); other.next = [{ status, body: {} }]; await other.sending.send();
    assert.deepEqual([other.now().problem, other.state, other.done], [kind, "prepared", []]);
  }
});

test("corrected: what goes is what they wrote, what is half written waits in that tab, and closing changes nothing", async () => {
  const it = await desk().open();
  await it.sending.change();
  assert.deepEqual([it.now().form.question, it.now().form.area, it.sending.writing("one"), it.sending.half("one")], [QUESTION, "paid", true, false]);
  it.sending.type({ question: "¿Cómo pagan? Es para enero." }); it.sending.close();
  assert.deepEqual([it.now().form, it.now().request.question, it.sending.half("one"), it.writes], [null, QUESTION, true, []]);
  // The one that they have in front is still the one of the agent: sending it from the panel sends that one.
  const again = await Object.assign(desk(it.tab)).open(); await again.sending.change();
  assert.equal(again.now().form.question, "¿Cómo pagan? Es para enero.");
  for (const [change, kind] of [[{ question: " " }, "noQuestion"], [{ question: "x".repeat(1001) }, "longQuestion"], [{ question: "¿Cómo pagan en enero?", area: null }, "noArea"]]) { again.sending.type(change); await again.sending.submit(); assert.equal(again.now().form.problem.kind, kind); }
  again.sending.type({ area: "studio" }); await again.sending.submit();
  assert.deepEqual([again.writes, again.done, again.sending.half("one"), again.now().form], [[["PUT", "¿Cómo pagan en enero?", "studio"]], [["one", "sent", "¿Cómo pagan en enero?"]], false, null]);
});

test("one from before with characters that nobody sees does not go as it is, and is corrected without them", async () => {
  const it = desk(); it.question = QUESTION + "\u{e0041}\u202e"; await it.open();
  it.next = [{ status: 400, body: { error: { code: "invalid_request" } } }]; await it.sending.send();
  assert.deepEqual([it.now().problem, it.state, typeof Q.prepared.acted.invalid], ["invalid", "prepared", "string"]);
  await it.sending.change();
  assert.deepEqual([it.now().form.question, it.sending.half("one")], [QUESTION, false]);
  it.sending.type({ question: "¿Cómo pagan\u2066 ahora?" }); await it.sending.submit();
  assert.deepEqual([it.writes.at(-1), it.done], [["PUT", "¿Cómo pagan ahora?", "paid"], [["one", "sent", "¿Cómo pagan ahora?"]]]);
});

test("nobody there can answer now: it is said, and another area can be chosen", async () => {
  const it = await desk().open(); it.can = false;
  await it.sending.send();
  assert.deepEqual([it.now().request.can_be_answered, it.now().problem, it.now().busy, it.done], [false, null, null, []]);
  it.areas = [AREAS[1]]; await it.sending.change();
  assert.equal(it.now().form.area, null, "their agent had chosen another one: the only one that there is does not take its place by itself");
  await it.sending.submit();
  assert.deepEqual([it.now().form.problem.kind, it.state], ["noArea", "prepared"]);
  it.sending.type({ area: "studio" });
  await it.sending.submit();
  assert.deepEqual([it.done, it.area], [[["one", "sent", QUESTION]], "studio"]);
  const late = await desk().open(); await late.sending.change(); late.can = false; late.areas = AREAS.slice(1).concat({ id: "sales", name: "Ventas", people: [] }); await late.sending.submit();
  assert.deepEqual([late.now().form.area, late.now().form.areas.list.length, late.state], [null, 2, "prepared"]);
});

test("thrown away: it is gone, and one that was sent from another place meanwhile is not", async () => {
  const it = await desk().open(); await it.sending.discard();
  assert.deepEqual([it.state, it.done, it.writes.map(([method]) => method)], ["gone", [["one", "thrown"]], ["DELETE"]]);
  const sent = await desk().open(); sent.state = "waiting"; await sent.sending.discard();
  assert.deepEqual([sent.state, sent.now().busy, sent.left, sent.done], ["waiting", null, 0, [["one", "already"]]]);
  const lost = await desk().open(); lost.next = ["lost after"]; await lost.sending.discard();
  assert.deepEqual([lost.now().problem, lost.done], ["unsure", []]);
  await lost.sending.discard();
  assert.deepEqual([lost.now().kind, lost.left], ["gone", 1]);
});

test("sent, thrown away or out of reach in another place: nothing more is sent, and what is half written stays until they close it", async () => {
  // One that was sent can still be read. One that nobody lets them read leaves nothing of what it said.
  for (const [change, away] of [[{ state: "waiting" }, false], [{ state: "gone" }, true], [{ refuse: 403 }, true]]) {
    const it = await desk().open(); Object.assign(it, change); await it.sending.look();
    assert.deepEqual([it.now().kind, it.now().request, it.left], ["gone", null, 1]);
    const writing = await desk().open(); await writing.sending.change(); writing.sending.type({ question: "¿Otra?" }); Object.assign(writing, change); await writing.sending.look();
    assert.deepEqual([writing.now().form.question, writing.now().form.problem, writing.left], ["¿Otra?", { kind: away ? "away" : "gone" }, away ? 1 : 0]);
    assert.deepEqual([writing.now().request === null, writing.now().form.areas.list.length === 0], [away, away]);
    writing.sending.close();
    assert.deepEqual([writing.now().kind, writing.left, writing.sending.half("one")], ["gone", away ? 2 : 1, away]);
    if (!away) continue;
    // The form was open and they had changed nothing: those are the words of their agent.
    const untouched = await desk().open(); await untouched.sending.change(); Object.assign(untouched, change); await untouched.sending.look();
    assert.deepEqual([untouched.now().kind, untouched.now().form, untouched.now().request], ["gone", null, null]);
    // Given back while it is still open, it goes on.
    const back = await desk().open(); await back.sending.change(); back.sending.type({ question: "¿Otra?" }); Object.assign(back, change); await back.sending.look();
    back.sending.submit(); assert.deepEqual(back.writes, []);
    Object.assign(back, { state: "prepared", refuse: null }); await back.sending.look(); await tick();
    assert.deepEqual([back.now().kind, back.now().form.question, back.now().form.area, back.now().form.problem, back.now().form.areas.kind], ["ready", "¿Otra?", "paid", null, "ready"]);
  }
  // With other words, from another tab.
  const other = await desk().open(); Object.assign(other, { state: "waiting", question: "¿Otra?" }); await other.sending.send();
  assert.deepEqual([other.now().kind, other.done, other.question], ["gone", [], "¿Otra?"]);
  const down = desk(); down.refuse = 503; await down.open(); assert.equal(down.now().kind, "down");
  down.refuse = null; await down.sending.look(); assert.equal(down.now().kind, "ready");
});

test("in the list: it leaves when it is sent, and says so with the words that went", async () => {
  const it = desk(), tab = new Map(); let waits = true;
  const rows = () => requestRows({ schema_version: SCHEMA, mine: [], to_answer: [], to_send: waits ? [{ id: "one", state: "prepared", client: HOTEL, question: QUESTION, asked_at: AT }] : [] }, { me: "lucia", read: () => false });
  const home = createHome({ sources: { requests: async () => rows() }, send: async () => ({}), address: { search: () => "?abrir=requests:one", push() {}, replace() {} } });
  await home.start();
  waits = false; await home.finished("requests:one", "sent", "¿Cómo pagan en enero?");
  assert.deepEqual([home.find("requests:one"), home.state().done, tab.size, it.writes], [null, { key: "requests:one", action: "sent", title: "¿Cómo pagan en enero?" }, 0, []]);
});
