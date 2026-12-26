// Estudio › Piezas as the flow of a piece: the model, without DOM. Which column a piece is in, how true
// each count is, what a card says and how a link opens the page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ES from "../public/_frame/v1/es.js";
import P from "../public/_frame/v1/es-pieces.js";
import { COLUMNS, SECTION, SOURCE, addPage, cardOf, clientsIn, columnOfPhase, emptyList, filtersOf, flowOf, groupsOf, onePeriod, opening, performanceRows, pieceAddress, queries } from "../public/_frame/v1/pieces-model.js";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const labels = { ...ES.dept.labels, ...ES.dept.studio.labels };
const link = (href) => (typeof href === "string" && href.startsWith("/demo/") ? "https://plane.example" + href : null);
const context = { today: "2026-11-17", link, labels, projects: [{ id: uuid(900), name: "Prueba Textil", identifier: "PRU" }] };
const work = (n, name = `Pieza ${n}`) => ({ id: uuid(n), key: `PRU-${n}`, name, href: `/demo/browse/PRU-${n}/` });
const pending = (n, phase, extra = {}) => ({ work_item: work(n), project: { id: uuid(900), identifier: "PRU" }, kind: "design", phase, assignees: [], due_date: null, ...extra });
const whole = (rows, cursor = null) => addPage(emptyList(), rows, cursor);
const flow = (lists) => Object.fromEntries(flowOf(lists, context).map((column) => [column.key, column]));

test("the columns follow the path of the piece and each one knows which list it comes from", () => {
  assert.deepEqual(COLUMNS, ["todo", "doing", "review", "approved"]);
  assert.deepEqual(COLUMNS.map((key) => [SOURCE[key], SECTION[SOURCE[key]]]), [["pending", "studio"], ["pending", "studio"], ["to_review", "studio"], ["ready_to_publish", "paid"]]);
  // The five phases that `pending` gives (Plane), and one the page does not know: open work, under
  // way.
  assert.deepEqual(["briefing", "needs_information", "ready_for_design", "producing", "needs_attention", "otra", undefined].map(columnOfPhase),
    ["todo", "todo", "todo", "doing", "doing", "doing", "doing"]);
});

test("each piece goes to its column, and the one that waits for review is not repeated under way", () => {
  const lists = {
    pending: whole([pending(1, "briefing"), pending(2, "needs_information"), pending(3, "ready_for_design"), pending(4, "producing"), pending(5, "needs_attention"), pending(6, "producing")]),
    // Piece 6 waits for review: Plane gives it also in `pending` as «producing».
    review: whole([{ work_item: work(6), what: "proposal", since: "2026-11-10T09:00:00+00:00", reviewers: [{ id: uuid(70), display_name: "Carlos" }], href: "/demo/browse/PRU-6/" }]),
    approved: whole({ items: [{ work_item: work(7), approved_at: "2026-11-12T10:00:00+00:00", formats: ["1080x1080", "1080x1920"] }] }),
  };
  const columns = flowOf(lists, context);
  assert.deepEqual(columns.map((column) => [column.key, column.cards.map((card) => card.name)]),
    [["todo", ["Pieza 1", "Pieza 2", "Pieza 3"]], ["doing", ["Pieza 4", "Pieza 5"]], ["review", ["Pieza 6"]], ["approved", ["Pieza 7"]]]);
  assert.deepEqual(columns.map((column) => [column.state, column.count, column.more]), Array(2).fill(["ready", { n: 3, bound: "exact" }, false]).map((row, i) => (i ? ["ready", { n: 2, bound: "exact" }, false] : row))
    .concat([["ready", { n: 1, bound: "exact" }, false], ["ready", { n: 1, bound: "exact" }, false]]));
});

