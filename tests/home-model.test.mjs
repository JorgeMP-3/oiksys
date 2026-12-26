// The rows of Inicio, from what each source answers: which button each one may have, and in which list it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf as piecesPlace } from "../public/_frame/v1/pieces-model.js";
import { addressOf, agentRows, applicationRows, byClient, inboxRows, incomingReader, fitting, flat, laterDays, laterOf, countOf, listsOf, MOST, nextTo, notificationRows, outcomeOf, ownPieceRows, pieceRows, placed, placeOf, receptionRows, sentRows, signalRows, taskRows, todoNoticeRows, todoRows, fromTray } from "../public/_frame/v1/home-model.js";
import { workDemo } from "../deploy/work-demo.mjs";

const link = (href) => (typeof href === "string" ? "https://plane.example" + href : null), now = new Date("2026-12-25T11:00:00Z");
const task = (own) => ({ schema_version: "nexo-plan.v1", items: [{ source: { section: "hoy" }, title: "Entregar", href: "/demo/1", date: "2026-12-25", ...own }] });
const receptionRowsOfPlane = (items) => inboxRows({ schema_version: "nexo-recepcion.v1", items }, { link });

test("a row has a button only with its identifier, its version and the permission of now", () => {
  const actions = (own) => taskRows(task(own), { link })[0].actions;
  assert.deepEqual(actions({}), ["openPlane"], "as Plane answers today");
  assert.deepEqual(actions({ id: "t1", can: ["done", "assign"] }), ["later", "openPlane"], "without a version nothing is changed for everybody");
  assert.deepEqual(actions({ id: "t1", revision: 1 }), ["later", "openPlane"]);
  assert.deepEqual(actions({ id: "t1", revision: 1, can: ["done"] }), ["done", "later", "openPlane"]);
});

test("a piece is decided only by whoever approves, and never its own", () => {
  const value = { schema_version: "nexo-estudio.v1", to_review: [{ work_item: { name: "Banner", href: "/demo/2" }, approval: { execution_id: "e1" }, can: ["approve", "changes"] }, { work_item: { name: "Propia" }, approval: { execution_id: "e2" }, blocked: "author", can: ["approve"] }] };
  assert.deepEqual(pieceRows(value, { link, approves: false }), []);
  const [one, own] = pieceRows(value, { link, approves: true });
  assert.deepEqual(one.actions, ["review", "approve", "changes", "later", "openPlane"]);
  assert.deepEqual([own.blocked, own.actions.includes("approve")], ["author", false]);
  assert.deepEqual([one.version, one.news], [null, []], "what the server does not say is not made up");
  const at = "2026-12-24T10:00:00Z", message = (more) => ({ kind: "message", from: "x", text: "Otra música", at, ...more });
  const [told] = pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ ...value.to_review[0], version: { n: 2, at: "2026-12-25T08:00:00Z" }, news: [message({ answered: false }), message(), message({ answered: true }), { kind: "change", by: { display_name: "Luis" }, text: "", at }, { kind: "other", at }] }] }, { link, approves: true });
  assert.deepEqual([told.version.n, told.news.map((each) => each.open)], [2, [true, true, false, false]], "a message that is not said to be answered is not, also when it came before the version");
  const [none] = pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ ...value.to_review[0], can: [] }] }, { link, approves: true });
  assert.deepEqual(none.actions, ["later", "openPlane"], "the server says that nothing may be done with it now");
  for (const can of [undefined, null, "approve", { approve: true }]) assert.deepEqual(pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ ...value.to_review[0], can }] }, { link, approves: true })[0].actions, ["later", "openPlane"], "and when it does not say, neither");
});

test("a conversation and a to-do have only the buttons the server gives", () => {
  const talk = (own) => receptionRows({ schema_version: "oiksys.reception.summary.v1", items: [{ id: "r1", title: "Hola", ...own }] })[0].actions, task = (own) => todoRows({ schema_version: "oiksys-work.v1", items: [{ id: "d1", title: "Lijar", ...own }] })[0].actions;
  assert.deepEqual([talk({}), talk({ can: ["classify"] }), talk({ client_name: "Uno" }), talk({ client_name: "Uno", can: ["seen"] })], [["later"], ["classify", "later"], ["later"], ["seen", "later"]]);
  assert.deepEqual([task({ can: ["done", "assign"] }), task({ revision: 1, can: ["done", "assign"] })], [["later"], ["done", "later", "assign"]]);
});

