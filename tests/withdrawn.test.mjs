// What waited for a person and somebody has withdrawn, told once in Inicio: where its row is, that nobody has to do anything with it,
// and when it goes. Whom an application tells is in campaigns-application.test.mjs, and the page, in campaigns-company.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationRows, byClient, countOf, flat, listed, listsOf } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { createHome } from "../public/_frame/v1/home-state.js";
import { createTold, toldOf } from "../public/_frame/v1/withdrawn.js";

const MAKER = "11111111-1111-4111-8111-111111111111", HOME = "/api/pieces/v1/home", app = { id: "pieces", label: "Piezas", icon: "apps", home: HOME, href: "/pieces/" };
const now = new Date("2026-12-31T11:00:00Z"), timeZone = "Europe/Madrid", KEY = "app:pieces:withdrawn:gone";
const piece = (id, due, since, more) => ({ id, title: "Pieza " + id, due, client: { id: "cl_1" }, person: { id: MAKER }, asks: "espera tu visto bueno", since: `2026-12-31T0${since}:00:00.000Z`, ...more });
const gone = { ...piece("gone", "2027-01-07", 6), asks: undefined, title: "Cartel de rebajas", at: "2026-12-31T08:12:00.000Z" };
const answer = (items, withdrawn) => ({ schema_version: "oiksys-work.v1", items, withdrawn }), rowsOf = (...how) => applicationRows(answer(...how), app), ids = (rows) => rows.map(({ id }) => id);
const waiting = [piece("today", "2026-12-31", 1), piece("before", "2027-01-07", 5), piece("after", "2027-01-07", 7), piece("late", "2026-12-30", 1), piece("undated", undefined, 1)];

test("it is in the place where the piece was, and it is not one more of what waits", () => {
  const lists = listsOf(rowsOf(waiting, [gone]), { now, timeZone }), before = listsOf(rowsOf([...waiting, piece("gone", "2027-01-07", 6)]), { now, timeZone });
  assert.deepEqual(ids(listed(lists, "mine")), ids(flat(before, "mine")).map((id) => (id === "gone" ? "withdrawn:gone" : id)));
  assert.deepEqual([countOf(lists), ids(flat(lists, "mine")).includes("withdrawn:gone"), byClient(lists, [{ id: "cl_1", name: "Librería" }]).get("cl_1").length], [5, false, 5]);
  for (const list of ["coming", "past", "arrived", "seen"]) assert.deepEqual(lists[list], [], list);
  const [row] = lists.withdrawn;
  assert.deepEqual([row.key, row.title, row.at, row.shows.person, row.client, row.href, row.actions, row.answering, row.finish], [KEY, "Cartel de rebajas", gone.at, { id: MAKER, name: "" }, { id: "cl_1", name: "" }, null, [], undefined, undefined]);
  // Late, for today and without a day too.
  for (const due of ["2026-12-30", "2026-12-31", undefined]) {
    const one = piece("gone", due, 3), place = (all) => ids(all).findIndex((id) => id.endsWith("gone"));
    assert.equal(place(listed(listsOf(rowsOf(waiting, [{ ...gone, ...one }]), { now, timeZone }), "mine")), place(flat(listsOf(rowsOf([...waiting, one]), { now, timeZone }), "mine")), String(due));
  }
});

test("when its day ends, where the company is, it is not told any more", () => {
  const at = (when, zone = timeZone) => listsOf(rowsOf([], [{ ...gone, at: when }]), { now, timeZone: zone }).withdrawn.length;
  assert.deepEqual([at("2026-12-30T23:30:00.000Z"), at("2026-12-30T22:30:00.000Z"), at("2026-12-30T23:30:00.000Z", "UTC")], [1, 0, 0]);
});