test("a count is whole, «al menos» while its list has more pages, or only what is in view", () => {
  const rows = [pending(1, "briefing"), pending(2, "producing")];
  const review = { work_item: work(2), what: "final_package", since: "2026-11-10T09:00:00+00:00", reviewers: [] };
  // Everything read: whole.
  assert.deepEqual(Object.values(flow({ pending: whole(rows), review: whole([]), approved: whole([]) })).map((c) => c.count.bound), ["exact", "exact", "exact", "exact"]);
  // `pending` has more pages: its two columns are a floor, and both offer «Ver más».
  const more = flow({ pending: whole(rows, "c2"), review: whole([]), approved: whole([], "c9") });
  assert.deepEqual([more.todo.count, more.doing.count, more.review.count, more.approved.count],
    [{ n: 1, bound: "atLeast" }, { n: 1, bound: "atLeast" }, { n: 0, bound: "exact" }, { n: 0, bound: "atLeast" }]);
  assert.deepEqual([more.todo.more, more.doing.more, more.review.more, more.approved.more], [true, true, false, true]);
  // `to_review` has more pages: some piece of «en curso» may be in review without the page knowing. Neither whole nor a
  // floor: what is in view. «Por hacer» does not depend on that.
  const partial = flow({ pending: whole(rows), review: whole([review], "c2"), approved: null });
  assert.deepEqual([partial.todo.count, partial.doing.count, partial.review.count], [{ n: 1, bound: "exact" }, { n: 0, bound: "inView" }, { n: 1, bound: "atLeast" }]);
  // The same if the review has not arrived: the column says so and «en curso» does not claim to be whole.
  const down = flow({ pending: whole(rows), review: whole(undefined), approved: null });
  assert.deepEqual([down.review.state, down.review.count, down.doing.count], ["down", null, { n: 1, bound: "inView" }]);
  // The words of the count.
  assert.deepEqual(["exact", "atLeast", "inView"].map((bound) => ES.dept.studio.count[bound](3)), ["3", "al menos 3", "3 a la vista"]);
});

test("whoever cannot read Paid Media does not have the column of approved ones; if its read fails, the column says so", () => {
  const lists = { pending: whole([]), review: whole([]) };
  assert.deepEqual(flowOf({ ...lists, approved: null }, context).map((column) => column.key), ["todo", "doing", "review"]);
  const down = flowOf({ ...lists, approved: whole(null) }, context).at(-1);
  assert.deepEqual([down.key, down.state, down.cards, down.count], ["approved", "down", [], null]);
});

test("one more page is added to the list without repeating pieces; if it does not arrive, what there was stays", () => {
  const first = whole([pending(1, "briefing"), pending(2, "briefing")], "c2");
  const second = addPage(first, [pending(2, "briefing"), pending(3, "producing")], null);
  assert.deepEqual([second.rows.map((row) => row.work_item.name), second.cursor, second.down], [["Pieza 1", "Pieza 2", "Pieza 3"], null, false]);
  // Several formats of the same piece are different rows of the review.
  const format = (n) => ({ work_item: work(5), what: "format", approval: { execution_id: uuid(n) } });
  assert.equal(addPage(whole([format(1)]), [format(1), format(2)], null).rows.length, 2);
  // A page that does not arrive: the list keeps its rows and its cursor, to be able to ask for it again.
  assert.equal(addPage(first, { error: { code: "x" } }, null), first);
  // The first one that does not arrive is not an empty list.
  assert.deepEqual(addPage(emptyList(), undefined, "c2"), { rows: [], cursor: null, down: true });
  assert.deepEqual(addPage(emptyList(), { state: "unavailable", items: [] }), { rows: [], cursor: null, down: true });
});

