// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, applicationRows, flat, toClassify, todoNoticeRows, todoRows } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { INBOX_ANCHOR } from "../public/_frame/v1/notices-model.js";
import { perform, TOGETHER } from "../public/_frame/v1/work-actions.js";

const PIECE = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "openPlane"] };
const pieces = (...ids) => ids.map((id) => ({ ...PIECE, id, key: "pieces:" + id, approval: { execution_id: id } }));
const notices = (...titles) => agentRows(titles.map((title, i) => ({ id: "n" + (i + 1), title, agent_name: "Informes", created_at: `2026-12-25T0${9 - i}:00:00Z`, read: false })));
const approved = { status: "approved" }, failure = (status, code) => ({ status, body: { error: { code } } });
async function setup({ answers = [], own = { pieces: async () => pieces("e1", "e2"), agents: async () => notices("Uno", "Dos") }, sources = {}, search = "", send, ...more } = {}) {
  let query = search;
  const sent = [], kept = new Map();
  const home = createHome({ ...more, sources: { ...own, ...sources }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) }, now: () => new Date("2026-12-25T11:00:00Z"),
    send: send ?? (async (url, body) => {
      sent.push([url, body]);
      const answer = answers.shift();
      if (!answer) throw new Error("lost");
      // What Plane says of the one piece that was sent: yes, or no with its reason.
      return typeof answer.status === "string" ? { status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [answer] } } : answer;
    }),
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  await home.start();
  return { home, sent, kept, rows: () => flat(home.lists(), "mine").map((row) => row.id), arrived: () => home.lists().arrived.map((row) => row.id), query: () => query };
}
const ME = { id: "me", name: "Lucía" }, OTHER = { id: "other", name: "Mateo" }, turn = () => new Promise((done) => { setTimeout(done); });
const items = (...titles) => todoRows({ schema_version: "oiksys-work.v1", items: titles.map((title, i) => ({ id: "d" + (i + 1), title, due: null, revision: 1, can: ["done", "assign"] })) });
/** The page of whoever writes their own to-dos in OikSys: a company without Plane. */
const workshop = (o = {}) => setup({ me: ME.id, writes: true, later: async () => new Map(), own: { todos: async () => items("Uno", "Dos") }, ...o });
const mine = (home) => home.lists().mine.flatMap((group) => (group.id === "others" ? [] : group.rows.map((row) => row.id)));
const others = (home) => home.lists().mine.flatMap((group) => (group.id === "others" ? group.rows.map((row) => [row.id, row.context, row.actions.includes("later")]) : []));

