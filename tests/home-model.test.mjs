// The rows of Inicio, from what each source answers: which button each one may have, and in which list it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, agentRows, applicationRows, byClient, clientsIn, countOf, flat, inboxRows, incomingReader, listsOf, nextTo, notificationRows, pieceRows, placeOf, proposalRows, receptionRows, signalRows, taskRows, onlyOf, unclear } from "../public/_frame/v1/home-model.js";
import { refsOf } from "../public/_frame/v1/client-id.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import PAGES from "../public/_frame/v1/pages.js";
import { longDay, shortDay } from "../public/_frame/v1/work-dates.js";
import { approvalsOf } from "../public/format-candidates.js";
import { departmentPage } from "../src/render-frame.mjs";
import { workDemo } from "../deploy/work-demo.mjs";

const link = (href) => (typeof href === "string" ? "https://plane.example" + href : null), now = new Date("2026-12-25T11:00:00Z");
const tasks = (...items) => taskRows({ schema_version: "nexo-plan.v1", items: items.map((own) => ({ source: { section: "hoy" }, title: "Entregar", href: "/demo/1", ...own })) }, { link });
const studio = (...to_review) => ({ schema_version: "nexo-estudio.v1", to_review });
const approvalOf = (execution_id) => ({ project_id: "p", work_item_id: "w", execution_id, expected_review_version: 0, expected_issue_revision: "r", artifact_sha256: "a" });

test("a task proposal identifies its agent, marks an unverified name and bounds what is drawn", () => {
  const agent = (program, verified) => proposalRows({ proposals: [{ id: "p", at: now.toISOString(), program, verified,
    client: { id: "c", name: "Escuela" }, title: "Llamar", revision: "r", state: "Pendiente", result: "prepared", action: "plane-tasks.finish@1" }] })[0].proposal.program;
  assert.equal(agent("Mateo Lino"), "Agente · Nombre sin comprobar · «Mateo Lino»");
  assert.equal(agent("Mateo Lino", true), "Agente · «Mateo Lino»");
  assert.equal(agent("A" + "\u0303".repeat(270) + "\u202e", false), "Agente · Nombre sin comprobar · «A\u0303\u0303»");
  assert.equal(agent("W".repeat(300), false), "Agente · Nombre sin comprobar · «" + "W".repeat(59) + "…»");
});

test("a task opens where it lives, whatever its answer says: OikSys changes nothing in Plane", () => {
  assert.deepEqual(tasks({}, { id: "t1", revision: 1, can: ["done", "assign"] }).map((row) => [row.actions, row.href]), [[["openPlane"], "https://plane.example/demo/1"], [["openPlane"], "https://plane.example/demo/1"]]);
});

test("a piece is decided only by whoever approves, and only with the data of its approval", () => {
  const format = { what: "format", work_item: { name: "Banner", href: "/demo/2" }, project: { name: "Uno" }, approval: approvalOf("e1") }, proposal = { work_item: { name: "Propuesta", href: "/demo/3" }, what: "proposal" };
  assert.deepEqual(pieceRows(studio(format), { link, approves: false }), []);
  assert.deepEqual(pieceRows(studio(format, proposal), { link, approves: true }).map((row) => row.actions), [["review", "approve", "openPlane"], ["openPlane"]], "as Plane answers today");
});

test("a conversation opens in its application, and only at the address of one", () => {
  const id = "rcp_" + "a".repeat(26), talk = (own) => receptionRows({ schema_version: "oiksys.reception.summary.v1", items: [{ id, title: "Hola", href: "/reception/#" + id, ...own }] })[0];
  assert.deepEqual([talk({}).kind, talk({}).actions, talk({}).href], ["decision", ["open"], "/reception/#" + id]);
  for (const href of [null, "https://otro.example/", "/reception/#otra", "javascript:alert(1)"]) assert.equal(talk({ href }).href, null);
});

