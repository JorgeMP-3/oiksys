// The rows of Inicio, from what each source answers: which button each one may have, and in which list it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, agentRows, applicationRows, byClient, countOf, fitting, flat, fromTray, inboxRows, incomingReader, laterDays, laterOf, listsOf, nextTo, notificationRows, outcomeOf, pieceRows, placed, placeOf, receptionRows, sentRows, signalRows, taskRows, todoNoticeRows, todoRows, MOST } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import PAGES from "../public/_frame/v1/pages.js";
import { approvalsOf } from "../public/format-candidates.js";
import { departmentPage } from "../src/render-frame.mjs";
import { workDemo } from "../deploy/work-demo.mjs";

const link = (href) => (typeof href === "string" ? "https://plane.example" + href : null), now = new Date("2026-12-25T11:00:00Z");
const tasks = (...items) => taskRows({ schema_version: "nexo-plan.v1", items: items.map((own) => ({ source: { section: "hoy" }, title: "Entregar", href: "/demo/1", ...own })) }, { link });
const studio = (...to_review) => ({ schema_version: "nexo-estudio.v1", to_review });
const approvalOf = (execution_id) => ({ project_id: "p", work_item_id: "w", execution_id, expected_review_version: 0, expected_issue_revision: "r", artifact_sha256: "a" });

test("a task opens where it lives, whatever its answer says: OikSys changes nothing in Plane", () => {
  assert.deepEqual(tasks({}, { id: "t1", revision: 1, can: ["done", "assign"] }).map((row) => [row.actions, row.href]), [[["openPlane"], "https://plane.example/demo/1"], [["later", "openPlane"], "https://plane.example/demo/1"]]);
});

test("a piece is decided only by whoever approves, and only with the data of its approval", () => {
  const format = { what: "format", work_item: { name: "Banner", href: "/demo/2" }, project: { name: "Uno" }, approval: approvalOf("e1") }, proposal = { work_item: { name: "Propuesta", href: "/demo/3" }, what: "proposal" };
  assert.deepEqual(pieceRows(studio(format), { link, approves: false }), []);
  assert.deepEqual(pieceRows(studio(format, proposal), { link, approves: true }).map((row) => row.actions), [["review", "approve", "later", "openPlane"], ["openPlane"]], "as Plane answers today");
});

test("a conversation opens in its application, and only at the address of one", () => {
  const id = "rcp_" + "a".repeat(26), talk = (own) => receptionRows({ schema_version: "oiksys.reception.summary.v1", items: [{ id, title: "Hola", href: "/reception/#" + id, ...own }] })[0];
  assert.deepEqual([talk({}).kind, talk({}).actions, talk({}).href], ["decision", ["later", "open"], "/reception/#" + id]);
  for (const href of [null, "https://otro.example/", "/reception/#otra", "javascript:alert(1)"]) assert.equal(talk({ href }).href, null);
});

test("a conversation opens in Recepción, says who passed it on, and a client that is only proposed still waits for somebody", () => {
  const id = "rcp_" + "a1".repeat(13), read = (...items) => receptionRows({ schema_version: "oiksys.reception.summary.v1", pending_total: 40, next_cursor: "c", items: items.map((own, i) => ({ id: "r" + i, channel: "mail", title: "Oferta", unassigned: true, ...own })) });
  const [one] = read({ href: "/reception/#" + id, sender_display: "Ventas", forwarded: true });
  assert.deepEqual([one.href, one.actions, one.context, one.channel], ["/reception/#" + id, ["later", "open"], "Sin cliente · Ventas · Reenviado por el equipo", "Correo"]);
  for (const href of ["https://evil.example/reception/#" + id, "/reception/", "/reception/#rcp_1", null, 7]) assert.equal(read({ href })[0].href, null, String(href));
  const place = (own) => { const [row] = read({ client_name: "Óptica Norte", unassigned: false, ...own }); return [row.kind, row.waits ?? false, row.client.name, row.context]; };
  const proposed = (own) => read({ client_name: "Óptica Norte", unassigned: false, ...own })[0].proposed ?? false;
  assert.deepEqual([proposed({}), proposed({ client: { id: "cl_1", name: "Óptica Norte" } }), proposed({ unassigned: true })], [true, false, false], "its page says it as the list does");
  assert.deepEqual(place({ sender_display: "Ventas" }), ["decision", true, "Óptica Norte", "Propuesta: Óptica Norte · Ventas"]);
  assert.deepEqual(place({ client: { id: "cl_1", name: "Óptica Norte" } }), ["notice", false, "Óptica Norte", "Óptica Norte · Correo"]);
  assert.deepEqual([read({}).total, receptionRows({ schema_version: "oiksys.reception.summary.v1", items: [] }).total, receptionRows({ schema_version: "oiksys.reception.summary.v1", pending_total: "3", items: [] }).total], [40, null, null], "an unknown figure is not zero");
  const [intake] = inboxRows({ schema_version: "nexo-recepcion.v1", total: 3, items: [{ id: "i", channel: "whatsapp", sender: "Perfil", forwarded: true, unassigned: true }] }, { link });
  assert.equal(intake.context, "Sin cliente · Perfil · Reenviado por el equipo");
});