test("the card: name, client, kind, who has it and the date, with the delay said in words", () => {
  const item = pending(1, "needs_information", { kind: "video", due_date: "2026-11-14", assignees: [{ id: uuid(50), display_name: "Ana" }, { id: uuid(51), display_name: "Bea" }] });
  const card = cardOf("todo", item, context);
  assert.deepEqual([card.name, card.href, card.client, card.kind, card.step, card.who], ["Pieza 1", "https://plane.example/demo/browse/PRU-1/", "Prueba Textil", "Vídeo", "Falta información", "La lleva: Ana, Bea"]);
  assert.deepEqual(card.due, { iso: "2026-11-14", late: true, text: "Con retraso: vencía el 14 nov 2026" });
  // Today is not late, and tomorrow is not either.
  assert.deepEqual(cardOf("doing", { ...item, due_date: "2026-11-17" }, context).due, { iso: "2026-11-17", late: false, text: "Entrega: 17 nov 2026" });
  assert.equal(cardOf("doing", { ...item, due_date: "2026-11-18" }, context).due.late, false);
  // With no date and nobody: it is said, not kept quiet.
  const bare = cardOf("todo", pending(2, "briefing"), context);
  assert.deepEqual([bare.due, bare.who, bare.kind, bare.step], [{ iso: null, late: false, text: "Sin fecha de entrega" }, "Sin asignar", "Diseño", "Briefing"]);
  // A client that is not among the projects of the session: their identifier; a link from outside is not linked.
  const other = cardOf("doing", { work_item: { id: uuid(9), key: "NORTE-12", href: "https://otro.example/x" }, phase: "rara" }, context);
  assert.deepEqual([other.name, other.href, other.client, other.step, other.who, other.due], ["Sin título", null, "NORTE", "Trabajo abierto", null, null]);
});

test("in review and approved: what their read brings, and of the piece what `pending` already said", () => {
  const piece = pending(6, "producing", { kind: "video", due_date: "2026-11-01", assignees: [{ id: uuid(50), display_name: "Ana" }] });
  const row = { work_item: work(6), what: "final_package", since: "2026-11-10T09:00:00+00:00", reviewers: [{ id: uuid(70), display_name: "Carlos" }], href: "/demo/browse/PRU-6/" };
  const review = cardOf("review", row, { ...context, piece });
  assert.deepEqual([review.client, review.kind, review.step, review.who, review.reviewers], ["Prueba Textil", "Vídeo", "Paquete final", "La lleva: Ana", "Revisan: Carlos"]);
  assert.deepEqual([review.due.late, review.since], [true, { iso: "2026-11-10", text: "En revisión desde el 10 nov 2026" }]);
  // Without the piece at hand, the card does not invent a type, a person or a date.
  const alone = cardOf("review", row, context);
  assert.deepEqual([alone.kind, alone.who, alone.due, alone.client], [null, null, null, "Prueba Textil"]);
  // flowOf gives the piece to the review card.
  assert.equal(flowOf({ pending: whole([piece]), review: whole([row]), approved: null }, context)[2].cards[0].who, "La lleva: Ana");
  const approved = cardOf("approved", { work_item: work(7), approved_at: "2026-11-12T10:00:00+00:00", formats: ["1080x1080", "1080x1920"] }, context);
  // An approved one is done: even if its row brings a past delivery date, it is not «con retraso».
  assert.equal(cardOf("approved", { work_item: work(7), approved_at: "2026-11-12T10:00:00+00:00", due_date: "2026-11-01" }, context).due, null);
  assert.deepEqual([approved.since, approved.formats, approved.step, approved.due, approved.who], [{ iso: "2026-11-12", text: "Aprobada el 12 nov 2026" }, "1080x1080 · 1080x1920", null, null, null]);
});

test("an approved piece leads to what was delivered, inside Plane and nowhere else", () => {
  const row = (href) => ({ work_item: work(7), approved_at: "2026-11-12T10:00:00+00:00", delivery: { href } });
  const seen = (item) => groupsOf({ pending: null, review: null, approved: whole([item]) }, { today: context.today, link, projects: context.projects, words: P })[0].rows[0].delivery;
  assert.equal(seen(row("/demo/browse/PRU-7/entrega/")), "https://plane.example/demo/browse/PRU-7/entrega/");
  assert.deepEqual([seen(row("https://other.example/")), seen({ work_item: work(7) })], [null, null]);
});

