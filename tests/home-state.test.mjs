// What Inicio remembers, and what each button asks for: nothing leaves the list before the server says yes.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { createHome } from "../public/_frame/v1/home-state.js";
import { agentRows, applicationRows, flat, pieceRows, toClassify, todoRows } from "../public/_frame/v1/home-model.js";
import { INBOX_ANCHOR } from "../public/_frame/v1/notices-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { perform, TOGETHER } from "../public/_frame/v1/work-actions.js";

const items = (...titles) => todoRows({ schema_version: "oiksys-work.v1", items: titles.map((title, i) => ({ id: "d" + (i + 1), title, due: null, revision: 1, can: ["done", "assign"] })) });
const ME = { id: "me", name: "Lucía" }, OTHER = { id: "other", name: "Mateo" };
const turn = () => new Promise((done) => { setTimeout(done); });
const notices = (...titles) => agentRows(titles.map((title, i) => ({ id: "n" + (i + 1), title, agent_name: "Informes", created_at: `2026-12-25T0${9 - i}:00:00Z`, read: false })));
const MONDAY = "2026-12-28", OK = { status: 200, body: { revision: 1 } }, days = (home) => home.lists().later.map((row) => [row.id, row.until]);
async function setup({ answers = [], sources = {}, search = "", send, waiting = false, ...more } = {}) {
  let query = search;
  const sent = [], kept = new Map();
  const home = createHome({ me: ME.id, writes: more.writes, sources: { todos: async () => items("Uno", "Dos"), ...sources }, later: more.later ?? (async () => new Map()), outcome: more.outcome, now: () => new Date("2026-12-25T11:00:00Z"),
    send: send ?? (async (url, body) => { sent.push([url, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; }),
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) } });
  const starting = home.start();
  if (!waiting) await starting;
  return { home, starting, sent, kept, rows: () => home.lists().mine.flatMap((group) => group.rows.map((row) => row.id)), query: () => query };
}

test("a row leaves when the server says yes, and comes back with its new version", async () => {
  const { home, sent, rows } = await setup({ answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }] });
  const doing = home.act("done", "todos:d1");
  assert.deepEqual([rows(), home.state().busy.has("todos:d1")], [["d1", "d2"], true]);
  await doing;
  assert.deepEqual([rows(), home.state().focus.key, home.state().done.needs], [["d2"], "todos:d2", "todos"]);
  await Promise.all([home.undo(), home.undo()]);
  assert.deepEqual(rows(), ["d2", "d1"]);
  assert.deepEqual(sent, [["/api/work/v1/todos/d1/done", { revision: 1, done: true }], ["/api/work/v1/todos/d1/done", { revision: 2, done: false }]]);
});

test("each no is said beside its row, which stays; it is sent once", async () => {
  for (const [answer, kind] of [[{ status: 403, body: {} }, "denied"], [{ status: 404, body: {} }, "gone"], [{ status: 403, body: { error: { code: "recipient_unavailable" } } }, "recipient"], [{ status: 503, body: { error: { code: "unavailable" } } }, "down"], [{ status: 503, body: { error: { code: "result_unknown" } } }, "unknown"], [undefined, "unknown"], [{ status: 401, body: {} }, "down"]]) {
    const { home, sent, rows } = await setup({ answers: [answer] });
    await home.act("done", "todos:d1");
    assert.deepEqual([home.state().problems.get("todos:d1").kind, rows(), sent.length], [kind, ["d1", "d2"], 1]);
  }
});

test("an application is believed only when it says that it did what it was asked", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v1";
  const visits = async () => applicationRows({ schema_version: "oiksys-work.v1", items: [{ id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }] }, app);
  const start = (...answers) => setup({ sources: { todos: async () => [], "app:visits": visits }, answers });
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
      const { home } = await setup({ sources: { todos: async () => [], ...sources } }), wrong = () => home.state().sources["app:visits"].wrong, seen = [wrong()];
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
  const read = async (items) => { const { home } = await setup({ sources: { "app:visits": async () => applicationRows({ schema_version: "oiksys-work.v1", items }, app) } }), { kind, rows, wrong } = home.state().sources["app:visits"]; return [kind, rows.length, wrong, home.state().sources.todos.rows.length]; };
  assert.deepEqual(await read(five), ["ready", 5, 0, 2]);
  assert.deepEqual(await read([...five.slice(0, 4), { id: "v4" }]), ["ready", 4, 1, 2]);
  assert.deepEqual(await read(five.map(({ id }) => ({ id }))), ["ready", 0, 5, 2]);
});