test("an application of before says nothing of it, and one that is not right is left out", () => {
  for (const wrong of [undefined, null, "x", {}, [null], [{ ...gone, id: "" }], [{ ...gone, title: " \u200b" }], [{ ...gone, at: "ayer" }], [{ ...gone, at: undefined }]]) assert.deepEqual(ids(rowsOf([waiting[0]], wrong)), ["today"], JSON.stringify(wrong));
  // The same one twice, one that waits again, and more than there can be.
  assert.deepEqual([rowsOf([], [gone, gone]).length, ids(rowsOf([piece("gone", undefined, 1)], [gone])), rowsOf([], Array.from({ length: 30 }, (_, n) => ({ ...gone, id: "g" + n }))).length], [1, ["gone"], 20]);
  // Without its day, its client or who it was, it is told with what there is.
  const [bare] = rowsOf([], [{ id: "a", title: "Cartel", at: gone.at, due: "mañana", client: "cl_1", person: { id: "Nora" }, since: 7 }]);
  assert.deepEqual([bare.title, bare.due, bare.client, bare.shows], ["Cartel", null, null, { person: null, since: null }]);
});

test("it is told once in this browser: the names are written, and what they have been told does not come", async (t) => {
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } });
  t.after(() => (before ? Object.defineProperty(globalThis, "localStorage", before) : delete globalThis.localStorage));
  const of = async (person) => homeReads({ data: { can: [], person: { id: person }, sources: ["app:pieces"], catalogue: [{ id: "applications", items: [app] }] }, pages: {},
    read: async (url) => (url === HOME ? { ...answer([waiting[0]], [gone, { ...gone, id: "other" }]), incomplete: ["cl_2"] } : url.startsWith("/api/bff/v1/people") ? { people: [{ id: MAKER, name: "Nora Vidal" }] } : { clients: [{ id: "cl_1", name: "Librería" }] }) }).sources["app:pieces"]();
  const rows = await of("marta");
  assert.deepEqual([ids(rows), rows[1].shows.person.name, rows[1].client.name, rows.lacking], [["today", "withdrawn:gone", "withdrawn:other"], "Nora Vidal", "Librería", ["cl_2"]]);
  toldOf("marta").add(KEY);
  const next = await of("marta");
  assert.deepEqual([ids(next), next.lacking, next.recent, ids(await of("luis")).length], [["today", "withdrawn:other"], ["cl_2"], [], 3], "only that one, and only for her");
});

test("it has been read once it has been open or in sight for a moment, and that is noted when they leave", () => {
  let clock = 0; const noted = [], told = createTold({ add: (key) => noted.push(key), now: () => clock });
  told.sight("read", true); told.sight("passed", true); clock = 400; told.sight("passed", false); told.opened("open"); clock = 1500; told.sight("late", true); told.sight("never", false);
  assert.deepEqual(noted, [], "nothing goes from under their eyes");
  clock = 1600; told.leave(); told.leave();
  assert.deepEqual(noted.sort(), ["open", "read"]);
  // The time with the page behind another one is not of looking at it.
  noted.length = 0; clock = 90_000; told.back(); clock = 90_300; told.leave();
  assert.equal(noted.includes("late"), false);
  told.back(); clock = 95_000; told.leave();
  assert.equal(noted.includes("late"), true);
});

test("in Inicio it never leads by itself nor is counted, it can be opened, and it goes without a word", async () => {
  let query = "", withdrawn = [gone];
  const home = createHome({ sources: { "app:pieces": async () => rowsOf(waiting.slice(1, 2), withdrawn) }, now: () => now, timeZone, send: async () => assert.fail("nothing is sent"), address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  await home.start();
  assert.deepEqual([home.front(), home.left(), home.beyond().mine], ["app:pieces:before", 1, 0]);
  home.go({ open: KEY });
  assert.deepEqual([home.front(), home.row(KEY).title, home.state().lead], [KEY, "Cartel de rebajas", "app:pieces:before"]);
  withdrawn = [];
  await home.fresh();
  assert.deepEqual([home.front(), home.state().open, home.state().done, home.state().gone], ["app:pieces:before", null, null, null]);
  // The client was taken from them with the page open: at the next read there is nothing of it.
  assert.deepEqual([home.find(KEY), home.lists().withdrawn], [null, []]);
});

test("alone, it leaves nothing waiting", async () => {
  const home = createHome({ sources: { "app:pieces": async () => rowsOf([], [gone]) }, now: () => now, timeZone, send: async () => null, address: { search: () => "", push() {}, replace() {} } });
  await home.start();
  assert.deepEqual([home.front(), home.left(), countOf(home.lists()), listed(home.lists(), "mine").length], [null, 0, 0, 1]);
});
