// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, applicationRows, flat, signalRows, taskRows, toClassify } from "../public/_frame/v1/home-model.js";
import { INBOX_ANCHOR } from "../public/_frame/v1/notices-model.js";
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
      // What Plane says of the one piece that was sent: yes, or no with its reason.
      return typeof answer.status === "string" ? { status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [answer] } } : answer;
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
  for (const [answer, kind] of [[failure(403), "denied"], [failure(404), "gone"], [failure(409, "changed"), "changed"], [failure(503, "unavailable"), "down"], [failure(503, "result_unknown"), "unknown"], [{ status: 502, body: null }, "unknown"], [{ status: 500, body: { error: "request_failed" } }, "unknown"], [undefined, "unknown"], [failure(401), "down"]]) {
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

const talks = (ids, next = null) => Object.assign(ids.map((id) => ({ key: "reception:" + id, source: "reception", id, kind: "decision", title: id, due: null, at: null, waits: true, client: null, context: "", people: [], actions: ["open"] })), { next });
const none = { pieces: async () => [], agents: async () => [] }, lost = (status = 503) => Object.assign(new Error("lost"), { status });
test("a page that does not come is said and can be asked again, and what was here stays", async () => {
  let down = true;
  const { home, rows } = await setup({ sources: { ...none, reception: async (from) => { if (!from) return talks(["r1"], "c2"); if (down) throw lost(); return talks(["r2"]); } } });
  const own = () => { const { failed, next, kind } = home.state().sources.reception; return [rows(), failed ?? false, next, kind]; };
  assert.deepEqual([own(), home.left()], [[["r1"], false, "c2", "ready"], null], "nobody knows how many are left");
  await home.load("reception", true);
  assert.deepEqual(own(), [["r1"], true, "c2", "ready"]);
  down = false;
  await home.load("reception", true);
  assert.deepEqual([own(), home.left()], [[["r1", "r2"], false, null, "ready"], 2]);
  // What is read again is as many pages as there were: the second one is not lost, nor what was open in it.
  await home.load("reception");
  assert.deepEqual(own()[0], ["r1", "r2"]);
  await home.fresh();
  assert.deepEqual(own()[0], ["r1", "r2"]);
});

test("how many wait besides what has come is counted, and what is not of this person is not missing", async () => {
  const page = (ids, next, total) => Object.assign(talks(ids, next), { total }), notices = Object.assign([{ key: "notifications:n1", source: "notifications", id: "n1", kind: "notice", title: "Uno", unread: true, actions: [] }, { key: "notifications:n2", source: "notifications", id: "n2", kind: "notice", title: "Dos", unread: false, actions: [] }], { total: 12 });
  const { home } = await setup({ sources: { reception: async (from) => (from ? page(["r3"], null, 3) : page(["r1", "r2"], "c2", 40)), notifications: async () => notices } });
  assert.deepEqual(home.beyond(), { mine: 38, arrived: 11 });
  await home.load("reception", true);
  assert.equal(home.beyond().mine, 0, "with the last page, none is left");
  const { home: unknown } = await setup({ sources: { reception: async () => talks(["r1"], "c2") } });
  assert.equal(unknown.beyond().mine, 0, "how many there are is not made up");
  // Reception is not installed and their account of Plane is not connected: the line above the list says it.
  const needs = (code) => async () => { throw Object.assign(new Error("http_409"), { status: 409, code }); }, lacks = async (code) => (await setup({ sources: { reception: needs(code) } })).home.lacks().missing;
  assert.deepEqual([await lacks("plane_link_required"), await lacks("conflict")], [[], ["reception"]]);
});

test("what could not be read, by halves or whole, is named, and nothing is said to be finished or gone", async () => {
  const task = { key: "tasks:t1", source: "tasks", id: "t1", kind: "work", title: "Uno", due: null, people: [], actions: [] };
  const read = async (more, search) => (await setup({ sources: { ...none, tasks: async () => Object.assign([{ ...task }], more), signals: async () => [] }, search })).home;
  const lacks = async (more) => { const { missing, partial, again, ...rest } = (await read(more)).lacks(); return [missing, partial, rest.more.length, again]; };
  assert.deepEqual([await lacks({}), await lacks({ missing: ["offers"] }), await lacks({ partial: ["tasks"] }), await lacks({ more: [{ id: "tasks", href: null }] })], [[[], [], 0, []], [["offers"], [], 0, ["tasks"]], [[], ["tasks"], 0, ["tasks"]], [[], [], 1, []]]);
  assert.deepEqual([(await read({})).left(), (await read({ missing: ["offers"] })).left(), (await read({ more: [{ id: "tasks", href: null }] })).left()], [1, null, null]);
  for (const more of [{ missing: ["offers"] }, { partial: ["tasks"] }, { more: [{ id: "tasks", href: null }] }]) { const { open, gone } = (await read(more, "?abre=tasks:t9")).state(); assert.deepEqual([open, gone], [null, null], "it may be in what is not here"); }
  assert.deepEqual((await read({}, "?abre=tasks:t9")).state().gone, {});
  const { home: down } = await setup({ sources: { agents: async () => { throw new Error("down"); } } });
  assert.deepEqual([down.lacks().missing, down.left()], [["agents"], null]);
});

test("a piece that changes while it is open is not approved unseen", async () => {
  let version = "v1";
  const { home, sent } = await setup({ search: "?abre=pieces:e1", answers: [{ status: "failed", code: "changed" }, approved],
    sources: { pieces: async () => pieces("e1", "e2").map((row) => ({ ...row, approval: { ...row.approval, version } })) } });
  version = "v2";
  await home.fresh();
  await home.act("approve", "pieces:e1");
  assert.deepEqual([home.state().problems.get("pieces:e1").kind, home.state().open], ["changed", "pieces:e1"]);
  await home.act("approve", "pieces:e1");
  assert.deepEqual(sent.map(([, body]) => body.items[0].version), ["v1", "v2"], "once they have been told, what they approve is what there is");
  version = "v3";
  home.go({ open: "pieces:e2" });
  assert.equal(home.find("pieces:e2").approval.version, "v2");
});

test("a yes to a piece that the page has lost reads it again before anything is sent, and says what it finds", async () => {
  let now = async () => pieces("e1", "e2").map((row) => ({ ...row, approval: { ...row.approval, version: "v1" } }));
  const { home, sent, rows } = await setup({ search: "?abre=pieces:e1", answers: [approved], sources: { pieces: () => now() } }), first = now;
  assert.deepEqual([await home.reach("pieces:e1"), home.state().gone], ["here", null]);
  // With the question open they are away for a long while, and the pieces cannot be read.
  const seen = home.approvalOf("pieces:e1"), down = async () => { throw Object.assign(new Error("failed"), { status: 503 }); };
  now = down;
  await home.fresh(true);
  assert.deepEqual([rows(), home.state().open], [[], null]);
  assert.deepEqual([await home.reach("pieces:e1"), home.state().gone, sent.length], ["unread", null, 0], "nobody says that it is gone, and they may try again");
  // Read by halves, it may be in the rest.
  now = async () => Object.assign((await first()).slice(1), { partial: ["pieces"] });
  assert.equal(await home.reach("pieces:e1"), "unread");
  // It is read, and it has changed: what goes is what they saw, and the server compares it.
  now = async () => (await first()).map((row) => ({ ...row, approval: { ...row.approval, version: "v2" } }));
  assert.equal(await home.reach("pieces:e1"), "here");
  assert.equal(await home.act("approve", "pieces:e1", seen), true);
  assert.deepEqual([sent.map(([, body]) => body.items[0].version), rows(), home.state().done.action], [["v1"], ["e2"], "approve"]);
  // Another person resolved it, or the pieces are not theirs any more.
  assert.deepEqual([await home.reach("pieces:e1"), home.state().gone, home.state().done], ["gone", {}, null]);
  now = async () => { throw Object.assign(new Error("denied"), { status: 403 }); };
  await home.fresh(true);
  assert.deepEqual([await home.reach("pieces:e2"), home.state().gone, sent.length], ["gone", { unsure: true }, 1]);
});

const TASKS = { id: "tasks", label: "Tareas", icon: "task", href: "/tareas/", home: "/api/tareas/v1/inicio" }, fromTasks = (incomplete, ...items) => applicationRows({ schema_version: "oiksys-work.v1", items, incomplete }, TASKS);
test("what an application says is missing is said with one client chosen too, and nothing is said to be finished", async () => {
  const a = { id: "a", title: "Tarea a", client: { id: "cl_1", name: "Uno" } }, b = { id: "b", title: "Tarea b", client: { id: "cl_2", name: "Dos" } }, first = { id: "why", title: "Faltan tareas", due: "2026-12-25" };
  let answer = fromTasks(false, a, b);
  const { home, rows } = await setup({ search: "?abre=app:tasks:b", sources: { pieces: async () => [], agents: async () => [], "app:tasks": async () => answer } });
  home.choose("cl_1");
  assert.deepEqual([rows(), home.lacks().again, home.left()], [["a"], [], null]);
  // It could not read everything: what was open is not here, and it is not said to be solved.
  answer = fromTasks(true, a, first);
  await home.fresh();
  assert.deepEqual([rows(), home.state().only, home.state().open, home.state().gone], [["a"], "cl_1", null, null]);
  assert.deepEqual([home.lacks().partial, home.lacks().again, home.left()], [["app:tasks"], ["app:tasks"], null]);
  home.choose("");
  assert.equal(home.left(), null, "it is not said that nothing is left");
  // Asked again, it is whole.
  answer = fromTasks(false, a);
  await home.load("app:tasks");
  assert.deepEqual([rows(), home.lacks().again, home.left()], [["a"], [], 1]);
});

/** Two tasks that can be finished, and what the application answers to each press and to each reading. */
const finishing = (...answers) => {
  const world = { ids: ["a", "b"], revision: "r1", incomplete: undefined, reads: 0 }, one = (id) => ({ id, title: "Tarea " + id, client: { id: "cl_1", name: "Uno" }, revision: world.revision, completion: { label: "Terminar", past: "Terminada" } });
  return setup({ answers, sources: { pieces: async () => [], agents: async () => [], "app:tasks": async () => { world.reads++; if (world.fails) throw Object.assign(new Error("no"), { status: world.fails }); return fromTasks(world.incomplete, ...world.ids.map(one)); } } }).then((home) => Object.assign(world, home));
};
const done = { status: 200, body: { done: true } }, KEY_A = "app:tasks:a", said = ({ home }) => [home.state().problems.get(KEY_A)?.kind ?? null, home.state().done && [home.state().done.past ?? home.state().done.action, home.state().done.title], home.state().gone];

test("a row of an application is finished once, with the revision that the person saw, and leaves", async () => {
  const world = await finishing(done), { home, sent, rows } = world, asked = home.find(KEY_A).finish;
  // Somebody changes it while the question is open, and the list reads itself again.
  world.revision = "r2";
  await home.fresh();
  await Promise.all([home.act("finish", KEY_A, asked), home.act("finish", KEY_A, asked)]);
  assert.deepEqual(sent, [["/api/tareas/v1/inicio", { id: "a", revision: "r1", done: true }]], "two presses are one, and what is sent is what they said yes to");
  assert.deepEqual([rows(), said(world), home.left()], [["b"], [null, ["Terminada", "Tarea a"], null], 1]);
});

test("each no of an application is said as it is, and what it no longer sends is only no longer here", async () => {
  // Refused: the button goes, and with nothing that they may see, the row.
  for (const [answer, change, wanted, actions] of [
    [failure(409, "changed"), {}, ["changed", null, null], ["finish", "open"]], [failure(409, "changed"), { ids: ["b"] }, [null, ["left", "Tarea a"], null]], [failure(404, "not_found"), { ids: ["b"] }, [null, ["left", "Tarea a"], null]],
    [failure(409, "no_key"), { ids: ["b"], incomplete: ["cl_1"] }, [null, ["left", "Tarea a"], null]], [failure(404, "not_found"), { fails: 403 }, [null, ["left", "Tarea a"], null]],
    [failure(403, "forbidden"), {}, ["denied", null, null], ["open"]], [failure(403, "forbidden"), { fails: 404 }, [null, ["left", "Tarea a"], null]],
    [failure(409, "only_inside"), {}, ["inside", null, null], ["open"]], [failure(503, "unavailable"), {}, ["down", null, null], ["finish", "open"]], [failure(502, "result_unknown"), {}, ["unknown", null, null], ["finish", "open"]],
    [{ status: 504, body: null }, {}, ["unknown", null, null], ["finish", "open"]], [{ status: 200, body: null }, {}, ["unknown", null, null], ["finish", "open"]], [{ status: 200, body: { done: false } }, {}, ["unknown", null, null], ["finish", "open"]], [{ status: 202, body: { done: true } }, {}, ["unknown", null, null], ["finish", "open"]],
  ]) {
    const world = await finishing(answer), what = JSON.stringify([answer, change]);
    Object.assign(world, change);
    assert.equal(await world.home.act("finish", KEY_A), false, what);
    assert.deepEqual([said(world), world.home.find(KEY_A)?.actions, world.sent.length], [wanted, actions, 1], what);
    if (answer.body?.error?.code !== "only_inside") continue;
    await world.home.fresh();
    assert.deepEqual(world.home.find(KEY_A).actions, ["open"], "it is not offered again by a later answer");
  }
});

test("a row of an application that goes by itself is only no longer in the list, also after a yes to its question", async () => {
  const world = await finishing(), { home, sent } = world, asked = home.find(KEY_A).finish;
  home.go({ open: KEY_A });
  // With the question open, somebody hands it over and the list reads itself again.
  world.ids = ["b"];
  await home.fresh();
  assert.deepEqual([home.state().open, said(world)], [null, [null, ["left", "Tarea a"], null]]);
  await home.fresh();
  assert.deepEqual([await home.reach(KEY_A), said(world), sent.length], ["gone", [null, ["left", "Tarea a"], null], 0]);
  // It cannot be read: nobody says that it has gone, and it can be tried again.
  world.fails = 503;
  await home.fresh(true);
  assert.deepEqual([await home.reach(KEY_A), said(world), sent.length], ["unread", [null, null, null], 0]);
  Object.assign(world, { fails: undefined, ids: ["a", "b"] });
  assert.equal(await home.reach(KEY_A), "here");
  await home.act("finish", KEY_A, asked);
  assert.equal(sent.length, 1);
  // From an address, nobody has seen how it was called.
  const other = await setup({ search: "?abre=app:tasks:z", sources: { pieces: async () => [], agents: async () => [], "app:tasks": async () => [] } });
  assert.deepEqual([other.home.state().open, other.home.state().done, other.home.state().gone], [null, { key: "app:tasks:z", action: "left", title: "" }, null]);
});

test("when nobody knows whether it was finished it is looked at, and it may be pressed again", async () => {
  const world = await finishing(failure(502, "result_unknown"), done), { home, sent } = world;
  await home.act("finish", KEY_A);
  await home.act("finish", KEY_A);
  assert.deepEqual([sent.length, said(world)[0]], [1, "notYet"], "the second press only looks");
  await home.check(KEY_A);
  assert.deepEqual([said(world)[0], sent.length], ["notYet", 1], "it can be looked at again");
  assert.equal(await home.act("finish", KEY_A), true);
  assert.equal(sent.length, 2);
  for (const change of [{ ids: ["b"] }, { fails: 403 }]) {
    const other = await finishing();
    await other.home.act("finish", KEY_A);
    assert.equal(said(other)[0], "unknown", "no answer came");
    Object.assign(other, change);
    await other.home.check(KEY_A);
    assert.deepEqual(said(other), [null, ["left", "Tarea a"], null]);
  }
});

test("of a client that will not come nothing is said over the rows, and neither that nothing is left", async () => {
  const world = await finishing(done, done), { home } = world;
  world.incomplete = ["cl_2"];
  await home.fresh();
  assert.deepEqual([home.lacks().again, home.lacks().partial, home.lacking(), home.left()], [[], [], ["app:tasks"], null]);
  // What was open and is not here may be of that client.
  home.go({ open: "app:tasks:b" });
  world.ids = ["a"];
  await home.fresh();
  assert.deepEqual([home.state().open, home.state().gone], [null, null]);
});

test("a reading that began before the answer does not put back what is finished", async () => {
  for (const read of [(home) => home.fresh(), (home) => home.load("app:tasks")]) {
    let release, slow = null;
    const ids = new Set(["a", "b"]), task_ = (id) => ({ id, title: "Tarea " + id, revision: "r1", completion: { label: "Terminar", past: "Terminada" } });
    const { home, rows } = await setup({ answers: [done], sources: { pieces: async () => [], agents: async () => [], "app:tasks": async () => { const now = fromTasks(undefined, ...[...ids].map(task_)); await slow; return now; } } });
    slow = new Promise((go) => { release = go; });
    const reading = read(home);
    await new Promise((next) => setImmediate(next));
    ids.delete("a");
    assert.equal(await home.act("finish", KEY_A), true);
    slow = null;
    release();
    await reading;
    assert.deepEqual(rows(), ["b"]);
  }
});

test("what an application says is missing is said when its answer comes late, also while its rows wait", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let arrive; const slow = new Promise((done) => { arrive = done; });
  const home = createHome({ sources: { pieces: async () => pieces("e1"), "app:tasks": async () => { await slow; return fromTasks(true, { id: "why", title: "Faltan tareas", due: "2026-12-25" }); } }, now: () => new Date("2026-12-25T11:00:00Z"), send: async () => {}, address: { search: () => "", push: () => {}, replace: () => {} } });
  const started = home.start();
  await new Promise((done) => setImmediate(done));
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.state().together, home.lacks().partial], [true, []]);
  arrive();
  await started;
  assert.deepEqual([home.late(), home.lacks().partial, home.left()], [1, ["app:tasks"], null]);
});