test("a conversation opens in Recepción, says who passed it on, and a client that is only proposed still waits for somebody", () => {
  const id = "rcp_" + "a1".repeat(13), read = (...items) => receptionRows({ schema_version: "oiksys.reception.summary.v1", pending_total: 40, next_cursor: "c", items: items.map((own, i) => ({ id: "r" + i, channel: "mail", title: "Oferta", unassigned: true, ...own })) });
  const [one] = read({ href: "/reception/#" + id, sender_display: "Ventas", forwarded: true });
  assert.deepEqual([one.href, one.actions, one.context, one.channel], ["/reception/#" + id, ["later", "open"], "Sin cliente · Ventas · Reenviado por el equipo", "Correo"], "as Recepción answers today, without `can`");
  assert.deepEqual(read({ href: "/reception/#" + id, can: ["classify"] })[0].actions, ["classify", "later", "open"]);
  for (const href of ["https://evil.example/reception/#" + id, "/reception/", "/reception/#rcp_1", null, 7]) assert.deepEqual([read({ href })[0].href, read({ href })[0].actions], [null, ["later"]], String(href));
  const place = (own) => { const [row] = read({ client_name: "Óptica Norte", unassigned: false, ...own }); return [row.kind, row.waits ?? false, row.client.name, row.context]; };
  const proposed = (own) => read({ client_name: "Óptica Norte", unassigned: false, ...own })[0].proposed ?? false;
  assert.deepEqual([proposed({}), proposed({ can: ["seen"] }), proposed({ client: { id: "cl_1", name: "Óptica Norte" } }), proposed({ unassigned: true })], [true, false, false, false], "its page says it as the list does");
  assert.deepEqual(place({ sender_display: "Ventas" }), ["decision", true, "Óptica Norte", "Propuesta: Óptica Norte · Ventas"]);
  assert.deepEqual([place({ can: ["seen"] }), place({ client: { id: "cl_1", name: "Óptica Norte" } })], [["notice", false, "Óptica Norte", "Óptica Norte · Correo"], ["notice", false, "Óptica Norte", "Óptica Norte · Correo"]]);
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

test("an address of Bandeja leads to the view where each of its sections is now", () => {
  assert.deepEqual([["", ""], ["?ver=llegado", ""], ["?ver=otro", "#otra"], ["", "#constructor"]].map((one) => fromTray(...one)), [null, null, null, null], "any other address is not one of them");
  assert.deepEqual([fromTray("?ver=todo"), fromTray("?ver=todo", "#ha-entrado"), fromTray("?ver=todo", "#en-mis-piezas"), fromTray("?ver=todo", "#avisos")],
    [{ view: "arrived", seen: true }, { view: "mine", seen: false }, { view: "arrived", seen: true }, { view: "arrived", seen: true }]);
  assert.equal(addressOf("?ver=todo&x=1", fromTray("?ver=todo", "#ha-entrado")), "?x=1");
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
  for (const read of [() => taskRows({}, { link }), () => pieceRows({ schema_version: "nexo-estudio.v1" }, { link }), () => receptionRows({ items: [] }), () => notificationRows(null, { link }), () => todoRows({ items: [] }), () => laterOf({})]) assert.throws(read, { status: 502 });
});

test("work, decisions and signals are yours; what somebody said has arrived; what was put off waits for its day", () => {
  const rows = [...todoRows({ schema_version: "oiksys-work.v1", items: [["a", "2026-12-24"], ["b", "2026-12-25"], ["c", null], ["d", "2027-02-01"], ["e", "2026-12-26"]].map(([id, due]) => ({ id, title: id, due, revision: 1, can: ["done"] })) }),
    ...agentRows([{ id: "n1", title: "Listo", created_at: "2026-12-25T08:00:00Z", read: false }, { id: "n2", title: "Visto", created_at: "2026-12-24T08:00:00Z", read: true }])];
  const lists = listsOf(rows, new Map([["todos:e", "2026-12-26"], ["todos:b", "2026-12-25"]]), { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((row) => row.id)]), [["late", ["a"]], ["today", ["b"]], ["later", ["d"]], ["undated", ["c"]]]);
  assert.deepEqual([lists.arrived, lists.seen, lists.later].map((part) => part.map((row) => row.id)), [["n1"], ["n2"], ["e"]], "on its day it is back");
  assert.equal(nextTo(flat(lists, "mine"), "todos:a"), "todos:b");
  assert.equal(nextTo(flat(lists, "mine"), "todos:c"), "todos:d", "the last one leaves the focus in the one before");
});

test("what this person has made and another has to approve comes last, and does not count as theirs", () => {
  const piece = (id, own) => ({ work_item: { name: id }, author: { display_name: "Ana" }, client: { id: "cl_1", name: "Uno" }, approval: { execution_id: id }, can: ["approve"], ...own });
  const lists = listsOf([...pieceRows({ schema_version: "nexo-estudio.v1", to_review: [piece("own", { blocked: "author", can: [] }), piece("campaign", { approval: null, blocked: "author", can: [] }), piece("other")] }, { link, approves: true })], new Map(), { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((row) => row.context)]), [["today", ["Uno · Ana"]], ["others", ["Uno · Hecha por ti", "Uno · Hecha por ti"]]], "also a campaign, which is approved in Plane");
  assert.equal(countOf(lists), 1);
});

