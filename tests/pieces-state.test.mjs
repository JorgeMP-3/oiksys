// What Piezas remembers and what it sends: nothing leaves the list before the server says yes, several are approved in one
// request that answers piece by piece, a figure is never more than what was read, and each read has its own permission.
import assert from "node:assert/strict";
import { test } from "node:test";
import P from "../public/_frame/v1/es-pieces.js";
import { groupsOf } from "../public/_frame/v1/pieces-model.js";
import { createPieces } from "../public/_frame/v1/pieces-state.js";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, TODAY = "2026-12-25", ANA = uuid(901), LUIS = uuid(902);
const person = (id, display_name) => ({ id, display_name }), approval = (n) => ({ project_id: uuid(1), work_item_id: uuid(n + 100), execution_id: uuid(n), expected_review_version: 0, expected_issue_revision: "2026-12-01T00:00:00Z", artifact_sha256: "a".repeat(64) });
const format = (n, more = {}) => ({ what: "format", work_item: { id: `p${n}`, name: `Formato ${n}` }, assignees: [person(ANA, "Ana")], can: ["approve", "changes"], approval: approval(n), ...more });
const studio = (more = {}) => ({ schema_version: "nexo-estudio.v1", next_cursor: {}, performance: [], pending: [{ work_item: { id: "p9", name: "Un cartel" }, phase: "producing", due_date: "2026-12-20", assignees: [person(LUIS, "Luis")] }],
  to_review: [format(1), format(2), format(3), format(4, { blocked: "author", can: [] }), { what: "proposal", work_item: { id: "p5", name: "Propuesta" }, approval: approval(5) }], ...more });
const approved = (...results) => ({ status: 200, body: { schema_version: "nexo-format-approvals.v1", request_id: "r", results } }), yes = (n) => ({ execution_id: uuid(n), status: "approved", review_version: 1 }), no = (n, code) => ({ execution_id: uuid(n), error: { code } });
const failure = (status, code) => Object.assign(new Error(code ?? "http"), { status, code });

async function setup({ search = "", answers = [], sees = {}, studios = [studio()], paids = [{ schema_version: "nexo-paid.v1", ready_to_publish: { items: [{ work_item: { id: "p7", name: "Lista" }, approved_at: "2026-12-24T10:00:00Z" }] }, next_cursor: {} }] } = {}) {
  let query = search;
  const asked = [], sent = [], kept = new Map(), take = (list) => { const one = list.length > 1 ? list.shift() : list[0]; if (one instanceof Error) throw one; return one; }, may = { studio: true, paid: true, approves: true, ...sees };
  const pieces = createPieces({ me: ANA, sees: may, today: () => TODAY, uuid: () => "r", reads: { studio: async (q) => { asked.push(["studio", q]); return typeof studios === "function" ? studios(q) : take(studios); }, paid: async (q) => { asked.push(["paid", q]); return take(paids); } },
    send: async (url, body) => { sent.push([url, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; },
    group: (lists, today) => groupsOf(lists, { today, link: () => null, words: P, approves: may.approves }),
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) } });
  await pieces.start();
  return { pieces, asked, sent, kept, query: () => query, titles: (step) => pieces.groups().find((group) => group.key === step)?.rows.map((row) => row.title) };
}

test("each piece is in its step, what this person can decide goes first, and only a deadline makes it late", async () => {
  const { pieces, titles } = await setup();
  assert.deepEqual(pieces.groups().map((group) => [group.key, group.count]), [["review", { bound: "exact", n: 5 }], ["doing", { bound: "exact", n: 1 }], ["todo", { bound: "exact", n: 0 }], ["approved", { bound: "exact", n: 1 }]]);
  assert.deepEqual(titles("review"), ["Formato 1", "Formato 2", "Formato 3", "Formato 4", "Propuesta"]);
  assert.deepEqual(pieces.approvable().map((row) => row.id), [1, 2, 3].map(uuid), "neither what I made nor a proposal");
  assert.equal(pieces.groups()[1].rows[0].late, true);
});

