// The rows of Inicio, from what each source answers: which button each one may have, and in which list it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, agentRows, applicationRows, byClient, incomingReader, fitting, flat, laterDays, laterOf, countOf, listsOf, MOST, nextTo, notificationRows, outcomeOf, ownPieceRows, pieceRows, placeOf, receptionRows, signalRows, taskRows, todoRows } from "../public/_frame/v1/home-model.js";
import { workDemo } from "../deploy/work-demo.mjs";

const link = (href) => (typeof href === "string" ? "https://plane.example" + href : null), now = new Date("2026-12-25T11:00:00Z");
const task = (own) => ({ schema_version: "nexo-plan.v1", items: [{ source: { section: "hoy" }, title: "Entregar", href: "/demo/1", date: "2026-12-25", ...own }] });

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

test("an application says whether a row is something to do, a notice or somebody else's turn, and nothing is guessed", () => {
  const app = { id: "visits", href: "/visits/", home: "/api/visits/v1/home", label: "Visitas", icon: "calendar" }, at = "2026-12-25T10:30:00Z", completion = { label: "Visto", past: "Lo has visto" };
  const read = (...items) => applicationRows({ schema_version: "oiksys-work.v1", items: items.map((item, i) => ({ id: "r" + i, title: "Fila " + i, ...item })) }, app);
  const rows = read({ due: "2026-12-25" }, { kind: "task", due: "2026-12-25", completion, revision: 1 }, { kind: "notice", at, due: "2026-12-20" }, { kind: "notice", at: "2026-12-25T11:00:00+01:00", completion, revision: 0 }, { kind: "waiting", due: "2026-12-20", context: "Marta Gil", completion, revision: 1, at });
  assert.deepEqual(rows.map((one) => [one.kind, one.at, one.due, one.unread, one.actions]), [
    ["decision", null, "2026-12-25", false, ["open"]], ["decision", null, "2026-12-25", false, ["done", "open"]],
    ["notice", at, null, true, ["open"]], ["notice", "2026-12-25T11:00:00+01:00", null, true, ["done", "open"]], ["waiting", null, "2026-12-20", false, ["open"]]]);
  assert.deepEqual(rows.map((one) => one.completion?.endpoint), [undefined, app.home, undefined, app.home, undefined]);
  const lists = listsOf(rows, new Map(), { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((one) => one.id)]), [["today", ["r0", "r1"]], ["others", ["r4"]]]);
  assert.deepEqual(lists.arrived.map((one) => one.id), ["r2", "r3"]);
  assert.equal(countOf(lists), 2);
  // Without its moment, or with only a part of it, it is not a notice, and it does not turn into something to do either:
  // it is said that it came badly.
  const bad = read({ kind: "notice" }, { kind: "notice", at: "2026-12-25" }, { kind: "notice", at: "ayer" }, { kind: "notice", at: "2026-12-25T10:30:00" }, { kind: "notice", at: "2026-13-25T10:30:00Z" }, { kind: "notice", at: 1766659800000 });
  assert.deepEqual([bad.length, bad.wrong], [0, Array.from({ length: 6 }, (_, i) => `items[${i}].at is not a moment with its time zone`)]);
  // What this version does not know stays as something to do.
  assert.deepEqual(read({ kind: "later" }, { kind: ["notice"] }, { kind: "constructor" }, { kind: null }).map((one) => one.kind), Array(4).fill("decision"));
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
    ...receptionRows({ schema_version: "oiksys.reception.summary.v1", items: ["Tres", "Igual"].map((name) => ({ id: "r" + name, title: "Hola", client_name: name, unassigned: false })) }),
    ...signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ["cl_1", "cl_2", "cl_2"].map((id, i) => ({ ad: { name: "ad" + i }, client: { id, name: id } })) } }, { results: "/r/", pieces: "/p/" }),
  ];
  const said = byClient(listsOf(rows, new Map([["todos:d2", "2027-01-04"]]), { now }), clients), of = (id) => (said.get(id) ?? []).map((one) => [one.place, one.title]);
  assert.deepEqual(of("cl_1"), [["mine", "Un anuncio necesita que lo mires"], ["mine", "Medir"], ["later", "Llamar"]]);
  assert.deepEqual(of("cl_2"), [["mine", "Carrusel"], ["mine", "2 anuncios necesitan que los mires"]]);
  assert.deepEqual([of("cl_3"), of("cl_4"), of("cl_5")], [[["arrived", "Hola"]], [], []]);
});