test("the adverts that go badly say whose each one is, and one more brings back what was put off", () => {
  const read = (...ads) => signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ads.map(([name, client]) => ({ ad: { name }, value: "sube", client: { id: "cl_" + client, name: client } })) } }, { results: "/r", pieces: "/p" })[0];
  const two = read(["Nova", "Uno"], ["Cero", "Dos"]);
  assert.deepEqual([two.client, two.ads.map((ad) => ad.client.name), two.actions], [null, ["Uno", "Dos"], ["see", "later"]]);
  assert.equal(read(["Nova", "Uno"], ["Otro", "Uno"]).client.name, "Uno");
  assert.equal(two.key, read(["Cero", "Dos"], ["Nova", "Uno"]).key, "the order is not news");
  assert.notEqual(two.key, read(["Nova", "Uno"], ["Cero", "Dos"], ["Más", "Dos"]).key);
});

test("the days of «Más tarde» are never the same one twice", () => {
  assert.deepEqual(laterDays(now).map((day) => day.until), ["2026-12-26", "2026-12-28", "2027-01-01"]);
  assert.deepEqual(laterDays(new Date("2026-12-27T11:00:00Z")).map((day) => day.id), ["tomorrow", "week"], "on Sunday, tomorrow is Monday");
});

test("the address says the view and the open row, and keeps what it does not know", () => {
  assert.deepEqual(placeOf(addressOf("?letra=web", { view: "arrived", open: "tasks:t1" })), { view: "arrived", open: "tasks:t1", form: false });
  assert.equal(addressOf("?letra=web&abre=x&ver=llegado", { view: "mine" }), "?letra=web");
  assert.deepEqual(placeOf("?ver=otra"), { view: "mine", open: null, form: false });
});

test("the two example companies answer rows that can be drawn, and the workshop never says Plane", () => {
  const ask = (demo, path) => demo.answer("GET", new URL(path, "http://localhost"))?.[1];
  const agency = workDemo({ company: "agency", clients: ["Uno", "Dos", "Tres"].map((name, i) => ({ id: "cl_" + String(i).padStart(26, "0"), name })) }), workshop = workDemo({ company: "workshop", clients: ["Uno", "Dos", "Tres"].map((name, i) => ({ id: "cl_" + String(i).padStart(26, "0"), name })) });
  assert.ok(taskRows(ask(agency, "/api/sections/plan"), { link }).every((row) => row.actions.includes("done")));
  const own = ask(workshop, "/api/work/v1/todos");
  assert.ok(todoRows(own).length);
  assert.doesNotMatch(JSON.stringify(own), /plane/i);
});