test("approving one sends its version, waits for the yes and goes to the next", async () => {
  const { pieces, sent, query, titles } = await setup({ answers: [approved(yes(1))], studios: [studio(), studio(), studio({ to_review: [format(2), format(3)] })] });
  pieces.go({ open: uuid(1) });
  const doing = pieces.act("approve", uuid(1));
  assert.deepEqual([titles("review").length, pieces.state().busy.has(uuid(1))], [5, true]);
  assert.equal(await doing, true);
  assert.deepEqual(sent, [["/api/sections/studio/format-approvals", { request_id: "r", items: [approval(1)] }]]);
  assert.deepEqual([titles("review")[0], pieces.state().open, new URLSearchParams(query()).get("abre")], ["Formato 2", uuid(2), new URLSearchParams(pieces.href({ open: uuid(2) })).get("abre")]);
});

test("several are one request, at most twenty, and each one that fails stays with its reason", async () => {
  const { pieces, sent, titles } = await setup({ search: "?aprobar=1", answers: [approved(yes(1), no(2, "unresolved_annotations"), no(3, "insufficient_scope"))] });
  pieces.markAll();
  assert.equal(pieces.state().marked.size, 3);
  await pieces.approveMarked();
  assert.deepEqual(sent.map(([url, body]) => [url, body.items.map((one) => one.execution_id)]), [["/api/sections/studio/format-approvals", [1, 2, 3].map(uuid)]]);
  assert.deepEqual([...pieces.state().problems].map(([key, problem]) => [key, problem.kind]), [[uuid(2), "annotations"], [uuid(3), "denied"]]);
  assert.deepEqual([pieces.state().done.many, pieces.state().done.left, pieces.state().sheet], [1, 2, true]);
  assert.ok(!titles("review").includes("Formato 1"));
  const many = await setup({ studios: [studio({ to_review: Array.from({ length: 25 }, (_, i) => format(i + 1)) })] });
  many.pieces.markAll();
  many.pieces.mark(uuid(25));
  assert.equal(many.pieces.state().marked.size, 20);
});

test("an answer that never came is not sent again: the lists are read, and what they say is said", async () => {
  const still = await setup();
  assert.equal(await still.pieces.act("approve", uuid(1)), false);
  assert.equal(still.pieces.state().problems.get(uuid(1)).kind, "unknown");
  await still.pieces.check(uuid(1));
  assert.deepEqual([still.pieces.state().problems.get(uuid(1)).kind, still.sent.length], ["down", 1], "it was not saved: now it can be sent again");
  const gone = await setup({ studios: [studio(), studio({ to_review: [format(2)] })] });
  await gone.pieces.act("approve", uuid(1));
  await gone.pieces.check(uuid(1));
  assert.deepEqual([gone.pieces.state().problems.size, gone.pieces.state().done.title, gone.sent.length], [0, "Formato 1", 1]);
});

test("a piece whose answer never came is not marked nor sent again before checking, alone or with others", async () => {
  const { pieces, sent } = await setup({ search: "?aprobar=1", answers: [null, approved(yes(3))] }), marked = () => [...pieces.state().marked], problem = (n) => pieces.state().problems.get(uuid(n))?.kind;
  pieces.mark(uuid(1));
  pieces.mark(uuid(2));
  await pieces.approveMarked();
  assert.deepEqual([problem(1), problem(2), marked()], ["unknown", "unknown", []]);
  pieces.mark(uuid(1));
  assert.deepEqual([marked(), problem(1)], [[], "unknown"], "one by one");
  pieces.markAll();
  assert.deepEqual(marked(), [uuid(3)], "nor with the rest");
  await pieces.approveMarked();
  assert.deepEqual([sent.map(([, body]) => body.items.map((one) => one.execution_id)), problem(1), problem(2)], [[[uuid(1), uuid(2)], [uuid(3)]], "unknown", "unknown"], "approving another one does not forget them");
  pieces.go({ sheet: false });
  assert.equal(problem(1), "unknown", "nor going back to the list");
  await pieces.act("approve", uuid(1));
  assert.deepEqual([sent.length, problem(1), problem(2)], [2, "down", "down"], "it is looked at first, and the lists say that it was not saved");
  pieces.go({ sheet: true });
  pieces.mark(uuid(1));
  assert.deepEqual(marked(), [uuid(1)]);
});

