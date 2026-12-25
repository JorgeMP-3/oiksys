// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, flat } from "../public/_frame/v1/home-model.js";
import { perform, TOGETHER } from "../public/_frame/v1/work-actions.js";

const PIECE = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "openPlane"] };
const pieces = (...ids) => ids.map((id) => ({ ...PIECE, id, key: "pieces:" + id, approval: { execution_id: id } }));
const notices = (...titles) => agentRows(titles.map((title, i) => ({ id: "n" + (i + 1), title, agent_name: "Informes", created_at: `2026-12-25T0${9 - i}:00:00Z`, read: false })));
const approved = { status: "approved" }, failure = (status, code) => ({ status, body: { error: { code } } });
async function setup({ answers = [], sources = {}, search = "" } = {}) {
  let query = search;
  const sent = [];
  const home = createHome({ sources: { pieces: async () => pieces("e1", "e2"), agents: async () => notices("Uno", "Dos"), ...sources }, now: () => new Date("2026-12-25T11:00:00Z"),
    send: async (url, body) => {
      sent.push([url, body]);
      const answer = answers.shift();
      if (!answer) throw new Error("lost");
      return answer === approved ? { status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [answer] } } : answer;
    },
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  await home.start();
  return { home, sent, rows: () => flat(home.lists(), "mine").map((row) => row.id), arrived: () => home.lists().arrived.map((row) => row.id), query: () => query };
}

test("a row leaves when the server says yes, and the focus goes to the next one", async () => {
  const { home, sent, rows } = await setup({ search: "?abre=pieces:e1", answers: [approved] });
  const doing = home.act("approve", "pieces:e1");
  assert.deepEqual([rows(), home.state().busy.has("pieces:e1")], [["e1", "e2"], true]);
  await Promise.all([doing, home.act("approve", "pieces:e1")]);
  assert.deepEqual([rows(), home.state().focus.key, home.state().open, home.state().done], [["e2"], "pieces:e2", null, { key: "pieces:e1", action: "approve", title: "Cartel" }]);
  assert.deepEqual(sent.map(([url, body]) => [url, body.items]), [["/api/sections/studio/format-approvals", [{ execution_id: "e1" }]]], "the second press is none");
});

test("a notice that has been seen is among the ones already read", async () => {
  const { home, sent, arrived } = await setup({ answers: [{ status: 200, body: { id: "n1", read: true } }] });
  await home.act("seen", "agents:n1");
  assert.deepEqual([arrived(), home.lists().seen.map((row) => row.id), sent], [["n2"], ["n1"], [["/api/agentes/v2/notices/n1/read", {}]]]);
});

test("each no is said beside its row, which stays; it is sent once", async () => {
  for (const [answer, kind] of [[failure(403), "denied"], [failure(404), "gone"], [failure(409, "changed"), "changed"], [failure(503, "unavailable"), "down"], [failure(503, "result_unknown"), "unknown"], [undefined, "unknown"], [failure(401), "down"]]) {
    const { home, sent, arrived } = await setup({ answers: [answer] });
    await home.act("seen", "agents:n1");
    assert.deepEqual([home.state().problems.get("agents:n1").kind, arrived(), sent.length], [kind, ["n1", "n2"], 1]);
  }
});

test("what is open and nobody has any more closes, and one line says it; if something could not be read, it does not say it", async () => {
  const { home, query } = await setup({ search: "?abre=agents:n7&ver=llegado" });
  assert.deepEqual([home.state().open, home.state().gone, query(), home.state().view], [null, {}, "?ver=llegado", "arrived"]);
  const down = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => { throw Object.assign(new Error(), { status: 503 }); } } });
  assert.deepEqual([down.home.state().open, down.home.state().gone], [null, null]);
});

test("a piece that another person has resolved leaves, and one that may not be approved any more has no button", async () => {
  let reads = 0;
  const resolved = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => (reads++ ? [] : pieces("e1")) }, answers: [failure(409, "changed")] });
  await resolved.home.act("approve", "pieces:e1");
  assert.deepEqual([resolved.home.find("pieces:e1"), resolved.home.state().open, resolved.home.state().gone], [null, null, {}]);
  const refused = await setup({ search: "?abre=pieces:e1", answers: [failure(403)] });
  await refused.home.act("approve", "pieces:e1");
  assert.deepEqual([refused.home.find("pieces:e1").actions, refused.home.state().problems.get("pieces:e1").kind], [["openPlane"], "denied"]);
});

