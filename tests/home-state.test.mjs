// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, applicationRows, flat, signalRows, taskRows, toClassify } from "../public/_frame/v1/home-model.js";
import { perform, TOGETHER } from "../public/_frame/v1/work-actions.js";

const CARD = { id: "e1", key: "cards:e1", source: "cards", kind: "decision", title: "Cartel", people: [], waits: true, finish: { url: "/card", revision: "v1" }, actions: ["finish"] };
const cards = (...ids) => ids.map((id) => ({ ...CARD, id, key: "cards:" + id }));
const notices = (...titles) => agentRows(titles.map((title, i) => ({ id: "n" + (i + 1), title, agent_name: "Informes", created_at: `2026-12-25T0${9 - i}:00:00Z`, read: false })));
const completed = { status: 200, body: { done: true } }, failure = (status, code) => ({ status, body: { error: { code } } });
async function setup({ answers = [], sources = {}, search = "", later } = {}) {
  let query = search;
  const sent = [];
  const home = createHome({ sources: { cards: async () => cards("e1", "e2"), agents: async () => notices("Uno", "Dos"), ...sources }, later, pause: async () => {}, now: () => new Date("2026-12-25T11:00:00Z"),
    send: async (url, body) => {
      sent.push([url, body]);
      const answer = answers.shift();
      if (!answer) throw new Error("lost");
      return answer;
    },
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  await home.start();
  return { home, sent, rows: () => flat(home.lists(), "mine").map((row) => row.id), arrived: () => home.lists().arrived.map((row) => row.id), query: () => query };
}

test("the newest notice leads without a write, and only Visto takes it out of the unread list", async () => {
  const { home, sent, arrived, query } = await setup({ search: "?ver=llegado", answers: [{ status: 200, body: { id: "n1", read: true } }] });
  assert.deepEqual([home.front(), home.state().open, query(), arrived(), sent], ["agents:n1", null, "?ver=llegado", ["n1", "n2"], []]);
  home.go({ open: "agents:n2" });
  assert.equal(home.front(), "agents:n2");
  home.go({ open: null });
  assert.deepEqual([home.front(), sent], ["agents:n1", []]);
  await home.act("seen", home.front());
  assert.deepEqual([home.front(), arrived(), sent.length], ["agents:n2", ["n2"], 1]);
  home.go({ view: "mine" });
  assert.equal(home.front(), "cards:e1");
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
  const down = await setup({ search: "?abre=cards:e1", sources: { cards: async () => { throw Object.assign(new Error(), { status: 503 }); } } });
  assert.deepEqual([down.home.state().open, down.home.state().gone], [null, null]);
});

test("what cannot be read again after a no is not on screen", async () => {
  let reads = 0;
  const { home } = await setup({ search: "?abre=cards:e1", sources: { cards: async () => { if (reads++) throw Object.assign(new Error(), { status: 503 }); return cards("e1", "e2"); } }, answers: [failure(403)] });
  await home.act("finish", "cards:e1");
  assert.deepEqual([home.find("cards:e1"), home.find("cards:e2").id, home.state().open, home.state().gone], [null, "e2", null, { unsure: true }]);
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
  let list = cards("e1", "e2"), wait = null;
  const { home, rows } = await setup({ search: "?abre=cards:e2", answers: [completed], sources: { cards: async () => { const now = list; await wait; return now; } } });
  list = list.slice(0, 1);
  await home.fresh();
  assert.deepEqual([rows(), home.state().open, home.state().gone], [["e1"], null, {}]);
  let done;
  wait = new Promise((resolve) => { done = resolve; });
  const reading = home.fresh();
  await home.act("finish", "cards:e1");
  done();
  await reading;
  assert.deepEqual(rows(), [], "what was read before it was done does not bring it back");
});

test("what was just done is not named any more once nobody says whether they may still see it", async () => {
  let list = cards("e1");
  const { home } = await setup({ answers: [completed], sources: { cards: async () => list } });
  await home.act("finish", "cards:e1");
  assert.equal(home.state().done.title, "Cartel");
  list = [];
  await home.fresh();
  assert.equal(home.state().done, null);
});

test("coming back reads as many pages as were on screen", async () => {
  const page = (id, next) => Object.assign(cards(id), { next });
  const { home, rows } = await setup({ sources: { cards: async (from) => (from ? page("e2", null) : page("e1", "2")) } });
  await home.load("cards", true);
  await home.fresh();
  assert.deepEqual(rows(), ["e1", "e2"]);
});

test("a source that fails is named, and one that this person does not have is not", async () => {
  const fail = (status) => async () => { throw Object.assign(new Error(), { status }); };
  const { home, rows } = await setup({ sources: { tasks: fail(503), agents: fail(404), signals: fail(403) } });
  assert.deepEqual(Object.fromEntries(Object.entries(home.state().sources).map(([id, source]) => [id, source.kind])), { cards: "ready", tasks: "down", agents: "absent", signals: "absent" });
  assert.deepEqual(rows(), ["e1", "e2"]);
});

test("what decides has no screen, and what draws asks for nothing", async () => {
  const at = (path) => new URL("../" + path, import.meta.url), text = (path) => readFile(at(path), "utf8");
  for (const name of ["home-model", "home-state", "clients-model", "clients-reads", "clients-state", "work-actions"]) assert.doesNotMatch(await text(`public/_frame/v1/${name}.js`), /\bdocument\b|from "react"|innerHTML/, name);
  for (const name of ["home-view.js", "clients-view.js", "work-controls.js"]) assert.doesNotMatch(await text("public/_frame/v1/" + name), /\bfetch\(|\/auth\/session|innerHTML = /, name);
});

test("the first list comes at once, and does not wait for a source that takes too long", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let answer;
  const slow = new Promise((resolve) => { answer = resolve; }), home = createHome({ sources: { cards: async () => cards("e1"), tasks: () => slow }, send: async () => ({ status: 200, body: {} }), address: { search: () => "", push() {}, replace() {} } });
  const all = home.start();
  await new Promise(setImmediate);
  assert.deepEqual([home.state().together, home.state().sources.cards.kind], [false, "ready"]);
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.state().together, home.state().sources.tasks.kind], [true, "loading"]);
  answer([{ ...CARD, key: "tasks:t1", id: "t1", source: "tasks" }]);
  await all;
  // It does not push what somebody is about to press: it says that it is there.
  assert.deepEqual([flat(home.lists(), "mine").length, home.late()], [1, 1]);
  home.show();
  assert.deepEqual([flat(home.lists(), "mine").length, home.late(), home.state().focus.key], [2, 0, "tasks:t1"]);
});