test("a draft is kept until the changes are asked for", async () => {
  const { pieces, kept, sent } = await setup({ answers: [{ status: 503, body: null }, { status: 200, body: {} }] });
  pieces.draft(uuid(2), "No se lee");
  assert.equal(await pieces.act("changes", uuid(2), { text: "No se lee" }), false);
  assert.equal(kept.get(uuid(2)), "No se lee");
  assert.equal(await pieces.act("changes", uuid(2), { text: "No se lee" }), true);
  assert.deepEqual([kept.size, sent[1]], [0, [`/api/work/v1/pieces/${uuid(2)}/changes`, { approval: approval(2), text: "No se lee" }]]);
});

test("the filters live in the address, the last read wins, and Back asks again for what it says", async () => {
  const { pieces, asked, query } = await setup({ search: `?persona=${LUIS}` });
  assert.equal(new URLSearchParams(asked[0][1]).get("assignee_ids"), LUIS);
  pieces.filter({ who: "1" });
  assert.equal(new URLSearchParams(query()).get("mias"), "1");
  assert.equal(new URLSearchParams(asked.filter(([id]) => id === "studio").at(-1)[1]).get("mine"), "1");
  assert.equal(pieces.chooseDates({ from: "2020-01-01", to: "2026-01-01" }), false, "more than 180 days is not asked");
});

test("the own days begin as the period that was set", async () => {
  const { pieces } = await setup(), dates = () => { const { from, to } = pieces.state().filters; return [pieces.period(), from, to]; };
  pieces.choosePeriod("own");
  assert.deepEqual(dates(), ["own", "2026-11-26", TODAY]);
  pieces.choosePeriod("90");
  const [, ...three] = dates();
  pieces.choosePeriod("own");
  assert.deepEqual(dates(), ["own", ...three]);
  pieces.choosePeriod("30");
  assert.deepEqual(dates(), ["30", "", ""], "the 30 days are the ones of the server");
});

test("a count is a minimum while its list has more pages, and the next one is added", async () => {
  const { pieces, asked, titles } = await setup({ studios: [studio({ next_cursor: { to_review: "c2" } }), studio(), studio({ to_review: [format(6)] })] });
  assert.deepEqual(pieces.groups()[0].count, { bound: "atLeast", n: 5 });
  assert.notEqual(pieces.groups()[1].count.bound, "exact", "what is in progress may already be in review, further down");
  await new Promise(setImmediate);
  await pieces.more("review");
  assert.equal(new URLSearchParams(asked.at(-1)[1]).get("cursor_to_review"), "c2");
  assert.ok(titles("review").includes("Formato 6"));
});

test("each part has its own permission, and what fails is not an empty list", async () => {
  const paid = await setup({ sees: { studio: false, approves: false } });
  assert.deepEqual([paid.asked.map(([id]) => id), paid.pieces.groups().map((group) => group.key)], [["paid"], ["approved"]]);
  const none = await setup({ sees: { studio: false, paid: false } });
  assert.deepEqual([none.asked.length, none.pieces.state().flow.kind], [0, "denied"]);
  const own = await setup({ sees: { paid: false } });
  assert.deepEqual([own.asked.some(([id]) => id === "paid"), own.pieces.groups().some((group) => group.key === "approved")], [false, false]);
  const half = await setup({ paids: [failure(503)] });
  assert.equal(half.pieces.groups().at(-1).state, "down");
  assert.ok(!(await setup({ paids: [failure(403)] })).pieces.groups().some((group) => group.key === "approved"), "a refused column is not there");
  for (const [error, kind] of [[failure(403), "denied"], [failure(503), "down"], [failure(409, "plane_link_required"), "link"]]) assert.equal((await setup({ studios: [error] })).pieces.state().flow.kind, kind);
  const watching = await setup({ sees: { approves: false } });
  assert.equal(watching.pieces.approvable().length, 0);
});

