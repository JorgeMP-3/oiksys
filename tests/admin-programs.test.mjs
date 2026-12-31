// The actions of a program of outside, in Administración: what is read of them, what is sent, and what is said when one has changed.
import assert from "node:assert/strict";
import test from "node:test";
import { accountAt, addressesOf, changeOf, createPrograms, programOf } from "../public/_frame/v1/admin-programs.js";
import P from "../public/_frame/v1/es-admin-programs.js";

const AT = "/api/canales/_key/actions";
const said = (description, asks = [{ name: "message", type: "string", required: true, description: "The words" }], schema = "{}") => ({ description, asks, schema });
const action = (own = {}) => ({ name: "slack_send_message", words: "Escribir un mensaje en un canal", writes: true, state: "on", print: "p1", accepted_at: "2026-12-31T06:00:00.000Z", now: said("Send a message"), before: null, ...own });
const body = (...actions) => ({ program: "Canales", seen_at: "2026-12-31T06:10:00.000Z", others: 4, actions: actions.length ? actions : [action()] });

function page(first, answer) {
  let state = {}, now = first;
  const sent = [], asked = [], down = (status) => { throw Object.assign(new Error("x"), { status }); };
  const programs = createPrograms({ get: () => state, set: (all) => { state = all; }, read: async (url) => { asked.push(url); return typeof now === "number" ? down(now) : now; }, send: async (...what) => { sent.push(what); const said = typeof answer === "function" ? answer() : answer; if (!said) throw new Error("no answer"); return said; } });
  return { programs, sent, asked, own: () => state[AT], turn: (next) => { now = next; } };
}

test("only an address of the key of an application is asked, and an answer that is not understood is never an action that is on", () => {
  assert.deepEqual(addressesOf([{ actions: AT }, {}, { actions: "https://x.example/api/a/_key/actions" }, { actions: "/api/a/../admin/_key/actions" }, { actions: "/api/a/b/_key/actions" }]), [AT, "/api/a/b/_key/actions"]);
  assert.equal(accountAt(AT), "/canales/_key/");
  for (const wrong of [null, {}, body({}), body(action({ state: "open" })), body(action({ writes: "no" })), body(action({ now: null })), body(action({ print: null })), body(action({ state: "changed" })), body(action({ now: { description: "x" } })), { ...body(), actions: [] }]) assert.throws(() => programOf(wrong));
  assert.deepEqual([true, "yes", undefined].map((back) => programOf(body(action({ state: "changed", before: said("x"), back }))).actions[0].back), [true, false, false]);
  const { seen, others, actions: [on, unseen] } = programOf({ ...body(action(), action({ name: "b", state: "unseen", print: null, now: null, accepted_at: null })), others: undefined, seen_at: "soon" });
  assert.deepEqual([seen, others, on.state, unseen.state, unseen.now, unseen.print], [null, null, "on", "unseen", null, null]);
});

test("it is turned on as it was on the screen, and what the server answers is what is shown", async () => {
  const off = action({ state: "off", accepted_at: null }), own = page(body(off), { status: 200, body: body(action()) });
  await own.programs.load(AT);
  await Promise.all([own.programs.turn(AT, own.own().actions[0], true), own.programs.turn(AT, own.own().actions[0], true)]);
  assert.deepEqual(own.sent, [[AT + "/slack_send_message", { on: true, print: "p1" }, "PUT"]], "two presses are one");
  assert.deepEqual([own.own().actions[0].state, own.own().busy, own.own().problem, own.asked.length], ["on", null, null, 1]);
  await own.programs.turn(AT, own.own().actions[0], false);
  assert.deepEqual(own.sent.at(-1), [AT + "/slack_send_message", { on: false, print: null }, "PUT"]);
});

test("one that changes again while it is being read is not turned on, and what there is now is read", async () => {
  const changed = (print, words) => action({ state: "changed", print, now: said(words), before: said("Send a message") }), own = page(body(changed("p2", "Send two")), { status: 409, body: { error: { code: "changed" } } });
  await own.programs.load(AT);
  own.turn(body(changed("p3", "Send three")));
  await own.programs.turn(AT, own.own().actions[0], true);
  assert.deepEqual([own.own().problem, own.own().actions[0].now.description, own.own().actions[0].state], [{ name: "slack_send_message", kind: "changed" }, "Send three", "changed"]);
  // The answer is lost: it was done, it was not, or it cannot be read either.
  for (const [there, problem] of [[body(action({ print: "p2" })), null], [body(changed("p2", "Send two")), "unsaved"], [503, "unknown"]]) {
    const lost = page(body(changed("p2", "Send two")), null);
    await lost.programs.load(AT);
    lost.turn(there);
    await lost.programs.turn(AT, lost.own().actions[0], true);
    assert.deepEqual([lost.own().problem?.kind ?? null, lost.own().busy], [problem, null]);
  }
  // Somebody else accepted another print of it: that is not their yes.
  const other = page(body(changed("p2", "Send two")), null);
  await other.programs.load(AT);
  other.turn(body(action({ print: "p9" })));
  await other.programs.turn(AT, other.own().actions[0], true);
  assert.equal(other.own().problem.kind, "unsaved");
  for (const word of ["changed", "denied", "unsaved", "unknown"]) assert.match(P.problems[word], /\.$/);
});

test("without permission in that program it is said, and a late reading does not cover a newer one", async () => {
  const own = page(403);
  await own.programs.load(AT);
  assert.equal(own.own().kind, "denied");
  own.turn(502);
  await own.programs.load(AT);
  assert.equal(own.own().kind, "down");
  let state = {}, free;
  const slow = createPrograms({ get: () => state, set: (all) => { state = all; }, read: () => new Promise((resolve) => { free = resolve; }), send: async () => ({ status: 200, body: body(action({ state: "off" })) }) });
  const first = slow.load(AT);
  state = { [AT]: { kind: "ready", ...programOf(body()) } };
  await slow.turn(AT, state[AT].actions[0], false);
  free(body());
  await first;
  assert.equal(state[AT].actions[0].state, "off");
});

test("of a change, what is not the same is marked, wherever it is", () => {
  const marked = (all) => all.filter(({ apart }) => apart).map(({ text }) => text);
  const words = changeOf({ before: said("Send a message"), now: said("Send a message, and a copy to everybody") });
  assert.deepEqual([words.deep, words.sides.map(({ description }) => marked(description).join("|"))], [false, ["", ", and a copy to everybody"]]);
  const asks = changeOf({ before: said("x"), now: said("x", [{ name: "message", type: "string", required: true, description: "The words" }, { name: "copy_to", type: "string", required: false, description: "" }]) });
  assert.deepEqual([asks.deep, asks.sides[1].asks.map(({ name, apart }) => [name, apart]), asks.sides[0].asks[0].apart], [false, [["message", false], ["copy_to", true]], false]);
  // Deep inside of what it asks for: a little around it, and not all of it.
  const long = (end) => `{"a":"${"word ".repeat(2000)}","enum":["${end}"],"z":"${"more ".repeat(900)}"}`, deep = changeOf({ before: said("x", undefined, long("team")), now: said("x", undefined, long("everybody")) });
  assert.deepEqual([deep.deep, deep.hidden, deep.sides.map(({ schema }) => marked(schema).join("|"))], [true, false, ["team", "everybody"]]);
  assert.ok(deep.sides[1].schema.map(({ text }) => text).join("").length < 400);
  assert.equal(changeOf({ before: said("x"), now: said("x") }).hidden, true, "nothing of what is shown is different, and it is said");
});