const talks = (ids, next = null) => Object.assign(ids.map((id) => ({ key: "reception:" + id, source: "reception", id, kind: "decision", title: id, due: null, at: null, waits: true, client: null, context: "", people: [], actions: ["open"] })), { next });
const none = { cards: async () => [], agents: async () => [] }, lost = (status = 503) => Object.assign(new Error("lost"), { status });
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

const TASKS = { id: "tasks", label: "Tareas", icon: "task", href: "/tareas/", home: "/api/tareas/v1/inicio" }, fromTasks = (incomplete, ...items) => applicationRows({ schema_version: "oiksys-work.v1", items, incomplete }, TASKS);
test("what an application says is missing is said, and nothing is said to be finished", async () => {
  const a = { id: "a", title: "Tarea a", client: { id: "cl_1", name: "Uno" } }, b = { id: "b", title: "Tarea b", client: { id: "cl_2", name: "Dos" } }, first = { id: "why", title: "Faltan tareas", due: "2026-12-25" };
  let answer = fromTasks(false, a, b);
  const { home, rows } = await setup({ search: "?abre=app:tasks:b", sources: { cards: async () => [], agents: async () => [], "app:tasks": async () => answer } });
  assert.deepEqual([rows(), home.lacks().again, home.left()], [["a", "b"], [], 2]);
  // It could not read everything: what was open is not here, and it is not said to be solved.
  answer = fromTasks(true, a, first);
  await home.fresh();
  assert.deepEqual([rows(), home.state().open, home.state().gone], [["why", "a"], null, null]);
  assert.deepEqual([home.lacks().partial, home.lacks().again, home.left()], [["app:tasks"], ["app:tasks"], null]);
  // Asked again, it is whole.
  answer = fromTasks(false, a);
  await home.load("app:tasks");
  assert.deepEqual([rows(), home.lacks().again, home.left()], [["a"], [], 1]);
});