test("my pieces that cannot wait are in Inicio: late, for today or sent back, and once when they are also a task", () => {
  const piece = (id, due_date, more) => ({ work_item: { id, name: id, href: "/" + id }, due_date, assignees: [{ id: "me", display_name: "Marta" }], ...more });
  const value = { schema_version: "nexo-estudio.v1", to_review: [{ work_item: { id: "sent" } }], pending: [piece("late", "2026-12-22"), piece("today", "2026-12-25"), piece("tomorrow", "2026-12-26"), piece("sent", "2026-12-20"), piece("back", null, { changes: { by: { display_name: "Luis" }, text: "El TAE no se lee" } })] };
  const rows = ownPieceRows(value, { page: "/p/", now });
  assert.deepEqual(rows.map((one) => [one.id, one.href, one.body]), [["late", "/p/?abre=late", ""], ["today", "/p/?abre=today", ""], ["back", "/p/?abre=back", "Luis: El TAE no se lee"]]);
  assert.deepEqual(listsOf(rows, new Map(), { now }).mine.map((group) => [group.id, group.rows.map((one) => one.id)]), [["late", ["late"]], ["today", ["today", "back"]]]);
  assert.deepEqual(listsOf([...rows, ...taskRows(task({ id: "t1", href: "/late" }), { link: (href) => href })], new Map(), { now }).mine.flatMap((group) => group.rows.map((one) => one.source + one.id)).sort(), ["piecesback", "piecestoday", "taskst1"]);
  assert.throws(() => ownPieceRows({}, { page: "/p/" }), { status: 502 });
});

test("what somebody decided is said only when it is known whole, and without a name nobody is made up", () => {
  const say = (outcome) => outcomeOf({ schema_version: "oiksys-work.v1", outcome });
  assert.deepEqual(say({ action: "approve", title: "Cartel", by: { id: "u1", name: "Olga" }, at: "2026-12-25T10:30:00Z" }), { action: "approve", title: "Cartel", by: "Olga", by_id: "u1", at: "2026-12-25T10:30:00Z" });
  assert.deepEqual(say({ action: "done", title: "Cartel", by: null, at: null }), { action: "done", title: "Cartel", by: "", by_id: null, at: null });
  assert.deepEqual([say({ action: "exploded", title: "Cartel" }), say({ action: "done" }), outcomeOf(null)], [null, null, null]);
});

const VISITS = { id: "visits", label: "Citas", href: "/visits/", home: "/api/visits/v1/home" }, sentBy = (app, items) => applicationRows({ schema_version: "oiksys-work.v1", items }, app);
const many = (n, due, more = {}) => Array.from({ length: n }, (_, i) => ({ id: `${due}-${more.client?.id ?? ""}-${i}`, title: "Visita " + i, due, ...more }));
test("however many rows an application sends, each client has its own and all of them are counted", () => {
  const clients = Array.from({ length: 21 }, (_, i) => ({ id: "cl_" + i, name: "Cliente " + i }));
  const late = Array.from({ length: 5000 }, (_, i) => ({ id: "v" + i, title: "Visita " + i, due: "2026-12-20", client: clients[i % 20] })), cloud = many(5, "2026-12-25", { client: clients[20] });
  const from = performance.now(), lists = listsOf(sentBy(VISITS, [...late, ...cloud]), new Map(), { now }), said = byClient(lists, clients), took = performance.now() - from;
  assert.deepEqual([said.get("cl_20").length, said.get("cl_20")[0].title, said.get("cl_0").length, countOf(lists)], [5, "Visita 0", 250, 5005]);
  assert.ok(took < 1000, `${Math.round(took)} ms: a formatter for each row takes several seconds`);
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

test("the list of Clientes gets what Inicio has about each one: any source, in its order, and nothing for who has nothing", () => {
  const clients = [{ id: "cl_1", name: "Uno" }, { id: "cl_2", name: "Dos", plane: "p2" }, { id: "cl_3", name: "Tres" }, { id: "cl_4", name: "Igual" }, { id: "cl_5", name: "Igual" }], open = { link: (href) => href };
  const rows = [
    ...todoRows({ schema_version: "oiksys-work.v1", items: [{ id: "d1", title: "Medir", due: "2026-12-29", client: { id: "cl_1", name: "Uno" } }, { id: "d2", title: "Llamar", due: "2026-12-26", client: { id: "cl_1", name: "Uno" } }] }),
    // Plane names the project, and Recepción only the name: it counts when it can only be of one.
    ...pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ work_item: { id: "w", name: "Carrusel" }, project: { id: "p2", name: "Otro nombre" }, approval: { execution_id: "e1" }, can: ["approve"] }] }, { ...open, approves: true }),
    ...receptionRows({ schema_version: "oiksys.reception.summary.v1", items: ["Tres", "Igual"].map((name) => ({ id: "r" + name, title: "Hola", client_name: name, unassigned: false, can: ["seen"] })) }),
    ...signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ["cl_1", "cl_2", "cl_2"].map((id, i) => ({ ad: { name: "ad" + i }, client: { id, name: id } })) } }, { results: "/r/", pieces: "/p/" }),
  ];
  const said = byClient(listsOf(rows, new Map([["todos:d2", "2027-01-04"]]), { now }), clients), of = (id) => (said.get(id) ?? []).map((one) => [one.place, one.title]);
  assert.deepEqual(of("cl_1"), [["mine", "Un anuncio necesita que lo mires"], ["mine", "Medir"], ["later", "Llamar"]]);
  assert.deepEqual(of("cl_2"), [["mine", "Carrusel"], ["mine", "2 anuncios necesitan que los mires"]]);
  assert.deepEqual([of("cl_3"), of("cl_4"), of("cl_5")], [[["arrived", "Hola"]], [], []]);
});

