// What the search box finds of what waits for a person (search-waiting.js): whose it is, what goes when their permissions change,
// and what it says of a source that is slow, that fails or that has too much.
import assert from "node:assert/strict";
import test from "node:test";
import { createWaiting, FRESH } from "../public/_frame/v1/search-waiting.js";
import { MOST, inPlace, noteOf, resultsOf, together, withoutPages } from "../public/_frame/v1/search-model.js";
import ES from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";

const TODAY = "2026-12-30", NOW = Date.parse(TODAY + "T11:00:00Z"), S = ES.search;
const app = (id, label) => ({ id, label, icon: id, href: `/${id}/`, home: `/api/${id}/v1/inicio` });
const data = { person: { id: "00000000-0000-4000-8000-000000000001" }, time_zone: "Europe/Madrid", sources: ["requests", "app:tasks", "app:visits"], catalogue: [{ id: "applications", items: [app("tasks", "Tareas"), app("visits", "Citas")] }] };
const work = (items, more = {}) => ({ schema_version: "oiksys-work.v1", items, ...more });
const invoice = { id: "1", title: "Factura de noviembre", due: "2026-12-15", client: { id: "cl_a" }, context: "En curso" };
const clients = { clients: [{ id: "cl_a", name: "Cocinas Brizal" }, { id: "cl_b", name: "Obrador Lumbre" }] };
const requests = { schema_version: "oiksys.requests.v1", mine: [], to_answer: [], to_send: [] };
const settled = async () => { for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done)); };

/** A page of one person: `answers`, by address; each one can be a value, an error with its status or a promise. */
function page(answers, more = {}) {
  const asked = [], all = { "/api/tasks/v1/inicio": work([invoice]), "/api/visits/v1/inicio": work([]), "/api/bff/v1/my-clients": clients, "/api/bff/v1/requests": requests, ...answers };
  let at = NOW, told = 0;
  const read = async (url) => { asked.push(url); const said = await all[url]; if (said instanceof Error || said === undefined) throw said ?? Object.assign(new Error(url), { status: 404 }); return said; };
  const waiting = createWaiting({ data: { ...data, ...more }, read, pages: PAGES, changed: () => { told++; }, now: () => at });
  return { asked, all, waiting, find: waiting.find, later: (ms) => { at += ms; }, told: () => told };
}
const failure = (status) => Object.assign(new Error("http_" + status), { status });
const titles = (found) => found.groups.map((group) => [group.id.replace("app:", ""), group.items.map((item) => item.title)]);

test("what waits is found on any page by its name, its client or what is read under it, and leads to its own page", async () => {
  const { find, asked } = page();
  // The first answer of the search is what starts the reading: until then nobody knows with which permissions.
  assert.deepEqual([find("factura", "m1").groups, find("factura", "m1").pending], [[], [S.groups.inicio, "Tareas", "Citas"]]);
  await settled();
  assert.deepEqual(find("FACTURA", "m1"), { groups: [{ id: "app:tasks", items: [{ title: "Factura de noviembre", context: "Tareas. Cocinas Brizal. En curso. Venció el 15 de diciembre", url: "/tasks/?item=1", look: { icon: "tasks" } }] }], failed: [], partial: [], more: [], pending: [] });
  for (const text of ["noviembre factura", "brizal factura", "vencio", "fáctura"]) assert.deepEqual(titles(find(text, "m1")), [["tasks", ["Factura de noviembre"]]], text);
  assert.deepEqual(find("presupuesto", "m1").groups, []);
  // Twenty keys later nobody has been asked again.
  const before = asked.length;
  for (let i = 0; i < 20; i++) find("factura" + "x".repeat(i), "m1");
  await settled();
  assert.equal(asked.length, before);
  assert.equal(asked.filter((url) => url === "/api/tasks/v1/inicio").length, 1);
});

test("with other permissions nothing that was read before is looked at, also while it is read again", async () => {
  const own = page();
  own.find("factura", "m1");
  await settled();
  assert.equal(own.find("factura", "m1").groups.length, 1);
  // The client has been taken from them, and Tareas takes its time to say so.
  let arrive;
  own.all["/api/tasks/v1/inicio"] = new Promise((done) => { arrive = done; });
  const now = own.find("factura", "m2");
  assert.deepEqual([now.groups, now.pending.includes("Tareas")], [[], true]);
  await settled();
  assert.deepEqual([own.find("factura", "m2").groups, own.find("factura", "m2").pending], [[], ["Tareas"]]);
  arrive(work([]));
  await settled();
  assert.deepEqual(own.find("factura", "m2"), { groups: [], failed: [], partial: [], more: [], pending: [] });
  // An answer to what was asked before the change is not taken either.
  let late;
  own.all["/api/tasks/v1/inicio"] = new Promise((done) => { late = done; });
  own.find("factura", "m3");
  own.all["/api/tasks/v1/inicio"] = work([]);
  own.find("factura", "m4");
  late(work([invoice]));
  await settled();
  assert.deepEqual(own.find("factura", "m4").groups, []);
  // Without a mark nobody knows what they may do: nothing is found, and it does not say that there is nothing.
  own.all["/api/tasks/v1/inicio"] = work([invoice]);
  own.find("factura", "m5");
  await settled();
  assert.deepEqual(own.find("factura", undefined), { groups: [], failed: [S.groups.inicio, "Tareas", "Citas"], partial: [], more: [], pending: [] });
});

