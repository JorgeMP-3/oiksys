// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { todoRows } from "../public/_frame/v1/home-model.js";
import { perform } from "../public/_frame/v1/work-actions.js";

const items = (...titles) => todoRows({ schema_version: "oiksys-work.v1", items: titles.map((title, i) => ({ id: "d" + (i + 1), title, due: null, revision: 1, can: ["done", "assign"] })) });
async function setup({ answers = [], sources = {}, search = "" } = {}) {
  let query = search;
  const sent = [], kept = new Map();
  const home = createHome({ sources: { todos: async () => items("Uno", "Dos"), ...sources }, later: async () => new Map(), now: () => new Date("2026-12-25T11:00:00Z"),
    send: async (url, body) => { sent.push([url, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; },
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) } });
  await home.start();
  return { home, sent, kept, rows: () => home.lists().mine.flatMap((group) => group.rows.map((row) => row.id)), query: () => query };
}

test("a row leaves when the server says yes, and comes back with its new version", async () => {
  const { home, sent, rows } = await setup({ answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }] });
  const doing = home.act("done", "todos:d1");
  assert.deepEqual([rows(), home.state().busy.has("todos:d1")], [["d1", "d2"], true]);
  await doing;
  assert.deepEqual([rows(), home.state().focus.key, home.state().done.needs], [["d2"], "todos:d2", "todos"]);
  await home.undo();
  assert.deepEqual(rows(), ["d2", "d1"]);
  assert.deepEqual(sent, [["/api/work/v1/todos/d1/done", { revision: 1, done: true }], ["/api/work/v1/todos/d1/done", { revision: 2, done: false }]]);
});

test("each no is said beside its row, which stays; it is sent once", async () => {
  for (const [answer, kind] of [[{ status: 403, body: {} }, "denied"], [{ status: 404, body: {} }, "gone"], [{ status: 403, body: { error: { code: "recipient_unavailable" } } }, "recipient"], [{ status: 503, body: { error: { code: "unavailable" } } }, "down"], [{ status: 503, body: { error: { code: "result_unknown" } } }, "unknown"], [undefined, "unknown"], [{ status: 401, body: {} }, "session"]]) {
    const { home, sent, rows } = await setup({ answers: [answer] });
    await home.act("done", "todos:d1");
    assert.deepEqual([home.state().problems.get("todos:d1").kind, rows(), sent.length], [kind, ["d1", "d2"], 1]);
  }
});

test("if somebody was first, the row is as it is now and says who", async () => {
  const { home } = await setup({ answers: [{ status: 409, body: { error: { code: "changed", by: "Luis Pardo" }, item: { title: "Otro nombre", revision: 7 } } }] });
  await home.act("done", "todos:d1");
  const row = home.find("todos:d1");
  assert.deepEqual([home.state().problems.get("todos:d1").who, row.title, row.revision], ["Luis Pardo", "Otro nombre", 7]);
});

test("a source that fails is named, and one that this person does not have is not", async () => {
  const fail = (status) => async () => { throw Object.assign(new Error(), { status }); };
  const { home, rows } = await setup({ sources: { pieces: fail(503), agents: fail(404), signals: fail(403) } });
  assert.deepEqual(Object.fromEntries(Object.entries(home.state().sources).map(([id, source]) => [id, source.kind])), { todos: "ready", pieces: "down", agents: "absent", signals: "absent" });
  assert.deepEqual(rows(), ["d1", "d2"]);
});

test("what is half written survives a no, and goes when it is sent", async () => {
  const { home, kept } = await setup({ answers: [{ status: 503, body: {} }, { status: 200, body: {} }] });
  home.draft("todos:d1", "Falta el logotipo");
  await home.act("changes", "todos:d1", { text: "Falta el logotipo" });
  assert.equal(home.draftOf("todos:d1"), "Falta el logotipo");
  await home.act("changes", "todos:d1", { text: "Falta el logotipo" });
  assert.deepEqual([home.draftOf("todos:d1"), kept.size], ["", 0]);
});

test("an approval that answers 200 can still be a no", async () => {
  const row = { source: "pieces", id: "e1", approval: { execution_id: "e1" } }, answer = (result) => perform(async (url, body) => ({ status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [result] } }), "approve", row);
  assert.equal((await answer({ status: "approved" })).ok, true);
  assert.equal((await answer({ status: "error", error: { code: "author_cannot_approve" } })).problem.kind, "author");
  assert.equal((await perform(async () => ({ status: 200, body: {} }), "approve", row)).problem.kind, "unknown");
});

test("what decides has no screen, and what draws asks for nothing", async () => {
  const at = (path) => new URL("../" + path, import.meta.url), text = (path) => readFile(at(path), "utf8");
  for (const name of ["home-model", "home-state", "clients-model", "clients-reads", "clients-state", "work-actions"]) assert.doesNotMatch(await text(`public/_frame/v1/${name}.js`), /\bdocument\b|from "react"|innerHTML/, name);
  for (const name of ["home-view.js", "clients-view.js", "work-controls.js"]) assert.doesNotMatch(await text("public/_frame/v1/" + name), /\bfetch\(|\/auth\/session|innerHTML = /, name);
});

test("the first list comes at once, and does not wait for a source that takes too long", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let answer;
  const slow = new Promise((resolve) => { answer = resolve; }), home = createHome({ sources: { todos: async () => items("Uno"), pieces: () => slow }, send: async () => ({ status: 200, body: {} }), address: { search: () => "", push() {}, replace() {} } });
  const all = home.start();
  await new Promise(setImmediate);
  assert.deepEqual([home.state().together, home.state().sources.todos.kind], [false, "ready"]);
  t.mock.timers.tick(900);
  assert.deepEqual([home.state().together, home.state().sources.pieces.kind], [true, "loading"]);
  answer(items("Tarde"));
  await all;
  assert.equal(home.state().sources.pieces.rows.length, 1);
});