test("nobody is told that something was solved when it may only have come badly", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v2", search = "?abre=app%3Avisits%3Av2";
  const luna = { id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }, tobi = { ...luna, id: "v2", title: "Tobi" }, bad = { ...tobi, title: null };
  const start = async (first, { wait = 0, ...more } = {}) => { let sent = first; const all = await setup({ sources: { todos: async () => items("Uno"), "app:visits": async () => { if (wait) await new Promise((done) => { setTimeout(done, wait); }); return applicationRows({ schema_version: "oiksys-work.v1", items: sent }, app); } }, ...more }); return { ...all, now: (next) => { sent = next; } }; };
  const open = await start([luna, tobi], { search });
  open.now([luna, bad]);
  await open.home.fresh();
  assert.deepEqual([open.home.state().open, open.home.state().gone], [null, null], "it was open, and is sent again without its title");
  assert.equal((await start([luna, bad], { search })).home.state().gone, null, "by its address");
  const slow = await start([luna, bad], { search, wait: TOGETHER + 100 });
  assert.deepEqual([slow.home.state().sources["app:visits"].kind, slow.home.state().gone], ["held", null], "in what is held");
  assert.equal((await start([luna], { search })).home.state().gone.who, "", "with everything well sent, it is not pending any more");

  const pressed = await start([luna, tobi], { answers: [{ status: 409, body: { error: { code: "changed", by: "Elia" } } }] });
  pressed.now([luna, bad]);
  await pressed.home.act("done", key);
  assert.deepEqual([pressed.home.state().gone, pressed.home.state().problems.size], [{ who: "", badly: true }, 0], "what was pressed was not saved, and that is said");

  const doubt = await start([luna, tobi], { search, answers: [{ status: 200, body: { done: true } }, { status: 200, body: { done: true } }] });
  await doubt.home.act("done", key);
  assert.equal(doubt.home.state().problems.get(key).kind, "unknown", "an answer that does not say its revision");
  doubt.now([luna, bad]);
  await doubt.home.check(key);
  assert.deepEqual([doubt.home.state().gone, doubt.home.state().done, doubt.home.state().problems.size, doubt.home.state().open], [{ who: "", doubt: true }, null, 0, null], "nobody knows whether it was saved, nor that it has gone");

  const last = await start([luna, bad], { answers: [{ status: 200, body: { revision: 1, done: true } }] });
  last.now([bad]);
  await last.home.act("done", "app:visits:v1");
  assert.equal(last.home.left(), 2, "a to-do and what came badly");
});

test("what is left is what waits for this person: a piece that waits for somebody else is in the list and not in the number", async () => {
  const own = { schema_version: "nexo-estudio.v1", to_review: [{ work_item: { id: "p1", name: "Banner", href: "/demo/2" }, approval: null, blocked: "author", can: [] }] };
  const { home, rows } = await setup({ sources: { pieces: async () => pieceRows(own, { link: (href) => href, approves: true }) }, answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }] });
  assert.deepEqual([rows().length, home.left()], [3, 2]);
  await home.act("done", "todos:d1");
  assert.deepEqual([rows().length, home.left()], [2, 1]);
  await home.undo();
  assert.equal(home.left(), 2);
});