test("a piece that is of whoever wanted to approve it is not offered again, whatever is read later", async () => {
  const { home, sent } = await setup({ answers: [{ status: "error", error: { code: "author_cannot_approve" } }] });
  const said = () => { const row = home.find("pieces:e1"); return [row.actions, row.blocked]; }, theirs = [["openPlane"], "author"];
  await home.act("approve", "pieces:e1");
  assert.deepEqual([said(), home.state().problems.get("pieces:e1").kind], [theirs, "author"]);
  await home.fresh();
  await home.load("pieces");
  assert.deepEqual([said(), sent.length], [theirs, 1]);
});

test("the old address of the conversations without a client leads to the first one", async () => {
  const { home } = await setup({ sources: { ...none, reception: async () => talks(["r1", "r2"]) } }), { home: other } = await setup();
  home.point(toClassify);
  other.point(toClassify);
  assert.deepEqual([home.state().focus?.key, home.state().open, other.state().focus], ["reception:r1", null, null]);
  assert.deepEqual([toClassify({ kind: "notice", source: "reception" }), toClassify({ kind: "decision", source: "tasks", from: "reception" })], [false, true]);
  assert.ok((await readFile(new URL("../public/_frame/v1/home.js", import.meta.url), "utf8")).includes(`"#${INBOX_ANCHOR}"`), "it is the one the links have");
});