test("a notification of Plane says what has changed, also the ones without a name, and how many there are in all", () => {
  const read = (items, more) => notificationRows({ schema_version: "nexo-notificaciones.v1", href: "/demo/notifications/", items: items.map((own, i) => ({ id: "n" + i, actor: { display_name: "Ana" }, work_item: { key: "DEMO-" + i, name: "Carrusel", href: "/demo/" + i }, ...own })), ...more }, { link });
  const said = (kind, value) => read([{ kind, value }])[0].title;
  // The kinds of nexo-sections-v1.md: each one has its words, and only what is not known is «ha cambiado».
  const kinds = ["mention", "comment", "state", "priority", "assignees", "dates", "created", "name", "description", "labels", "parent", "cycle", "module", "attachment", "link", "estimate"];
  assert.equal(new Set(kinds.map((kind) => said(kind))).size, kinds.length);
  assert.ok(kinds.every((kind) => said(kind) !== said("other")));
  assert.deepEqual([said("state", "En revisión"), said("priority", "urgent"), said("priority", "raro"), said("priority", "constructor"), said("unknown")],
    ["Ana ha movido Carrusel a «En revisión»", "Ana ha cambiado la prioridad de Carrusel a urgente", "Ana ha cambiado la prioridad de Carrusel", "Ana ha cambiado la prioridad de Carrusel", "Ana ha cambiado Carrusel"]);
  const [one, keyed, bare] = read([{ kind: "dates" }, { kind: "dates", work_item: { key: "DEMO-7", href: "/demo/7" } }, { kind: "dates", work_item: {} }]);
  assert.deepEqual([one.code, keyed.title, keyed.href, bare.title, bare.href], ["DEMO-0", "Ana ha cambiado las fechas de DEMO-7", "https://plane.example/demo/7", "Ana ha cambiado las fechas de una pieza", null]);
  assert.deepEqual([read([], { unread: { total: 30, mentions: 4 } }).total, read([], { unread: { mentions: 4 } }).total, read([]).total], [34, 4, null]);
});

test("without Recepción, what waits to be classified comes from Plane, with its older pages; an outage is not covered", async () => {
  const asked = [], intake = (id, next) => ({ schema_version: "nexo-recepcion.v1", next_cursor: { items: next }, items: [{ id, channel: "email", received_at: "2026-12-24T09:00:00Z", title: "Cambio", sender: "Alguien", unassigned: true, project: { name: "Recepción" }, href: "/demo/x/" + id }] });
  const answers = { "/api/sections/inbox": intake("i1", "c 2"), "/api/sections/inbox?cursor_items=c%202": intake("i2", null) };
  const reader = (status) => incomingReader({ link: (href) => href, read: async (url) => { asked.push(url); if (!answers[url]) throw Object.assign(new Error(), { status }); return answers[url]; } });
  const read = reader(404), first = await read(), second = await read(first.next);
  assert.deepEqual([first[0].kind, first[0].context, first[0].actions, first[0].href, second[0].href, second.next], ["decision", "Sin cliente · Alguien", ["openPlane"], "/demo/x/i1", "/demo/x/i2", null]);
  assert.notEqual(first[0].key, second[0].key);
  assert.deepEqual(asked, ["/api/reception/v1/summary", "/api/sections/inbox", "/api/sections/inbox?cursor_items=c%202"]);
  await assert.rejects(reader(503)(), { status: 503 });
});

test("a list that is not the one of the contract is a failure, never an empty list", () => {
  for (const read of [() => taskRows({}, { link }), () => pieceRows({ schema_version: "nexo-estudio.v1" }, { link }), () => receptionRows({ items: [] }), () => notificationRows(null, { link }), () => signalRows({}, {}), () => laterOf({})]) assert.throws(read, { status: 502 });
});

test("work, decisions and signals are yours; what somebody said has arrived", () => {
  const rows = [...tasks(...[["a", "2026-12-24"], ["b", "2026-12-25"], ["c", null], ["d", "2027-02-01"]].map(([id, date]) => ({ id, title: id, date }))), ...pieceRows(studio({ what: "format", work_item: { name: "Banner" }, approval: approvalOf("e") }), { link, approves: true }),
    ...agentRows([{ id: "n1", title: "Listo", created_at: "2026-12-25T08:00:00Z", read: false }, { id: "n2", title: "Visto", created_at: "2026-12-24T08:00:00Z", read: true }])];
  const lists = listsOf(rows, undefined, { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((row) => row.id)]), [["late", ["a"]], ["today", ["b", "e"]], ["later", ["d"]], ["undated", ["c"]]]);
  assert.deepEqual([lists.arrived, lists.seen].map((part) => part.map((row) => row.id)), [["n1"], ["n2"]]);
  assert.equal(countOf(lists), 5);
  assert.equal(nextTo(flat(lists, "mine"), "tasks:a"), "tasks:b");
  assert.equal(nextTo(flat(lists, "mine"), "tasks:c"), "tasks:d", "the last one leaves the focus in the one before");
});

test("what was put off is in its own list until its day, which is of this person and of one row", () => {
  const mark = (id, until, source = "tasks") => ({ source, id, until }), known = laterOf({ schema_version: "oiksys-work.v1", items: [mark("a", "2026-12-28"), mark("b", "2026-12-26"), mark("c", "2026-12-25"), mark("n1", "2026-12-27", "agents"), mark("gone", "2026-12-27"), { source: "tasks", id: "d", until: "pronto" }, { until: "2026-12-27" }, null] });
  const rows = [...tasks(...["a", "b", "c", "d"].map((id) => ({ id, title: id, date: "2026-12-24" }))), ...agentRows([{ id: "n1", title: "Listo", created_at: "2026-12-25T08:00:00Z", read: false }])], lists = listsOf(rows, known, { now });
  assert.deepEqual(flat(lists, "later").map((row) => [row.id, row.until]), [["b", "2026-12-26"], ["n1", "2026-12-27"], ["a", "2026-12-28"]], "the first to come back goes first");
  assert.deepEqual([flat(lists, "mine").map((row) => row.id), lists.arrived, countOf(lists)], [["c", "d"], [], 2], "on its day it is back, and a day that is not one puts nothing off");
  assert.deepEqual(listsOf(rows, known, { now: new Date("2026-12-28T11:00:00Z") }).later, []);
});