test("inside a column: first what is late, then by date; the review, by what has waited longest", () => {
  const lists = {
    pending: whole([pending(1, "briefing"), pending(2, "briefing", { due_date: "2026-12-01" }), pending(3, "briefing", { due_date: "2026-11-20" }), pending(4, "briefing", { due_date: "2026-11-10" })]),
    review: whole([{ work_item: work(8), what: "proposal", since: "2026-11-15T00:00:00+00:00" }, { work_item: work(9), what: "proposal", since: "2026-11-02T00:00:00+00:00" }]),
    approved: null,
  };
  const columns = flow(lists);
  assert.deepEqual(columns.todo.cards.map((card) => card.name), ["Pieza 4", "Pieza 3", "Pieza 2", "Pieza 1"]);
  assert.deepEqual(columns.review.cards.map((card) => card.name), ["Pieza 9", "Pieza 8"]);
});

test("a link opens the page already filtered: ?mias=1, ?persona=<id> and the second view", () => {
  assert.deepEqual(opening(""), { view: "flow", who: "0" });
  assert.deepEqual(opening("?mias=1"), { view: "flow", who: "1" });
  assert.deepEqual(opening(`?persona=${uuid(50).toUpperCase()}`), { view: "flow", who: uuid(50) });
  assert.deepEqual(opening("?vista=rendimiento&mias=1"), { view: "performance", who: "1" });
  // What is not an identifier does not reach the read; with both, mine win.
  for (const search of ["?persona=x", "?persona=", "?mias=si", "?persona=" + uuid(50) + ",", "?vista=otra"]) assert.deepEqual(opening(search), { view: "flow", who: "0" }, search);
  assert.equal(opening(`?mias=1&persona=${uuid(50)}`).who, "1");
});

test("the filters live in the address: they are read, they are written in one order only and what is not valid does not pass", () => {
  const none = { who: "0", project_id: "", kind: "all", from: "", to: "" };
  assert.deepEqual(filtersOf(""), none);
  assert.equal(pieceAddress("flow", none), "");
  assert.equal(pieceAddress("flow"), "");
  const all = { who: uuid(50), project_id: uuid(900), kind: "video", from: "2026-10-01", to: "2026-10-31" };
  const address = pieceAddress("performance", all);
  assert.equal(address, `?vista=rendimiento&persona=${uuid(50)}&proyecto=${uuid(900)}&tipo=video&desde=2026-10-01&hasta=2026-10-31`);
  // What is written is what is read back, in either view.
  assert.deepEqual([filtersOf(address), opening(address).view], [all, "performance"]);
  assert.deepEqual(filtersOf(pieceAddress("flow", { ...none, who: "1", kind: "design" })), { ...none, who: "1", kind: "design" });
  // Not a project, a kind or a day (also a day that does not exist): the filter stays as the page opens.
  assert.deepEqual(filtersOf("?proyecto=x&tipo=todo&desde=ayer&hasta=2026-02-31"), none);
  assert.equal(pieceAddress("flow", { who: "x", project_id: "1 OR 1", kind: "todo", from: "ayer", to: "2026-02-31" }), "");
  assert.equal(filtersOf(`?proyecto=${uuid(900).toUpperCase()}`).project_id, uuid(900));
});

test("the filters reach each read with their parameters; Paid Media has no kind", () => {
  assert.deepEqual(queries(), { studio: "", paid: "", chosen: false, kind: false });
  assert.deepEqual(queries({ who: "1", project_id: uuid(900), kind: "video" }),
    { studio: `project_id=${uuid(900)}&mine=1&kind=video`, paid: `project_id=${uuid(900)}&mine=1`, chosen: true, kind: true });
  // A person is `assignee_ids`, never together with `mine` (the BFF rejects it).
  assert.deepEqual(queries({ who: uuid(50), from: "2026-10-01", to: "2026-10-31" }),
    { studio: `assignee_ids=${uuid(50)}&from=2026-10-01&to=2026-10-31`, paid: `assignee_ids=${uuid(50)}&from=2026-10-01&to=2026-10-31`, chosen: true, kind: false });
  assert.deepEqual(queries({ who: "0", kind: "all", project_id: "", from: "", to: "" }), queries());
  assert.deepEqual([queries({ kind: "design" }).chosen, queries({ kind: "design" }).paid], [true, ""]);
});