/** Two tasks that can be finished, and what the application answers to each press and to each reading. */
const finishing = (...answers) => {
  const world = { ids: ["a", "b"], revision: "r1", incomplete: undefined, reads: 0 }, one = (id) => ({ id, title: "Tarea " + id, client: { id: "cl_1", name: "Uno" }, revision: world.revision, completion: { label: "Terminar", past: "Terminada" } });
  return setup({ answers, sources: { cards: async () => [], agents: async () => [], "app:tasks": async () => { world.reads++; if (world.fails) throw Object.assign(new Error("no"), { status: world.fails }); return fromTasks(world.incomplete, ...world.ids.map(one)); } } }).then((home) => Object.assign(world, home));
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

test("a row of an application that goes by itself is only no longer in the list", async () => {
  const world = await finishing(), { home, sent } = world, asked = home.find(KEY_A).finish;
  home.go({ open: KEY_A });
  // With it open, somebody hands it over and the list reads itself again.
  world.ids = ["b"];
  await home.fresh();
  assert.deepEqual([home.state().open, said(world)], [null, [null, ["left", "Tarea a"], null]]);
  await home.fresh();
  // It cannot be read: nobody says that it has gone, and it can be tried again.
  world.fails = 503;
  await home.fresh(true);
  assert.deepEqual([said(world), sent.length], [[null, null, null], 0]);
  Object.assign(world, { fails: undefined, ids: ["a", "b"] });
  await home.fresh();
  await home.act("finish", KEY_A, asked);
  assert.equal(sent.length, 1);
  // From an address, nobody has seen how it was called.
  const other = await setup({ search: "?abre=app:tasks:z", sources: { cards: async () => [], agents: async () => [], "app:tasks": async () => [] } });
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
    const { home, rows } = await setup({ answers: [done], sources: { cards: async () => [], agents: async () => [], "app:tasks": async () => { const now = fromTasks(undefined, ...[...ids].map(task_)); await slow; return now; } } });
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

test("a reading that began before another one and comes after it covers nothing", async () => {
  const older = { "one reading": (home) => home.load("cards"), "more of them": (home) => home.load("cards", true), "coming back to the tab": (home) => home.fresh() };
  const newer = { "the one after a yes": (home) => home.load("cards"), "coming back to the tab": (home) => home.fresh() };
  for (const [was, first] of Object.entries(older)) for (const [is, second] of Object.entries(newer)) {
    if (first === second || was === is) continue; // Two rounds go one after the other.
    let title = "Sin decidir", release, slow = null;
    const page = (id, next) => Object.assign([{ ...CARD, id, key: "cards:" + id, title }], { next });
    const { home } = await setup({ sources: { agents: async () => [], cards: async (from) => { const now = from ? page("e2", null) : page("e1", "2"), late = slow; await late; return now; } } });
    const seen = () => home.state().sources.cards.rows.map((row) => row.title);
    slow = new Promise((go) => { release = go; });
    const late = first(home);
    await new Promise((next) => setImmediate(next));
    slow = null;
    title = "Aprobada";
    await second(home);
    assert.deepEqual(seen(), ["Aprobada"], `${was}, and then ${is}`);
    release();
    await late;
    assert.deepEqual(seen(), was === "more of them" ? ["Aprobada", "Aprobada"] : ["Aprobada"], `${was}, and then ${is}`);
  }
  // That it does not answer brings nothing, and the older one is all that there is. That they may not read it is an answer.
  for (const [status, kind, ids] of [[503, "ready", ["e1", "e3"]], [403, "absent", []]]) {
    let release, slow = null, no = false;
    const { home } = await setup({ sources: { agents: async () => [], cards: async () => { if (no) throw Object.assign(new Error(), { status }); await slow; return cards("e1", "e3"); } } });
    slow = new Promise((go) => { release = go; });
    const late = home.load("cards");
    await new Promise((next) => setImmediate(next));
    no = true;
    await home.load("cards");
    release();
    await late;
    assert.deepEqual([home.state().sources.cards.kind, home.state().sources.cards.rows.map((row) => row.id)], [kind, ids], String(status));
  }
});

test("what an application says is missing is said when its answer comes late, also while its rows wait", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let arrive; const slow = new Promise((done) => { arrive = done; });
  const home = createHome({ sources: { cards: async () => cards("e1"), "app:tasks": async () => { await slow; return fromTasks(true, { id: "why", title: "Faltan tareas", due: "2026-12-25" }); } }, now: () => new Date("2026-12-25T11:00:00Z"), send: async () => {}, address: { search: () => "", push: () => {}, replace: () => {} } });
  const started = home.start();
  await new Promise((done) => setImmediate(done));
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.state().together, home.lacks().partial], [true, []]);
  arrive();
  await started;
  assert.deepEqual([home.late(), home.lacks().partial, home.left()], [1, ["app:tasks"], null]);
});