test("a to-do and the notice that it was given are one thing beside its client, and the notice that it was finished is the only one", () => {
  const client = { id: "cl_1", name: "Uno" }, schema_version = "oiksys-work.v1", item = { id: "d1", title: "Medir", client };
  const said = (items, notices, later = new Map()) => (byClient(listsOf([...todoRows({ schema_version, items }), ...todoNoticeRows({ notices })], later, { now }), [client]).get("cl_1") ?? []).map((one) => [one.place, one.title]);
  const given = { id: "n1", kind: "assigned", from: { name: "Clara" }, item, seen: false, at: null }, finished = { ...given, id: "n2", kind: "completed" };
  assert.deepEqual(said([item], [given]), [["mine", "Medir"]]);
  assert.deepEqual(said([item], [given], new Map([["todos:d1", "2999-01-01"]])), [["later", "Medir"]]);
  assert.deepEqual(said([], [finished]), [["arrived", "Clara ha terminado «Medir»"]]);
});

const plan = (items, more = {}) => ({ schema_version: "nexo-plan.v1", day: "2026-12-25", timezone: "Europe/Madrid", state: "available", more: false, sources: { hoy: { state: "available" } }, items, ...more }), from = (section, own) => ({ title: "Cosa " + section, href: "/demo/" + section, source: { section }, ...own });
const paid = (own) => signalRows({ schema_version: "nexo-paid.v1", offer_alerts: [], alerts: [], ready_to_publish: [], ...own }, { results: "/r", pieces: "/p", link }), offer = { work_item: { id: "o1", name: "Oferta", href: "/demo/paid" }, state: "vencida", active_ads: 2 };
test("what the plan says is urgent is so in its row, also when another source says that row", () => {
  const urgent = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], new Map(), { now }).mine.flatMap((group) => group.rows).map((one) => [one.title, one.urgent]);
  assert.deepEqual(urgent([from("hoy", { id: "a", urgent: true }), from("hoy", { id: "b", title: "Otra", urgent: "true" }), from("hoy", { id: "c", title: "Sin decir" })]), [["Cosa hoy", true], ["Otra", false], ["Sin decir", false]], "only what it says for sure");
  assert.deepEqual(urgent([from("paid", { urgent: true })], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", true]]);
  assert.deepEqual(urgent([from("paid", {})], paid({ offer_alerts: [offer] })), [["Oferta ha caducado y sus anuncios siguen", false]]);
});

test("what is of the whole team says so, also when another source says that row", () => {
  const shared = (items, more = []) => listsOf([...taskRows(plan(items), { link }), ...more], new Map(), { now }).mine.flatMap((group) => group.rows).map((one) => one.shared);
  assert.deepEqual(shared(["shared", "personal", "own", undefined, true].map((scope, n) => from("hoy", { id: "s" + n, title: "Cosa " + n, scope }))), [true, false, false, false, false]);
  assert.deepEqual([shared([from("paid", { scope: "shared" })], paid({ offer_alerts: [offer] })), shared([from("paid", { scope: "personal" })], paid({ offer_alerts: [offer] }))], [[true], [false]]);
});

