// The rows of Inicio, from what each source answers: which button each one may have, and in which list it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, agentRows, byClient, countOf, flat, incomingReader, listsOf, nextTo, notificationRows, pieceRows, placeOf, receptionRows, signalRows, taskRows } from "../public/_frame/v1/home-model.js";
import { workDemo } from "../deploy/work-demo.mjs";

const link = (href) => (typeof href === "string" ? "https://plane.example" + href : null), now = new Date("2026-12-25T11:00:00Z");
const tasks = (...items) => taskRows({ schema_version: "nexo-plan.v1", items: items.map((own) => ({ source: { section: "hoy" }, title: "Entregar", href: "/demo/1", ...own })) }, { link });
const studio = (...to_review) => ({ schema_version: "nexo-estudio.v1", to_review });

test("a task opens where it lives, whatever its answer says: OikSys changes nothing in Plane", () => {
  assert.deepEqual(tasks({}, { id: "t1", revision: 1, can: ["done", "assign"] }).map((row) => [row.actions, row.href]), [[["openPlane"], "https://plane.example/demo/1"], [["openPlane"], "https://plane.example/demo/1"]]);
});

test("a piece is decided only by whoever approves, and only with the data of its approval", () => {
  const format = { work_item: { name: "Banner", href: "/demo/2" }, project: { name: "Uno" }, approval: { execution_id: "e1" } }, proposal = { work_item: { name: "Propuesta", href: "/demo/3" }, what: "proposal" };
  assert.deepEqual(pieceRows(studio(format), { link, approves: false }), []);
  assert.deepEqual(pieceRows(studio(format, proposal), { link, approves: true }).map((row) => row.actions), [["review", "approve", "openPlane"], ["openPlane"]], "as Plane answers today");
});

test("a conversation opens in its application, and only at the address of one", () => {
  const id = "rcp_" + "a".repeat(26), talk = (own) => receptionRows({ schema_version: "oiksys.reception.summary.v1", items: [{ id, title: "Hola", href: "/reception/#" + id, ...own }] })[0];
  assert.deepEqual([talk({}).kind, talk({}).actions, talk({}).href], ["decision", ["open"], "/reception/#" + id]);
  assert.deepEqual([talk({ client_name: "Uno" }).kind, talk({ client_name: "Uno" }).client.name], ["notice", "Uno"]);
  for (const href of [null, "https://otro.example/", "/reception/#otra", "javascript:alert(1)"]) assert.equal(talk({ href }).href, null);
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
  for (const read of [() => taskRows({}, { link }), () => pieceRows({ schema_version: "nexo-estudio.v1" }, { link }), () => receptionRows({ items: [] }), () => notificationRows(null, { link }), () => signalRows({}, {})]) assert.throws(read, { status: 502 });
});

test("work, decisions and signals are yours; what somebody said has arrived", () => {
  const rows = [...tasks(...[["a", "2026-12-24"], ["b", "2026-12-25"], ["c", null], ["d", "2027-02-01"]].map(([id, date]) => ({ id, title: id, date }))), ...pieceRows(studio({ work_item: { name: "Banner" }, approval: { execution_id: "e" } }), { link, approves: true }),
    ...agentRows([{ id: "n1", title: "Listo", created_at: "2026-12-25T08:00:00Z", read: false }, { id: "n2", title: "Visto", created_at: "2026-12-24T08:00:00Z", read: true }])];
  const lists = listsOf(rows, { now });
  assert.deepEqual(lists.mine.map((group) => [group.id, group.rows.map((row) => row.id)]), [["late", ["a"]], ["today", ["b", "e"]], ["later", ["d"]], ["undated", ["c"]]]);
  assert.deepEqual([lists.arrived, lists.seen].map((part) => part.map((row) => row.id)), [["n1"], ["n2"]]);
  assert.equal(countOf(lists), 5);
  assert.equal(nextTo(flat(lists, "mine"), "tasks:a"), "tasks:b");
  assert.equal(nextTo(flat(lists, "mine"), "tasks:c"), "tasks:d", "the last one leaves the focus in the one before");
});