test("what an application has finished loses its name when its rows are read again, and may still be taken back", async () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, key = "app:visits:v1";
  let rows = [{ id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }];
  const { home, sent } = await setup({ sources: { todos: async () => [], "app:visits": async () => applicationRows({ schema_version: "oiksys-work.v1", items: rows }, app) },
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

test("if somebody was first, the row is as it is now and says who", async () => {
  const { home } = await setup({ answers: [{ status: 409, body: { error: { code: "changed", by: "Luis Pardo" }, item: { title: "Otro nombre", revision: 7 } } }] });
  await home.act("done", "todos:d1");
  const row = home.find("todos:d1");
  assert.deepEqual([home.state().problems.get("todos:d1").who, row.title, row.revision], ["Luis Pardo", "Otro nombre", 7]);
});

test("what is given to another person leaves this list at once, and can be taken back", async () => {
  const { home, sent, rows } = await setup({ answers: [{ status: 200, body: { revision: 2 } }, { status: 200, body: { revision: 3 } }, { status: 200, body: { revision: 4 } }] });
  await home.act("assign", "todos:d1", { person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.deepEqual([rows(), home.state().done.action, home.state().done.to, home.state().focus.key], [["d2"], "given", "Mateo", "todos:d2"]);
  await home.undo();
  assert.deepEqual([rows(), sent[1]], [["d2", "d1"], ["/api/work/v1/todos/d1/assign", { revision: 2, person_id: null }]]);
  await home.act("assign", "todos:d1", { person: ME.id, people: [ME] });
  assert.deepEqual([rows(), home.state().done.action], [["d2", "d1"], "assign"], "what I take stays with me");
});

test("a conversation that is given to a client says to which one, and can be taken back", async () => {
  const talk = { id: "r1", key: "reception:r1", source: "reception", kind: "decision", title: "Hola", people: [], waits: true, actions: ["classify", "later"] };
  const { home, sent } = await setup({ sources: { reception: async () => [talk] }, answers: [{ status: 200, body: {} }, { status: 200, body: {} }] });
  await home.act("classify", "reception:r1", { client: "cl_1", name: "Uno" });
  assert.deepEqual([home.find("reception:r1"), home.state().done.to], [null, "Uno"]);
  await home.undo();
  assert.deepEqual([home.find("reception:r1").title, sent.map(([, body]) => body)], ["Hola", [{ client_id: "cl_1" }, { client_id: null }]]);
});

const piece = (n, more = {}) => ({ id: "e" + n, key: "pieces:e" + n, source: "pieces", kind: "decision", title: "Pieza " + n, people: [], waits: true, approval: { execution_id: "e" + n, expected_review_version: 1 }, actions: ["review", "approve"], ...more });
const approval = (more) => async (url, body) => ({ status: 200, body: url.endsWith("/undo") ? {} : { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [{ execution_id: "e1", status: "approved", ...more }] } });
test("an approval is taken back only when the server says until when, and the piece is read again", async () => {
  let reads = 0; const sent = [], sources = { pieces: async () => { reads++; return [piece(1, { approval: { execution_id: "e1", expected_review_version: reads } }), piece(2)]; } };
  const answer = approval({ undo_until: "2026-12-25T11:30:00Z" }), { home } = await setup({ sources, send: (url, body) => { sent.push([url, body]); return answer(url, body); } });
  const seen = { execution_id: "e1", expected_review_version: 0 };
  await home.act("approve", "pieces:e1", { approval: seen });
  assert.deepEqual([sent[0][1].items, home.find("pieces:e1"), home.state().done.needs], [[seen], null, "undo"], "what is approved is what was in front");
  await home.undo();
  assert.deepEqual([sent[1], home.find("pieces:e1").approval.expected_review_version, home.state().done], [["/api/work/v1/pieces/e1/undo", {}], 2, { key: "pieces:e1", action: "unapprove", title: "Pieza 1", needs: "undo", undo: null }], "and it is said, as in Piezas");
  const never = await setup({ sources, send: approval({}) });
  await never.home.act("approve", "pieces:e1");
  assert.deepEqual([never.home.state().done.undo, never.home.state().done.needs], [null, null], "it is not promised");
  const late = await setup({ sources, send: async (url, body) => (url.endsWith("/undo") ? { status: 409, body: { error: { code: "taken" } } } : answer(url, body)) });
  await late.home.act("approve", "pieces:e1");
  await late.home.undo();
  assert.deepEqual([late.home.state().done.problem.kind, late.home.state().done.undo], ["taken", null]);
});

test("the same to-do is saved once: trying again is the same request, and the second of two presses is none", async () => {
  const saved = { status: 201, body: { item: { id: "d9", title: "Barnizar", due: null, revision: 1, can: ["done"] } } }, one = { title: "Barnizar", client_id: null, due: null, assignee_id: ME.id };
  const { home, sent, rows, kept } = await setup({ answers: [undefined, saved, saved, saved] });
  assert.equal((await home.create(one)).kind, "unknown");
  assert.equal(kept.size, 1, "a refresh does not forget which request it was");
  await Promise.all([home.create(one), home.create(one)]);
  await home.create({ ...one, title: "Lijar" });
  const ids = sent.map(([, body]) => body.request_id);
  assert.equal(sent.length, 3);
  assert.equal(ids[0], ids[1]);
  const lost = await setup({ answers: [undefined, saved, saved] });
  for (const title of ["Uno", "Dos", "Uno"]) await lost.home.create({ ...one, title });
  assert.equal(lost.sent[0][1].request_id, lost.sent[2][1].request_id, "another one in between does not make it forgotten");
  assert.notEqual(ids[1], ids[2]);
  assert.deepEqual([rows(), kept.size], [["d1", "d2", "d9"], 0]);
});

test("a to-do for another person is not in this list, and it says whose it is", async () => {
  const { home, rows } = await setup({ answers: [{ status: 201, body: { item: { id: "d9", title: "Barnizar", assignee: OTHER, revision: 1, can: [] } } }] });
  assert.equal(await home.create({ title: "Barnizar", client_id: null, due: null, assignee_id: OTHER.id }), null);
  assert.deepEqual([rows(), home.state().done.action, home.state().done.to], [["d1", "d2"], "givenNew", "Mateo"]);
});

test("what is open and nobody has any more closes, and one line says it; if something could not be read, it does not say it", async () => {
  const { home, query } = await setup({ search: "?abre=todos:d7&ver=tarde" });
  assert.deepEqual([home.state().open, home.state().gone, query(), home.state().view], [null, { who: "" }, "?ver=tarde", "later"]);
  const down = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => { throw Object.assign(new Error(), { status: 503 }); } } });
  assert.deepEqual([down.home.state().open, down.home.state().gone], [null, null]);
});

test("a link to something already resolved says who decided it, and what the server does not know is not made up", async () => {
  const known = { action: "done", title: "Lijar", by: "Mateo", by_id: "other", at: "2026-12-24T10:00:00Z" }, asked = [];
  const { home } = await setup({ search: "?abre=todos:d7", outcome: async (key) => { asked.push(key); return known; } });
  assert.deepEqual([asked, home.state().open, home.state().gone], [["todos:d7"], null, { who: "", outcome: { ...known, mine: false } }]);
  const own = await setup({ search: "?abre=todos:d7", outcome: async () => ({ ...known, by_id: ME.id }) });
  assert.equal(own.home.state().gone.outcome.mine, true);
  for (const outcome of [async () => null, async () => { throw Object.assign(new Error(), { status: 404 }); }]) assert.deepEqual((await setup({ search: "?abre=todos:d7", outcome })).home.state().gone, { who: "" });
  let answer;
  const late = await setup({ search: "?abre=todos:d7", outcome: () => new Promise((done) => { answer = done; }) });
  late.home.dismiss();
  answer(known);
  await Promise.resolve();
  assert.equal(late.home.state().gone, null, "what was closed does not come back");
});

test("what is said of something already resolved is asked again on coming back, and without a yes it names nobody and nothing", async () => {
  const known = { action: "done", title: "Lijar", by: "Mateo", by_id: "other", at: "2026-12-24T10:00:00Z" }, no = (status) => Object.assign(new Error(), { status });
  const said = async (then, asked = async () => known) => {
    let answer = asked;
    const { home } = await setup({ search: "?abre=todos:d7", outcome: (key) => answer(key) });
    assert.equal(home.state().gone.outcome?.title, asked === then ? undefined : "Lijar");
    answer = then;
    await home.fresh();
    return home.state().gone;
  };
  const kept = { who: "", outcome: { ...known, mine: false } }, unnamed = { who: "" };
  assert.deepEqual(await said(async () => known), kept, "it may still be seen");
  for (const lost of [async () => null, async () => { throw no(403); }, async () => { throw no(404); }]) assert.deepEqual(await said(lost), unnamed, "it may not be seen any more");
  assert.deepEqual(await said(async () => { throw no(503); }), kept, "nobody answers");
  for (const order of [[0, 1], [1, 0]]) {
    const waits = [], { home } = await setup({ search: "?abre=todos:d7", outcome: () => new Promise((done) => { waits.push(done); }) });
    const reading = home.fresh();
    await turn();
    for (const one of order) { waits[one](one ? null : known); await turn(); }
    await reading;
    assert.deepEqual(home.state().gone, unnamed, `${order}`);
  }
});

test("on coming back at once, what was just done is named and taken back only by whoever may still see it", async () => {
  const known = { action: "done", title: "Uno", by: "Lucía", by_id: ME.id, at: "2026-12-25T10:59:00Z" }, no = (status) => async () => { throw Object.assign(new Error(), { status }); };
  const after = async (action, input, outcome) => {
    let left = false;
    const { home } = await setup({ sources: { todos: async () => (left ? items("Uno", "Dos").slice(1) : items("Uno", "Dos")) }, outcome, answers: [{ status: 200, body: { revision: 2 } }, { status: 403, body: {} }] });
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
  const { home } = await setup({ later: async () => new Map([["todos:d1", "2026-12-26"]]), outcome: no(404), answers: [{ status: 200, body: { revision: 2 } }] });
  await home.act("later", "todos:d1", { until: "2026-12-26" });
  await home.fresh();
  assert.deepEqual([home.state().done.title, Boolean(home.state().done.undo)], ["Uno", true]);
});

test("a piece that another person has resolved leaves, and one that may not be approved any more has no button", async () => {
  const piece = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "changes", "later", "openPlane"] };
  const resolved = await setup({ search: "?abre=pieces:e1", sources: { pieces: (() => { let read = 0; return async () => (read++ ? [] : [piece]); })() }, answers: [{ status: 409, body: { error: { code: "changed", by: "Olga Ejemplo" } } }] });
  await resolved.home.act("approve", "pieces:e1");
  assert.deepEqual([resolved.home.find("pieces:e1"), resolved.home.state().open, resolved.home.state().gone], [null, null, { who: "Olga Ejemplo" }]);
  const refused = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => [piece] }, answers: [{ status: 403, body: {} }] });
  await refused.home.act("approve", "pieces:e1");
  assert.deepEqual([refused.home.find("pieces:e1").actions, refused.home.state().problems.get("pieces:e1").kind], [["later", "openPlane"], "denied"]);
});