/** One source at once and another one after the list is on screen. */
async function slowly(first, held, { calm = () => false, view = "" } = {}) {
  let come;
  const home = createHome({ sources: { first: async () => first, held: () => new Promise((done) => { come = done; }) }, calm, now: () => new Date("2026-12-25T11:00:00Z"), send: async () => null, address: { search: () => view, push() {}, replace() {} } }), start = home.start();
  await new Promise((done) => setTimeout(done, TOGETHER + 50));
  assert.equal(home.waits(), true, "it is still being read");
  come(held);
  await start;
  return home;
}
const task = (id, due, more) => ({ id, key: "first:" + id, source: "first", kind: "work", title: "Tarea " + id, people: [], actions: [], due, client: null, ...more });

test("what cannot wait and comes late goes to its place by itself while nobody has touched the page, and what can wait does not", async () => {
  const calm = () => true, keys = (home) => flat(home.lists(), "mine").map((row) => row.id), here = [task("a", "2026-12-25")];
  const [late, urgent, quiet, touched] = await Promise.all([slowly(here, [task("b", "2026-12-20"), task("c", "2026-12-30")], { calm }), slowly(here, [task("b", "2027-02-01", { urgent: true })], { calm }), slowly(here, [task("b", "2026-12-30")], { calm }), slowly(here, [task("b", "2026-12-20"), task("c", "2027-02-01", { urgent: true }), task("d", "2026-12-30")])]);
  assert.deepEqual([keys(late), late.late(), late.state().came], [["b", "a", "c"], 0, 1]);
  assert.deepEqual([keys(urgent), urgent.late()], [["b", "a"], 0]);
  assert.deepEqual([keys(quiet), quiet.late(), quiet.state().came], [["a"], 1, 0]);
  assert.deepEqual([keys(touched), touched.late(), touched.overdue(), touched.urgent()], [["a"], 3, 1, 1], "under a finger nothing moves, and the line says why to press it");
});