test("what cannot be read again after a no is not on screen", async () => {
  let reads = 0;
  const { home } = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => { if (reads++) throw Object.assign(new Error(), { status: 503 }); return pieces("e1", "e2"); } }, answers: [failure(403)] });
  await home.act("approve", "pieces:e1");
  assert.deepEqual([home.find("pieces:e1"), home.find("pieces:e2").id, home.state().open, home.state().gone], [null, "e2", null, { unsure: true }]);
});

test("while nobody knows whether it was saved, pressing again looks and does not send", async () => {
  let list = notices("Uno", "Dos");
  const { home, sent } = await setup({ sources: { agents: async () => list } });
  await home.act("seen", "agents:n1");
  await home.act("seen", "agents:n1");
  assert.deepEqual([sent.length, home.state().problems.get("agents:n1").kind], [1, "notSaved"]);
  await home.act("seen", "agents:n1");
  list = [{ ...list[0], unread: false, actions: [] }, list[1]];
  await home.check("agents:n1");
  assert.deepEqual([sent.length, home.state().problems.size, home.state().done.action], [2, 0, "checked"]);
  await home.act("seen", "agents:n2");
  list = list.slice(0, 1);
  await home.check("agents:n2");
  assert.deepEqual([home.state().done.action, sent.length], ["left", 3], "it may have gone for another reason; and nothing is sent again");
});

test("whoever comes back to the tab sees what they may see now, and what they have just done is not undone", async () => {
  let list = pieces("e1", "e2"), wait = null;
  const { home, rows } = await setup({ search: "?abre=pieces:e2", answers: [approved], sources: { pieces: async () => { const now = list; await wait; return now; } } });
  list = list.slice(0, 1);
  await home.fresh();
  assert.deepEqual([rows(), home.state().open, home.state().gone], [["e1"], null, {}]);
  let done;
  wait = new Promise((resolve) => { done = resolve; });
  const reading = home.fresh();
  await home.act("approve", "pieces:e1");
  done();
  await reading;
  assert.deepEqual(rows(), [], "what was read before it was done does not bring it back");
});

test("what was just done is not named any more once nobody says whether they may still see it", async () => {
  let list = pieces("e1");
  const { home } = await setup({ answers: [approved], sources: { pieces: async () => list } });
  await home.act("approve", "pieces:e1");
  assert.equal(home.state().done.title, "Cartel");
  list = [];
  await home.fresh();
  assert.equal(home.state().done, null);
});

test("coming back reads as many pages as were on screen", async () => {
  const page = (id, next) => Object.assign(pieces(id), { next });
  const { home, rows } = await setup({ sources: { pieces: async (from) => (from ? page("e2", null) : page("e1", "2")) } });
  await home.load("pieces", true);
  await home.fresh();
  assert.deepEqual(rows(), ["e1", "e2"]);
});

test("a source that fails is named, and one that this person does not have is not", async () => {
  const fail = (status) => async () => { throw Object.assign(new Error(), { status }); };
  const { home, rows } = await setup({ sources: { tasks: fail(503), agents: fail(404), signals: fail(403) } });
  assert.deepEqual(Object.fromEntries(Object.entries(home.state().sources).map(([id, source]) => [id, source.kind])), { pieces: "ready", tasks: "down", agents: "absent", signals: "absent" });
  assert.deepEqual(rows(), ["e1", "e2"]);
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
  const slow = new Promise((resolve) => { answer = resolve; }), home = createHome({ sources: { pieces: async () => pieces("e1"), tasks: () => slow }, send: async () => ({ status: 200, body: {} }), address: { search: () => "", push() {}, replace() {} } });
  const all = home.start();
  await new Promise(setImmediate);
  assert.deepEqual([home.state().together, home.state().sources.pieces.kind], [false, "ready"]);
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.state().together, home.state().sources.tasks.kind], [true, "loading"]);
  answer([{ ...PIECE, key: "tasks:t1", id: "t1", source: "tasks" }]);
  await all;
  // It does not push what somebody is about to press: it says that it is there.
  assert.deepEqual([flat(home.lists(), "mine").length, home.late()], [1, 1]);
  home.show();
  assert.deepEqual([flat(home.lists(), "mine").length, home.late(), home.state().focus.key], [2, 0, "tasks:t1"]);
});