test("the adverts that go badly are one row, and it says whose each one is", () => {
  const read = (...ads) => signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ads.map(([name, client]) => ({ ad: { name }, value: "sube", client: { id: "cl_" + client, name: client } })) } }, { results: "/r", pieces: "/p" });
  const [two, ...none] = read(["Nova", "Uno"], ["Cero", "Dos"]);
  assert.deepEqual([two.client, two.ads.map((ad) => ad.client.name), two.actions, two.href, none], [null, ["Uno", "Dos"], ["see"], "/r", []]);
  assert.equal(read(["Nova", "Uno"], ["Otro", "Uno"])[0].client.name, "Uno");
});

test("the address says the view and the open row, and keeps what it does not know", () => {
  assert.deepEqual(placeOf(addressOf("?otra=1", { view: "arrived", open: "tasks:t1" })), { view: "arrived", open: "tasks:t1" });
  assert.equal(addressOf("?otra=1&abre=x&ver=llegado", { view: "mine" }), "?otra=1");
  assert.deepEqual(placeOf("?ver=tarde"), { view: "mine", open: null });
});

test("the example agency answers rows that can be drawn, and the workshop has none of its applications", () => {
  const clients = ["Uno", "Dos", "Tres", "Cuatro"].map((name, i) => ({ id: "cl_" + String(i).padStart(26, "0"), name })), ask = (company, path) => workDemo({ company, clients }).answer("GET", new URL(path, "http://localhost"));
  const [, plan] = ask("agency", "/api/sections/plan"), [, pieces] = ask("agency", "/api/sections/studio"), [, talks] = ask("agency", "/api/reception/v1/summary");
  assert.equal(taskRows(plan, { link }).length, 5);
  assert.ok(pieceRows(pieces, { link, approves: true }).every((row) => row.actions.includes("approve")));
  assert.ok(receptionRows(talks).every((row) => row.href));
  for (const path of ["/api/sections/plan", "/api/agentes/v2/notices"]) assert.equal(ask("workshop", path)[0], 404);
});

test("the list of Clientes gets what Inicio has about each one: any source, in its order, and nothing for who has nothing", () => {
  const clients = [{ id: "cl_1", name: "Uno" }, { id: "cl_2", name: "Dos", plane: "p2" }, { id: "cl_3", name: "Tres" }, { id: "cl_4", name: "Igual" }, { id: "cl_5", name: "Igual" }], open = { link: (href) => href };
  const rows = [
    ...taskRows({ schema_version: "nexo-plan.v1", sources: { hoy: { state: "available" } }, items: [{ id: "t1", title: "Medir", date: "2026-12-29", client: { id: "cl_1", name: "Uno" }, source: { section: "hoy" } }] }, open),
    // Plane names the project, and Recepción only the name: it counts when it can only be of one.
    ...pieceRows({ schema_version: "nexo-estudio.v1", to_review: [{ work_item: { id: "w", name: "Carrusel" }, project: { id: "p2", name: "Otro nombre" }, approval: { execution_id: "e1" }, can: ["approve"] }] }, { ...open, approves: true }),
    ...receptionRows({ schema_version: "oiksys.reception.summary.v1", items: ["Tres", "Igual"].map((name) => ({ id: "r" + name, title: "Hola", client_name: name, unassigned: false })) }),
    ...signalRows({ schema_version: "nexo-paid.v1", alerts: { items: ["cl_1", "cl_2", "cl_2"].map((id, i) => ({ ad: { name: "ad" + i }, client: { id, name: id } })) } }, { results: "/r/", pieces: "/p/" }),
  ];
  const said = byClient(listsOf(rows, { now }), clients), of = (id) => (said.get(id) ?? []).map((one) => [one.place, one.title]);
  assert.deepEqual(of("cl_1"), [["mine", "Un anuncio necesita que lo mires"], ["mine", "Medir"]]);
  assert.deepEqual(of("cl_2"), [["mine", "Carrusel"], ["mine", "2 anuncios necesitan que los mires"]]);
  assert.deepEqual([of("cl_3"), of("cl_4"), of("cl_5")], [[["arrived", "Hola"]], [], []]);
});