test("the list can be only of one client, also what came late, and it is whole again when nothing is left of that one", async () => {
  const one = { id: "cl_1", name: "Uno" }, other = { id: "cl_2", name: "Dos" }, home = await slowly([task("a", null, { client: one }), task("b", null, { client: other })], [task("c", null, { client: one })]);
  const keys = () => flat(home.lists(), "mine").map((row) => row.id);
  home.choose("cl_1");
  assert.deepEqual([keys(), home.late(), home.left(), flat(home.lists(true), "mine").length], [["a", "c"], 0, null, 3], "how many are left of all of them is not said beside the ones of one");
  // Whoever leads to a row of another client sees it.
  home.point((row) => row.id === "b");
  assert.deepEqual([home.state().only, home.state().focus.key], ["", "first:b"]);
  home.choose("cl_2");
  assert.deepEqual(keys(), ["b"]);
  home.choose("cl_9");
  assert.deepEqual([keys().length, home.state().only], [3, ""], "an empty list would say that there is nothing to do");
});

test("the client that was chosen is in the address, so that its page and Back lead to the same list", async () => {
  const one = { id: "cl_1", name: "Uno" }, other = { id: "cl_2", name: "Dos" }, by = (...rows) => ({ pieces: async () => rows.map(([id, client]) => task(id, null, { client })), agents: async () => [] });
  const { home, rows, query } = await setup({ sources: by(["a", one], ["b", other], ["c", { id: null, name: "Tres" }]) });
  home.choose("cl_1");
  assert.equal(query(), "?cliente=cl_1");
  home.go({ open: "first:a" });
  assert.equal(query(), "?cliente=cl_1&abre=first%3Aa");
  home.go({ open: null });
  // Its page is another page: whoever comes back opens this one from the start.
  const back = await setup({ search: query(), sources: by(["a", one], ["b", other]) });
  assert.deepEqual([back.home.state().only, back.rows()], ["cl_1", ["a"]]);
  home.choose("");
  assert.deepEqual([query(), rows().length], ["", 3]);
  // No name goes in the address. It stays chosen all the same when a row is closed with Back.
  home.choose("Tres");
  home.moved();
  assert.deepEqual([query(), home.state().only, rows()], ["", "Tres", ["c"]]);
  // One that has nothing here leaves the address too, and what is not a reference is not looked at.
  const none = await setup({ search: "?cliente=cl_9&ver=llegado", sources: by(["a", one]) });
  assert.deepEqual([none.home.state().only, none.query(), none.rows()], ["", "?ver=llegado", ["a"]]);
  assert.equal((await setup({ search: "?cliente=Uno", sources: by(["a", one]) })).home.state().only, "");
});