test("«Comprobar» says whether it was saved", async () => {
  let later = new Map(), list = items("Uno", "Dos");
  const { home, sent } = await setup({ sources: { todos: async () => list }, later: async () => later });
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

test("what was written is not lost when the permission or the piece goes, and it is asked again whether they may see it", async () => {
  const piece = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "changes", "later"] };
  const refused = async (after) => {
    let reads = 0;
    const { home } = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => (reads++ ? after : [piece]) }, answers: [{ status: 403, body: {} }] });
    home.draft("pieces:e1", "Falta el logotipo");
    await home.act("changes", "pieces:e1", { text: "Falta el logotipo" });
    return [reads, home.state().open, home.find("pieces:e1")?.actions, home.draftOf("pieces:e1"), home.state().gone];
  };
  assert.deepEqual(await refused([piece]), [2, "pieces:e1", ["later"], "Falta el logotipo", null]);
  assert.deepEqual(await refused([]), [2, null, undefined, "Falta el logotipo", { who: "", text: "Falta el logotipo" }]);
});

test("what cannot be read again after a no is not on screen, and what was written is still there to copy", async () => {
  const piece = { id: "e1", key: "pieces:e1", source: "pieces", kind: "decision", title: "Cartel", people: [], waits: true, approval: { execution_id: "e1" }, actions: ["review", "approve", "changes"] };
  let reads = 0;
  const { home } = await setup({ search: "?abre=pieces:e1", sources: { pieces: async () => { if (reads++) throw Object.assign(new Error(), { status: 503 }); return [piece, { ...piece, id: "e2", key: "pieces:e2" }]; } }, answers: [{ status: 403, body: {} }] });
  home.draft("pieces:e1", "Falta el logotipo");
  await home.act("changes", "pieces:e1", { text: "Falta el logotipo" });
  assert.deepEqual([home.find("pieces:e1"), home.find("pieces:e2").id, home.state().open, home.state().gone], [null, "e2", null, { who: "", text: "Falta el logotipo", unsure: true }]);
});