test("a row leaves when the server says yes, and the focus goes to the next one", async () => {
  const { home, sent, rows } = await setup({ search: "?abre=pieces:e1", answers: [approved] });
  const doing = home.act("approve", "pieces:e1");
  assert.deepEqual([rows(), home.state().busy.has("pieces:e1")], [["e1", "e2"], true]);
  await Promise.all([doing, home.act("approve", "pieces:e1")]);
  assert.deepEqual([rows(), home.state().focus.key, home.state().open, home.state().done], [["e2"], "pieces:e2", null, { key: "pieces:e1", action: "approve", title: "Cartel", to: "", free: null, undo: null }]);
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

const ok = { status: 200, body: { schema_version: "oiksys-work.v1", id: "e1", revision: null } }, MONDAY = "2026-12-28", URL_ = "/api/work/v1/pieces/e1/later";
test("what is put off waits in its own list, and is taken back or brought back when the server says so", async () => {
  const { home, sent, rows } = await setup({ later: async () => new Map([["pieces:e2", MONDAY]]), answers: [ok, failure(503, "unavailable"), ok, ok, ok], search: "?abre=pieces:e1" }), later = () => home.lists().later.map((row) => [row.id, row.until]);
  assert.deepEqual([rows(), later()], [["e1"], [["e2", MONDAY]]], "as it was left");
  const doing = home.act("later", "pieces:e1", { until: "2026-12-26" });
  assert.deepEqual(rows(), ["e1"], "not before the server says yes");
  await doing;
  assert.deepEqual([rows(), later(), home.state().open, home.state().done.to, home.left()], [[], [["e1", "2026-12-26"], ["e2", MONDAY]], null, "2026-12-26", 0]);
  await home.undo();
  assert.deepEqual([home.state().done.problem.kind, rows()], ["down", []], "taking it back can fail too, and is offered again");
  await Promise.all([home.undo(), home.undo()]);
  assert.deepEqual([rows(), later(), home.state().done, home.state().focus.key], [["e1"], [["e2", MONDAY]], null, "pieces:e1"]);
  await home.act("back", "pieces:e2");
  assert.deepEqual([rows(), later(), home.state().done.undo], [["e1", "e2"], [], null]);
  assert.deepEqual(sent, [[URL_, { until: "2026-12-26" }], [URL_, { until: null }], [URL_, { until: null }], ["/api/work/v1/pieces/e2/later", { until: null }]]);
});

test("a day that nobody knows whether it was saved is looked at, and tried again with the same day", async () => {
  let known = new Map();
  const { home, sent } = await setup({ later: async () => known });
  await home.act("later", "pieces:e1", { until: MONDAY });
  assert.equal(home.state().problems.get("pieces:e1").kind, "unknown");
  await home.check("pieces:e1");
  assert.deepEqual([home.state().problems.get("pieces:e1").kind, home.state().problems.get("pieces:e1").input], ["notSaved", { until: MONDAY }]);
  await home.act("later", "pieces:e1", home.state().problems.get("pieces:e1").input);
  known = new Map([["pieces:e1", MONDAY]]);
  await home.act("later", "pieces:e1", { until: MONDAY });
  assert.deepEqual([sent.length, home.state().problems.size, home.state().done.action, home.lists().later.length], [2, 0, "checked", 1]);
});

test("what was put off a moment ago is not lost to a read that was asked for before", async (t) => {
  const held = () => { const waits = []; return { waits, later: () => new Promise((done, fail) => { waits.push({ done, fail }); }) }; };
  const days = (home) => home.lists().later.map((row) => [row.id, row.until]);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // The first read of the page is slow, and the rows are there after two seconds.
  const slow = held();
  let home, starting;
  const send = async () => ok, address = { search: () => "", push() {}, replace() {} }, now = () => new Date("2026-12-25T11:00:00Z"), sources = { pieces: async () => pieces("e1", "e2") };
  home = createHome({ sources, later: slow.later, send, address, now });
  starting = home.start();
  await new Promise(setImmediate);
  t.mock.timers.tick(TOGETHER);
  await home.act("later", "pieces:e1", { until: MONDAY });
  assert.equal(home.state().done.undo, null, "nobody knows yet whether it had a day already: there is nothing sure to go back to");
  slow.waits[0].done(new Map([["pieces:e2", "2026-12-30"]]));
  await starting;
  assert.deepEqual(days(home), [["e1", MONDAY], ["e2", "2026-12-30"]], "both the one that came and the one of now");
  // Coming back to the tab: what was put off has its answer, and a source is still on its way.
  let answer;
  sources.pieces = () => new Promise((done) => { answer = done; });
  const looking = home.fresh();
  slow.waits[1].done(new Map([["pieces:e1", MONDAY], ["pieces:e2", "2026-12-30"]]));
  await new Promise(setImmediate);
  await home.act("back", "pieces:e2");
  answer(pieces("e1", "e2"));
  await looking;
  assert.deepEqual([days(home), flat(home.lists(), "mine").map((row) => row.id)], [[["e1", MONDAY]], ["e2"]]);
  // Two reads cross: the one asked for first is not the one that counts, whether it comes with something or fails.
  for (const end of ["done", "fail"]) {
    const from = slow.waits.length, first = home.load("later"), second = home.load("later");
    slow.waits[from + 1].done(new Map([["pieces:e2", MONDAY]]));
    await second;
    slow.waits[from][end](new Map());
    await first;
    assert.deepEqual([days(home), home.lacks().missing], [[["e2", MONDAY]], []], end);
  }
});

test("taking back another day gives back the day it had", async () => {
  // An address kept from before opens in «Te toca» what already waits in «Más tarde».
  const { home, sent } = await setup({ later: async () => new Map([["pieces:e1", MONDAY], ["pieces:e2", "2026-12-25"]]), answers: [ok, ok, ok, ok, ok], search: "?abre=pieces:e1" });
  await home.act("later", "pieces:e1", { until: "2026-12-26" });
  await home.undo();
  assert.deepEqual([sent.map(([, body]) => body), home.lists().later.map((row) => [row.id, row.until])], [[{ until: "2026-12-26" }, { until: MONDAY }], [["e1", MONDAY]]]);
  await home.act("later", "pieces:e2", { until: "2026-12-26" });
  await home.undo();
  assert.deepEqual(sent.at(-1)[1], { until: null }, "a day that has come is not another day");
  home.go({ open: "pieces:e1" });
  await home.act("back", "pieces:e1");
  assert.equal(home.state().focus.key, "pieces:e1", "it is in this list again: the focus goes to it");
});

test("what was seen meanwhile is not undone by a list that was asked for before, and of two that cross the last one counts", async () => {
  const waits = [], sources = { agents: async () => notices("Uno", "Dos") }, { home, arrived } = await setup({ own: {}, sources: { agents: () => sources.agents() }, answers: [{ status: 200, body: {} }] });
  sources.agents = () => new Promise((done) => { waits.push(done); });
  const reading = home.load("agents");
  await home.act("seen", "agents:n1");
  waits[0](notices("Uno", "Dos"));
  await turn();
  assert.deepEqual([arrived(), waits.length], [["n2"], 2], "that answer is of before it was seen: it is asked for again");
  waits[1](notices("Uno", "Dos").slice(1));
  await reading;
  assert.deepEqual(arrived(), ["n2"]);
  const first = home.load("agents"), second = home.load("agents");
  waits[3](notices("Uno"));
  await second;
  waits[2](notices("Uno", "Dos"));
  await first;
  assert.deepEqual(arrived(), ["n1"]);
});

test("when what was put off cannot be read, the page says so and does not say that there is nothing", async () => {
  let down = true;
  const { home, rows } = await setup({ later: async () => { if (down) throw Object.assign(new Error(), { status: 503 }); return new Map([["pieces:e1", MONDAY]]); } });
  assert.deepEqual([rows(), home.lacks().missing, home.lacks().again, home.left()], [["e1", "e2"], ["later"], ["later"], null]);
  down = false;
  await home.load("later");
  assert.deepEqual([rows(), home.lacks().missing, home.lists().later.map((row) => row.id)], [["e2"], [], ["e1"]]);
  down = true;
  await home.fresh();
  assert.deepEqual([rows(), home.lacks().missing], [["e2"], ["later"]], "what was known of it stays meanwhile");
  down = false;
  await home.back();
  assert.deepEqual(home.lacks().missing, []);
  const without = await setup();
  assert.deepEqual([without.home.lacks().missing, without.home.lists().later], [[], []], "without a place to keep it nothing is missing");
});

test("a notice that has been seen can no longer be put off", async () => {
  const { home } = await setup({ later: async () => new Map(), answers: [{ status: 200, body: {} }] });
  assert.ok(home.find("agents:n1").actions.includes("later"));
  await home.act("seen", "agents:n1");
  assert.ok(!home.find("agents:n1").actions.includes("later"));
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

test("a to-do that is done leaves when the server says yes, and comes back once with its new version", async () => {
  const { home, sent, rows } = await workshop({ answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }] });
  await home.act("done", "todos:d1");
  assert.deepEqual([rows(), home.state().focus.key], [["d2"], "todos:d2"]);
  await Promise.all([home.undo(), home.undo()]);
  assert.deepEqual([rows(), home.find("todos:d1").revision], [["d2", "d1"], 3]);
  assert.deepEqual(sent, [["/api/work/v1/todos/d1/done", { revision: 1, done: true }], ["/api/work/v1/todos/d1/done", { revision: 2, done: false }]]);
});

test("if somebody was first, the to-do is read again and says who", async () => {
  let list = items("Uno");
  const { home } = await workshop({ sources: { todos: async () => list }, send: async () => { list = [{ ...list[0], title: "Otro nombre", revision: 7 }]; return { status: 409, body: { error: { code: "changed", by: "Luis Pardo" } } }; } });
  await home.act("done", "todos:d1");
  const row = home.find("todos:d1");
  assert.deepEqual([home.state().problems.get("todos:d1").who, row.title, row.revision], ["Luis Pardo", "Otro nombre", 7]);
});

test("what is given to another person waits for them at once, says who has it, and can be taken back", async () => {
  const { home, sent, rows } = await workshop({ answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }, { status: 200, body: { revision: 4 } }] });
  await home.act("assign", "todos:d1", { person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.deepEqual([mine(home), others(home), home.state().done.action, home.state().done.to, home.state().focus.key], [["d2"], [["d1", "Lo lleva Mateo", false]], "given", "Mateo", "todos:d2"]);
  await home.undo();
  assert.deepEqual([rows(), others(home), sent[1]], [["d2", "d1"], [], ["/api/work/v1/todos/d1/assign", { revision: 2, person_id: null }]]);
  await home.act("assign", "todos:d1", { person: ME.id, people: [ME] });
  assert.deepEqual([rows(), home.state().done.action], [["d2", "d1"], "assign"], "what I take stays with me");
});

test("the same to-do is saved once: trying again is the same request, and the second of two presses is none", async () => {
  const saved = { status: 201, body: { item: { id: "d9", title: "Barnizar", due: null, revision: 1, can: ["done"] } } }, one = { title: "Barnizar", client_id: null, due: null, assignee_id: ME.id };
  const { home, sent, rows, kept } = await workshop({ answers: [undefined, saved, saved, saved] });
  assert.equal((await home.create(one)).kind, "unknown");
  assert.equal(kept.size, 1, "a refresh does not forget which request it was");
  await Promise.all([home.create(one), home.create(one)]);
  await home.create({ ...one, title: "Lijar" });
  const ids = sent.map(([, body]) => body.request_id);
  assert.equal(sent.length, 3);
  assert.equal(ids[0], ids[1]);
  const lost = await workshop({ answers: [undefined, saved, saved] });
  for (const title of ["Uno", "Dos", "Uno"]) await lost.home.create({ ...one, title });
  assert.equal(lost.sent[0][1].request_id, lost.sent[2][1].request_id, "another one in between does not make it forgotten");
  assert.notEqual(ids[1], ids[2]);
  assert.deepEqual([rows(), kept.size], [["d1", "d2", "d9"], 0]);
});

test("a to-do for another person waits for them, and it says whose it is", async () => {
  const { home } = await workshop({ answers: [{ status: 201, body: { item: { id: "d9", title: "Barnizar", assignee: OTHER, revision: 1, can: [] } } }] });
  assert.equal(await home.create({ title: "Barnizar", client_id: null, due: null, assignee_id: OTHER.id }), null);
  assert.deepEqual([mine(home), others(home), home.state().done.action, home.state().done.to], [["d1", "d2"], [["d9", "Lo lleva Mateo", false]], "givenNew", "Mateo"]);
});

test("a link to something already resolved says who decided it, and what the server does not know is not made up", async () => {
  const known = { title: "Lijar", by: "Mateo", by_id: "other", at: "2026-12-24T10:00:00Z" }, asked = [];
  const { home } = await workshop({ search: "?abre=todos:d7", outcome: async (key) => { asked.push(key); return known; } });
  assert.deepEqual([asked, home.state().open, home.state().gone], [["todos:d7"], null, { outcome: { ...known, mine: false } }]);
  const own = await workshop({ search: "?abre=todos:d7", outcome: async () => ({ ...known, by_id: ME.id }) });
  assert.equal(own.home.state().gone.outcome.mine, true);
  for (const outcome of [async () => null, async () => { throw Object.assign(new Error(), { status: 404 }); }]) assert.deepEqual((await workshop({ search: "?abre=todos:d7", outcome })).home.state().gone, {});
  let answer;
  const late = await workshop({ search: "?abre=todos:d7", outcome: () => new Promise((done) => { answer = done; }) });
  late.home.dismiss();
  answer(known);
  await Promise.resolve();
  assert.equal(late.home.state().gone, null, "what was closed does not come back");
});

test("what is said of something already resolved is asked again on coming back, and without a yes it names nobody and nothing", async () => {
  const known = { title: "Lijar", by: "Mateo", by_id: "other", at: "2026-12-24T10:00:00Z" }, no = (status) => Object.assign(new Error(), { status });
  const said = async (sure, then, asked = async () => known) => {
    let answer = asked;
    const { home } = await workshop({ search: "?abre=todos:d7", outcome: (key) => answer(key) });
    assert.equal(home.state().gone.outcome?.title, asked === then ? undefined : "Lijar");
    answer = then;
    await home.fresh(sure);
    return home.state().gone;
  };
  const kept = { outcome: { ...known, mine: false } }, unnamed = {};
  for (const sure of [false, true]) {
    assert.deepEqual(await said(sure, async () => known), kept, "it may still be seen");
    for (const lost of [async () => null, async () => { throw no(403); }, async () => { throw no(404); }]) assert.deepEqual(await said(sure, lost), unnamed, "it may not be seen any more");
    assert.deepEqual(await said(sure, async () => { throw no(503); }), sure ? unnamed : kept, "nobody answers");
  }
  // The answer that was on its way when they left counts for nothing, whether it comes in before the second one or after.
  for (const sure of [false, true]) for (const order of [[0, 1], [1, 0]]) {
    const waits = [], { home } = await workshop({ search: "?abre=todos:d7", outcome: () => new Promise((done) => { waits.push(done); }) });
    const reading = home.fresh(sure);
    await turn();
    for (const one of order) { waits[one](one ? null : known); await turn(); }
    await reading;
    assert.deepEqual(home.state().gone, unnamed, `${sure} ${order}`);
  }
});

test("on coming back at once, what was just done is named and taken back only by whoever may still see it", async () => {
  const known = { title: "Uno", by: "Lucía", by_id: ME.id, at: "2026-12-25T10:59:00Z" }, no = (status) => async () => { throw Object.assign(new Error(), { status }); };
  const after = async (action, input, outcome) => {
    let left = false;
    const { home } = await workshop({ sources: { todos: async () => (left ? items("Uno", "Dos").slice(1) : items("Uno", "Dos")) }, outcome, answers: [{ status: 200, body: { revision: 2 } }, { status: 403, body: {} }] });
    await home.act(action, "todos:d1", input);
    left = true;
    await home.fresh();
    return home;
  };
  for (const [outcome, title] of [[async () => known, "Uno"], [no(503), "Uno"], [no(404), undefined], [no(403), undefined], [undefined, undefined]]) {
    const { done } = (await after("done", {}, outcome)).state();
    assert.deepEqual([done?.title, Boolean(done?.undo)], [title, Boolean(title)]);
  }
  // What was given away or deleted is in no list, and nobody can tell: no name, and the server says whether it comes back.
  for (const [action, input, says] of [["assign", { person: OTHER.id, name: OTHER.name, people: [OTHER] }, "left"], ["delete", {}, "delete"]]) {
    const home = await after(action, input, no(404)), named = () => { const { undo, ...line } = home.state().done; return JSON.stringify(line); };
    assert.deepEqual([home.state().done.action, Boolean(home.state().done.undo)], [says, true]);
    assert.doesNotMatch(named(), /Uno|Mateo/);
    await home.undo();
    assert.equal(home.state().done.problem.kind, "denied");
    assert.doesNotMatch(named(), /Uno|Mateo/);
  }
  // What is still in a list needs no question.
  const { home } = await workshop({ later: async () => new Map([["todos:d1", "2026-12-26"]]), outcome: no(404), answers: [{ status: 200, body: { revision: 2 } }] });
  await home.act("later", "todos:d1", { until: "2026-12-26" });
  await home.fresh();
  assert.deepEqual([home.state().done.title, Boolean(home.state().done.undo)], ["Uno", true]);
});

test("after more than a minute away, what was still on its way does not bring back what was taken from them", async () => {
  // «Ver más antiguas» and a button that nobody had answered yet: the phone cuts them, or they are answered on coming back.
  for (const ends of ["answered", "cut"]) {
    let taken = false, wait;
    const later = () => new Promise((done, fail) => { wait = () => (ends === "cut" ? fail(new TypeError("cut")) : done(Object.assign(items("Uno", "Dos", "Tres").slice(2), { next: null }))); });
    const { home, rows } = await workshop({ sources: { todos: async (from) => (taken ? [] : from ? later() : Object.assign(items("Uno", "Dos"), { next: "2" })) } });
    home.load("todos", true);
    await turn();
    taken = true;
    const reading = home.fresh(true);
    await turn();
    wait();
    await reading;
    await turn();
    assert.deepEqual(rows(), [], `older ones, ${ends}`);
  }
  let taken = false, answer;
  const { home, rows } = await workshop({ sources: { todos: async () => (taken ? [] : items("Uno", "Dos")) }, send: () => new Promise((_, fail) => { answer = fail; }) });
  home.act("done", "todos:d1");
  taken = true;
  const reading = home.fresh(true);
  await turn();
  answer(new TypeError("cut"));
  await reading;
  assert.deepEqual(rows(), [], "a button");
});

test("«Comprobar» says whether it was saved", async () => {
  let later = new Map(), list = items("Uno", "Dos");
  const { home, sent } = await workshop({ sources: { todos: async () => list }, later: async () => later });
  await home.act("later", "todos:d1", { until: "2026-12-28" });
  await home.check("todos:d1");
  assert.equal(home.state().problems.get("todos:d1").kind, "notSaved");
  await home.act("later", "todos:d1", { until: "2026-12-28" });
  later = new Map([["todos:d1", "2026-12-28"]]);
  await home.check("todos:d1");
  assert.deepEqual([home.state().problems.size, home.state().done.action, home.lists().later.length], [0, "checked", 1]);
  await home.act("done", "todos:d2");
  list = list.slice(0, 1);
  await home.check("todos:d2");
  assert.deepEqual([home.state().done.action, sent.length], ["left", 3], "somebody else may have taken it; and nothing is sent again");
});

test("a to-do is corrected where it is, waits for whoever it is given to, and either can be taken back", async () => {
  const ok = (revision) => ({ status: 200, body: { revision } }), { home, sent, rows } = await workshop({ answers: [ok(2), ok(3), ok(4)] });
  await home.act("edit", "todos:d1", { title: "Uno, bien", due: "2026-12-30", client: "c1", at: { id: "c1", name: "Café" }, person: ME.id, people: [ME], name: ME.name });
  assert.deepEqual([home.find("todos:d1").title, home.find("todos:d1").due, home.find("todos:d1").context, home.state().done.action, home.state().done.title], ["Uno, bien", "2026-12-30", "Café", "edit", "Uno, bien"]);
  await home.undo();
  assert.deepEqual([home.find("todos:d1").title, home.find("todos:d1").due], ["Uno", null]);
  await home.act("edit", "todos:d1", { title: "Uno", due: null, client: null, at: null, person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.deepEqual([mine(home), others(home), home.state().done.action, home.state().done.to], [["d2"], [["d1", "Lo lleva Mateo", false]], "given", "Mateo"]);
  assert.deepEqual(sent.map(([url, body]) => [url.split("/").pop(), body]), [["edit", { revision: 1, title: "Uno, bien", due: "2026-12-30", client_id: "c1", assignee_id: ME.id }], ["edit", { revision: 2, title: "Uno", due: null, client_id: null, assignee_id: null }], ["edit", { revision: 3, assignee_id: OTHER.id }]], "only what changes is sent");
});

test("what has just been written is not lost to a list that was asked for before", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const waits = [], lists = (...titles) => items(...titles), row = { id: "d9", title: "Barnizar", due: null, revision: 1, can: ["done"] };
  const send = async (url) => ({ status: url.endsWith("/todos") ? 201 : 200, body: { item: row, revision: 2 } });
  const home = createHome({ me: ME.id, writes: true, send, address: { search: () => "?nuevo=1", push() {}, replace() {} }, now: () => new Date("2026-12-25T11:00:00Z"),
    sources: { agents: async () => notices("Uno"), todos: () => new Promise((done, fail) => { waits.push({ done, fail }); }) } }), mine = () => flat(home.lists(), "mine").map((one) => one.id);
  const starting = home.start();
  await new Promise(setImmediate);
  t.mock.timers.tick(TOGETHER);
  assert.equal(await home.create({ title: "Barnizar", client_id: null, due: null, assignee_id: ME.id }, "new-todo"), null);
  assert.deepEqual(mine(), ["d9"]);
  waits[0].done(lists("Uno"));
  await new Promise(setImmediate);
  assert.deepEqual([mine(), waits.length], [["d9"], 2], "that answer is of before it was written: it is asked for again");
  waits[1].done([...lists("Uno"), ...todoRows({ schema_version: "oiksys-work.v1", items: [row] })]);
  await starting;
  // The rest came late: it waits to be seen, and what is done meanwhile with a row is done there too.
  assert.deepEqual([mine(), home.late()], [["d9"], 1]);
  await home.act("done", "todos:d9");
  assert.deepEqual([mine(), home.late()], [[], 1]);
  home.show();
  assert.deepEqual(mine(), ["d1"]);
  // Two reads cross: whoever waits for the first one gets the answer of the last.
  const first = home.load("todos"), second = home.load("todos");
  waits[3].done(lists("Uno", "Dos"));
  await second;
  waits[2].done(lists("Tres"));
  await first;
  assert.deepEqual([mine(), home.find("todos:d1").title], [["d1", "d2"], "Uno"]);
  const old = home.load("todos"), last = home.load("todos");
  waits[4].fail(new TypeError("cut"));
  await new Promise(setImmediate);
  waits[5].done(lists("Uno"));
  await Promise.all([old, last]);
  assert.deepEqual([mine(), home.lacks().missing], [["d1"], []]);
});

test("a correction does not undo what somebody else has changed meanwhile", async () => {
  // The question was opened over the first version, and somebody else has put another title since.
  const was = { title: "Uno", due: null, client: null, person: null }, asked = { title: "Uno", due: "2026-12-30", client: null, at: null, person: null, people: [], was };
  let list = items("Uno", "Dos");
  const answer = (status, body = { revision: 3 }) => ({ status, body }), { home, sent } = await workshop({ sources: { todos: async () => list }, answers: [answer(409, { error: { code: "changed", by: "Mateo" } }), answer(200), undefined] });
  list = [{ ...list[0], title: "Uno, medido", revision: 2 }, list[1]];
  assert.equal(await home.act("edit", "todos:d1", asked), false);
  assert.equal(home.state().problems.get("todos:d1").who, "Mateo");
  assert.equal(await home.act("edit", "todos:d1", asked), true);
  const { title, due } = home.find("todos:d1");
  assert.deepEqual([title, due, sent.map(([, body]) => body)], ["Uno, medido", "2026-12-30", [{ revision: 1, due: "2026-12-30" }, { revision: 2, due: "2026-12-30" }]]);
  // The same words, changed by the two: it is said, and it is not sent.
  assert.equal(await home.act("edit", "todos:d1", { ...asked, title: "Uno, lijado", due: null }), false);
  assert.deepEqual([home.state().problems.get("todos:d1").kind, home.find("todos:d1").title, sent.length], ["changed", "Uno, medido", 2]);
  // And when both have written the same there is nothing to send.
  assert.deepEqual([await home.act("edit", "todos:d1", { ...asked, title: "Uno, medido" }), home.state().problems.size, sent.length], [true, 0, 2]);
  // Nobody knows whether it was saved: only what this person has changed is looked at.
  await home.act("edit", "todos:d1", { ...asked, title: "Uno", due: "2027-01-08", was: { ...was, due: "2026-12-30" } });
  assert.equal(home.state().problems.get("todos:d1").kind, "unknown");
  list = [{ ...list[0], title: "Uno, y otra cosa", due: "2027-01-08", revision: 5 }, list[1]];
  await home.check("todos:d1");
  assert.deepEqual([home.state().problems.size, home.state().done.action], [0, "checked"]);
});

test("correcting the words of what somebody else has gives it to nobody again", async () => {
  const { home } = await workshop({ sources: { todos: async () => items("Uno").map((one) => ({ ...one, people: [OTHER], sent: true })) }, answers: [{ status: 200, body: { revision: 2 } }] });
  await home.act("edit", "todos:d1", { title: "Uno, bien", due: null, client: null, at: null, person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.deepEqual([home.state().done.action, home.find("todos:d1").sent, home.find("todos:d1").title], ["edit", true, "Uno, bien"]);
});

test("who gave a to-do and who finished one are notices of the same source: seen, unseen, and the way to reopen it", async () => {
  const item = (id, done) => ({ id, title: id, due: null, done, revision: 4, can: ["done", "assign"] }), told = todoNoticeRows({ notices: [
    { id: "n1", kind: "assigned", from: OTHER, item: item("d1", false), at: "2026-12-25T09:00:00Z", seen: false, can: ["seen"] },
    { id: "n2", kind: "completed", from: null, item: item("d5", true), at: "2026-12-25T10:00:00Z", seen: false, can: ["seen"] }, { id: "n3", kind: "other", item: item("d6", true) }] });
  assert.deepEqual(told.map((row) => row.title), ["Mateo te ha pasado «d1»", "Alguien ha terminado «d5»"]);
  let finished = true;
  const answers = [1, 2, 3].map(() => ({ status: 200, body: { revision: 5 } })), { home, sent } = await workshop({ answers, sources: { todos: async () => [...items("Uno"), ...told.slice(0, finished ? 2 : 1)] } });
  assert.deepEqual(home.lists().arrived.map((row) => row.id), ["n2", "n1"], "the latest first");
  await home.act("seen", "todo-notices:n1");
  assert.deepEqual([home.lists().arrived.length, home.lists().seen.map((row) => row.id)], [1, ["n1"]]);
  await home.undo();
  assert.deepEqual([home.lists().arrived.length, sent], [2, [["/api/work/v1/todo-notices/n1/seen", { seen: true }], ["/api/work/v1/todo-notices/n1/seen", { seen: false }]]]);
  finished = false;
  await home.reopen(home.find("todo-notices:n2").about);
  assert.deepEqual([sent[2], home.state().done.action, home.state().finished, home.find("todo-notices:n2")], [["/api/work/v1/todos/d5/done", { revision: 4, done: false }], "reopened", null, null]);
});

test("a deleted to-do leaves, and taking it back writes another one like it, once", async () => {
  const { home, sent, rows } = await workshop({ answers: [{ status: 200, body: { id: "d1", revision: 2 } }, undefined, { status: 201, body: { item: { id: "d8", title: "Uno", due: null, revision: 1, can: ["done", "delete"] } } }] });
  await home.act("delete", "todos:d1");
  assert.deepEqual([rows(), home.state().done.action], [["d2"], "delete"]);
  await home.undo();
  assert.deepEqual([rows(), home.state().done.problem.kind], [["d2"], "unknown"]);
  await home.undo();
  assert.deepEqual([rows(), home.state().done], [["d2", "d8"], null]);
  assert.deepEqual([sent[0], sent[1][1].title, sent[1][1].request_id === sent[2][1].request_id], [["/api/work/v1/todos/d1/delete", { revision: 1 }], "Uno", true]);
});

test("while nobody knows whether it was saved, pressing again looks and does not send", async () => {
  const { home, sent } = await workshop({ answers: [undefined, { status: 200, body: {} }] });
  await home.act("done", "todos:d1");
  await home.act("done", "todos:d1");
  assert.deepEqual([sent.length, home.state().problems.get("todos:d1").kind], [1, "notSaved"]);
  await home.act("done", "todos:d1");
  assert.deepEqual([sent.length, home.find("todos:d1")], [2, null]);
});

test("a to-do that was put off and deleted comes back with its day, and it is said when it could not have it", async () => {
  const made = { status: 201, body: { item: { id: "d8", title: "Uno", due: null, revision: 1, can: ["done", "delete"] } } }, ok = { status: 200, body: { revision: 1 } }, later = async () => new Map([["todos:d1", MONDAY]]);
  for (const [answer, waits, says] of [[ok, [["d8", MONDAY]], undefined], [undefined, [], "back"]]) {
    const { home, sent } = await workshop({ later, answers: [ok, made, answer] });
    await home.act("delete", "todos:d1");
    await home.undo();
    assert.deepEqual([home.lists().later.map((row) => [row.id, row.until]), home.state().done?.action, sent.at(-1)], [waits, says, ["/api/work/v1/todos/d8/later", { until: MONDAY }]]);
    assert.equal(mine(home).includes("d8"), !waits.length);
  }
});

test("«Deshacer» goes when somebody was first, and what there is now is read", async () => {
  let list = items("Uno", "Dos");
  const { home } = await workshop({ sources: { todos: async () => list }, answers: [{ status: 200, body: { revision: 2 } }, failure(409, "changed")] });
  await home.act("assign", "todos:d1", { person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.equal(others(home).length, 1);
  // Mateo has finished it.
  list = list.slice(1);
  await home.undo();
  assert.deepEqual([others(home), mine(home), home.state().done.problem.kind, home.state().done.undo], [[], ["d2"], "changed", null]);
});

test("what is written after an answer that was lost is saved too, and nobody else is named", async () => {
  const was = { title: "Uno", due: null, client: null, person: null }, asked = { title: "Uno, medido", due: null, client: null, at: null, person: null, people: [], was }, ok = { status: 200, body: { revision: 3 } };
  let list = items("Uno", "Dos"), later = new Map();
  const { home, sent } = await workshop({ sources: { todos: async () => list }, later: async () => later, answers: [undefined, ok, undefined, ok] });
  assert.equal(await home.act("edit", "todos:d1", asked), false);
  list = [{ ...list[0], title: asked.title, revision: 2 }, list[1]];
  // The same again: it was saved, and there is nothing to send.
  assert.deepEqual([await home.act("edit", "todos:d1", { ...asked, title: "Uno, lijado" }), home.find("todos:d1").title, sent.length], [true, "Uno, lijado", 2]);
  assert.deepEqual(sent[1][1], { revision: 2, title: "Uno, lijado" });
  // What was lost was another thing: the correction goes all the same.
  await home.act("later", "todos:d2", { until: MONDAY });
  later = new Map([["todos:d2", MONDAY]]);
  assert.equal(await home.act("edit", "todos:d2", { ...asked, title: "Dos, bien", was: { ...was, title: "Dos" } }), true);
  assert.deepEqual([sent[3][1], home.lists().later.map((row) => row.title)], [{ revision: 1, title: "Dos, bien" }, ["Dos, bien"]]);
});

test("a correction whose answer was lost is not sent again if it was saved", async () => {
  const asked = { title: "Uno, medido", due: null, client: null, at: null, person: null, people: [], was: { title: "Uno", due: null, client: null, person: null } };
  let list = items("Uno");
  const { home, sent } = await workshop({ sources: { todos: async () => list } });
  await home.act("edit", "todos:d1", asked);
  assert.deepEqual([await home.act("edit", "todos:d1", asked), home.state().problems.get("todos:d1").kind], [false, "notSaved"]);
  await home.act("edit", "todos:d1", asked);
  list = [{ ...list[0], title: asked.title, revision: 2 }];
  assert.deepEqual([await home.act("edit", "todos:d1", asked), home.state().problems.size, home.state().done.action, sent.length], [true, 0, "checked", 2]);
});

test("who may not write a to-do has no form, whatever the address says", async () => {
  assert.equal((await workshop({ search: "?nuevo=1" })).home.state().form, true);
  const { home } = await workshop({ search: "?nuevo=1", writes: false });
  home.moved();
  assert.equal(home.state().form, false);
});

test("what is written while the one before is being saved stays, with its form; and whoever closed the form is told that it was not saved", async () => {
  const one = { title: "Una medida", client_id: null, due: null, assignee_id: ME.id }, waits = [];
  const { home, query } = await workshop({ search: "?nuevo=1", send: () => new Promise((resolve) => waits.push(resolve)) });
  const saved = { status: 201, body: { item: { id: "d9", title: "Una medida", due: null, revision: 1, can: ["done"] } } };
  home.draft("new", "Una medida");
  const first = home.create(one, "new");
  home.draft("new", "Otra medida");
  assert.equal((await home.create({ ...one, title: "Otra medida" }, "new")).kind, "busy");
  waits.shift()(saved);
  assert.equal(await first, null);
  assert.deepEqual([home.draftOf("new"), home.state().form, home.state().done.title], ["Otra medida", true, "Una medida"]);
  const second = home.create({ ...one, title: "Otra medida" }, "new");
  home.go({ open: null });
  waits.shift()({ status: 503, body: {} });
  assert.equal((await second).kind, "down");
  assert.deepEqual([home.state().done.action, home.draftOf("new")], ["unsaved", "Otra medida"]);
  home.go({ form: true });
  const third = home.create({ ...one, title: "Otra medida" }, "new");
  waits.shift()(saved);
  await third;
  assert.deepEqual([home.draftOf("new"), home.state().form, query()], ["", false, ""]);
});

test("what was done is found again, and reopening it brings it back to the list", async () => {
  const sent = [], world = { list: items("Uno"), done: [{ key: "todos:d9", source: "todos", id: "d9", title: "Herrajes", context: "", at: "2026-12-25T10:00:00Z", revision: 4, reopens: true }] };
  const home = createHome({ sources: { todos: async () => world.list }, finished: async () => world.done, address: { search: () => "", push() {}, replace() {} },
    send: async (url, body) => { sent.push([url, body]); if (body.done) return { status: 200, body: { revision: 2 } }; world.done = []; world.list = [...world.list, { ...world.list[0], key: "todos:d9", id: "d9", title: "Herrajes" }]; return { status: 200, body: { revision: 5 } }; } });
  await home.start();
  assert.equal(home.state().finished, null, "it is not read until somebody asks");
  await home.finished();
  assert.deepEqual(home.state().finished.rows.map((row) => row.title), ["Herrajes"]);
  await home.reopen(home.state().finished.rows[0]);
  assert.deepEqual(sent, [["/api/work/v1/todos/d9/done", { revision: 4, done: false }]]);
  assert.deepEqual([home.state().finished.rows.length, home.find("todos:d9")?.title, home.state().done.action, home.state().focus.key], [0, "Herrajes", "reopened", "todos:d9"]);
  await home.finished(false);
  assert.equal(home.state().finished, null);
});

test("a to-do left with nobody says who will see it", async () => {
  for (const [client, free] of [[null, ""], [{ id: "c1", name: "Kira" }, "Kira"]]) {
    const home = createHome({ sources: { todos: async () => [] }, me: "me", address: { search: () => "", push() {}, replace() {} },
      send: async () => ({ status: 201, body: { schema_version: "oiksys-work.v1", item: { id: "n1", title: "Llamar", client, assignee: null, revision: 1, can: ["done"] } } }) });
    await home.start();
    assert.equal(await home.create({ title: "Llamar", client_id: client?.id ?? null, due: null, assignee_id: null }), null);
    assert.equal(home.state().done.free, free);
  }
});

test("an application is believed only when it says that it did what it was asked", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v1";
  const visits = async () => applicationRows({ schema_version: "oiksys-work.v1", items: [{ id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }] }, app);
  const start = (...answers) => setup({ own: { "app:visits": visits }, answers });
  for (const [status, body, kind] of [[200, { revision: 0, done: false }, "down"], [200, {}, "unknown"], [200, null, "unknown"], [202, { queued: true }, "unknown"], [200, { done: true }, "unknown"], [200, { done: true, revision: "1" }, "unknown"]]) {
    const { home, rows } = await start({ status, body });
    await home.act("done", key);
    assert.deepEqual([home.state().problems.get(key)?.kind, home.state().done, rows()], [kind, null, ["v1"]], JSON.stringify(body));
  }
  const { home, sent, rows } = await start({ status: 200, body: { revision: 1, done: true } }, { status: 200, body: { revision: 1, done: true } }, { status: 200, body: { revision: 2, done: false } });
  await home.act("done", key);
  assert.deepEqual([home.state().done.past, rows()], ["Luna ha llegado", []]);
  await home.undo();
  assert.deepEqual([home.state().done.problem.kind, rows()], ["down", []], "taking it back is looked at too");
  await home.undo();
  assert.deepEqual([home.state().done, rows()], [null, ["v1"]]);
  assert.deepEqual(sent.at(-1), [app.home, { id: "v1", revision: 1, done: false }]);
});

test("what an application sends badly is counted, also when it is read again, and the search finds what is not drawn", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, sent = Array.from({ length: 3000 }, (_, i) => ({ id: "v" + i, title: "Visita " + i }));
  const answers = [[...sent, { id: 7, title: "Luna" }], [...sent, { id: 7, title: "Luna" }, null], sent], warned = [], { warn } = console;
  console.warn = (line) => warned.push(line);
  try {
    for (const can of [[], ["later"]]) {
      let turn = 0;
      const { sources } = homeReads({ data: { can, sources: ["app:visits"], catalogue: [{ id: "applications", items: [app] }] }, read: async () => ({ schema_version: "oiksys-work.v1", items: answers[turn++] }), pages: {} });
      const { home } = await setup({ own: sources }), wrong = () => home.state().sources["app:visits"].wrong, seen = [wrong()];
      await home.fresh(); seen.push(wrong());
      await home.load("app:visits"); seen.push(wrong());
      assert.deepEqual(seen, [1, 2, 0]);
      assert.equal(home.found().find((one) => one.title === "Visita 2999").url, "?abre=app%3Avisits%3Av2999");
    }
  } finally { console.warn = warn; }
  assert.deepEqual(warned.slice(0, 2), ["oiksys-work.v1: 1 items of /api/visits/v1/home are not shown. items[3000].id is number", "oiksys-work.v1: 2 items of /api/visits/v1/home are not shown. items[3000].id is number; items[3001] is null"]);
});

test("a visit without its title is not lost in silence, whether it is one or all of them", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, five = ["Luna", "Miel", "Nube", "Kira", "Sol"].map((title, i) => ({ id: "v" + i, title }));
  const read = async (sent) => { const { home } = await setup({ own: { todos: async () => items("Uno", "Dos") }, sources: { "app:visits": async () => applicationRows({ schema_version: "oiksys-work.v1", items: sent }, app) } }), { kind, rows, wrong } = home.state().sources["app:visits"]; return [kind, rows.length, wrong, home.state().sources.todos.rows.length]; };
  assert.deepEqual(await read(five), ["ready", 5, 0, 2]);
  assert.deepEqual(await read([...five.slice(0, 4), { id: "v4" }]), ["ready", 4, 1, 2]);
  assert.deepEqual(await read(five.map(({ id }) => ({ id }))), ["ready", 0, 5, 2]);
});

test("nobody is told that something was solved when it may only have come badly", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v2", search = "?abre=app%3Avisits%3Av2";
  const luna = { id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }, tobi = { ...luna, id: "v2", title: "Tobi" }, bad = { ...tobi, title: null };
  const start = async (first, { wait = 0, ...more } = {}) => { let sent = first; const all = await setup({ own: { todos: async () => items("Uno") }, sources: { "app:visits": async () => { if (wait) await new Promise((done) => { setTimeout(done, wait); }); return applicationRows({ schema_version: "oiksys-work.v1", items: sent }, app); } }, ...more }); return { ...all, now: (next) => { sent = next; } }; };
  const open = await start([luna, tobi], { search });
  open.now([luna, bad]);
  await open.home.fresh();
  assert.deepEqual([open.home.state().open, open.home.state().gone], [null, null], "it was open, and is sent again without its title");
  assert.equal((await start([luna, bad], { search })).home.state().gone, null, "by its address");
  const slow = await start([luna, bad], { search, wait: TOGETHER + 100 });
  assert.deepEqual([slow.home.state().sources["app:visits"].kind, slow.home.state().gone], ["held", null], "in what is held");
  assert.deepEqual((await start([luna], { search })).home.state().gone, {}, "with everything well sent, it is not pending any more");

  const pressed = await start([luna, tobi], { answers: [{ status: 409, body: { error: { code: "changed", by: "Elia" } } }] });
  pressed.now([luna, bad]);
  await pressed.home.act("done", key);
  assert.deepEqual([pressed.home.state().gone, pressed.home.state().problems.size], [{ badly: true }, 0], "what was pressed was not saved, and that is said");

  const doubt = await start([luna, tobi], { search, answers: [{ status: 200, body: { done: true } }, { status: 200, body: { done: true } }] });
  await doubt.home.act("done", key);
  assert.equal(doubt.home.state().problems.get(key).kind, "unknown", "an answer that does not say its revision");
  doubt.now([luna, bad]);
  await doubt.home.check(key);
  assert.deepEqual([doubt.home.state().gone, doubt.home.state().done, doubt.home.state().problems.size, doubt.home.state().open], [{ doubt: true }, null, 0, null], "nobody knows whether it was saved, nor that it has gone");

  const last = await start([luna, bad], { answers: [{ status: 200, body: { revision: 1, done: true } }] });
  last.now([bad]);
  await last.home.act("done", "app:visits:v1");
  assert.equal(last.home.left(), 2, "a to-do and what came badly");
});

test("what an application has finished loses its name when its rows are read again, and may still be taken back", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v1";
  let rows = [{ id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }];
  const { home, sent } = await setup({ own: { "app:visits": async () => applicationRows({ schema_version: "oiksys-work.v1", items: rows }, app) },
    answers: [{ status: 200, body: { revision: 1, done: true } }, { status: 403, body: {} }] });
  await home.act("done", key);
  assert.equal(home.state().done.past, "Luna ha llegado");
  rows = [];
  await home.fresh();
  const { action, title, past, undo } = home.state().done;
  assert.deepEqual([action, title, past, Boolean(undo)], ["left", "", undefined, true]);
  await home.undo();
  assert.equal(sent.length, 2, "the application says whether it may be taken back");
});
