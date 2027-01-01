// What the search box finds of what waits for a person (search-waiting.js): whose it is, what goes when their permissions change,
// and what it says of a source that is slow, that fails or that has too much.
import assert from "node:assert/strict";
import test from "node:test";
import { askedOf } from "../public/_frame/v1/search-asked.js";
import { createWaiting, FRESH, KEPT } from "../public/_frame/v1/search-waiting.js";
import { namesOf, shareOf } from "../public/_frame/v1/search-words.js";
import { MOST, byTurns, inPlace, noteOf, resultsOf, together, withoutPages } from "../public/_frame/v1/search-model.js";
import ES from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";

const TODAY = "2026-12-30", NOW = Date.parse(TODAY + "T11:00:00Z"), S = ES.search;
const app = (id, label) => ({ id, label, icon: id, href: `/${id}/`, home: `/api/${id}/v1/inicio` });
const data = { person: { id: "00000000-0000-4000-8000-000000000001" }, time_zone: "Europe/Madrid", sources: ["requests", "app:tasks", "app:visits"], catalogue: [{ id: "applications", items: [app("tasks", "Tareas"), app("visits", "Citas")] }] };
const work = (items, more = {}) => ({ schema_version: "oiksys-work.v1", items, ...more });
const invoice = { id: "1", title: "Factura de noviembre", due: "2026-12-15", client: { id: "cl_a" }, context: "En curso" };
const looks = { logo: { src: "/api/bff/v1/client-logo?v=1", width: 64, height: 64, on: "any" }, colour: { value: "#b3400f", ink: "#ffffff" } };
const clients = { clients: [{ id: "cl_a", name: "Cocinas Brizal" }, { id: "cl_b", name: "Obrador Lumbre", ...looks }] };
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