test("whoever comes back to the tab sees what they may see now, and what they have just done is not undone", async () => {
  let list = items("Uno", "Dos"), wait = null;
  const { home, rows } = await setup({ search: "?abre=todos:d2", answers: [{ status: 200, body: { revision: 2 } }], sources: { todos: async () => { const now = list; await wait; return now; } } });
  list = list.slice(0, 1);
  await home.fresh();
  assert.deepEqual([rows(), home.state().open, home.state().gone], [["d1"], null, { who: "" }]);
  let done;
  wait = new Promise((resolve) => { done = resolve; });
  const reading = home.fresh();
  await home.act("done", "todos:d1");
  done();
  await reading;
  assert.deepEqual(rows(), [], "what was read before it was done does not bring it back");
});

test("coming back reads as many pages as were on screen", async () => {
  const page = (id, next) => Object.assign(items("Uno").map((row) => ({ ...row, id, key: "todos:" + id })), { next });
  const { home, rows } = await setup({ sources: { todos: async (from) => (from ? page("d2", null) : page("d1", "2")) } });
  await home.load("todos", true);
  await home.fresh();
  assert.deepEqual(rows(), ["d1", "d2"]);
});

test("a to-do is corrected where it is, goes when it is given to somebody else, and either can be taken back", async () => {
  const ok = (revision) => ({ status: 200, body: { revision } }), { home, sent, rows } = await setup({ answers: [ok(2), ok(3), ok(4)] });
  await home.act("edit", "todos:d1", { title: "Uno, bien", due: "2026-12-30", client: "c1", at: { id: "c1", name: "Café" }, person: ME.id, people: [ME], name: ME.name });
  assert.deepEqual([home.find("todos:d1").title, home.find("todos:d1").due, home.find("todos:d1").context, home.state().done.action, home.state().done.title], ["Uno, bien", "2026-12-30", "Café", "edit", "Uno, bien"]);
  await home.undo();
  assert.deepEqual([home.find("todos:d1").title, home.find("todos:d1").due], ["Uno", null]);
  await home.act("edit", "todos:d1", { title: "Uno", due: null, client: null, at: null, person: OTHER.id, people: [OTHER], name: OTHER.name });
  assert.deepEqual([rows(), home.state().done.action, home.state().done.to], [["d2"], "given", "Mateo"]);
  assert.deepEqual(sent.map(([url, body]) => [url.split("/").pop(), body]), [["edit", { revision: 1, title: "Uno, bien", due: "2026-12-30", client_id: "c1", assignee_id: ME.id }], ["edit", { revision: 2, title: "Uno", due: null, client_id: null, assignee_id: null }], ["edit", { revision: 3, assignee_id: OTHER.id }]], "only what changes is sent");
});