test("the old address of the conversations without a client leads to the first one", async () => {
  const { home } = await setup({ sources: { ...none, reception: async () => talks(["r1", "r2"]) } }), { home: other } = await setup();
  home.point(toClassify);
  other.point(toClassify);
  assert.deepEqual([home.state().focus?.key, home.state().open, other.state().focus], ["reception:r1", null, null]);
  assert.deepEqual([toClassify({ kind: "notice", source: "reception" }), toClassify({ kind: "decision", source: "tasks", from: "reception" })], [false, true]);
  assert.ok((await readFile(new URL("../public/_frame/v1/home.js", import.meta.url), "utf8")).includes(`"#por-clasificar"`), "it is the one the links have");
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

test("what comes late goes to its place by itself while nobody has touched the page, and once somebody has, nothing moves", async () => {
  const calm = () => true, keys = (home) => flat(home.lists(), "mine").map((row) => row.id), here = [task("a", "2026-12-25")];
  const [late, urgent, quiet, touched] = await Promise.all([slowly(here, [task("b", "2026-12-20"), task("c", "2026-12-30")], { calm }), slowly(here, [task("b", "2027-02-01", { urgent: true })], { calm }), slowly(here, [task("b", "2026-12-30")], { calm }), slowly(here, [task("b", "2026-12-20"), task("c", "2027-02-01", { urgent: true }), task("d", "2026-12-30")])]);
  assert.deepEqual([keys(late), late.late(), late.state().came], [["b", "a", "c"], 0, 1]);
  assert.deepEqual([keys(urgent), urgent.late()], [["b", "a"], 0]);
  assert.deepEqual([keys(quiet), quiet.late(), quiet.state().came], [["a", "b"], 0, 1]);
  assert.deepEqual([keys(touched), touched.late(), touched.overdue(), touched.urgent()], [["a"], 3, 1, 1], "under a finger nothing moves, and the line says why to press it");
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

test("nothing leads until the list is shown, and then the first of all of them does", async () => {
  let come;
  const home = createHome({ sources: { own: async () => [task("own", "2026-12-28")], asked: () => new Promise((done) => { come = done; }) }, calm: () => true, send: async () => null, address: { search: () => "", push() {}, replace() {} } }), start = home.start();
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([home.state().together, home.front()], [false, null]);
  come([task("asked", "2026-12-25")]);
  await start;
  assert.equal(home.find(home.front()).id, "asked");
});

test("the first one leads until somebody chooses another, and it does not change by itself in front of them", async () => {
  let all = [task("a", "2026-12-26"), task("b", "2026-12-27")];
  const { home } = await setup({ sources: { cards: async () => all } }), key = (id) => home.find(home.front())?.id === id;
  assert.ok(key("a"), "nobody has chosen yet");
  assert.equal(home.state().open, null, "and the address says nothing");
  all = [task("late", "2026-12-20"), ...all];
  await home.fresh();
  assert.ok(key("a"), "what comes meanwhile goes to its place in the list");
  home.go({ open: home.lists().mine.flatMap(({ rows }) => rows).find(({ id }) => id === "b").key });
  assert.ok(key("b"));
  home.go({ open: null });
  assert.ok(key("a"));
  all = all.filter(({ id }) => id !== "a");
  await home.fresh();
  assert.ok(key("b"), "when it goes, the next one takes its place");
});

test("what has been answered leaves the list at once, and comes back when it is taken back", async () => {
  const { home, rows } = await setup({ sources: { cards: async () => [task("a", "2026-12-26"), task("b", "2026-12-27")] } }), first = home.front();
  home.aside(first, true);
  assert.deepEqual([rows(), home.find(home.front()).id, home.row(first).id], [["b"], "b", "a"], "whoever has it open still finds it");
  assert.equal(home.late(), 0, "nothing has come: it is on its way");
  home.aside(first, false);
  assert.deepEqual([rows(), home.front() !== first], [["a", "b"], true]);
});

test("what is left for later is apart, is not counted and does not lead", async () => {
  const left = new Set(["b"]), { home, rows } = await setup({ later: (row) => left.has(row.id), sources: { cards: async () => [task("a", "2026-12-26"), task("b", "2026-12-27")] } });
  assert.deepEqual([rows(), home.later().map(({ id }) => id), home.left(), home.late()], [["a"], ["b"], 1, 0], "and it is not one that has just come");
  left.clear();
  home.again();
  assert.deepEqual([rows(), home.later()], [["a", "b"], []]);
});

/** «own», that answers, and «app:tasks», that answers what it is told: an error or its rows. `wake` ends the wait before the second look. */
function asleep(said, { calm = () => false, send = async () => completed, own = () => [task("a", "2026-12-25")] } = {}) {
  let wake, asked = 0;
  const home = createHome({ sources: { first: async () => own(), "app:tasks": async () => { asked++; const next = said.shift(); if (!Array.isArray(next)) throw next; return next; } }, calm, pause: () => new Promise((done) => { wake = done; }),
    now: () => new Date("2026-12-25T11:00:00Z"), send, address: { search: () => "", push() {}, replace() {} } });
  const soon = () => new Promise(setImmediate), says = () => [flat(home.lists(), "mine").map((row) => row.id), home.lacks().missing, home.state().sources["app:tasks"].kind, home.late()];
  return { home, soon, says, asked: () => asked, wake: async () => { wake(); await soon(); } };
}
const fromPlane = (id, due) => ({ ...task(id, due), key: "app:tasks:" + id, source: "app:tasks", finish: { url: "/tasks", revision: "v1" }, actions: ["finish"] });
const late = () => Object.assign(new Error("signal timed out"), { name: "TimeoutError" });

test("an application that was asleep is asked once more before anything is said, and the rest of the list does not wait for it", async () => {
  for (const calm of [false, true]) {
    const { home, soon, says, asked, wake } = asleep([lost(), [fromPlane("t", "2026-12-20")]], { calm: () => calm }), all = home.start();
    await soon();
    // Long before the two seconds that the list waits for whoever is slow.
    assert.deepEqual([home.state().together, home.waits(), says(), home.left()], [true, true, [["a"], [], "loading", 0], null], "it is still being read, and nothing says that it failed nor how many are left");
    await wake();
    await all;
    assert.deepEqual([says(), asked()], [calm ? [["t", "a"], [], "ready", 0] : [["a"], [], "held", 1], 2], "it comes as whatever is late");
  }
});

test("only what a second look may cure is asked again, once, and then it is said at once", async () => {
  for (const [error, times, missing] of [[lost(502), 2, ["app:tasks"]], [lost(503), 2, ["app:tasks"]], [lost(504), 2, ["app:tasks"]], [late(), 2, ["app:tasks"]], [lost(500), 1, ["app:tasks"]], [Object.assign(new Error("tasks_invalid"), { status: 502 }), 1, ["app:tasks"]], [lost(401), 1, ["app:tasks"]], [lost(409), 1, ["app:tasks"]], [new TypeError("Failed to fetch"), 1, ["app:tasks"]], [lost(403), 1, []], [lost(404), 1, []]]) {
    const { home, soon, asked, wake } = asleep([error, error, [fromPlane("t")]]), all = home.start();
    await soon();
    if (times > 1) { assert.deepEqual(home.lacks().missing, []); await wake(); }
    await all;
    assert.deepEqual([asked(), home.lacks().missing], [times, missing], `${error.name} ${error.message} ${error.status}`);
  }
});

test("coming back does not wait for the second look: what was there stays, and for whoever has to be sure it goes meanwhile", async () => {
  for (const [sure, second, during, after] of [
    [false, [fromPlane("t", "2026-12-25"), fromPlane("u", "2026-12-25")], [["b", "t"], [], "ready", 0], [["b", "t", "u"], [], "ready", 0]],
    [false, lost(), [["b", "t"], [], "ready", 0], [["b", "t"], ["app:tasks"], "down", 0]],
    [true, [fromPlane("t", "2026-12-25")], [["b"], [], "loading", 0], [["b"], [], "held", 1]],
    [true, lost(), [["b"], [], "loading", 0], [["b"], ["app:tasks"], "down", 0]],
  ]) {
    let own = [task("a", "2026-12-25")];
    const { home, says, asked, wake } = asleep([[fromPlane("t", "2026-12-25")], lost(), second], { own: () => own });
    await home.start();
    own = [task("b", "2026-12-25")];
    await home.fresh(sure);
    assert.deepEqual(says(), during, `sure: ${sure}`);
    // Whoever comes back again meanwhile asks for nothing more of it.
    if (!sure) { await home.fresh(); assert.equal(asked(), 2); }
    await wake();
    assert.deepEqual([says(), asked()], [after, 3], `sure: ${sure}`);
  }
});

test("what is finished during the second look is not put back by it", async () => {
  const { home, says, wake } = asleep([[fromPlane("t", "2026-12-25"), fromPlane("u", "2026-12-25")], lost(), [fromPlane("t", "2026-12-25"), fromPlane("u", "2026-12-25")]]);
  await home.start();
  await home.fresh();
  await home.act("finish", "app:tasks:t");
  await wake();
  assert.deepEqual(says(), [["a", "u"], [], "ready", 0]);
});

test("what has been read again during the second look is newer than what it brings", async () => {
  const { home, says, wake } = asleep([[fromPlane("t", "2026-12-25")], lost(), [fromPlane("t", "2026-12-25"), fromPlane("u", "2026-12-25")], [fromPlane("t", "2026-12-25")]]);
  await home.start();
  await home.fresh(true);
  await home.load("app:tasks");
  assert.deepEqual(says(), [["a", "t", "u"], [], "ready", 0]);
  await wake();
  assert.deepEqual(says(), [["a", "t", "u"], [], "ready", 0]);
});