test("a conversation opens in Recepción, says who passed it on, and a client that is only proposed still waits for somebody", () => {
  const id = "rcp_" + "a1".repeat(13), read = (...items) => receptionRows({ schema_version: "oiksys.reception.summary.v1", pending_total: 40, next_cursor: "c", items: items.map((own, i) => ({ id: "r" + i, channel: "mail", title: "Oferta", unassigned: true, ...own })) });
  const [one] = read({ href: "/reception/#" + id, sender_display: "Ventas", forwarded: true });
  assert.deepEqual([one.href, one.actions, one.context, one.channel], ["/reception/#" + id, ["open"], "Sin cliente · Ventas · Reenviado por el equipo", "Correo"]);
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
  for (const read of [() => taskRows({}, { link }), () => pieceRows({ schema_version: "nexo-estudio.v1" }, { link }), () => pieceRows({ schema_version: "nexo-estudio.v1", to_review: { state: "unavailable", items: [] } }, { link, approves: true }), () => receptionRows({ items: [] }), () => notificationRows(null, { link }), () => signalRows({}, {})]) assert.throws(read, { status: 502 });
});

test("work, decisions and signals are yours; what somebody said has arrived", () => {
  const rows = [...tasks(...[["a", "2026-12-24"], ["b", "2026-12-25"], ["c", null], ["d", "2027-02-01"]].map(([id, date]) => ({ id, title: id, date }))), ...pieceRows(studio({ what: "format", work_item: { name: "Banner" }, approval: approvalOf("e") }), { link, approves: true }),
    ...agentRows([{ id: "n1", title: "Listo", created_at: "2026-12-25T08:00:00Z", read: false }, { id: "n2", title: "Visto", created_at: "2026-12-24T08:00:00Z", read: true }])];
  const lists = listsOf(rows, { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((row) => row.id)]), [["first", ["a"]], ["today", ["b", "e"]], ["later", ["d"]], ["undated", ["c"]]]);
  assert.deepEqual([lists.arrived, lists.seen].map((part) => part.map((row) => row.id)), [["n1"], ["n2"]]);
  assert.equal(countOf(lists), 5);
  assert.equal(nextTo(flat(lists, "mine"), "tasks:a"), "tasks:b");
  assert.equal(nextTo(flat(lists, "mine"), "tasks:c"), "tasks:d", "the last one leaves the focus in the one before");
});

test("what cannot wait goes first: the oldest of what is late, and then what is urgent, whatever its day is", () => {
  const rows = tasks({ id: "a", title: "Hoy", date: "2026-12-25" }, { id: "b", title: "Urge en enero", date: "2027-01-20", urgent: true }, { id: "c", title: "Ayer", date: "2026-12-24" }, { id: "d", title: "Hace una semana", date: "2026-12-18", urgent: true }, { id: "e", title: "Urge sin fecha", urgent: true });
  const { mine } = listsOf(rows, { now });
  assert.deepEqual(mine.map((group) => [group.id, group.rows.map((row) => row.id)]), [["first", ["d", "c", "b", "e"]], ["today", ["a"]]]);
  assert.equal(countOf({ mine }), 5, "each thing is once");
});

const CL = (n) => "cl_" + String(n).padStart(26, "0"), of = (key, ...clients) => (clients.length === 1 ? { key, client: clients[0] } : { key, client: null, ads: clients.map((client) => ({ client })) });
const SOL = { id: CL(1), name: "Hotel Sol" }, OTHER = { id: CL(2), name: "Hotel Sol" }, MAR = { id: null, name: "Mar" };