test("what the plan brings from the offers and from the conversations is a row too, once", () => {
  const rows = taskRows(plan([from("hoy", { id: "a" }), from("paid", { id: "b", date: "2026-12-20" }), from("recepcion", { date: "2026-12-20T10:00:00Z" }), from("hoy", { id: "a", title: "Repetida" })]), { link });
  assert.deepEqual(rows.map((one) => [one.title, one.label ?? "Tarea", one.due, one.actions]), [["Cosa hoy", "Tarea", null, ["later", "openPlane"]], ["Cosa paid", "Ofertas", "2026-12-20", ["later", "openPlane"]], ["Cosa recepcion", "Recepción", null, ["openPlane"]], ["Repetida", "Tarea", null, ["openPlane"]]]);
  const mine = (all) => listsOf(all, new Map(), { now }).mine.map((group) => [group.id, group.rows.map((one) => one.title)]);
  assert.deepEqual(mine(rows), [["late", ["Cosa paid"]], ["today", ["Cosa recepcion"]], ["undated", ["Cosa hoy", "Repetida"]]], "the day a message arrived is not a deadline");
  const inbox = receptionRowsOfPlane([{ id: "m1", title: "Mensaje", href: "/demo/recepcion" }]);
  assert.deepEqual(mine([...rows, ...paid({ offer_alerts: [offer] }), ...inbox]).flatMap(([, titles]) => titles).sort(), ["Cosa hoy", "Mensaje", "Oferta ha caducado y sus anuncios siguen", "Repetida"], "its own source knows more of it");
  // Another matter of the same work: a piece to review is not the offer that has to be renewed.
  const review = pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ work_item: { name: "Banner", href: "/demo/paid" } }] }, { link, approves: true });
  assert.ok(mine([...rows, ...review]).flatMap(([, titles]) => titles).includes("Cosa paid"));
  assert.equal(taskRows(plan([from("hoy", { title: "" })]), { link })[0].title, "Revisa en Plane");
});

test("what is wrong with the adverts of a client opens that client in Resultados, and what is of several opens them all", () => {
  const project = "11111111-1111-4111-8111-111111111111", ad = (name, id) => ({ ad: { name }, client: id && { id, name: "Uno" } });
  const at = (own) => paid(own).map((one) => one.href);
  assert.deepEqual(at({ offer_alerts: [{ ...offer, project: { id: project, name: "Uno" } }, { ...offer, client: { id: "cl_b", name: "Dos" } }, offer] }), ["/r?cliente=" + project, "/r?cliente=cl_b", "/r?cliente=todos"]);
  assert.deepEqual([[ad("a", "cl_a"), ad("b", "cl_a")], [ad("a", "cl_a"), ad("b", "cl_b")], [ad("a")], [ad("a", "x&y")]].flatMap((alerts) => at({ alerts })), ["/r?cliente=cl_a", "/r?cliente=todos", "/r?cliente=todos", "/r?cliente=todos"]);
  assert.deepEqual(paid({ offer_alerts: [offer], next_cursor: { offer_alerts: "c" } }).more, [{ id: "offers", href: "/r?cliente=todos" }]);
  const [ready] = at({ ready_to_publish: [{ work_item: { name: "Cartel" } }] });
  assert.deepEqual([ready, piecesPlace(ready.slice(2)).step], ["/p?paso=publicar", "approved"], "and the pieces that can be published, the step they are in");
});

test("a date with its hour is read in the zone of the plan, against its own day", () => {
  const read = (date, more) => { const [row] = taskRows(plan([from("hoy", { id: "a", date, reason: "Vence 2026-12-25T10:00:00Z" })], more), { link }), [group] = listsOf([row], new Map(), { now: new Date("2026-12-26T11:00:00Z") }).mine; return [row.due, row.hour, group.id]; };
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
  assert.deepEqual([titles(short), short.more], [[whole[0], "Al menos un anuncio necesita que lo mires", "Al menos 2 piezas listas para publicar"], [{ id: "offers", href: "/r?cliente=todos" }]]);
  const several = paid({ alerts: [ad, { ad: { name: "Cero" }, client: { id: "cl_2", name: "Dos" } }], next_cursor: { alerts: "c" } });
  assert.equal(byClient(listsOf(several, new Map(), { now }), [{ id: "cl_1", name: "Uno" }]).get("cl_1")[0].title, "Al menos un anuncio necesita que lo mires");
});