test("«Más tarde» offers tomorrow, Monday and a week, and no day twice", () => {
  assert.deepEqual(laterDays(now).map((day) => day.until), ["2026-12-26", "2026-12-28", "2027-01-01"]);
  assert.deepEqual(laterDays(new Date("2026-12-27T11:00:00Z")).map((day) => day.id), ["tomorrow", "week"], "on Sunday, tomorrow is Monday");
  assert.deepEqual(laterDays(new Date("2026-12-28T11:00:00Z")).map((day) => day.until), ["2026-12-29", "2027-01-04"], "on Monday, the next one is in a week");
});

test("only what can be recognised another day is put off, and what is already read is not", () => {
  const offers = [{ id: "o1", name: "Una" }, { name: "Otra" }].map((work_item) => ({ work_item, state: "vencida", active_ads: 1 })), alerts = (...names) => names.map((name) => ({ ad: { name } })), can = (row) => row.actions.includes("later");
  assert.deepEqual(tasks({ id: "t1" }, {}).map(can), [true, false]);
  assert.deepEqual(signalRows({ schema_version: "nexo-paid.v1", offer_alerts: offers, alerts: alerts("A"), ready_to_publish: [{ work_item: { name: "Pieza" } }] }, { offers: "/o", ads: "/a", ready: "/r" }).map(can), [true, false, true, false]);
  const notices = notificationRows({ schema_version: "nexo-notificaciones.v1", items: [{ id: "n1", kind: "dates" }, { kind: "dates" }, { id: "n2", kind: "dates", read: true }] }, { link });
  assert.deepEqual(notices.map(can), [true, false, false]);
  assert.deepEqual(agentRows([{ id: "n1", title: "Listo", read: false }, { id: "n2", title: "Visto", read: true }]).map(can), [true, false]);
  // The adverts that go badly are one row: when there is another one, it is the news of today and not what was put off.
  const [key, same, more] = [["A", "B"], ["B", "A"], ["A", "B", "C"]].map((names) => signalRows({ schema_version: "nexo-paid.v1", alerts: alerts(...names) }, { ads: "/a" })[0].key);
  assert.equal(key, same);
  assert.notEqual(key, more);
});

test("without a place to keep what is put off no row offers it, and nothing is asked", async () => {
  const read = async (url) => (url === "/api/work/v1/later" ? { schema_version: "oiksys-work.v1", items: [{ source: "tasks", id: "t1", until: "2026-12-28" }] } : { schema_version: "nexo-plan.v1", items: [{ id: "t1", title: "Una", source: { section: "hoy" } }], more: true });
  const of = async (can) => { const { sources, later } = homeReads({ data: { can, sources: ["tasks"], workspace: "demo", plane: "https://plane.example" }, read, pages: PAGES }), rows = await sources.tasks(); return [rows[0].actions, rows.more.map(({ id }) => id), later ? [...await later()] : null]; };
  assert.deepEqual(await of([]), [["openPlane"], ["tasks"], null], "what else there is to say of the list stays");
  assert.deepEqual(await of(["later"]), [["later", "openPlane"], ["tasks"], [["tasks:t1", "2026-12-28"]]]);
});

test("an address of Bandeja leads to the view where each of its sections is now", () => {
  assert.deepEqual([["", ""], ["?ver=llegado", ""], ["?ver=otro", "#otra"], ["", "#constructor"]].map((one) => fromTray(...one)), [null, null, null, null], "any other address is not one of them");
  assert.deepEqual([fromTray("?ver=todo"), fromTray("?ver=todo", "#ha-entrado"), fromTray("?ver=todo", "#en-mis-piezas"), fromTray("?ver=todo", "#avisos")],
    [{ view: "arrived", seen: true }, { view: "mine", seen: false }, { view: "arrived", seen: true }, { view: "arrived", seen: true }]);
  assert.equal(addressOf("?ver=todo&x=1", fromTray("?ver=todo", "#ha-entrado")), "?x=1");
});

test("the adverts that go badly are one row, and it says whose each one is", () => {
  const read = (...ads) => signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ads.map(([name, client]) => ({ ad: { name }, value: "sube", client: { id: "cl_" + client, name: client } })) } }, { ads: "/r" });
  const [two, ...none] = read(["Nova", "Uno"], ["Cero", "Dos"]);
  assert.deepEqual([two.client, two.ads.map((ad) => ad.client.name), two.actions, two.href, none], [null, ["Uno", "Dos"], ["see", "later"], "/r", []]);
  assert.equal(read(["Nova", "Uno"], ["Otro", "Uno"])[0].client.name, "Uno");
});