test("two clients with the same name come apart, with what tells them apart, and what may be of either is of neither", () => {
  const groups = [{ id: "today", rows: [of("a", SOL), of("b", OTHER), of("c", { id: null, name: "Hotel Sol" }), of("d", MAR), of("e", { id: CL(3), name: "" }), of("f", SOL, MAR)] }];
  assert.deepEqual(clientsIn(groups).map(({ name, ref, n, unsure }) => [name, ref, n, unsure]), [["Hotel Sol", "0001", 2, false], ["Hotel Sol", "0002", 1, false], ["Hotel Sol", "", 1, true], ["Mar", "", 2, false]]);
  const keys = (id) => onlyOf(groups, id).map((group) => [group.id, group.rows.map((row) => row.key)]);
  assert.deepEqual([keys(CL(1)), keys(CL(2)), keys("Hotel Sol"), keys("Mar")], [[["today", ["a"]], ["shared", ["f"]]], [["today", ["b"]]], [["today", ["c"]]], [["today", ["d"]], ["shared", ["f"]]]]);
  // The other one may have nothing here: with the clients of this person at hand, it is told apart all the same.
  assert.deepEqual(clientsIn([{ id: "today", rows: [of("a", SOL), of("c", { id: null, name: "Hotel Sol" })] }], [SOL, OTHER]).map(({ ref, n, unsure }) => [ref, n, unsure]), [["0001", 1, false], ["", 1, true]]);
  assert.deepEqual(onlyOf([{ id: "today", rows: [of("a", SOL), of("c", { id: null, name: "Hotel Sol" })] }], CL(1), [SOL, OTHER])[0].rows.map(({ key }) => key), ["a"]);
  // With one client of that name, a source that knows only the name is of that one.
  assert.deepEqual(clientsIn([{ id: "today", rows: [of("a", SOL), of("c", { id: null, name: "Hotel Sol" })] }]).map(({ name, ref, n }) => [name, ref, n]), [["Hotel Sol", "", 2]]);
  // Without the list of their clients nobody knows whether another one has that name.
  assert.deepEqual(clientsIn([{ id: "today", rows: [of("a", SOL), of("c", { id: null, name: "Hotel Sol" }), of("d", { id: null, name: "Mar" })] }], null).map(({ name, n, unsure }) => [name, n, unsure]), [["Hotel Sol", 1, false], ["Hotel Sol", 1, true], ["Mar", 1, false]]);
});

test("what is also of other clients is said apart, and before the rest when it cannot wait", () => {
  const groups = [{ id: "first", rows: [{ ...of("a", SOL), urgent: true }, { ...of("b", SOL, MAR), urgency: "late" }] }, { id: "today", rows: [of("c", SOL)] }];
  assert.deepEqual(onlyOf(groups, CL(1)).map((group) => [group.id, group.rows.map((row) => row.key)]), [["first", ["a"]], ["shared", ["b"]], ["today", ["c"]]]);
});

test("the end of a reference is as long as it takes to be different", () => {
  const long = (end) => "cl_" + end.padStart(26, "7");
  assert.deepEqual([...refsOf([{ id: long("a1234"), name: "Sol" }, { id: long("b1234"), name: "sol " }, { id: long("c9999"), name: "Mar" }, { id: "otra", name: "Mar" }]).values()], ["a1234", "b1234"]);
});

test("a name that two clients have, with nothing else, is said to be unclear", () => {
  const lists = { mine: [{ id: "today", rows: [of("a", { id: null, name: "Hotel Sol" }), of("b", MAR)] }], arrived: [] };
  assert.deepEqual([...unclear(lists, [SOL, OTHER, { id: CL(4), name: "Mar" }])], ["Hotel Sol"]);
});

test("the adverts that go badly are one row, and it says whose each one is", () => {
  const read = (...ads) => signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ads.map(([name, client]) => ({ ad: { name }, value: "sube", client: { id: "cl_" + client, name: client } })) } }, { ads: "/r" });
  const [two, ...none] = read(["Nova", "Uno"], ["Cero", "Dos"]);
  assert.deepEqual([two.client, two.ads.map((ad) => ad.client.name), two.actions, two.href, none], [null, ["Uno", "Dos"], ["see"], "/r", []]);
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
  assert.deepEqual(rows.slice(0, 3).map((row) => row.key), ["pieces:e1", "pieces:e2", "pieces:e3"], "the page of a client leads by it also to the ones that only open");
  assert.equal(pieceRows({ schema_version: "nexo-estudio.v1", to_review: [item("repetida", { what: "proposal" }), items[0]] }, { link, approves: true })[1].key, "pieces:e1", "of two with one execution, the one that is decided");
  assert.deepEqual(pieceRows({ schema_version: "nexo-estudio.v1", to_review: items }, { link }), []);
});