test("on a laptop the columns go in a row of equal widths; only the flow, only on a screen", async () => {
  const css = await readFile(new URL("../public/_frame/v1/frame.css", import.meta.url), "utf8");
  const rule = '.ok .ok-grid[data-ok-dept="studio"]:has(> [data-ok-block="todo"]) { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }';
  // As many columns as there are (three without that of Paid Media), not a fixed four; the second view has no «todo»
  // and goes on with the usual grid.
  assert.ok(css.includes(`@media screen and (min-width: 78rem) {\n  ${rule}\n}`), "the rule of the row is not there, or not inside its screen media query");
  assert.equal(css.split('[data-ok-dept="studio"]').length - 1, 2, "another rule touches the grid of Piezas");
  // In a narrow column, the late notice wraps into two lines instead of going out.
  assert.ok(css.includes('.ok .ok-grid[data-ok-dept="studio"] .ok-badge { white-space: normal; }'));
});

test("only what the server can approve offers it: whole, not blocked, and with its permission", () => {
  const approval = { project_id: uuid(900), work_item_id: uuid(7), execution_id: uuid(70), expected_review_version: 0, expected_issue_revision: "2026-11-01T00:00:00Z", artifact_sha256: "a".repeat(64) };
  const offers = (more) => groupsOf({ pending: emptyList(), review: whole([{ work_item: work(7), what: "format", approval, ...more }]), approved: null }, { today: context.today, link, projects: [], words: P, approves: true })[0].rows[0].actions.includes("approve");
  assert.deepEqual([offers({}), offers({ can: ["approve"] })], [true, true], "Plane does not say `can` yet: the permission of the page is enough");
  assert.equal(offers({ can: [] }), false);
  assert.equal(offers({ blocked: "annotations" }), false);
  // One of these in a request of several stops all of them: it is never sent.
  const { artifact_sha256: _, ...half } = approval;
  assert.equal(offers({ approval: half }), false);
});

test("the filter of whose pieces and who administers have each their words", () => {
  assert.deepEqual([P.who, P.whoRuns], ["De quién", "quien administra"]);
});

test("a client is said by its name, also when the session has not brought its projects", () => {
  const piece = { ...pending(1, "briefing"), project: { id: uuid(900), identifier: "PRU", name: "Luna" } }, own = groupsOf({ pending: whole([piece]), review: emptyList(), approved: null }, { today: context.today, link, projects: [], words: P });
  assert.deepEqual(own.flatMap((group) => group.rows.map((row) => [row.client.name, row.said])), [["Luna", "En briefing"]]);
  assert.deepEqual([...clientsIn({ pending: whole([piece]), review: null, approved: null })], [[uuid(900), "Luna"]]);
});

test("creative performance: a row for each advert, no figure is made up, and the period is said once only when it is one", () => {
  const advert = (from, metrics) => ({ work_item: work(7), period: { from, to: "2026-11-15" }, metrics }), rows = performanceRows([advert("2026-11-01", { spend: "12.5", impressions: 900, leads: 0 }), advert("2026-11-01", {})], { link, words: P });
  assert.equal(new Set(rows.map((row) => row.key)).size, 2, "two adverts of the same piece");
  assert.deepEqual(["spend", "impressions", "leads", "ctr"].map((name) => rows[0][name]), [12.5, 900, 0, null]);
  assert.deepEqual(onePeriod(rows), { from: "2026-11-01", to: "2026-11-15" });
  assert.equal(onePeriod(performanceRows([advert("2026-11-01", {}), advert("2026-10-01", {})], { link, words: P })), null);
  assert.equal(onePeriod([]), null);
  const [one, alone] = performanceRows([{ work_item: work(7), creative: { name: "Vertical" } }, { creative: { name: "Vertical" } }], { link, words: P });
  assert.deepEqual([one.title, one.advert, alone.title, alone.advert], [work(7).name, "Vertical", "Vertical", ""], "which of its adverts it is");
});
