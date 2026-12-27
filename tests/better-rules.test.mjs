// The rules that came with the changes of the sample «antes y después» (deploy/better), without a browser: what goes first
// in Inicio, what is of one client, and which change of a figure is only the least there can be.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationRows, byClient, clientsIn, countOf, firstOf, listsOf, onlyOf } from "../public/_frame/v1/home-model.js";
import { doubtful, sureOf, sureOfRow } from "../public/_frame/v1/results-facts.js";
import { recents } from "../public/_frame/v1/recent.js";

const now = new Date("2026-12-25T11:00:00Z"), one = (key, own) => ({ key, source: "tasks", kind: "work", title: key, client: null, due: null, urgent: false, waits: false, actions: [], ...own });
const names = (groups) => groups.map(({ id, rows }) => [id, rows.map(({ key }) => key).join(" ")]);

test("what is late and what is urgent are one group, in that order, and nothing else changes places", () => {
  const piece = (key, since) => one(key, { source: "pieces", kind: "decision", waits: true, since });
  const rows = [one("late", { due: "2026-12-23" }), one("today", { due: "2026-12-25" }), one("tomorrow", { due: "2026-12-26", urgent: true }), one("week", { due: "2026-12-27" }), piece("new", "2026-12-24T10:00:00Z"), piece("old", "2026-12-20"), one("message", { waits: true })];
  const today = names(listsOf(rows, new Map(), { now }).mine), first = names(listsOf(rows, new Map(), { now, first: true }).mine);
  assert.deepEqual(today[0], ["late", "late"]);
  assert.deepEqual(first[0], ["first", "late tomorrow"]);
  assert.equal(first.find(([id]) => id === "today")[1], "today new old message");
  assert.deepEqual(first.flatMap(([, keys]) => keys.split(" ")).sort(), today.flatMap(([, keys]) => keys.split(" ")).sort(), "nothing is lost");
  assert.deepEqual(names(firstOf([{ id: "others", rows: [one("theirs", { urgent: true })] }])), [["others", "theirs"]], "what waits for another person does not go before what is mine");
});

test("of one client: what is theirs in its group, and what adds up several apart, at the end", () => {
  const hotel = { id: "cl_1", name: "Hotel" }, shop = { id: "cl_2", name: "Óptica" };
  const groups = [{ id: "late", rows: [one("a", { client: shop })] }, { id: "today", rows: [one("b", { client: hotel }), one("both", { ads: [{ client: hotel }, { client: shop }] }), one("twice", { ads: [{ client: hotel }, { client: hotel }] }), one("nobody")] }];
  assert.deepEqual(clientsIn(groups), [{ ...hotel, n: 3 }, { ...shop, n: 2 }]);
  assert.deepEqual(names(onlyOf(groups, "cl_1")), [["today", "b twice"], ["shared", "both"]]);
  assert.deepEqual(names(onlyOf(groups, "cl_2")), [["late", "a"], ["shared", "both"]]);
  assert.deepEqual(onlyOf(groups, "cl_3"), []);
  const hurry = (own) => [{ id: "first", rows: [one("a", { client: hotel }), one("both", { ads: [{ client: hotel }, { client: shop }], ...own })] }, { id: "today", rows: [one("b", { client: hotel })] }];
  assert.deepEqual([names(onlyOf(hurry({ urgent: true }), "cl_1")), names(onlyOf(hurry(), "cl_1"))], [[["first", "a"], ["shared", "both"], ["today", "b"]], [["first", "a"], ["today", "b"], ["shared", "both"]]], "what cannot wait does not go last for being of several");
  assert.deepEqual(clientsIn([{ id: "others", rows: [one("c", { client: hotel })] }]), [{ ...hotel, n: 0 }], "what waits for another person is not counted, as in the tab");
});

test("two clients with the same name are two, and what comes with the name alone is not given to either", () => {
  const first = { id: "cl_1", name: "Hotel" }, second = { id: "cl_2", name: "Hotel" }, shop = { id: "cl_3", name: "Óptica" };
  const groups = [{ id: "today", rows: [one("a", { client: first }), one("b", { client: second }), one("both", { ads: [{ client: first }, { client: second }] }), one("unsaid", { client: { id: null, name: "Hotel" } })] }];
  assert.deepEqual(clientsIn(groups), [{ id: "Hotel", name: "Hotel", n: 1 }, { ...first, n: 2 }, { ...second, n: 2 }]);
  assert.deepEqual(names(onlyOf(groups, "cl_1")), [["today", "a"], ["shared", "both"]], "what is of both is not of one alone");
  assert.deepEqual(names(onlyOf(groups, "Hotel")), [["today", "unsaid"]]);
  // One client alone with that name: the row that brings the name, the project of Plane or only the identifier is theirs.
  const own = [{ id: "today", rows: [one("whole", { client: shop }), one("name", { client: { id: null, name: "Óptica" } }), one("project", { client: { id: "0f8e-uuid", name: "Óptica" } }), one("id", { client: { id: "cl_3", name: "" } })] }];
  assert.deepEqual([clientsIn(own), names(onlyOf(own, "cl_3"))], [[{ ...shop, n: 4 }], [["today", "whole name project id"]]]);
  const bare = [{ id: "today", rows: [one("id", { client: { id: "cl_3", name: "" } })] }];
  assert.deepEqual([clientsIn(bare), clientsIn(bare, [shop])], [[], [{ ...shop, n: 1 }]], "an identifier is not said as a name: the list of clients says it");
});