test("a signal leads to its own list in Resumen, which opens with the permission of the signal", async () => {
  const answer = { schema_version: "nexo-paid.v1", offer_alerts: { items: [{ work_item: { id: "o1", name: "Oferta" }, state: "vencida", active_ads: 1 }] }, alerts: { items: [{ ad: { name: "Anuncio" } }] }, ready_to_publish: { items: [{ work_item: { name: "Pieza" } }] } };
  const { sources } = homeReads({ data: { sources: ["signals"] }, read: async () => answer, pages: PAGES });
  assert.deepEqual((await sources.signals()).map((row) => [row.source, row.href]), [["offers", "/next/paid-media/#ok-b-offer_alerts"], ["ads", "/next/paid-media/#ok-b-alerts"], ["ready", "/next/paid-media/#ok-b-ready"]]);
  const summary = departmentPage({ site: { installation: {} }, lockup: "", section: "paid" });
  for (const id of ["ready", "alerts", "offer_alerts"]) assert.ok(summary.includes(`id="ok-b-${id}"`), id);
});

test("the address says the view, the open row and the client, and keeps what it does not know", () => {
  assert.deepEqual(placeOf(addressOf("?otra=1", { view: "arrived", open: "tasks:t1", only: "cl_1" })), { view: "arrived", open: "tasks:t1", only: "cl_1" });
  assert.equal(addressOf("?cliente=cl_1", { view: "mine", open: "tasks:t1" }), "?cliente=cl_1&abre=tasks%3At1", "a row that opens takes the client with it");
  assert.equal(addressOf("?cliente=cl_1", { view: "mine", only: "" }), "");
  assert.equal(addressOf("", { view: "mine", only: "Hotel Sol" }), "", "no name goes in the address");
  assert.equal(addressOf("?otra=1&abre=x&ver=llegado", { view: "mine" }), "?otra=1");
  assert.deepEqual(placeOf("?ver=tarde&cliente=Hotel"), { view: "mine", open: null, only: "" });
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
    ...taskRows({ schema_version: "nexo-plan.v1", sources: { hoy: { state: "available" } }, items: [{ id: "t1", title: "Medir", date: "2026-12-29", client: { id: "cl_1", name: "Uno" }, source: { section: "hoy" } }] }, open),
    // Plane names the project, and Recepción only the name: it counts when it can only be of one.
    ...pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ what: "format", work_item: { id: "w", name: "Carrusel" }, project: { id: "p2", name: "Otro nombre" }, approval: approvalOf("e1"), can: ["approve"] }] }, { ...open, approves: true }),
    ...receptionRows({ schema_version: "oiksys.reception.summary.v1", items: ["Tres", "Igual"].map((name) => ({ id: "r" + name, title: "Hola", client: { name }, unassigned: false })) }),
    ...signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ["cl_1", "cl_2", "cl_2"].map((id, i) => ({ ad: { name: "ad" + i }, client: { id, name: id } })) } }, { ads: "/r/" }),
  ];
  const said = byClient(listsOf(rows, { now }), clients), of = (id) => (said.get(id) ?? []).map((one) => [one.place, one.title]);
  assert.deepEqual(of("cl_1"), [["mine", "Un anuncio necesita que lo mires"], ["mine", "Medir"]]);
  assert.deepEqual(of("cl_2"), [["mine", "Carrusel"], ["mine", "2 anuncios necesitan que los mires"]]);
  assert.deepEqual([of("cl_3"), of("cl_4"), of("cl_5")], [[["arrived", "Hola"]], [], []]);
});

