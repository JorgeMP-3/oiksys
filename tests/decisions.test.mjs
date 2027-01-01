// Six seconds to take back a decision (public/_frame/v1/decisions.js): what is sent, when, and what is said of it. Without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecisions, WAIT } from "../public/_frame/v1/decisions.js";

const pause = () => new Promise((resolve) => setImmediate(resolve));
/** A clock that is moved by hand, and whoever keeps the decisions: it answers when it is told to. */
function start(answer = async () => ({ ok: true })) {
  const sent = [], timers = new Set(), decisions = createDecisions({ run: (one) => { sent.push(one.key); return answer(one); }, later: (run, ms) => { const one = { run, ms }; timers.add(one); return one; }, stop: (one) => timers.delete(one) });
  return { decisions, sent, timers, ring: () => { const all = [...timers]; timers.clear(); all.forEach((one) => one.run()); return pause(); } };
}
const one = { key: "app:pieces:1", title: "Cartel", past: "Aprobada" };

test("it is held for six seconds, and only then it is sent", async () => {
  const { decisions, sent, timers, ring } = start(), said = [];
  decisions.subscribe(() => said.push(decisions.last()?.kind));
  assert.equal(decisions.hold(one), true);
  assert.deepEqual([sent, [...timers].map(({ ms }) => ms), decisions.held().key, decisions.of(one.key).kind], [[], [WAIT], one.key, "held"]);
  await ring();
  assert.deepEqual([sent, said, decisions.held()], [[one.key], ["held", "sending", "done"], null]);
});

test("a double press is one decision, also while it is being sent", async () => {
  let end;
  const { decisions, sent, ring } = start(() => new Promise((resolve) => { end = resolve; }));
  assert.deepEqual([decisions.hold(one), decisions.hold(one)], [true, false]);
  await ring();
  assert.equal(decisions.hold(one), false, "it is on its way");
  end({ ok: true });
  await pause();
  assert.deepEqual([sent, decisions.of(one.key).kind], [[one.key], "done"]);
});

test("taken back, it is never sent, and nothing is left of it", async () => {
  const { decisions, sent, timers, ring } = start();
  decisions.hold({ ...one, words: "El precio, a 18 €" });
  assert.equal(decisions.undo().words, "El precio, a 18 €", "what was written comes back with it");
  assert.deepEqual([timers.size, decisions.of(one.key), decisions.last().kind, decisions.undo()], [0, null, "undone", null]);
  await ring();
  assert.deepEqual(sent, []);
  assert.equal(decisions.hold(one), true, "and it can be decided again");
});

test("it is pending until whoever keeps it has said so, also while it is being sent", async () => {
  let answer;
  const { decisions } = start(() => new Promise((resolve) => { answer = resolve; }));
  assert.equal(decisions.pending(), false);
  decisions.hold(one);
  assert.equal(decisions.pending(), true);
  const sending = decisions.flush();
  await pause();
  assert.deepEqual([decisions.held(), decisions.pending()], [null, true]);
  answer({ ok: true });
  await sending;
  assert.equal(decisions.pending(), false);
});

test("the next decision sends the one before, and so does whoever leaves", async () => {
  const { decisions, sent } = start(), two = { ...one, key: "app:pieces:2" };
  decisions.hold(one);
  decisions.hold(two);
  await pause();
  assert.deepEqual([sent, decisions.held().key, decisions.of(one.key).kind], [[one.key], two.key, "done"]);
  await decisions.flush();
  assert.deepEqual([sent, decisions.held()], [[one.key, two.key], null]);
  assert.equal(await decisions.flush(), null, "there is nothing more to send");
});

test("what is refused says why, and the same decision can be sent again", async () => {
  const answers = [{ ok: false, problem: { kind: "forbidden" } }, { ok: true }], { decisions, sent, ring } = start(async () => answers.shift());
  decisions.hold(one);
  await ring();
  assert.deepEqual([decisions.of(one.key).kind, decisions.of(one.key).problem.kind], ["refused", "forbidden"]);
  await decisions.again(one.key);
  assert.deepEqual([sent, decisions.of(one.key).kind], [[one.key, one.key], "done"]);
  await decisions.again(one.key);
  assert.equal(sent.length, 2, "what is done is not sent again");
});

test("nothing can be decided until what its sending needs has been read, once, and then whoever leaves loses nothing", async () => {
  let read, asked = 0;
  const sent = [], told = [], decisions = createDecisions({ ready: () => { asked++; return new Promise((resolve) => { read = resolve; }); }, run: async ({ key }) => { sent.push(key); return { ok: true }; }, later: () => 0, stop: () => {} });
  decisions.subscribe(() => told.push(decisions.can()));
  assert.deepEqual([decisions.can(), decisions.hold(one), decisions.held(), told], [false, false, null, []], "a press that comes too soon holds nothing, and says nothing");
  await pause();
  read();
  await pause();
  assert.deepEqual([[...told], decisions.hold(one), asked], [[true], true, 1], "the page is told, and draws its buttons");
  await decisions.flush();
  assert.deepEqual(sent, [one.key]);
});

test("when what it needs cannot be read it can be decided all the same, and the sending says why", async () => {
  const decisions = createDecisions({ ready: () => Promise.reject(Error("cut")), run: async () => ({ ok: false, problem: { kind: "down" } }), later: () => 0, stop: () => {} });
  assert.equal(decisions.can(), false);
  await pause();
  assert.equal(decisions.hold(one), true);
  await decisions.flush();
  assert.equal(decisions.of(one.key).problem.kind, "down");
});

test("with the session ended somewhere else, what waited is never sent", async () => {
  const { decisions, sent, timers, ring } = start();
  decisions.hold(one);
  decisions.drop();
  assert.deepEqual([timers.size, decisions.held(), decisions.of(one.key), await decisions.flush()], [0, null, null, null]);
  await ring();
  assert.deepEqual(sent, []);
});

test("nobody is told that it is done when it is not known", async () => {
  const { decisions, ring } = start(async () => { throw Error("cut"); });
  decisions.hold(one);
  await ring();
  assert.deepEqual([decisions.of(one.key).kind, decisions.of(one.key).problem.kind], ["refused", "unknown"]);
});