test("what is old is read again when the person comes back to the box, and meanwhile it counts", async () => {
  const own = page();
  own.find("factura", "m1");
  await settled();
  const once = own.asked.length;
  own.later(FRESH - 1);
  own.waiting.refresh();
  assert.equal(own.asked.length, once);
  own.later(1);
  own.all["/api/tasks/v1/inicio"] = work([{ ...invoice, title: "Factura de diciembre" }]);
  own.waiting.refresh();
  assert.deepEqual([titles(own.find("factura", "m1")), own.find("factura", "m1").pending], [[["tasks", ["Factura de noviembre"]]], []]);
  await settled();
  assert.deepEqual(titles(own.find("factura", "m1")), [["tasks", ["Factura de diciembre"]]]);
});

test("a slow source holds nobody back, and one that fails is not one that has nothing", async () => {
  let arrive;
  const own = page({ "/api/tasks/v1/inicio": new Promise((done) => { arrive = done; }), "/api/visits/v1/inicio": work([{ id: "9", title: "10:00 · Factura y firma", due: TODAY, client: { id: "cl_b" } }]) });
  own.find("factura", "m1");
  await settled();
  const some = own.find("factura", "m1");
  assert.deepEqual([titles(some), some.pending], [[["visits", ["10:00 · Factura y firma"]]], ["Tareas"]]);
  arrive(failure(503));
  await settled();
  assert.deepEqual([titles(own.find("factura", "m1")), own.find("factura", "m1").failed, own.find("factura", "m1").pending], [[["visits", ["10:00 · Factura y firma"]]], ["Tareas"], []]);
  // What is not of this person is not said at all; what was read by halves is.
  for (const status of [403, 404]) {
    const other = page({ "/api/tasks/v1/inicio": failure(status) });
    other.find("factura", "m1");
    await settled();
    assert.deepEqual(other.find("factura", "m1"), { groups: [], failed: [], partial: [], more: [], pending: [] }, String(status));
  }
  const half = page({ "/api/tasks/v1/inicio": work([invoice], { incomplete: true }) });
  half.find("zzz", "m1");
  await settled();
  assert.deepEqual(half.find("zzz", "m1").partial, ["Tareas"]);
});

test("each one says what it is, of whom and for when, and shows its picture", async () => {
  const picture = { src: "/api/campaigns/v1/pictures/big.png", small: "/api/campaigns/v1/pictures/small.png", width: 420, height: 594, alt: "El cartel" }, items = [app("plane-tasks", "Tareas"), app("appointments", "Citas"), app("campaigns", "Campañas")];
  const own = page({ "/api/plane-tasks/v1/inicio": work([{ ...invoice, title: "Factura de noviembre", due: "2026-12-29" }]), "/api/appointments/v1/inicio": work([{ id: "2", title: "17:15 · Revisar la factura", due: "2027-01-04", time: "17:15", client: { id: "cl_b" } }]),
    "/api/campaigns/v1/inicio": work([{ id: "3", title: "Cartel de la factura", due: "2026-12-31", client: { id: "cl_b" }, context: "Por aprobar, versión 2", picture, person: { id: "00000000-0000-4000-8000-000000000002" }, asks: "espera tu visto bueno" }]),
    "/api/bff/v1/people": { people: [] } }, { sources: items.map(({ id }) => "app:" + id), catalogue: [{ id: "applications", items }] });
  own.find("factura", "m1");
  await settled();
  const found = own.find("factura", "m1").groups.map(({ id, items: [{ title, context, look }] }) => [id, title, context, look]);
  assert.deepEqual(found.slice(0, 2), [["app:plane-tasks", "Factura de noviembre", "Tarea de Cocinas Brizal, en Plane. En curso. Venció ayer", { icon: "plane-tasks" }], ["app:appointments", "Revisar la factura", "Cita de Obrador Lumbre. El lunes 4, a las 17:15", { icon: "appointments" }]]);
  // Who asks, when their name is known; until then, its state.
  assert.deepEqual(found[2], ["app:campaigns", "Cartel de la factura", "Obrador Lumbre. Por aprobar, versión 2. Vence mañana", { picture: "/api/campaigns/v1/pictures/small.png" }]);
});