const plan = (items, more = {}) => ({ schema_version: "nexo-plan.v1", day: "2026-12-25", timezone: "Europe/Madrid", state: "available", more: false, sources: { hoy: { state: "available" } }, items, ...more }), from = (section, own) => ({ title: "Cosa " + section, href: "/demo/" + section, source: { section }, ...own });
const paid = (own) => signalRows({ schema_version: "nexo-paid.v1", offer_alerts: [], alerts: [], ready_to_publish: [], ...own }, { offers: "/o", ads: "/a", ready: "/r", link }), offer = { work_item: { id: "o1", name: "Oferta", href: "/demo/paid" }, state: "vencida", active_ads: 2 };
test("what the plan says is urgent is so in its row, also when another source says that row", () => {
  const urgent = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], { now }).mine.flatMap((group) => group.rows).map((one) => [one.title, one.urgent]);
  assert.deepEqual(urgent([from("hoy", { id: "a", urgent: true }), from("hoy", { id: "b", title: "Otra", urgent: "true" }), from("hoy", { id: "c", title: "Sin decir" })]), [["Cosa hoy", true], ["Otra", false], ["Sin decir", false]], "only what it says for sure");
  assert.deepEqual(urgent([from("paid", { urgent: true })], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", true]]);
  assert.deepEqual(urgent([from("paid", {})], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", false]]);
});

test("what is of the whole team says so, also when another source says that row", () => {
  const shared = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], { now }).mine.flatMap((group) => group.rows).map((one) => one.shared);
  assert.deepEqual(shared(["shared", "personal", "own", undefined, true].map((scope, n) => from("hoy", { id: "s" + n, title: "Cosa " + n, scope }))), [true, false, false, false, false]);
  assert.deepEqual([shared([from("paid", { scope: "shared" })], paid({ offer_alerts: [offer] })), shared([from("paid", { scope: "personal" })], paid({ offer_alerts: [offer] }))], [[true], [false]]);
});

test("what the plan brings from the offers and from the conversations is a row too, once", () => {
  const rows = taskRows(plan([from("hoy", { id: "a" }), from("paid", { id: "b", date: "2026-12-20" }), from("recepcion", { date: "2026-12-20T10:00:00Z" }), from("hoy", { id: "a", title: "Repetida" })]), { link });
  assert.deepEqual(rows.map((one) => [one.title, one.label ?? "Tarea", one.due, one.actions]), [["Cosa hoy", "Tarea", null], ["Cosa paid", "Ofertas", "2026-12-20"], ["Cosa recepcion", "Recepción", null], ["Repetida", "Tarea", null]].map((own) => [...own, ["openPlane"]]));
  assert.equal(new Set(rows.map((one) => one.key)).size, 4, "each one has its own address");
  const mine = (all) => listsOf(all, { now }).mine.map((group) => [group.id, group.rows.map((one) => one.title)]);
  assert.deepEqual(mine(rows), [["first", ["Cosa paid"]], ["today", ["Cosa recepcion"]], ["undated", ["Cosa hoy", "Repetida"]]], "the day a message arrived is not a deadline");
  const inbox = inboxRows({ schema_version: "nexo-recepcion.v1", items: [{ id: "m1", title: "Mensaje", href: "/demo/recepcion" }] }, { link });
  assert.deepEqual(mine([...rows, ...paid({ offer_alerts: [offer] }), ...inbox]).flatMap(([, titles]) => titles).sort(), ["Cosa hoy", "Mensaje", "Oferta ha caducado y sus anuncios siguen", "Repetida"], "its own source knows more of it");
  // Another matter of the same work: a piece to review is not the offer that has to be renewed.
  const review = pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ work_item: { name: "Banner", href: "/demo/paid" } }] }, { link, approves: true });
  assert.ok(mine([...rows, ...review]).flatMap(([, titles]) => titles).includes("Cosa paid"));
  assert.equal(taskRows(plan([from("hoy", { title: "" })]), { link })[0].title, "Revisa en Plane");
});

test("a date with its hour is read in the zone of the plan, against its own day", () => {
  const read = (date, more) => { const [row] = taskRows(plan([from("hoy", { id: "a", date, reason: "Vence 2026-12-25T10:00:00Z" })], more), { link }), [group] = listsOf([row], { now: new Date("2026-12-26T11:00:00Z") }).mine; return [row.due, row.hour, group.id]; };
  assert.deepEqual(read("2026-12-25T10:00:00Z", { day: "2026-12-26" }), ["2026-12-25", "11:00", "first"]);
  assert.deepEqual(read("2026-12-25T23:30:00Z", { day: "2026-12-26" }), ["2026-12-26", "00:30", "today"], "half past midnight in Madrid");
  assert.deepEqual(read("2026-12-25T23:30:00Z", { day: "2026-12-25", timezone: "America/Los_Angeles" }), ["2026-12-25", "15:30", "today"], "in the browser it is already the 26th");
  assert.deepEqual(read("2026-12-25", { timezone: "Nowhere/None", day: null }), ["2026-12-25", "", "first"], "a zone nobody knows does not take the list down");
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
  assert.equal(byClient(listsOf(several, { now }), [{ id: "cl_1", name: "Uno" }]).get("cl_1")[0].title, "Al menos un anuncio necesita que lo mires");
});