test("the search keeps the signature warning with what an agent left and with a reply to that letter", async () => {
  const at = "2026-12-30T10:00:00Z", title = "Cambio de cuenta";
  const left = { id: "l", app: { id: "mail", name: "Correo", opens: "Buzón" }, who: "Luis", checked: "la firma no es válida", about: title, written_at: at, left_at: at, program: "Codex" };
  const reply = { from: "marta@tejado.test", to: "luis@tejado.test", received_at: at, check: "failed", ready: true };
  const proposal = { id: "r", at, program: "Codex", operation: "mail.reply@1", state: "prepared", seen: "s", subject: "Re: " + title,
    parts: [{ client: null, things: 1, text: "Te llamo.", reply, without: [], items: [{ title, who: [], due: null, labels: [] }] }] };
  const { find } = page({ "/api/bff/v1/left-waiting": { schema_version: "oiksys.left-waiting.v1", waiting: [left] }, "/api/bff/v1/proposals": { proposals: [proposal] } }, { sources: ["left", "changes"] });
  find("cuenta", "m1");
  await settled();
  const [{ items }] = find("cuenta", "m1").groups;
  assert.equal(items.length, 2);
  for (const item of items) assert.match(item.context, /La firma no es válida/);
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

test("what was read minutes ago is not found until it is read again, and it says that it is still looking", async () => {
  const own = page();
  own.find("factura", "m1");
  await settled();
  let arrive;
  own.all["/api/tasks/v1/inicio"] = new Promise((done) => { arrive = done; });
  // A slow application: what it said counts while it answers, and only so long.
  own.later(FRESH);
  own.waiting.refresh();
  own.later(KEPT - FRESH - 1);
  await settled();
  assert.deepEqual([titles(own.find("factura", "m1")), own.find("factura", "m1").pending], [[["tasks", ["Factura de noviembre"]]], []]);
  own.later(1);
  assert.deepEqual([titles(own.find("factura", "m1")), own.find("factura", "m1").pending], [[], ["Tareas"]]);
  arrive(work([]));
  await settled();
  assert.deepEqual([titles(own.find("factura", "m1")), own.find("factura", "m1").pending], [[], []]);
  // The page left open for hours, with the box closed and also with it open.
  for (const comes of [true, false]) {
    const left = page();
    left.find("factura", "m1");
    await settled();
    left.all["/api/tasks/v1/inicio"] = new Promise(() => {});
    left.later(3 * 3600_000);
    if (comes) left.waiting.refresh();
    assert.deepEqual([titles(left.find("factura", "m1")), left.find("factura", "m1").pending.includes("Tareas")], [[], true]);
  }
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
  // An application that says of which clients something will not come: it is not «there is nothing».
  const lacking = page({ "/api/tasks/v1/inicio": work([], { incomplete: ["cl_a"] }) });
  lacking.find("zzz", "m1");
  await settled();
  const none = lacking.find("zzz", "m1");
  assert.deepEqual([none.partial, noteOf({ total: 0, ...none }, S).text], [["Tareas"], `${S.empty}. ${S.partial} Tareas.`]);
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
  assert.deepEqual(items.map(({ title, context }) => [title, context.split(". ")[1]]), [["Factura de noviembre", "Cocinas Brizal"], ["Factura de noviembre", "Obrador Lumbre"], ["Factura oculta", "Cocinas Brizal"]]);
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

const pieces = { ...app("tasks", "Campañas"), search: "/api/tasks/v1/buscar" }, visits = { ...app("visits", "Citas"), search: "/api/visits/v1/buscar" };
const looking = { catalogue: [{ id: "applications", items: [pieces, visits] }] }, foundBy = (found, more = {}) => ({ schema_version: "oiksys-work.v1", found, ...more });
const poster = { id: "7", title: "Cartel de otoño", client: { id: "cl_b" }, state: "Aprobada", done: true, due: "2026-10-01", picture: { src: "/api/tasks/v1/imagen?v=1", small: "/api/tasks/v1/miniatura?v=1", width: 400, height: 500, alt: "Cartel de otoño" } };

test("an application that looks by itself is told each word with the clients called so, and finds also what waits for nobody", async () => {
  const visit = (id, due, more) => ({ id, title: "09:30 · Fotos del local", time: "09:30", client: { id: "cl_b" }, due, ...more });
  const colleague = "00000000-0000-4000-8000-000000000007", film = { ...poster, id: "8", title: "Vídeo", state: "Por aprobar", done: false, picture: undefined, due: "2026-12-31" };
  const own = page({ "/api/tasks/v1/buscar?word=lumbre+cl_b": foundBy([poster, film, { ...film, id: "9", person: { id: colleague }, asks: "espera tu visto bueno" }]), ["/api/bff/v1/people?ids=" + colleague]: { people: [{ id: colleague, name: "Nora Vidal" }] },
    "/api/visits/v1/buscar?word=lumbre+cl_b": foundBy([visit("1", "2027-01-20"), visit("2", "2025-11-03", { state: "Vino", done: true })], { more: true }) }, looking);
  own.waiting.ask("Lumbre");
  await settled();
  const { groups: whole, ...rest } = own.find("Lumbre", "m1"), groups = whole.map(({ id, items }) => ({ id, items: items.map(({ row, ...item }) => item) }));
  // One with its picture opens in large, with what the layer draws of it, the logo of its client too.
  const [[{ row }, bare]] = whole.map(({ items }) => items);
  assert.deepEqual([bare.row, row.key, row.client, row.today, row.shows.picture.src, row.answering], [undefined, "app:tasks:7", { id: "cl_b", name: "Obrador Lumbre", ...looks }, TODAY, "/api/tasks/v1/imagen?v=1", undefined]);
  assert.deepEqual(groups, [
    { id: "app:tasks", items: [{ title: "Cartel de otoño", context: "Campañas. Obrador Lumbre. Aprobada", url: "/tasks/?item=7", look: { picture: "/api/tasks/v1/miniatura?v=1" } }, { title: "Vídeo", context: "Campañas. Obrador Lumbre. Por aprobar. Vence mañana", url: "/tasks/?item=8", look: { icon: "tasks" } },
      { title: "Vídeo", context: "Campañas. Obrador Lumbre. Nora espera tu visto bueno. Vence mañana", url: "/tasks/?item=9", look: { icon: "tasks" } }] },
    { id: "app:visits", items: [{ title: "Fotos del local", context: "Citas. Obrador Lumbre. El 20 de enero, a las 09:30", url: "/visits/?item=1", look: { icon: "visits" } }, { title: "Fotos del local", context: "Citas. Obrador Lumbre. Vino. El 3 de noviembre de 2025, a las 09:30", url: "/visits/?item=2", look: { icon: "visits" } }] }]);
  assert.deepEqual([rest.more, rest.failed, rest.partial], [["Citas"], [], []]);
  // Their rows of Inicio are not read, and nobody is asked twice for the same text.
  assert.ok(!own.asked.some((url) => url.endsWith("/inicio")));
  own.find("Lumbre", "m1");
  assert.equal(own.asked.filter((url) => url.includes("/buscar?")).length, 2);
  // The next text, and the same one later, are asked again.
  own.waiting.refresh();
  own.find("Lumbre", "m1");
  await settled();
  assert.equal(own.asked.filter((url) => url.includes("/buscar?")).length, 4);
});

test("a slow application does not hold the others back, what it says of another text is not shown, and a failure is not «nothing»", async () => {
  let arrive;
  const own = page({ "/api/tasks/v1/buscar?word=cartel": new Promise((done) => { arrive = done; }), "/api/visits/v1/buscar?word=cartel": failure(403), "/api/tasks/v1/buscar?word=vale": foundBy([{ ...poster, title: "" }]), "/api/visits/v1/buscar?word=vale": failure(503) }, looking);
  own.find("cartel", "m1");
  await settled();
  // Without the permission of Citas nothing is said of it.
  assert.deepEqual([own.find("cartel", "m1").pending, own.find("cartel", "m1").failed], [["Campañas"], []]);
  own.find("vale", "m1");
  arrive(foundBy([poster]));
  await settled();
  assert.deepEqual(own.find("vale", "m1"), { groups: [], failed: ["Campañas", "Citas"], partial: [], more: [], pending: [] });
  // Without the clients nobody knows whose the names are, and it says so. The next text asks for them again.
  const blind = page({ "/api/bff/v1/my-clients": failure(503), "/api/tasks/v1/buscar?word=cartel": foundBy([poster]), "/api/visits/v1/buscar?word=cartel": foundBy([]) }, looking);
  blind.find("carte", "m1");
  await settled();
  assert.deepEqual(blind.find("carte", "m1").failed, ["Campañas", "Citas"]);
  blind.all["/api/bff/v1/my-clients"] = clients;
  blind.find("cartel", "m1");
  await settled();
  assert.deepEqual(titles(blind.find("cartel", "m1")), [["tasks", ["Cartel de otoño"]]]);
  // One that could not look through everything gives what it has, and it is said, also with nothing found.
  const half = page({ "/api/tasks/v1/buscar?word=cartel": foundBy([poster], { incomplete: true }), "/api/visits/v1/buscar?word=cartel": foundBy([], { incomplete: true }) }, looking);
  half.find("cartel", "m1");
  await settled();
  const { groups, partial, failed } = half.find("cartel", "m1");
  assert.deepEqual([titles({ groups }), partial, failed], [[["tasks", ["Cartel de otoño"]]], ["Campañas", "Citas"], []]);
});

test("of what comes together, what is called as they wrote goes before what only speaks of it, and this waits for who has not answered", () => {
  const group = (id, ...items) => ({ id, items: items.map((item) => ({ context: "", url: "/x", ...item })) }), ids = (groups) => groups.map(({ id }) => id), named = namesOf("cartel de reyes");
  const sent = group("app:telegram", { title: "Mensaje para «Obrador Lumbre»", context: "Cartel de Reyes. Enviado" }), piece = group("app:campaigns", { title: "Cartel" }, { title: "Cartel de Reyes" }), client = group("clientes", { title: "Obrador Lumbre" });
  // Of an answer, its name is not all that is read large.
  const known = group("respuestas", { name: "Colores", title: "Colores. Los del cartel de Reyes" }), all = [client, sent, piece, known];
  assert.deepEqual(ids(inPlace(all, [], named)), ["clientes", "app:campaigns", "app:telegram", "respuestas"]);
  // Canales answers first: what it has is left for later, and Campañas is not behind it. The client waits for nobody.
  assert.deepEqual(ids(inPlace([client, sent, known], [], named, false)), ["clientes"]);
  assert.deepEqual(ids(inPlace(all, ["clientes"], named, false)), ["clientes", "app:campaigns"]);
  // Campañas took too long: what is on screen stays where it is, and stays.
  assert.deepEqual(ids(inPlace(all, ["clientes", "app:telegram"], named)), ["clientes", "app:telegram", "app:campaigns", "respuestas"]);
  assert.deepEqual(ids(inPlace(all, ["app:telegram"], named, false)), ["app:telegram", "clientes", "app:campaigns"]);
  // With the client named, what is called just so of it goes before an appointment that says it in its name with more, and neither waits for who has not answered.
  const visit = group("app:visits", { title: "Primera semana del horario nuevo", context: "Cita de Autoescuela Timón. El lunes 4, a las 10:00" }), told = group("app:telegram", { title: "Mensaje para Marta", context: "«El horario de la autoescuela ya está.»" });
  const hours = group("respuestas", { name: "Horario", title: "Horario. Desde el 7 de enero, de nueve a dos.", context: "Lo que sabemos de Autoescuela Timón" }), who = group("contactos", { title: "Sergio Calvo", context: "Lleva los horarios de Autoescuela Timón" });
  for (const [whole, last] of [[true, ["app:telegram"]], [false, []]]) assert.deepEqual(ids(inPlace([who, told, visit, hours], [], namesOf("horario autoescuela"), whole)), ["contactos", "respuestas", "app:visits", ...last]);
});

test("the second look has one order for everything, and what comes later is ordered after it", () => {
  const group = (id, ...titles) => ({ id, items: titles.map((title) => ({ title, context: "", url: "/" + title })) }), order = shareOf("cartel de reyes"), said = (turns) => turns.map(({ ids, items }) => [ids.join(), items.map(({ title }) => title).join()]);
  const known = group("respuestas", "Colores del cartel", "Reyes: cartel"), pieces = group("app:pieces", "Cartel de Reyes", "Cartel");
  const now = byTurns([known, pieces], [], order);
  assert.deepEqual(said(now), [["respuestas,app:pieces", "Reyes: cartel,Cartel de Reyes,Colores del cartel,Cartel"]]);
  // Citas answers later, with one that has every word: nothing moves, and of its own it goes first. Asked again, it is the same.
  const all = [group("app:visits", "Cartel", "Ver el cartel de Reyes"), known, pieces], later = byTurns(all, now.map(({ ids }) => ids), order);
  assert.deepEqual(said(later), [...said(now), ["app:visits", "Ver el cartel de Reyes,Cartel"]]);
  assert.deepEqual(byTurns(all, later.map(({ ids }) => ids), order), later);
  assert.deepEqual(byTurns([], [], order), []);
});

test("an application gives the second look its best, also when there are more than are shown", async () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ id: "n" + i, title: "Cartel " + i }));
  const own = page({ "/api/tasks/v1/buscar?word=cartel": foundBy([...many, { id: "r", title: "Cartel de Reyes" }]), "/api/visits/v1/buscar?word=cartel": foundBy([]) }, looking);
  own.find("cartel", "m1");
  await settled();
  const said = (...by) => titles(own.find("cartel", "m1", ...by))[0][1];
  assert.deepEqual([said().includes("Cartel de Reyes"), said(shareOf("cuándo sale el cartel de reyes"))[0], said().length], [false, "Cartel de Reyes", MOST]);
});

test("the clients of a word go beside it, and when they do not fit it says that it was read by halves", () => {
  const names = new Map([["cl_a", "Cocinas Brizal"], ["cl_b", "Óptica Brizal"]]);
  assert.deepEqual(askedOf("/api/x/v1/buscar", " OPTICA  brizal & ", names), { url: "/api/x/v1/buscar?word=optica+cl_b&word=brizal+cl_a+cl_b&word=%26", cut: false });
  const many = askedOf("/x", "ab b", new Map(Array.from({ length: 80 }, (_, i) => ["cl_" + i, "Ab " + i])));
  assert.deepEqual([many.cut, many.url.match(/cl_/g).length], [true, 100]);
});