test("a piece is approved from Inicio with the same rule as from Piezas: a format, with its whole approval, and once", () => {
  const approval = approvalOf("e1"), item = (name, own = {}) => ({ what: "format", work_item: { name, href: "/demo/" + name }, approval, ...own });
  const items = [item("formato"), item("propuesta", { what: "proposal", approval: approvalOf("e2") }), item("a medias", { approval: { execution_id: "e3" } }), item("repetida"), item("sin datos", { approval: undefined })];
  const rows = pieceRows({ schema_version: "nexo-estudio.v1", to_review: items }, { link, approves: true });
  assert.deepEqual(rows.map((row) => [row.title, row.actions.includes("approve")]), [["formato", true], ["propuesta", false], ["a medias", false], ["repetida", false], ["sin datos", false]]);
  assert.deepEqual(rows.map((row) => Boolean(row.approval)), approvalsOf(items).map(Boolean));
  assert.ok(rows.every((row) => row.actions.includes("openPlane")), "the rest open where they live");
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length, "two rows are never the same one");
  assert.deepEqual(pieceRows({ schema_version: "nexo-estudio.v1", to_review: items }, { link }), []);
});

test("a signal leads to its own list in Resumen, which opens with the permission of the signal", async () => {
  const answer = { schema_version: "nexo-paid.v1", offer_alerts: { items: [{ work_item: { id: "o1", name: "Oferta" }, state: "vencida", active_ads: 1 }] }, alerts: { items: [{ ad: { name: "Anuncio" } }] }, ready_to_publish: { items: [{ work_item: { name: "Pieza" } }] } };
  const { sources } = homeReads({ data: { sources: ["signals"] }, read: async () => answer, pages: PAGES });
  assert.deepEqual((await sources.signals()).map((row) => [row.source, row.href]), [["offers", "/next/paid-media/#ok-b-offer_alerts"], ["ads", "/next/paid-media/#ok-b-alerts"], ["ready", "/next/paid-media/#ok-b-ready"]]);
  const summary = departmentPage({ site: { installation: {} }, lockup: "", section: "paid" });
  for (const id of ["ready", "alerts", "offer_alerts"]) assert.ok(summary.includes(`id="ok-b-${id}"`), id);
});

test("a to-do has only the buttons the server gives", () => {
  const actions = (own) => todoRows({ schema_version: "oiksys-work.v1", items: [{ id: "d1", title: "Lijar", ...own }] })[0].actions;
  assert.deepEqual([actions({ can: ["done", "assign"] }), actions({ revision: 1, can: ["done", "assign"] })], [["later"], ["done", "later", "assign"]]);
});

test("who finished something is said only when it is known whole, and without a name nobody is made up", () => {
  const say = (outcome) => outcomeOf({ schema_version: "oiksys-work.v1", outcome });
  assert.deepEqual(say({ action: "done", title: "Cartel", by: { id: "u1", name: "Olga" }, at: "2026-12-25T10:30:00Z" }), { title: "Cartel", by: "Olga", by_id: "u1", at: "2026-12-25T10:30:00Z" });
  assert.deepEqual(say({ action: "done", title: "Cartel", by: null, at: null }), { title: "Cartel", by: "", by_id: null, at: null });
  assert.deepEqual([say({ action: "exploded", title: "Cartel" }), say({ action: "done" }), outcomeOf(null)], [null, null, null]);
});

test("what this person gave to others comes last, says who has it, is not counted and cannot be put off", () => {
  const who = { id: "other", name: "Mateo" }, item = (id, own) => ({ id, title: id, due: "2026-12-20", client: { id: "c1", name: "Uno" }, assignee: who, revision: 1, can: ["done", "assign", "edit"], ...own });
  const rows = sentRows({ schema_version: "oiksys-work.v1", items: [item("a"), item("b", { done: true }), item("c", { assignee: null })] }, "me");
  assert.deepEqual(rows.map((one) => [one.id, one.context, one.actions]), [["a", "Uno · Lo lleva Mateo", ["done", "assign", "edit"]]]);
  const lists = listsOf(rows, new Map([["todos:a", "2027-01-01"]]), { now });
  assert.deepEqual([lists.mine.map((group) => group.id), countOf(lists), lists.later.length], [["others"], 0, 0]);
  const back = placed({ ...rows[0], people: [{ id: "me", name: "Lucía" }] }, "me");
  assert.deepEqual([back.sent, back.context, back.actions.includes("later")], [false, "Uno", true]);
});

test("a to-do and the notice that it was given are one thing beside its client, and the notice that it was finished is the only one", () => {
  const client = { id: "cl_1", name: "Uno" }, schema_version = "oiksys-work.v1", item = { id: "d1", title: "Medir", client };
  const said = (items, notices, later = new Map()) => (byClient(listsOf([...todoRows({ schema_version, items }), ...todoNoticeRows({ notices })], later, { now }), [client]).get("cl_1") ?? []).map((one) => [one.place, one.title]);
  const given = { id: "n1", kind: "assigned", from: { name: "Clara" }, item, seen: false, at: null }, finished = { ...given, id: "n2", kind: "completed" };
  assert.deepEqual(said([item], [given]), [["mine", "Medir"]]);
  assert.deepEqual(said([item], [given], new Map([["todos:d1", "2999-01-01"]])), [["later", "Medir"]]);
  assert.deepEqual(said([], [finished]), [["arrived", "Clara ha terminado «Medir»"]]);
});

test("the address says the view and the open row, and keeps what it does not know", () => {
  assert.deepEqual(placeOf(addressOf("?otra=1", { view: "arrived", open: "tasks:t1" })), { view: "arrived", open: "tasks:t1", form: false });
  assert.equal(addressOf("?otra=1&abre=x&ver=llegado", { view: "mine" }), "?otra=1");
  assert.deepEqual([placeOf("?ver=tarde"), placeOf("?ver=otra")], [{ view: "later", open: null, form: false }, { view: "mine", open: null, form: false }]);
});