test("Inicio reads the first page of the pieces, and says that there are more to whoever approves them", async () => {
  const read = async (can, more) => (await homeReads({ data: { can, sources: ["pieces"] }, pages: { studio: "/p/" }, read: async () => ({ ...studio(), ...more }) }).sources.pieces()).more, next = { next_cursor: { to_review: "c" } };
  assert.deepEqual([await read(["approve"]), await read(["approve"], next), await read([], next)], [[], [{ id: "pieces", href: "/p/" }], []]);
});

// The rows of the applications of the installation (oiksys-work.v1, «Installed applications»).
const VISITS = { id: "visits", label: "Citas", icon: "apps", href: "/visits/", home: "/api/visits/v1/home" }, sentBy = (...items) => applicationRows({ schema_version: "oiksys-work.v1", items }, VISITS);
test("a row of an application opens in it, goes with its day and is beside its client with the identifier alone", () => {
  const rows = sentBy({ id: "a/b", title: "09:15 · Clase", due: "2026-12-25", client: { id: "cl_1" }, href: "https://evil.example/", revision: 0 }, { id: "c", title: "Taller", due: null, client: null });
  assert.deepEqual(rows.map(({ key, label, href, actions, client, due }) => [key, label, href, actions, client, due]), [["app:visits:a/b", "Citas", "/visits/?item=a%2Fb", ["open"], { id: "cl_1", name: "" }, "2026-12-25"], ["app:visits:c", "Citas", "/visits/?item=c", ["open"], null, null]], "a revision alone offers nothing");
  assert.deepEqual(listsOf(rows, { now }).mine.map((group) => [group.id, group.rows.map((one) => one.title)]), [["today", ["09:15 · Clase"]], ["undated", ["Taller"]]]);
  assert.deepEqual(byClient(listsOf(rows, { now }), [{ id: "cl_1", name: "Uno" }]).get("cl_1").map((one) => one.title), ["09:15 · Clase"]);
  // With a field that is not what the contract says, nothing of that answer is believed: a day that does not exist is not «Sin fecha».
  const good = { id: "a", title: "Clase" };
  for (const wrong of [{ due: "2026-02-30" }, { due: "28/12/2026" }, { due: "" }, { due: 0 }, { client: "cl_1" }, { client: {} }, { client: { id: 7, name: "Uno" } }, { client: { id: "cl_1", name: 7 } }, { context: 7 }, { text: ["a"] }, { title: " " }, { id: null }])
    assert.throws(() => sentBy({ id: "b", title: "Taller" }, { ...good, ...wrong }), { status: 502 }, JSON.stringify(wrong));
  for (const wrong of [null, "a"]) assert.throws(() => sentBy(wrong), { status: 502 });
  assert.equal(sentBy({ ...good, due: null, client: null, context: "", text: "", other: 7 }, { id: "b", title: "Taller", client: { name: "Uno" } }).length, 2);
  const long = "🐕".repeat(3000), [one] = sentBy({ id: "a", title: long, context: long, text: long, client: { id: "cl_a", name: long } });
  assert.deepEqual([one.title, one.context, one.body, one.client.name].map((text) => Array.from(text).length), [200, 120, 2000, 200], "a text that is too long fills no screen");
});