test("an approval is taken back only where the server says until when, and only the version that is seen is approved", async () => {
  const until = "2099-01-01T00:00:00Z", first = { n: 1, at: "2026-12-24T10:00:00Z" };
  const { pieces, sent, titles } = await setup({ search: "?aprobar=1", answers: [approved({ ...yes(1), undo_until: until }, yes(2)), { status: 200, body: {} }], studios: [studio({ to_review: [format(1), format(2), format(3, { news: [{ kind: "message", from: "x", text: "Otra música", at: until }] })] })] });
  pieces.markAll();
  assert.deepEqual([...pieces.state().marked], [uuid(1), uuid(2)], "what has something new is looked at, not marked with the rest");
  await pieces.approveMarked();
  assert.deepEqual(pieces.state().done.undo, [uuid(1)]);
  await pieces.undo();
  assert.deepEqual([sent[1], pieces.state().done.action, titles("review").length], [[`/api/work/v1/pieces/${uuid(1)}/undo`, {}], "undo", 3]);
  const late = await setup({ answers: [approved({ ...yes(1), undo_until: until }), { status: 409, body: null }] });
  await late.pieces.act("approve", uuid(1));
  await late.pieces.undo();
  assert.deepEqual([late.pieces.state().done.action, late.pieces.state().done.problem.kind, late.pieces.state().done.undo], ["approve", "taken", []]);

  const newer = await setup({ answers: [approved(yes(1))], studios: [studio({ to_review: [format(1, { version: first })] }), studio({ to_review: [format(1, { version: { n: 2, at: until } })] })] });
  newer.pieces.go({ open: uuid(1) });
  assert.equal(newer.pieces.shown().row.version.n, 1);
  await newer.pieces.retry();
  assert.deepEqual([newer.pieces.shown().row.version.n, newer.pieces.shown().newer.n], [1, 2], "it does not change under the eyes");
  assert.deepEqual([await newer.pieces.act("approve", uuid(1)), newer.sent.length], [false, 0]);
  newer.pieces.newest(uuid(1));
  assert.equal(newer.pieces.shown().row.version.n, 2);
  assert.equal(await newer.pieces.act("approve", uuid(1)), true);
});

// ── What the page before did, and what an old address asks for ────────────────────────────────────────────────────
// Each page by its cursor: the list, the team and a search read them at the same time.
const paged = (pages) => (query) => { const one = pages[new URLSearchParams(query).get("cursor_to_review") ?? ""]; if (one instanceof Error) throw one; return one; };
const settled = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };
const paidPage = (items, cursor) => ({ schema_version: "nexo-paid.v1", ready_to_publish: { items }, next_cursor: cursor ? { ready_to_publish: cursor } : {} });

test("an address that asks for what this person has not opens what they have", async () => {
  for (const search of ["?vista=equipo", "?vista=rendimiento", "?paso=revision", "?aprobar=1", "?tipo=video"]) {
    const { pieces, asked } = await setup({ search, sees: { studio: false, approves: false } }), { view, step, sheet, flow } = pieces.state();
    assert.deepEqual([view, step, sheet, flow.kind, flow.chosen, asked.map(([id]) => id)], ["flow", "", false, "ready", false, ["paid"]], search);
  }
  assert.equal((await setup({ search: "?paso=publicar", sees: { paid: false } })).pieces.state().step, "", "there is no such step for them");
  assert.equal((await setup({ search: "?paso=publicar", paids: [failure(403)] })).pieces.state().step, "", "nor when the server takes it away");
  assert.equal((await setup({ search: "?paso=publicar", paids: [failure(503)] })).pieces.state().step, "approved", "one that fails is there, and says so");
  assert.equal((await setup({ search: "?aprobar=1", sees: { approves: false } })).pieces.state().sheet, false);
  const { pieces, asked } = await setup({ search: `?persona=${ANA}` });
  assert.deepEqual([pieces.state().filters.who, new URLSearchParams(asked[0][1]).get("mine")], ["1", "1"], "a link to oneself is «Mías»");
  pieces.go({ filters: { who: ANA } });
  assert.equal(pieces.state().filters.who, "1", "and so is oneself in Equipo");
});

test("half a period, or one that no read takes, is not asked for", async () => {
  for (const search of ["?desde=2026-12-01", "?desde=2026-01-01&hasta=2026-12-01", "?desde=2026-12-10&hasta=2026-12-01"]) {
    const { asked, pieces } = await setup({ search });
    assert.deepEqual([asked[0], pieces.state().flow.chosen], [["studio", ""], false], search);
  }
});

