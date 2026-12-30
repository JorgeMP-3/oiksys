// A list of changes with one yes, in Inicio: what its row says, what is sent, and what is said when an answer does not come.
import assert from "node:assert/strict";
import test from "node:test";
import { listsOf } from "../public/_frame/v1/home-model.js";
import { changeRows, createChanges, PROPOSALS } from "../public/_frame/v1/proposals-model.js";

const item = (title, who = ["Mateo"]) => ({ title, who, due: null, labels: [] });
const part = (id, name, own = {}) => ({ client: { id, name }, things: 2, items: [item("Cartel"), item("Guion · Cartel", [])], text: null, without: [{ kind: "person", name: "Iria", item: 1 }], ...own });
const waiting = (own = {}) => ({ id: "l1", operation: "plane-tasks.copy@1", purpose: "x", program: "Claude Code", verified: true, at: "2026-12-30T10:00:00Z", state: "prepared", leaves: "Plane", undo: false, subject: "Cartel", seen: "s1", parts: [part("a", "Benimar"), part("b", "Cierzo")], ...own });
const over = (first, second, state = "ended") => ({ ...waiting({ state }), seen: undefined, parts: [part("a", "Benimar", first), part("b", "Cierzo", second)] });
const done = { state: "done", made: 2, outcome: ["done", "done"], reason: null };
const rowsOf = (...lists) => changeRows({ proposals: lists });

test("a list waits in «Te toca» while there is something to say or to do, and once it is whole it is a notice", () => {
  const said = (one) => { const { mine, arrived } = listsOf(rowsOf(one)); return [mine.map(({ id }) => id).join() || (arrived.length ? "arrived" : ""), ...[...mine.flatMap(({ rows }) => rows), ...arrived].map(({ label, title, context, actions }) => [label, title, context, actions.join()])]; };
  const title = "Copiar «Cartel» a 2 clientes";
  assert.deepEqual(said(waiting()), ["today", ["Copia preparada", title, "4 tareas · Benimar y Cierzo", "review"]]);
  assert.deepEqual(said(over(done, { state: "waiting", made: 1, outcome: ["done", "none"], reason: null }, "approved")), ["today", ["En marcha", title, "3 de 4 tareas creadas · Benimar y Cierzo", "see"]]);
  assert.deepEqual(said(over(done, { state: "stopped", made: 0, outcome: ["none", "none"], reason: "changed" })), ["today", ["Sin terminar", title, "2 de 4 tareas creadas · Benimar y Cierzo", "see"]]);
  assert.deepEqual(said(over(done, done)), ["arrived", ["Terminado", title, "4 tareas creadas · Benimar y Cierzo", "see"]]);
  // With other people than the ones that were read, or nobody knows: it is not a notice that can be missed.
  for (const what of ["differs", "unknown"]) assert.equal(said(over(done, { ...done, outcome: ["done", what] }))[0], "today");
  assert.deepEqual(said(waiting({ disabled: true }))[1].slice(0, 2), ["Plane desactivado para agentes", title]);
  // A client that they no longer have, and a change that no word here knows.
  assert.deepEqual(said({ ...over(done, { client: null, items: null, state: "stopped", made: 1, outcome: ["done", "none"], reason: "client" }), subject: null })[1].slice(1, 3), ["Copiar una pieza a 2 clientes", "3 de 4 tareas creadas · Benimar"]);
  assert.deepEqual(said(waiting({ operation: "otra.cosa@1", parts: [part("a", "Benimar")] }))[1].slice(0, 3), ["Cambios preparados", "«Cartel» en 1 cliente", "2 cambios · Benimar"]);
});