test("the example agency answers rows that can be drawn, and the workshop has none of its applications", () => {
  const clients = ["Uno", "Dos", "Tres", "Cuatro"].map((name, i) => ({ id: "cl_" + String(i).padStart(26, "0"), name })), ask = (company, path) => workDemo({ company, clients }).answer("GET", new URL(path, "http://localhost"));
  const [, plan] = ask("agency", "/api/sections/plan"), [, pieces] = ask("agency", "/api/sections/studio"), [, talks] = ask("agency", "/api/reception/v1/summary");
  assert.equal(taskRows(plan, { link }).length, 5);
  assert.ok(pieceRows(pieces, { link, approves: true }).every((row) => row.actions.includes("approve")));
  assert.ok(receptionRows(talks).every((row) => row.href));
  for (const path of ["/api/sections/plan", "/api/agentes/v2/notices", "/api/sections/notices"]) assert.equal(ask("workshop", path)[0], 404);
});

test("in the example, what is approved can then be published, and every page counts the same", () => {
  const clients = ["Uno", "Dos", "Tres", "Cuatro"].map((name, i) => ({ id: "cl_" + String(i).padStart(26, "0"), name })), demo = workDemo({ company: "agency", clients }), get = (path) => demo.answer("GET", new URL(path, "http://localhost"))[1];
  const said = () => { const paid = get("/api/sections/paid"), counts = get("/api/sections/notices"); return { ready: paid.ready_to_publish.items.map((one) => one.work_item.name), counted: [counts.ready_to_publish.count, counts.to_review.count], review: get("/api/sections/studio").to_review.length }; };
  const before = said(), [piece] = get("/api/sections/studio").to_review;
  assert.deepEqual(before.counted, [before.ready.length, before.review]);
  const [, answer] = demo.answer("POST", new URL("/api/sections/studio/format-approvals", "http://localhost"), { request_id: "00000000-0000-4000-8000-0000000000aa", items: [piece.approval] });
  assert.equal(answer.results[0].status, "approved");
  const after = said();
  assert.deepEqual([after.ready.includes(piece.work_item.name), after.ready.length, after.review], [true, before.ready.length + 1, before.review - 1]);
  assert.deepEqual(after.counted, [after.ready.length, after.review]);
  // The other lists of Resumen and Piezas have what they had, and the filters of the page work.
  const paid = get("/api/sections/paid"), studio = get("/api/sections/studio");
  for (const items of [paid.stats.items, paid.alerts.items, paid.offer_alerts.items, studio.performance, studio.pending]) assert.ok(items.length);
  // Who is not in the project of a client reads none of its figures there, as in Plane.
  const asked = demo.answer("GET", new URL("/api/sections/paid", "http://localhost"), undefined, { visible: clients.map((one) => ({ ...one, plane: "plane-" + one.id })), projects: new Set(["plane-" + clients[0].id]) })[1];
  assert.deepEqual(asked.stats.items.map((one) => one.client.name), ["Uno"]);
  const who = studio.pending[0].assignees[0].id, mine = get("/api/sections/studio?assignee_ids=" + who).pending;
  assert.ok(mine.length && mine.length < studio.pending.length && mine.every((one) => one.assignees[0].id === who));
  assert.ok(studio.to_review.every((one) => one.reviewers.length && one.reviewers[0].id !== one.author.id), "nobody reviews their own");
});

test("the list of Clientes gets what Inicio has about each one: any source, in its order, and nothing for who has nothing", () => {
  const clients = [{ id: "cl_1", name: "Uno" }, { id: "cl_2", name: "Dos", plane: "p2" }, { id: "cl_3", name: "Tres" }, { id: "cl_4", name: "Igual" }, { id: "cl_5", name: "Igual" }], open = { link: (href) => href };
  const rows = [
    ...taskRows({ schema_version: "nexo-plan.v1", sources: { hoy: { state: "available" } }, items: [{ id: "t1", title: "Medir", date: "2026-12-29", client: { id: "cl_1", name: "Uno" }, source: { section: "hoy" } }, { id: "t2", title: "Llamar", client: { id: "cl_1", name: "Uno" }, source: { section: "hoy" } }] }, open),
    // Plane names the project, and Recepción only the name: it counts when it can only be of one.
    ...pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ what: "format", work_item: { id: "w", name: "Carrusel" }, project: { id: "p2", name: "Otro nombre" }, approval: approvalOf("e1"), can: ["approve"] }] }, { ...open, approves: true }),
    ...receptionRows({ schema_version: "oiksys.reception.summary.v1", items: ["Tres", "Igual"].map((name) => ({ id: "r" + name, title: "Hola", client: { name }, unassigned: false })) }),
    ...signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ["cl_1", "cl_2", "cl_2"].map((id, i) => ({ ad: { name: "ad" + i }, client: { id, name: id } })) } }, { ads: "/r/" }),
  ];
  const said = byClient(listsOf(rows, new Map([["tasks:t2", "2026-12-28"]]), { now }), clients), of = (id) => (said.get(id) ?? []).map((one) => [one.place, one.title]);
  assert.deepEqual(of("cl_1"), [["mine", "Un anuncio necesita que lo mires"], ["mine", "Medir"], ["later", "Llamar"]], "what was put off, the last");
  assert.equal(said.get("cl_1")[2].until, "2026-12-28", "with the day it comes back");
  assert.deepEqual(of("cl_2"), [["mine", "Carrusel"], ["mine", "2 anuncios necesitan que los mires"]]);
  assert.deepEqual([of("cl_3"), of("cl_4"), of("cl_5")], [[["arrived", "Hola"]], [], []]);
});