test("the client stays chosen while its things cannot be read, and has them when they are back", async () => {
  const one = { id: "cl_1", name: "Uno" }, other = { id: "cl_2", name: "Dos" };
  let down = false, mine = [task("a", null, { client: one })];
  const { home, rows, query } = await setup({ sources: { pieces: async () => { if (down) throw Object.assign(new Error("down"), { status: 503 }); return mine; }, agents: async () => [task("b", null, { client: other })] } });
  home.choose("cl_1");
  down = true;
  await home.fresh(true);
  assert.deepEqual([home.state().only, rows(), home.lacks().missing, query(), home.left()], ["cl_1", [], ["pieces"], "?cliente=cl_1", null], "nothing of it, and nobody else's in its place");
  down = false;
  await home.fresh();
  assert.deepEqual([home.state().only, rows()], ["cl_1", ["a"]]);
  mine = [];
  await home.fresh();
  assert.deepEqual([home.state().only, rows(), query()], ["", ["b"], ""], "everything was read, and there is nothing of it");
});

test("what waits behind the line is late one by one: a row on screen that changes its group is not among them", async () => {
  const link = (href) => (href ? "https://plane.example" + href : null), at = "2026-12-20T08:00:00Z";
  const plan = (...items) => taskRows({ schema_version: "nexo-plan.v1", state: "available", sources: {}, more: false, day: "2026-12-25", timezone: "Europe/Madrid", items }, { link });
  const offer = { id: "o1", title: "Oferta de otoño", date: "2026-12-20", href: "/o/1", source: { section: "paid" } }, work = (id, date) => ({ id, title: "Tarea " + id, date, href: "/t/" + id, source: { section: "hoy" } });
  const signals = () => signalRows({ schema_version: "nexo-paid.v1", alerts: [], offer_alerts: [{ state: "vencida", since: at, active_ads: 2, href: "/o/1", work_item: { id: "o1", name: "Oferta de otoño" } }], ready_to_publish: [{ work_item: { name: "Cartel" } }] }, { link });
  const said = async (first, held) => {
    let come;
    const home = createHome({ sources: { first: async () => first, held: () => new Promise((done) => { come = done; }) }, now: () => new Date("2026-12-25T11:00:00Z"), send: async () => null, address: { search: () => "", push() {}, replace() {} } }), start = home.start();
    await new Promise((done) => setTimeout(done, TOGETHER + 50));
    come(held);
    await start;
    return [home.late(), home.overdue()];
  };
  // The offer that is late in the plan is for today once Anuncios brings it too.
  assert.deepEqual(await Promise.all([said(plan(offer), signals()), said(plan(offer, work("a", "2026-12-26")), signals()), said(signals(), plan(offer, work("b", "2026-12-21"))), said(plan(offer), [...signals(), ...plan(work("c", "2026-12-21"))])]), [[1, 0], [1, 0], [1, 1], [2, 1]]);
});