test("a word that is in everything gives a few of each, with the ones that are called so first, and says that there are more", async () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: String(i), title: i === 150 ? "Cocinas Brizal, cartel" : `Tarea ${i}`, due: TODAY, client: { id: "cl_a" } }));
  const own = page({ "/api/tasks/v1/inicio": work(many) });
  own.find("brizal", "m1");
  await settled();
  const found = own.find("brizal", "m1");
  assert.deepEqual([found.groups[0].items.length, found.groups[0].items[0].title, found.more], [MOST, "Cocinas Brizal, cartel", ["Tareas"]]);
});

test("two things with the same name say of which client each one is, and what draws nothing neither hides a word nor turns it round", async () => {
  const own = page({ "/api/tasks/v1/inicio": work([invoice, { ...invoice, id: "2", client: { id: "cl_b" } }, { ...invoice, id: "3", title: "Fac\u200btura\u202e oculta" }]) });
  own.find("factura", "m1");
  await settled();
  const [{ items }] = own.find("factura", "m1").groups;
  assert.deepEqual(items.map(({ title, context }) => [title, context.split(". ")[1]]), [["Factura de noviembre", "Cocinas Brizal"], ["Factura de noviembre", "Obrador Lumbre"], ["Fac\u200btura oculta", "Cocinas Brizal"]]);
});

test("what the portal itself has for them opens in Inicio, and says what it is", async () => {
  const id = "00000000-0000-4000-8000-0000000000aa", ask = { id, question: "¿Cómo pagan la factura?", client: { id: "cl_a", name: "Cocinas Brizal" }, asked_at: "2026-12-30T09:00:00Z", asked_by: { id: "x", display_name: "Luis" }, state: "asked", your_turn: true };
  const own = page({ "/api/bff/v1/requests": { ...requests, to_answer: [ask] } });
  own.find("factura", "m1");
  await settled();
  const group = own.find("factura pagan", "m1").groups[0];
  assert.deepEqual([group.id, group.items.length, group.items[0].url], ["inicio", 1, `${PAGES.home}?abre=${encodeURIComponent("requests:" + id)}`]);
  assert.match(group.items[0].context, /^Pregunta\. Cocinas Brizal/);
});

test("the box puts what waits after the clients, keeps what is on screen in its place, and its line says what is missing", () => {
  const client = { tipo: "cliente", id: "cl_a", titulo: "Cocinas Brizal", url: "/next/clientes/?cliente=cl_a" }, source = (id, found = [], state = "ok") => ({ fuente: id, estado: state, resultados: found });
  const answer = resultsOf({ fuentes: [source("clientes", [client]), source("herramientas"), source("respuestas", [{ tipo: "respuesta", id: "r", titulo: "Pago", contexto: "Factura a 30 días", url: "/next/clientes/?cliente=cl_a&texto=r" }])], permisos: "m1" }, {}, S);
  assert.equal(answer.mark, "m1");
  const group = (id, title) => ({ id, title, items: [{ title: "Factura", url: "/x/" + title, context: "" }] }), own = { groups: [group("app:tasks", "Tareas")], failed: [], partial: [], more: [], pending: ["Citas"] };
  const first = withoutPages(together(answer, own), []);
  assert.deepEqual([first.groups.map((one) => one.id), first.total], [["clientes", "app:tasks", "respuestas"], 3]);
  assert.deepEqual(noteOf(first, S), { text: `3 resultados. ${S.still} Citas.`, quiet: false });
  // Citas answers later: it goes after what somebody may be about to press.
  const later = together(answer, { ...own, groups: [group("app:visits", "Citas"), ...own.groups], pending: [] });
  assert.deepEqual(inPlace(later.groups, first.groups.map((one) => one.id)).map((one) => one.id), ["clientes", "app:tasks", "respuestas", "app:visits"]);
  const nothing = resultsOf({ fuentes: [source("clientes"), source("herramientas")], permisos: "m1" }, {}, S), none = { groups: [], failed: [], partial: [], more: [], pending: [] };
  const say = (more) => noteOf(together(nothing, { ...none, ...more }), S);
  assert.deepEqual(say({}), { text: S.empty, quiet: false });
  // While somebody has not answered, nobody says that there is nothing.
  assert.deepEqual(say({ pending: ["Tareas"] }), { text: `${S.still} Tareas`, quiet: false });
  assert.deepEqual(say({ failed: ["Tareas"], partial: ["Citas"] }), { text: `${S.failedIn} Tareas. ${S.rest}. ${S.partial} Citas.`, quiet: false });
  // The portal could not look anywhere, and Tareas did: what was found is not hidden behind the failure.
  const down = resultsOf({ fuentes: [source("clientes", [], "error"), source("herramientas", [], "error")], permisos: "m1" }, {}, S);
  assert.deepEqual([noteOf(together(down, none), S).text, noteOf(together(down, { ...none, groups: own.groups }), S).text], [S.failed, `1 resultado. ${S.failedIn} Clientes, Herramientas.`]);
});
