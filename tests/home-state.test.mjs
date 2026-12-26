// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, flat, toClassify } from "../public/_frame/v1/home-model.js";
import { INBOX_ANCHOR } from "../public/_frame/v1/notices-model.js";
import { perform, TOGETHER } from "../public/_frame/v1/work-actions.js";

const PIECE = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "openPlane"] };
const pieces = (...ids) => ids.map((id) => ({ ...PIECE, id, key: "pieces:" + id, approval: { execution_id: id } }));
const notices = (...titles) => agentRows(titles.map((title, i) => ({ id: "n" + (i + 1), title, agent_name: "Informes", created_at: `2026-12-25T0${9 - i}:00:00Z`, read: false })));
const approved = { status: "approved" }, failure = (status, code) => ({ status, body: { error: { code } } });
async function setup({ answers = [], sources = {}, search = "", later } = {}) {
  let query = search;
  const sent = [];
  const home = createHome({ sources: { pieces: async () => pieces("e1", "e2"), agents: async () => notices("Uno", "Dos"), ...sources }, later, now: () => new Date("2026-12-25T11:00:00Z"),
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
  assert.deepEqual([rows(), home.state().focus.key, home.state().open, home.state().done], [["e2"], "pieces:e2", null, { key: "pieces:e1", action: "approve", title: "Cartel", to: "", undo: null }]);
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
  await new Promise((done) => { setTimeout(done); });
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