const plan = (items, more = {}) => ({ schema_version: "nexo-plan.v1", day: "2026-12-25", timezone: "Europe/Madrid", state: "available", more: false, sources: { hoy: { state: "available" } }, items, ...more }), from = (section, own) => ({ title: "Cosa " + section, href: "/demo/" + section, source: { section }, ...own });
const paid = (own) => signalRows({ schema_version: "nexo-paid.v1", offer_alerts: [], alerts: [], ready_to_publish: [], ...own }, { offers: "/o", ads: "/a", ready: "/r", link }), offer = { work_item: { id: "o1", name: "Oferta", href: "/demo/paid" }, state: "vencida", active_ads: 2 };
test("what the plan says is urgent is so in its row, also when another source says that row", () => {
  const urgent = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], undefined, { now }).mine.flatMap((group) => group.rows).map((one) => [one.title, one.urgent]);
  assert.deepEqual(urgent([from("hoy", { id: "a", urgent: true }), from("hoy", { id: "b", title: "Otra", urgent: "true" }), from("hoy", { id: "c", title: "Sin decir" })]), [["Cosa hoy", true], ["Otra", false], ["Sin decir", false]], "only what it says for sure");
  assert.deepEqual(urgent([from("paid", { urgent: true })], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", true]]);
  assert.deepEqual(urgent([from("paid", {})], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", false]]);
});

test("what is of the whole team says so, also when another source says that row", () => {
  const shared = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], undefined, { now }).mine.flatMap((group) => group.rows).map((one) => one.shared);
  assert.deepEqual(shared(["shared", "personal", "own", undefined, true].map((scope, n) => from("hoy", { id: "s" + n, title: "Cosa " + n, scope }))), [true, false, false, false, false]);
  assert.deepEqual([shared([from("paid", { scope: "shared" })], paid({ offer_alerts: [offer] })), shared([from("paid", { scope: "personal" })], paid({ offer_alerts: [offer] }))], [[true], [false]]);
});

test("what the plan brings from the offers and from the conversations is a row too, once", () => {
  const rows = taskRows(plan([from("hoy", { id: "a" }), from("paid", { id: "b", date: "2026-12-20" }), from("recepcion", { date: "2026-12-20T10:00:00Z" }), from("hoy", { id: "a", title: "Repetida" })]), { link });
  assert.deepEqual(rows.map((one) => [one.title, one.label ?? "Tarea", one.due, one.actions]), [["Cosa hoy", "Tarea", null, ["openPlane"]], ["Cosa paid", "Ofertas", "2026-12-20", ["later", "openPlane"]], ["Cosa recepcion", "Recepción", null, ["openPlane"]], ["Repetida", "Tarea", null, ["openPlane"]]]);
  assert.equal(new Set(rows.map((one) => one.key)).size, 4, "each one has its own address");
  const twice = [from("hoy", { id: "a" }), from("hoy", { id: "a", title: "Repetida" })], keys = (...items) => taskRows(plan(items), { link }).map((one) => one.key).sort();
  assert.deepEqual(keys(...twice), keys(...twice.toReversed()), "neither has the identifier of the two, whatever their order");
  assert.ok(!keys(...twice).includes("tasks:a"));
  const mine = (all) => listsOf(all, undefined, { now }).mine.map((group) => [group.id, group.rows.map((one) => one.title)]);
  assert.deepEqual(mine(rows), [["late", ["Cosa paid"]], ["today", ["Cosa recepcion"]], ["undated", ["Cosa hoy", "Repetida"]]], "the day a message arrived is not a deadline");
  const inbox = inboxRows({ schema_version: "nexo-recepcion.v1", items: [{ id: "m1", title: "Mensaje", href: "/demo/recepcion" }] }, { link });
  assert.deepEqual(mine([...rows, ...paid({ offer_alerts: [offer] }), ...inbox]).flatMap(([, titles]) => titles).sort(), ["Cosa hoy", "Mensaje", "Oferta ha caducado y sus anuncios siguen", "Repetida"], "its own source knows more of it");
  // Another matter of the same work: a piece to review is not the offer that has to be renewed.
  const review = pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ work_item: { name: "Banner", href: "/demo/paid" } }] }, { link, approves: true });
  assert.ok(mine([...rows, ...review]).flatMap(([, titles]) => titles).includes("Cosa paid"));
  assert.equal(taskRows(plan([from("hoy", { title: "" })]), { link })[0].title, "Revisa en Plane");
});

test("a date with its hour is read in the zone of the plan, against its own day", () => {
  const read = (date, more) => { const [row] = taskRows(plan([from("hoy", { id: "a", date, reason: "Vence 2026-12-25T10:00:00Z" })], more), { link }), [group] = listsOf([row], undefined, { now: new Date("2026-12-26T11:00:00Z") }).mine; return [row.due, row.hour, group.id]; };
  assert.deepEqual(read("2026-12-25T10:00:00Z", { day: "2026-12-26" }), ["2026-12-25", "11:00", "late"]);
  assert.deepEqual(read("2026-12-25T23:30:00Z", { day: "2026-12-26" }), ["2026-12-26", "00:30", "today"], "half past midnight in Madrid");
  assert.deepEqual(read("2026-12-25T23:30:00Z", { day: "2026-12-25", timezone: "America/Los_Angeles" }), ["2026-12-25", "15:30", "today"], "in the browser it is already the 26th");
  assert.deepEqual(read("2026-12-25", { timezone: "Nowhere/None", day: null }), ["2026-12-25", "", "late"], "a zone nobody knows does not take the list down");
  assert.equal(taskRows(plan([from("hoy", { reason: "Vence 2026-12-25T10:00:00Z" })]), { link })[0].body, "Vence 25 dic 2026, 11:00");
});

