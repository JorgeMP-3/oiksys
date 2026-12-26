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
  const pieces = createPieces({ sees: may, today: () => TODAY, uuid: () => "r", reads: { studio: async (q) => { asked.push(["studio", q]); return take(studios); }, paid: async (q) => { asked.push(["paid", q]); return take(paids); } },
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