test("what was put off a moment ago is not lost to a read that was asked for before", async (t) => {
  const waits = [], later = () => new Promise((done, fail) => { waits.push({ done, fail }); });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // The first read of the page is slow, and the rows are there after two seconds.
  const sources = { todos: async () => items("Uno", "Dos") }, { home, starting, rows } = await setup({ later, sources: { todos: () => sources.todos() }, send: async () => OK, waiting: true });
  await new Promise(setImmediate);
  t.mock.timers.tick(TOGETHER);
  await home.act("later", "todos:d1", { until: MONDAY });
  assert.equal(home.state().done.undo, null, "nobody knows yet whether it had a day already: there is nothing sure to go back to");
  waits[0].done(new Map([["todos:d2", "2026-12-30"]]));
  await starting;
  assert.deepEqual(days(home), [["d1", MONDAY], ["d2", "2026-12-30"]], "both the one that came and the one of now");
  // Coming back to the tab: what was put off has its answer, and a source is still on its way.
  let answer;
  sources.todos = () => new Promise((done) => { answer = done; });
  const looking = home.fresh();
  waits[1].done(new Map([["todos:d1", MONDAY], ["todos:d2", "2026-12-30"]]));
  await new Promise(setImmediate);
  await home.act("back", "todos:d2");
  answer(items("Uno", "Dos"));
  await looking;
  assert.deepEqual([days(home), rows()], [[["d1", MONDAY]], ["d2"]]);
});

test("taking back another day gives back the day it had", async () => {
  // An address kept from before opens in «Te toca» what already waits in «Más tarde».
  const { home, sent } = await setup({ later: async () => new Map([["todos:d1", MONDAY], ["todos:d2", "2026-12-25"]]), answers: [OK, OK, OK, OK, OK], search: "?abre=todos:d1" });
  await home.act("later", "todos:d1", { until: "2026-12-26" });
  await home.undo();
  assert.deepEqual([sent.map(([, body]) => body), days(home)], [[{ until: "2026-12-26" }, { until: MONDAY }], [["d1", MONDAY]]]);
  await home.act("later", "todos:d2", { until: "2026-12-26" });
  await home.undo();
  assert.deepEqual(sent.at(-1)[1], { until: null }, "a day that has come is not another day");
  home.go({ open: "todos:d1" });
  await home.act("back", "todos:d1");
  assert.equal(home.state().focus.key, "todos:d1", "it is in this list again: the focus goes to it");
});