test("an answer that is not whole says what is missing, and what is off or retired is not missing", () => {
  const lacks = (value) => { const { missing, partial, more } = value; return [missing, partial, more.map((one) => one.id)]; }, read = (sources, more) => lacks(taskRows(plan([], { sources, ...more }), { link, plane: "/w" }));
  assert.deepEqual(read({ hoy: { state: "unavailable" }, ofertas: { state: "partial" }, recepcion: { state: "available" }, jev: { state: "unavailable" } }, { state: "partial", more: true }), [["tasks"], ["offers"], ["tasks"]]);
  assert.deepEqual([read({ hoy: { state: "available" }, jev: { state: "unavailable" } }, { state: "partial" }), read({ hoy: { state: "available" }, recepcion: { state: "unavailable", reason: "flag_disabled" } }, { state: "partial" })], [[[], [], []], [[], [], []]]);
  assert.deepEqual(read(undefined, { state: "partial" }), [[], ["tasks"], []], "without saying what, it is said of the tasks");
  assert.throws(() => taskRows(plan([], { state: "unavailable" }), { link }), { status: 502 });
  assert.deepEqual(lacks(paid({ alerts: { state: "unavailable", reason: "section_unavailable" }, ready_to_publish: undefined })), [["ads", "ready"], [], []]);
  assert.deepEqual(lacks(paid({ alerts: { state: "unavailable", reason: "flag_disabled" } })), [[], [], []], "Plane has them off: it is not a failure");
});

test("a list comes alone or as items, and with another page its count is «at least»", () => {
  const ad = { ad: { name: "Nova" }, client: { id: "cl_1", name: "Uno" } }, piece = { work_item: { name: "Cartel" } }, titles = (rows) => rows.map((one) => one.title), lists = { offer_alerts: [offer], alerts: [ad], ready_to_publish: [piece, piece] };
  const whole = ["Oferta ha caducado y sus anuncios siguen", "Un anuncio necesita que lo mires", "2 piezas listas para publicar"];
  assert.deepEqual([titles(paid(lists)), titles(paid(Object.fromEntries(Object.entries(lists).map(([key, items]) => [key, { items }]))))], [whole, whole]);
  const short = paid({ ...lists, next_cursor: { alerts: "c", ready_to_publish: "c", offer_alerts: "c" } });
  assert.deepEqual([titles(short), short.more], [[whole[0], "Al menos un anuncio necesita que lo mires", "Al menos 2 piezas listas para publicar"], [{ id: "offers", href: "/o" }]]);
  const several = paid({ alerts: [ad, { ad: { name: "Cero" }, client: { id: "cl_2", name: "Dos" } }], next_cursor: { alerts: "c" } });
  assert.equal(byClient(listsOf(several, undefined, { now }), [{ id: "cl_1", name: "Uno" }]).get("cl_1")[0].title, "Al menos un anuncio necesita que lo mires");
});

test("Inicio reads the first page of the pieces, and says that there are more to whoever approves them", async () => {
  const read = async (can, more) => (await homeReads({ data: { can, sources: ["pieces"] }, pages: { studio: "/p/" }, read: async () => ({ ...studio(), ...more }) }).sources.pieces()).more, next = { next_cursor: { to_review: "c" } };
  assert.deepEqual([await read(["approve"]), await read(["approve"], next), await read([], next)], [[], [{ id: "pieces", href: "/p/" }], []]);
});

// The rows of the applications of the installation (oiksys-work.v1, «Installed applications»).
const VISITS = { id: "visits", label: "Citas", href: "/visits/", home: "/api/visits/v1/home" }, sentBy = (app, items) => applicationRows({ schema_version: "oiksys-work.v1", items }, app);
const many = (n, due, more = {}) => Array.from({ length: n }, (_, i) => ({ id: `${due}-${more.client?.id ?? ""}-${i}`, title: "Visita " + i, due, ...more }));
test("however many rows an application sends, each client has its own and all of them are counted", (t) => {
  const clients = Array.from({ length: 21 }, (_, i) => ({ id: "cl_" + i, name: "Cliente " + i }));
  const late = Array.from({ length: 5000 }, (_, i) => ({ id: "v" + i, title: "Visita " + i, due: "2026-12-20", client: clients[i % 20] })), cloud = many(5, "2026-12-25", { client: clients[20] });
  const made = t.mock.method(Intl, "DateTimeFormat"), lists = listsOf(sentBy(VISITS, [...late, ...cloud]), new Map(), { now }), said = byClient(lists, clients);
  assert.deepEqual([said.get("cl_20").length, said.get("cl_20")[0].title, said.get("cl_0").length, countOf(lists)], [5, "Visita 0", 250, 5005]);
  assert.ok(made.mock.callCount() > 0 && made.mock.callCount() < 50, `${made.mock.callCount()} formatters: one for each row takes several seconds`);
});