test("today is the day of the company, and a row says it as its group does", () => {
  // In Madrid it is already the 28th. In Los Angeles, still the afternoon of the 27th.
  const late = new Date("2026-12-27T23:30:00Z"), rows = sentBy({ id: "a", title: "Clase", due: "2026-12-28", client: { id: "cl_1" } }), one = { id: "cl_1", name: "Uno" };
  const said = (timeZone, all = rows) => { const lists = listsOf(all, { now: late, timeZone }), [group] = lists.mine, [row] = group.rows, beside = byClient(lists, [one]).get("cl_1")[0]; return [group.id, shortDay(row.due, row.today), shortDay(beside.due, beside.today), longDay(row.due, row.today)]; };
  assert.deepEqual(said("Europe/Madrid"), ["today", "hoy", "hoy", "hoy, lunes 28 de diciembre"]);
  assert.deepEqual(said("America/Los_Angeles").slice(0, 3), ["later", "mañana", "mañana"]);
  // And the other way: a quarter past seven in the evening of Bogota, read in Tokyo, where that day is already over.
  const evening = (timeZone) => { const [group] = listsOf([{ ...rows[0], due: "2026-12-26" }], { now: new Date("2026-12-27T00:15:00Z"), timeZone }).mine; return [group.id, shortDay(group.rows[0].due, group.rows[0].today)]; };
  assert.deepEqual([evening("America/Bogota"), evening("Asia/Tokyo")], [["today", "hoy"], ["first", "ayer"]]);
  assert.deepEqual(said("America/Los_Angeles", [{ ...rows[0], today: "2026-12-28" }]).slice(0, 3), ["today", "hoy", "hoy"], "a source that says its own day keeps it");
});

test("an answer with something that cannot be a row is not believed by halves", () => {
  const good = { id: "ok", title: "Bien" };
  for (const bad of [null, "x", {}, { title: "Sin nombre" }, { id: 7, title: "Luna" }, { id: "a", title: " " }, { id: "ok", title: "Otra" }]) assert.throws(() => sentBy(good, bad), { status: 502 }, JSON.stringify(bad));
  for (const value of [null, {}, { schema_version: "oiksys-work.v1" }, { schema_version: "oiksys-work.v2", items: [] }]) assert.throws(() => applicationRows(value, VISITS), { status: 502 });
  assert.deepEqual([...sentBy()], []);
});

test("an application says that its answer is not whole, and its rows are good all the same", () => {
  const items = [{ id: "a", title: "Clase" }], read = (more) => applicationRows({ schema_version: "oiksys-work.v1", items, ...more }, VISITS), partial = (more) => read(more).partial;
  assert.deepEqual([partial({ incomplete: true }), partial({ incomplete: false }), partial({})], [["app:visits"], [], []]);
  assert.deepEqual(read({ incomplete: true }).map((one) => one.title), ["Clase"]);
  for (const incomplete of [null, 1, 0, "true", "", {}, [""], ["cl_1", 7], [null]]) assert.throws(() => read({ incomplete }), { status: 502 }, JSON.stringify(incomplete));
});

test("of which clients something will not come is known, and it is not said of the others", () => {
  const read = (incomplete) => { const { partial, lacking } = applicationRows({ schema_version: "oiksys-work.v1", items: [], incomplete }, VISITS); return [partial, lacking]; };
  assert.deepEqual([read(["cl_1", "cl_2"]), read([]), read(true), read(false)], [[[], ["cl_1", "cl_2"]], [[], []], [["app:visits"], []], [[], []]]);
});

test("a row is finished in Inicio only when the application says how", () => {
  const completion = { label: "Terminar", past: "Terminada", about: "Queda terminada para todo el equipo." }, good = { id: "a", title: "Clase", revision: "2026-12-28T10:00:00.000001Z", completion };
  const [one, plain] = sentBy(good, { id: "b", title: "Taller", revision: 3, completion: null });
  assert.deepEqual([one.actions, one.finish, plain.actions, plain.finish], [["finish", "open"], { url: VISITS.home, revision: good.revision, ...completion }, ["open"], undefined]);
  assert.deepEqual(sentBy({ ...good, revision: 0, completion: { label: "Ha llegado", past: "Apuntada" } })[0].finish, { url: VISITS.home, revision: 0, label: "Ha llegado", past: "Apuntada", about: "" });
  for (const wrong of [{ revision: undefined }, { revision: "" }, { revision: 1.5 }, { revision: "x".repeat(201) }, { completion: true }, { completion: {} }, { completion: { ...completion, label: " " } }, { completion: { ...completion, label: "x".repeat(41) } },
    { completion: { ...completion, past: 7 } }, { completion: { ...completion, past: "x".repeat(61) } }, { completion: { ...completion, about: "x".repeat(161) } }, { completion: { ...completion, about: "" } }]) assert.throws(() => sentBy({ ...good, ...wrong }), { status: 502 }, JSON.stringify(wrong));
});