test("a piece that an address opens is looked for further down before anything is said of it", async () => {
  const search = "?abre=" + uuid(8), first = studio({ next_cursor: { to_review: "c2" } });
  const deep = await setup({ search, studios: paged({ "": first, c2: studio({ to_review: [format(6)], next_cursor: { to_review: "c3" } }), c3: studio({ to_review: [format(8)] }) }) });
  assert.equal(deep.pieces.astray(), "looking");
  await settled();
  assert.deepEqual([deep.pieces.shown().row?.title, deep.pieces.astray()], ["Formato 8", null]);
  const gone = await setup({ search });
  await settled();
  assert.equal(gone.pieces.astray(), "gone", "all the lists are whole, and it is in none");
  const filtered = await setup({ search: search + "&mias=1" });
  await settled();
  assert.equal(filtered.pieces.astray(), "filtered");
  const half = await setup({ search, paids: [failure(503)] });
  await settled();
  assert.equal(half.pieces.astray(), "unread", "a list that did not answer may have it");
  const long = await setup({ search, studios: (query) => studio({ next_cursor: { to_review: `c${Number(/to_review=c(\d+)/.exec(query)?.[1] ?? 1) + 1}` } }) });
  await settled();
  assert.equal(long.pieces.astray(), "unread");
  const read = long.asked.length;
  await settled();
  assert.equal(long.asked.length, read, "it does not read for ever");
});

test("a search that a failed read cuts goes on: it never stays looking", async () => {
  let down = false;
  const { pieces } = await setup({ search: "?abre=" + uuid(8), sees: { paid: false }, studios: (query) => { if (down && !query.includes("cursor_")) throw failure(503); return query.includes("cursor_to_review") ? studio({ to_review: [format(6)] }) : studio({ next_cursor: { to_review: "c2" } }); } });
  assert.equal(pieces.astray(), "looking");
  down = true;
  const now = Date.now;
  Date.now = () => now() + 30_000;
  try { await pieces.fresh(); } finally { Date.now = now; }
  await settled();
  assert.equal(pieces.astray(), "gone");
});

test("reading again keeps the pages that were on screen, and what failed leaves them as they were", async () => {
  const pages = { "": studio({ next_cursor: { to_review: "c2" } }), c2: studio({ to_review: [format(6)] }) };
  const { pieces, titles } = await setup({ sees: { paid: false }, studios: paged(pages) });
  await settled();
  await pieces.more("review");
  assert.equal(pieces.state().focus.key, pieces.groups()[0].rows.find((row) => row.title === "Formato 6").key, "the focus goes to the first that has arrived");
  await pieces.fresh(true);
  assert.ok(titles("review").includes("Formato 6"), "it was further down, and it is still there");
  pages.c2 = failure(503);
  await pieces.act("approve", uuid(1));
  await pieces.check(uuid(1));
  assert.deepEqual([titles("review").includes("Formato 6"), pieces.state().problems.get(uuid(1)).kind], [true, "unknown"], "half a read says nothing");
});

test("coming back takes away what may not be read any more, and keeps what only failed", async () => {
  const back = async (error, sure = false) => {
    const { pieces } = await setup({ sees: { paid: false }, studios: [studio(), error] });
    await settled();
    const now = Date.now;
    Date.now = () => now() + 30_000;
    try { await pieces.fresh(sure); } finally { Date.now = now; }
    return pieces.state().flow.kind;
  };
  assert.equal(await back(failure(403)), "denied");
  assert.equal(await back(failure(409, "plane_link_required")), "link");
  assert.equal(await back(failure(503)), "ready", "what was on screen is still theirs");
  assert.equal(await back(failure(503), true), "down", "nothing stays that could not be read again");
  const { pieces, asked } = await setup(), before = asked.length;
  await pieces.fresh();
  assert.equal(asked.length, before, "not again at once");
});

test("who made it, or may not any more, is not asked twice", async () => {
  const { pieces, sent } = await setup({ search: "?aprobar=1", answers: [approved(yes(1), no(2, "author_cannot_approve"), no(3, "insufficient_scope"))], studios: [studio(), studio({ to_review: [format(2), format(3)] })] });
  pieces.markAll();
  await pieces.approveMarked();
  await settled();
  assert.deepEqual([pieces.approvable().length, pieces.find(uuid(2)).blocked, sent.length], [0, "author", 1]);
  assert.deepEqual(pieces.forSheet().map((row) => row.id), [uuid(2), uuid(3)], "they are still there, with the reason");
  pieces.mark(uuid(2));
  assert.equal(pieces.state().marked.size, 0);
});