test("nothing is believed of an answer that is not one, and a character that is not seen does not reach the page", () => {
  for (const wrong of [null, {}, { proposals: [null] }, { proposals: [waiting({ seen: undefined })] }, { proposals: [waiting({ parts: [] })] }, { proposals: [waiting({ parts: [part("a", "B", { items: [item("one")] })] })] },
    { proposals: [waiting({ parts: [part("a", "B", { client: null })] })] }, { proposals: [over(done, { ...done, outcome: ["yes", "done"] })] }]) assert.throws(() => changeRows(wrong), { message: "proposals_invalid" });
  const [row] = rowsOf(waiting({ subject: "Car\u202Etel\nx", parts: [part("a", "Benimar", { text: "uno\ndos\u200B\u0007", items: [item("a\u2066b", ["Ma\u200Dteo"]), item("c")] })] }));
  assert.equal(row.title, "Copiar «Car tel x» a 1 cliente");
  assert.deepEqual([row.list.parts[0].text, row.list.parts[0].items[0].title, row.list.parts[0].items[0].who], ["uno\ndos  ", "a b", ["Ma teo"]]);
});

/** Inicio with one list, whose state is what the server says each time it is read. */
function page(answer, after) {
  let rows = rowsOf(waiting()), fresh = 0;
  const sent = [], left = [], waits = [];
  const home = { find: (key) => rows.find((row) => row.key === key) ?? null, load: async () => { rows = after ? rowsOf(after) : rows; }, finished: (key, what) => { left.push([key, what]); rows = []; }, fresh: () => { fresh++; }, state: () => ({ sources: { changes: { rows } } }) };
  const changes = createChanges({ home, send: async (url, body) => { sent.push([url, body]); if (!answer) throw new Error("down"); return answer; }, wait: (run, ms) => { waits.push([run, ms]); return waits.length; }, now: () => 5 });
  return { changes, sent, left, waits, row: () => rows[0], turn: (next) => { after = next; }, fresh: () => fresh };
}

test("the yes is for what was on the screen, and whatever is answered, what is shown is what the server says", async () => {
  const key = "changes:l1", yes = async (...o) => { const one = page(...o); await one.changes.decide(one.row(), "approve"); return one; };
  const good = await yes({ status: 200, body: { result: "approved" } }, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved"));
  assert.deepEqual(good.sent, [[PROPOSALS, { id: "l1", decision: "approve", seen: "s1" }]]);
  assert.deepEqual([good.row().list.state, good.changes.problem(key), good.left], ["approved", null, []]);
  // Somebody changed something: what there is now is shown, with its own `seen`, and nothing is sent again by itself.
  const changed = await yes({ status: 409, body: {} }, waiting({ seen: "s2" }));
  assert.deepEqual([changed.changes.problem(key), changed.row().list.seen, changed.sent.length], ["changed", "s2", 1]);
  // The answer was lost: it had arrived, or it had not.
  assert.equal((await yes(null, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved"))).changes.problem(key), null);
  assert.equal((await yes(null)).changes.problem(key), "unsent");
  for (const [answer, decision, what] of [[200, "discard", "proposalDiscarded"], [404, "discard", "proposalGone"], [200, "read", "seen"], [404, "read", "seen"]]) {
    const one = page({ status: answer, body: {} });
    await one.changes.decide(one.row(), decision);
    assert.deepEqual([one.left, "seen" in one.sent[0][1]], [[[key, what]], false]);
  }
  const down = page({ status: 503, body: {} });
  await down.changes.decide(down.row(), "discard");
  assert.deepEqual([down.left, down.changes.problem(key)], [[], "unsent"]);
});

test("a change can finish before the first read after the yes and still refresh today's appointments", async () => {
  const one = page({ status: 200 }, over(done, done));
  one.changes.follow();
  await one.changes.decide(one.row(), "approve");
  one.changes.follow(); one.changes.follow();
  assert.deepEqual([one.fresh(), one.waits.length], [1, 0]);
});

test("two presses send one, and what is being done is read again until it ends", async () => {
  const one = page({ status: 200, body: {} }, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved")), row = one.row();
  await Promise.all([one.changes.decide(row, "approve"), one.changes.decide(row, "approve")]);
  assert.equal(one.sent.length, 1);
  one.changes.follow(); one.changes.follow();
  assert.deepEqual(one.waits.map(([, ms]) => ms), [1500], "one reading at a time");
  await one.waits[0][0]();
  assert.deepEqual([one.waits.length, one.fresh()], [2, 0]);
  one.turn(over(done, done));
  await one.waits[1][0]();
  assert.deepEqual([one.waits.length, one.fresh()], [2, 1], "there may be new tasks of theirs");
});