test("what an application says that has already happened is seen after today's and counted nowhere", () => {
  const app = { id: "visits", label: "Citas", icon: "calendar", home: "/api/citas/home", href: "/citas/" }, client = { id: "cl_" + "1".padStart(26, "0"), name: "Tobi · familia Roble" }, today = "2026-12-25", item = (id, own) => ({ id, title: id, due: today, client, ...own });
  const rows = applicationRows({ schema_version: "oiksys-work.v1", items: [item("arrived", { done: true, revision: 1, completion: { label: "Deshacer", past: "Llegada deshecha" } }), item("comes"), item("week", { due: "2026-12-27" }), item("odd", { done: "yes" })] }, app), lists = listsOf(rows, new Map(), { now });
  assert.deepEqual([names(lists.mine), countOf(lists), clientsIn(lists.mine)[0].n], [[["today", "app:visits:comes app:visits:odd"], ["passed", "app:visits:arrived"], ["week", "app:visits:week"]], 3, 3]);
  assert.deepEqual(byClient(lists, [client]).get(client.id).map(({ place, title }) => [place, title]), [["mine", "comes"], ["mine", "odd"], ["mine", "week"], ["passed", "arrived"]], "beside the name of the client, what there is to do goes first");
  assert.deepEqual(names(firstOf([{ id: "passed", rows: [one("here", { urgent: true })] }])), [["passed", "here"]]);
});

test("with days missing, more is at least that much, and fewer is not known", () => {
  const point = (total) => ({ metrics: { total } }), segment = (current, previous, own) => ({ unit: "lead", status: "partial", table: { total: { total: { current, previous } } }, series: { current: [point(1), point(null)], previous: [point(1), point(1)] }, ...own });
  assert.deepEqual([sureOf(segment(120, 100)), sureOf(segment(80, 100)), sureOf(segment(120, 100, { status: "complete" }))], ["least", false, true]);
  for (const own of [segment(120, 100), segment(80, 100), segment(80, 100, { status: "complete" }), segment(null, 100)]) assert.equal(Boolean(sureOf(own)), !doubtful(own));
  const rows = (own) => [[30, 20], [10, 20], [20, 20]].map(([current, previous]) => sureOfRow(own, { current, previous }));
  assert.deepEqual([rows(segment(120, 100)), rows(segment(120, 100, { status: "complete" }))], [["least", false, false], [true, true, true]], "of a brand that goes the other way than the whole, nothing is known");
});

test("what was opened from Inicio is offered again while it is still there for this person", async () => {
  const kept = new Map([["ok:draft:p1:recent", JSON.stringify([{ title: "Llamar", context: "Inicio", url: "/next/?abre=todos%3An1" }, { title: "Hecha", context: "Inicio", url: "/next/?abre=todos%3An2" }, { title: "Aviso", context: "Inicio", url: "/next/?abre=ads%3Ax" }, { title: "Banner", context: "", url: "/next/estudio/?abre=e1" }])]]);
  Object.assign(globalThis, { sessionStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, location: { origin: "https://portal.example", pathname: "/next/clientes/", search: "" } });
  const answers = { "/api/work/v1/todos": { schema_version: "oiksys-work.v1", items: [{ id: "n1", title: "Llamar" }] }, "/api/sections/studio": { to_review: [{ work_item: { id: "w1", name: "Banner" }, approval: { execution_id: "e1" } }] } };
  const all = await recents("p1", [{ items: [{ href: "/next/", label: "Inicio" }, { href: "/next/estudio/", label: "Piezas" }] }], { get: async (url) => answers[url] });
  assert.deepEqual(all.map(({ title, context }) => `${title}, ${context}`), ["Llamar, Inicio", "Banner, Piezas"], "a piece is named by its page, and what is done or was never a thing to go back to is not offered");
  assert.equal(JSON.parse(kept.get("ok:draft:p1:recent")).length, 2);
});