test("an approval that Plane did not answer may be saved, and one that is refused is not", async () => {
  const kind = async (answer) => { const { pieces } = await setup({ answers: [answer] }); await pieces.act("approve", uuid(1)); return pieces.state().problems.get(uuid(1)).kind; };
  assert.equal(await kind({ status: 503, body: { error: { code: "approval_unavailable" } } }), "unknown");
  assert.equal(await kind({ status: 504, body: null }), "unknown", "a proxy says nothing of it");
  assert.equal(await kind({ status: 503, body: { error: { code: "section_unavailable" } } }), "down");
  assert.equal(await kind({ status: 429, body: { error: { code: "rate_limited" } } }), "down");
});

test("checking says what each one is now: approved, still waiting, or not there", async () => {
  const lost = async (studios, paids) => { const own = await setup({ search: "?aprobar=1", sees: { paid: Boolean(paids) }, studios: [studio(), ...studios], ...(paids ? { paids } : {}) }); own.pieces.markAll(); await own.pieces.approveMarked(); await own.pieces.check(uuid(1)); return own.pieces.state(); };
  const none = paidPage([]), saved = await lost([studio({ to_review: [format(3)] })], [none, paidPage([{ work_item: { id: "p1", name: "Formato 1" } }, { work_item: { id: "p2", name: "Formato 2" } }])]);
  assert.deepEqual([saved.done.action, saved.done.many, [...saved.problems].map(([key, one]) => [key, one.kind])], ["approve", 2, [[uuid(3), "down"]]], "one read answers for all");
  assert.equal((await lost([studio({ to_review: [format(2), format(3)] })], [none])).done.action, "left", "somebody may have sent it back: it is not said to be approved");
});

test("a piece with several adverts keeps all of them, and a late answer is not of another filter", async () => {
  const advert = (id, name) => ({ work_item: { id: "p1", name: "Pieza" }, ad: { id, name }, metrics: { spend: 1 } });
  const { pieces } = await setup({ search: "?vista=rendimiento", studios: [studio({ performance: [advert("a1"), advert("a2")], next_cursor: { performance: "c2" } }), studio({ performance: [advert("a3")] })] });
  await pieces.morePerformance();
  assert.deepEqual(pieces.state().performance.items.map((item) => item.ad.id), ["a1", "a2", "a3"]);
  const waits = [], slow = createPieces({ me: ANA, sees: { studio: true, paid: false, approves: false }, today: () => TODAY, send: async () => {}, group: () => [], address: { search: () => "?vista=rendimiento", push() {}, replace() {} }, reads: { studio: () => new Promise((done) => waits.push(done)) } });
  slow.start();
  slow.filter({ who: "1" });
  waits[1](studio({ performance: [advert("mine")] }));
  await settled();
  waits[0](studio({ performance: [advert("everybody")] }));
  await settled();
  assert.deepEqual(slow.state().performance.items.map((item) => item.ad.id), ["mine"]);
});

test("the clients to choose from are also the ones of the pieces that have been read", async () => {
  const { pieces } = await setup({ studios: [studio({ pending: [{ work_item: { id: "p9", name: "Un cartel" }, phase: "producing", project: { id: uuid(1), identifier: "LUNA", name: "Luna" } }] })] });
  assert.deepEqual([...pieces.state().clients], [[uuid(1), "Luna"]]);
});

test("a filter that is changed in another view is also of the list when they go back to it", async () => {
  const { pieces, asked } = await setup(), last = () => new URLSearchParams(asked.filter(([id]) => id === "studio").at(-1)[1]).get("mine"), much = () => asked.length;
  pieces.go({ view: "performance" });
  await settled();
  pieces.filter({ who: "1" });
  await settled();
  const before = much();
  pieces.go({ view: "flow" });
  await settled();
  assert.deepEqual([last(), much() - before], ["1", 2], "the lists are asked for again, with it");
  pieces.go({ view: "performance" });
  await settled();
  const same = much();
  pieces.go({ view: "flow" });
  assert.equal(much(), same, "with the same filters they are not read again");
});