test("what does not fit in Inicio is what can wait: today is drawn before what is late, and each application has its room", () => {
  const drawn = (rows, o) => { const { groups, more } = fitting(listsOf(rows, new Map(), { now }).mine, { most: 30, ...o }); return [groups.map((one) => [one.id, one.rows.length, one.all, one.more.map(({ n }) => n)]), more.map(({ source, n }) => [source, n])]; };
  const late = many(200, "2026-12-20"), today = many(5, "2026-12-25"), other = { ...VISITS, id: "stock", label: "Almacén" };
  assert.deepEqual(drawn(sentBy(VISITS, [...late, ...today])), [[["late", 25, 200, [175]], ["today", 5, 5, []]], [["app:visits", 175]]]);
  assert.deepEqual(drawn(sentBy(VISITS, many(30, "2026-12-20"))), [[["late", 30, 30, []]], []], "with no more than fits, nothing is said");
  assert.deepEqual(drawn(sentBy(VISITS, [...many(40, "2026-12-25"), ...late])), [[["late", 0, 200, [200]], ["today", 30, 40, [10]]], [["app:visits", 210]]], "a group with nothing drawn still says how many it has");
  assert.deepEqual(drawn([...sentBy(VISITS, late), ...sentBy(other, today)]), [[["late", 25, 200, [175]], ["today", 5, 5, []]], [["app:visits", 175]]], "what one does not need is for the other");
  assert.deepEqual(drawn([...sentBy(VISITS, late), ...sentBy(other, late)])[1], [["app:visits", 185], ["app:stock", 185]]);
  const written = todoRows({ schema_version: "oiksys-work.v1", items: many(50, "2026-12-20") });
  assert.deepEqual(drawn([...written, ...sentBy(VISITS, late)])[0], [["late", 80, 250, [170]]], "the rest of the sources are always whole");
  const kept = fitting(listsOf(sentBy(VISITS, late), new Map(), { now }).mine, { most: 30, keep: ["app:visits:2026-12-20--199", null] });
  assert.deepEqual([kept.groups[0].rows.at(-1).id, kept.more[0].n], ["2026-12-20--199", 169], "the open row is there, wherever it comes");
  assert.ok(Number.isInteger(MOST) && MOST > 0);
});

test("an item that cannot be a row says which one it is and why, without what it says, and the rest are there", () => {
  const good = { id: "ok", title: "Bien" }, rows = sentBy(VISITS, [good, null, { id: 7, title: "Luna" }, { id: "a", title: " " }, { id: "ok", title: "Tobi" }, { id: "\ud800", title: "Kira" }, { title: "Nube" }, { id: "b", title: { es: "Sol" } }, { id: "c", title: "Ada", due: "2026-02-30" }]);
  assert.deepEqual(rows.map((one) => [one.id, one.title, one.due]), [["ok", "Bien", null], ["c", "Ada", null]]);
  assert.deepEqual(rows.wrong, ["items[1] is null", "items[2].id is number", "items[3].title is blank", "items[4].id is repeated", "items[5].id is not well-formed text", "items[6].id is undefined", "items[7].title is object"]);
  assert.doesNotMatch(rows.wrong.join(), /Luna|Tobi|Kira|Nube|Sol/);
  assert.deepEqual(sentBy(VISITS, [good]).wrong, []);
  const some = sentBy(VISITS, [good, { id: "v1" }, { title: "Visita" }, null]);
  assert.deepEqual([some.map((one) => one.title), some.wrong.length], [["Bien"], 3], "what cannot be drawn is counted, whatever it lacks");
});

test("a row is beside its client with the `id` alone, and one that does not say well whose it is stays and is told", () => {
  const cloud = { id: "cl_1", name: "Nube" }, sent = [cloud, { id: "cl_1" }, { id: "cl_1", name: null }, "cl_1", ["cl_1"], { nombre: "Nube" }, { id: 7, name: "Nube" }, { id: "cl_9", name: "Sol" }, null, undefined];
  const rows = sentBy(VISITS, sent.map((client, i) => ({ id: "v" + i, title: "Visita " + i, client }))), said = byClient(listsOf(rows, new Map(), { now }), [cloud]);
  assert.deepEqual([rows.length, rows.wrong], [sent.length, []], "every one is in Inicio");
  assert.deepEqual(said.get("cl_1").map((one) => one.title), ["Visita 0", "Visita 1", "Visita 2", "Visita 6"]);
  assert.deepEqual([[...said.keys()], rows[7].client], [["cl_1"], { id: "cl_9", name: "Sol" }], "of a client this person does not have, only Inicio says it");
  assert.deepEqual(rows.stray, ["items[3].client is string", "items[4].client is array", "items[5].client.id is undefined", "items[6].client.id is number"]);
  assert.deepEqual(sentBy(VISITS, [{ id: "a", client: "cl_1" }]).stray, [], "what is not a row is told once");
});

test("a text of an application that is too long is cut, and fills no screen", () => {
  const app = VISITS, schema_version = "oiksys-work.v1";
  const long = "🐕".repeat(3000), [one] = applicationRows({ schema_version, items: [{ id: "a", title: long, context: long, text: long, client: { id: "cl_a", name: long }, completion: { label: long, past: long }, revision: 0 }] }, app);
  assert.deepEqual([one.title, one.context, one.body, one.client.name, one.completion.label, one.completion.past].map((text) => Array.from(text).length), [200, 120, 2000, 200, 60, 200]);
  assert.ok(one.title.endsWith("🐕…") && one.client.id === "cl_a");
});