test("what was seen meanwhile is not undone by a list that was asked for before, and of two that cross the last one counts", async () => {
  const waits = [], sources = { agents: async () => notices("Uno", "Dos") }, { home } = await setup({ sources: { agents: () => sources.agents() }, answers: [OK] }), arrived = () => home.lists().arrived.map((row) => row.id);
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
  const answer = (status, body = { revision: 3 }) => ({ status, body }), { home, sent } = await setup({ sources: { todos: async () => list }, answers: [answer(409, { error: { code: "changed", by: "Mateo" } }), answer(200), undefined] });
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

test("a deleted to-do leaves, and taking it back writes another one like it, once", async () => {
  const { home, sent, rows } = await setup({ answers: [{ status: 200, body: { id: "d1", revision: 2 } }, undefined, { status: 201, body: { item: { id: "d8", title: "Uno", due: null, revision: 1, can: ["done", "delete"] } } }] });
  await home.act("delete", "todos:d1");
  assert.deepEqual([rows(), home.state().done.action], [["d2"], "delete"]);
  await home.undo();
  assert.deepEqual([rows(), home.state().done.problem.kind], [["d2"], "unknown"]);
  await home.undo();
  assert.deepEqual([rows(), home.state().done], [["d2", "d8"], null]);
  assert.deepEqual([sent[0], sent[1][1].title, sent[1][1].request_id === sent[2][1].request_id], [["/api/work/v1/todos/d1/delete", { revision: 1 }], "Uno", true]);
});

test("while nobody knows whether it was saved, pressing again looks and does not send", async () => {
  const { home, sent } = await setup({ answers: [undefined, { status: 200, body: {} }] });
  await home.act("done", "todos:d1");
  await home.act("done", "todos:d1");
  assert.deepEqual([sent.length, home.state().problems.get("todos:d1").kind], [1, "notSaved"]);
  await home.act("done", "todos:d1");
  assert.deepEqual([sent.length, home.find("todos:d1")], [2, null]);
});

test("a to-do that was put off and deleted comes back with its day, and it is said when it could not have it", async () => {
  const made = { status: 201, body: { item: { id: "d8", title: "Uno", due: null, revision: 1, can: ["done", "delete"] } } }, ok = { status: 200, body: { revision: 1 } }, later = async () => new Map([["todos:d1", MONDAY]]);
  for (const [answer, waits, says] of [[ok, [["d8", MONDAY]], undefined], [undefined, [], "back"]]) {
    const { home, sent, rows } = await setup({ later, answers: [ok, made, answer] });
    await home.act("delete", "todos:d1");
    await home.undo();
    assert.deepEqual([days(home), home.state().done?.action, sent.at(-1)], [waits, says, ["/api/work/v1/todos/d8/later", { until: MONDAY }]]);
    assert.equal(rows().includes("d8"), !waits.length);
  }
});

test("«Deshacer» goes when somebody was first, and what there is now is read", async () => {
  let list = items("Uno", "Dos");
  const { home, rows } = await setup({ sources: { todos: async () => list }, answers: [{ status: 200, body: { revision: 2 } }, { status: 409, body: {} }] });
  await home.act("edit", "todos:d1", { title: "Uno, bien", due: null, client: null, at: null, person: null, people: [] });
  // Somebody else has finished it.
  list = list.slice(1);
  await home.undo();
  assert.deepEqual([rows(), home.state().done.problem.kind, home.state().done.undo], [["d2"], "changed", null]);
});

test("what is written after an answer that was lost is saved too, and nobody else is named", async () => {
  const was = { title: "Uno", due: null, client: null, person: null }, asked = { title: "Uno, medido", due: null, client: null, at: null, person: null, people: [], was }, ok = { status: 200, body: { revision: 3 } };
  let list = items("Uno", "Dos"), later = new Map();
  const { home, sent } = await setup({ sources: { todos: async () => list }, later: async () => later, answers: [undefined, ok, undefined, ok] });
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
  const { home, sent } = await setup({ sources: { todos: async () => list } });
  await home.act("edit", "todos:d1", asked);
  assert.deepEqual([await home.act("edit", "todos:d1", asked), home.state().problems.get("todos:d1").kind], [false, "notSaved"]);
  await home.act("edit", "todos:d1", asked);
  list = [{ ...list[0], title: asked.title, revision: 2 }];
  assert.deepEqual([await home.act("edit", "todos:d1", asked), home.state().problems.size, home.state().done.action, sent.length], [true, 0, "checked", 2]);
});

test("who may not write a to-do has no form, whatever the address says", async () => {
  assert.equal((await setup({ search: "?nuevo=1" })).home.state().form, true);
  const { home } = await setup({ search: "?nuevo=1", writes: false });
  home.moved();
  assert.equal(home.state().form, false);
});

test("what is written while the one before is being saved stays, with its form; and whoever closed the form is told that it was not saved", async () => {
  const one = { title: "Una medida", client_id: null, due: null, assignee_id: ME.id }, waits = [];
  const { home, query } = await setup({ search: "?nuevo=1", send: () => new Promise((resolve) => waits.push(resolve)) });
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
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.state().together, home.state().sources.pieces.kind], [true, "loading"]);
  answer(items("Tarde").map((row) => ({ ...row, key: "pieces:e1" })));
  await all;
  // It does not push what somebody is about to press: it says that it is there.
  assert.deepEqual([flat(home.lists(), "mine").length, home.late()], [1, 1]);
  home.show();
  assert.deepEqual([flat(home.lists(), "mine").length, home.late(), home.state().focus.key], [2, 0, "pieces:e1"]);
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

const talks = (ids, next = null) => Object.assign(ids.map((id) => ({ key: "reception:" + id, source: "reception", id, kind: "decision", title: id, due: null, at: null, waits: true, client: null, context: "", people: [], actions: ["classify", "later"] })), { next });
test("a page that does not come is said and can be asked again, and what was here stays", async () => {
  let down = true;
  const { home, rows } = await setup({ sources: { todos: async () => [], reception: async (from) => { if (!from) return talks(["r1"], "c2"); if (down) throw Object.assign(new Error("lost"), { status: 503 }); return talks(["r2"]); } } });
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
  const short = (more) => async () => Object.assign(items("Uno"), more), read = async (more, search) => { const { home } = await setup({ sources: { todos: async () => [], tasks: short(more), signals: async () => [] }, search }); return home; };
  const lacks = async (more) => { const { missing, partial, again, ...rest } = (await read(more)).lacks(); return [missing, partial, rest.more.length, again]; };
  assert.deepEqual([await lacks({}), await lacks({ missing: ["offers"] }), await lacks({ partial: ["tasks"] }), await lacks({ more: [{ id: "tasks", href: null }] })], [[[], [], 0, []], [["offers"], [], 0, ["tasks"]], [[], ["tasks"], 0, ["tasks"]], [[], [], 1, []]]);
  assert.deepEqual([(await read({})).left(), (await read({ missing: ["offers"] })).left(), (await read({ more: [{ id: "tasks", href: null }] })).left()], [1, null, null]);
  for (const more of [{ missing: ["offers"] }, { partial: ["tasks"] }, { more: [{ id: "tasks", href: null }] }]) assert.deepEqual([(await read(more, "?abre=tasks:t9")).state().gone, (await read(more, "?abre=tasks:t9")).state().open], [null, null], "it may be in what is not here");
  assert.equal((await read({}, "?abre=tasks:t9")).state().gone.who, "");
  // Who decided it is known all the same.
  const { home } = await setup({ sources: { todos: async () => [], tasks: short({ more: [{ id: "tasks", href: null }] }) }, search: "?abre=tasks:t9", outcome: async () => ({ action: "done", title: "Cartel", by: "Olga", by_id: "o", at: null }) });
  await turn();
  assert.equal(home.state().gone.outcome.by, "Olga");
  const { home: down } = await setup({ sources: { todos: async () => { throw new Error("down"); } } });
  assert.deepEqual([down.lacks().missing, down.left()], [["todos"], null]);
});

test("a piece that changes while it is open is not approved unseen", async () => {
  let version = "v1";
  const said = (results) => ({ status: 200, body: { schema_version: "nexo-format-approvals.v1", results } }), answers = [said([{ status: "failed", error: { code: "changed" } }]), said([{ status: "approved" }])], sent = [];
  const send = async (url, body) => { sent.push(body); const answer = answers.shift(); return { ...answer, body: { ...answer.body, request_id: body.request_id } }; };
  const { home } = await setup({ search: "?abre=pieces:e1", send, sources: { pieces: async () => [piece(1), piece(2)].map((row) => ({ ...row, approval: { ...row.approval, version } })) } });
  version = "v2";
  await home.fresh();
  await home.act("approve", "pieces:e1");
  assert.deepEqual([home.state().problems.get("pieces:e1").kind, home.state().open], ["changed", "pieces:e1"]);
  await home.act("approve", "pieces:e1");
  assert.deepEqual(sent.map((body) => body.items[0].version), ["v1", "v2"], "once they have been told, what they approve is what there is");
  version = "v3";
  home.go({ open: "pieces:e2" });
  assert.equal(home.find("pieces:e2").approval.version, "v2");
});

test("a piece that is of whoever wanted to approve it is not offered again, whatever is read later", async () => {
  const review = { key: "pieces:e1", source: "pieces", id: "e1", kind: "decision", title: "Banner", client: { id: "cl_1", name: "Hotel" }, context: "Hotel · Alguien", due: null, waits: true, people: [], approval: { execution_id: "e1" }, blocked: null, actions: ["review", "approve", "changes", "later", "openPlane"] };
  const { home, sent } = await setup({ sources: { todos: async () => [], pieces: async () => [{ ...review }] }, send: async (url, body) => { sent.push(url); return { status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: [{ status: "error", error: { code: "author_cannot_approve" } }] } }; } });
  const said = () => { const row = home.find("pieces:e1"); return [row.actions, row.blocked, row.context, home.lists().mine.map((group) => group.id)]; }, theirs = [["later", "openPlane"], "author", "Hotel · Hecha por ti", ["others"]];
  await home.act("approve", "pieces:e1", { approval: review.approval });
  assert.deepEqual([said(), home.state().problems.get("pieces:e1").kind], [theirs, "author"]);
  await home.fresh();
  await home.load("pieces");
  assert.deepEqual([said(), sent.length], [theirs, 1]);
});

test("the old address of the conversations without a client leads to the first one", async () => {
  const { home } = await setup({ sources: { reception: async () => talks(["r1", "r2"]) } }), { home: none } = await setup();
  home.point(toClassify);
  none.point(toClassify);
  assert.deepEqual([home.state().focus?.key, home.state().open, none.state().focus], ["reception:r1", null, null]);
  assert.deepEqual([toClassify({ kind: "notice", source: "reception" }), toClassify({ kind: "decision", source: "tasks", from: "reception" })], [false, true]);
  assert.ok((await readFile(new URL("../public/_frame/v1/home.js", import.meta.url), "utf8")).includes(`"#${INBOX_ANCHOR}"`), "it is the one the links have");
});

test("Inicio reads the first page of the pieces, and says that there are more", async () => {
  const studio = (more) => ({ schema_version: "nexo-estudio.v1", pending: [], to_review: [], ...more }), read = async (mine, all) => (await homeReads({ data: { can: ["approve"], sources: ["pieces"] }, pages: { studio: "/p/" }, read: async (url) => (url.endsWith("mine=1") ? studio(mine) : studio(all)) }).sources.pieces()).more;
  assert.deepEqual([await read(), await read({ next_cursor: { pending: "c" } }), await read({}, { next_cursor: { to_review: "c" } })], [[], [{ id: "pieces", href: "/p/" }], [{ id: "pieces", href: "/p/" }]]);
});
