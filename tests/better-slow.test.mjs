// The changes of the sample «antes y después» (deploy/better) when a source takes long, without a browser: a part is not
// said to be all, nor that there is nothing, while something has not answered. tests/better-pages.test.mjs sees it on screen.
import assert from "node:assert/strict";
import { test } from "node:test";

// The switches are read once, when the page loads.
globalThis.document = { documentElement: { dataset: { okBetter: "client filter first said" } } };
const { createClients } = await import("../public/_frame/v1/clients-state.js"), { createHome } = await import("../public/_frame/v1/home-state.js");
const { applicationRows, clientsIn, countOf, onlyOf } = await import("../public/_frame/v1/home-model.js"), { TOGETHER } = await import("../public/_frame/v1/work-actions.js");

const ID = "cl_" + "1".padStart(26, "0"), tick = () => new Promise((done) => setImmediate(done)), later = () => { let answer, fail; const read = new Promise((done, no) => { answer = done; fail = no; }); return { read, answer, fail }; };
const row = (source, id, own) => ({ key: `${source}:${id}`, source, id, kind: "work", title: id, client: { id: ID, name: "Uno" }, due: null, actions: [], ...own });
const address = (search = "") => ({ search: () => search, push: (next) => { search = next; }, replace: (next) => { search = next; } });
function clientsOf(work, o = {}) {
  const asked = [], reads = Object.fromEntries(Object.entries(work).map(([id, read]) => [id, () => { asked.push(id); return read(); }]));
  const clients = createClients({ blocks: [], figures: Boolean(o.figures), send: async () => null, address: address("?cliente=" + ID),
    reads: { clients: async () => ({ clients: [{ id: ID, name: "Uno", plane: null }], missing: null }), figures: async () => { asked.push("figures"); return { of: new Map(), totals: null }; }, work: reads, later: o.later, block: () => null } });
  return { clients, asked, own: () => clients.workOf(ID).map((one) => one.title) };
}

test("the page of a client says that it is still reading until every source has answered, and only then that there is nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const slow = later(), { clients, own } = clientsOf({ tasks: async () => [], signals: () => slow.read, todos: async () => [] }), started = clients.start();
  assert.equal(clients.workIs(), "reading", "nothing has been asked for yet");
  await tick();
  assert.deepEqual([clients.workIs(), own()], ["reading", []], "two of three have answered that there is nothing");
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([clients.workIs(), own()], ["reading", []], "what there is is shown by now, and it is not known whether that is all");
  slow.answer([row("signals", "Dos anuncios piden un vistazo")]);
  await started;
  assert.deepEqual([clients.workIs(), own()], ["all", ["Dos anuncios piden un vistazo"]]);
});

test("a part of what there is comes with the word that it is a part, and what was put off counts as one more source", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const off = later(), { clients, own } = clientsOf({ tasks: async () => [row("tasks", "Decidir el vídeo")] }, { later: () => off.read }), started = clients.start();
  await tick();
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([clients.workIs(), own()], ["reading", ["Decidir el vídeo"]]);
  off.fail(new Error("down"));
  await started;
  assert.equal(clients.workIs(), "all", "what was put off could not be read: nothing more is coming");
});

test("nor is there nothing when a source has failed, came badly or has more than it gave", async () => {
  const down = async () => { throw Object.assign(new Error("down"), { status: 503 }); }, denied = async () => { throw Object.assign(new Error("no"), { status: 403 }); };
  for (const [read, known] of [[down, "unread"], [async () => Object.assign([], { partial: ["tasks"] }), "unread"], [async () => Object.assign([], { wrong: ["items[0].id is number"] }), "unread"], [async () => Object.assign([], { next: "c" }), "more"], [denied, "all"], [async () => [], "all"]]) {
    const { clients } = clientsOf({ tasks: read, todos: async () => [] });
    await clients.start();
    assert.equal(clients.workIs(), known);
  }
  const { clients } = clientsOf({});
  await clients.start();
  assert.equal(clients.workIs(), "all", "whoever has no source at all is not waiting for any");
});

test("with a client open, what waits for this person is read before the figures of the list", async () => {
  const { clients, asked } = clientsOf({ tasks: async () => [], todos: async () => [] }, { figures: true });
  await clients.start();
  assert.deepEqual(asked, ["tasks", "todos", "figures"]);
});

test("in Inicio, of one client alone, only what is theirs is counted and said to have come late", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const slow = later(), other = { client: { id: "cl_2", name: "Dos" } }, home = createHome({ sources: { todos: async () => [row("todos", "Uno a"), row("todos", "Dos a", other)], tasks: () => slow.read }, send: async () => ({ status: 200, body: {} }), address: address() }), started = home.start();
  assert.equal(home.waits(), true);
  await tick();
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual([home.waits(), countOf(home.lists())], [true, 2], "what goes first and how many there are is not known yet");
  slow.answer([row("tasks", "Dos b", other), row("tasks", "Uno b"), row("tasks", "Dos c", other)]);
  await started;
  const seen = home.lists().mine, all = home.lists(true).mine, many = (groups) => countOf({ mine: onlyOf(groups, ID) });
  assert.deepEqual([home.waits(), home.late(), many(seen), many(all)], [false, 3, 1, 2]);
  assert.deepEqual(clientsIn(all).map(({ name, n }) => [name, n]), [["Dos", 3], ["Uno", 2]], "whoever chooses one is told what is theirs, also what waits to be seen");
  home.show(true, ({ client }) => client.id === ID);
  assert.deepEqual([home.late(), home.state().focus.key], [0, "tasks:Uno b"], "the focus goes to the first of theirs");
});

// The application answers with what it has done, as the contract asks (oiksys-work.v1).
const arrive = async (url, body) => ({ status: 200, body: { revision: body.revision + 1, done: body.done } });
test("who has arrived is not taken back by a read that was asked for before, and how many are left waits for the application", async () => {
  const app = { id: "visits", label: "Citas", icon: "calendar", home: "/api/citas/home", href: "/citas/" }, visit = (id, title) => ({ id, title, revision: 0, completion: { label: "Ha llegado", past: `${title} ha llegado` } });
  const here = (id, title) => ({ id, title: `${title} ha llegado, 09:05`, revision: 1, done: true }), rows = (...items) => applicationRows({ schema_version: "oiksys-work.v1", items }, app), reads = [];
  const home = createHome({ sources: { "app:visits": () => { const one = later(); reads.push(one); return one.read; } }, send: arrive, address: address() }), titles = () => home.lists().mine.flatMap((group) => group.rows.map((one) => one.title)), [luna, tobi] = ["app:visits:v1", "app:visits:v2"];
  const started = home.start();
  reads[0].answer(rows(visit("v1", "Luna"), visit("v2", "Tobi")));
  await started;
  assert.equal(home.left(), 2);
  const first = home.act("done", luna);
  await tick();
  assert.deepEqual([titles(), home.left()], [["Luna ha llegado", "Tobi"], null], "whether it still waits, the application says");
  const second = home.act("done", tobi);
  await tick();
  // The first answer was asked for before the second one arrived.
  reads[2].answer(rows(here("v1", "Luna"), here("v2", "Tobi")));
  await tick();
  reads[1].answer(rows(here("v1", "Luna"), visit("v2", "Tobi")));
  await Promise.all([first, second]);
  assert.deepEqual([titles(), home.left()], [["Luna ha llegado, 09:05", "Tobi ha llegado, 09:05"], 0], "both are still seen, and there is nothing left to do with them");
  assert.deepEqual(home.lists().mine.map(({ id }) => id), ["passed"]);
});

test("what an application says that has happened is taken back from its row, and that is taken back too", async () => {
  const app = { id: "visits", label: "Citas", icon: "calendar", home: "/api/citas/home", href: "/citas/" }, sent = []; let here = true, revision = 1;
  const read = () => applicationRows({ schema_version: "oiksys-work.v1", items: [{ id: "v1", title: here ? "Luna ha llegado, 09:05" : "Luna llega a las 09:15", revision, ...(here && { done: true }), completion: here ? { label: "Deshacer", past: "Luna: llegada deshecha" } : { label: "Marcar llegada", past: "Luna ha llegado" } }] }, app);
  const home = createHome({ sources: { "app:visits": async () => read() }, address: address(), send: async (url, body) => { sent.push([url, body.revision, body.done]); here = body.done; return { status: 200, body: { revision: ++revision, done: here } }; } }), now = () => [home.lists().mine.map(({ id }) => id).join(), home.find("app:visits:v1").title, home.left()];
  await home.start();
  assert.deepEqual(now(), ["passed", "Luna ha llegado, 09:05", 0]);
  await home.act("done", "app:visits:v1");
  assert.deepEqual([now(), home.state().done.past], [["undated", "Luna llega a las 09:15", 1], "Luna: llegada deshecha"]);
  await home.undo();
  assert.deepEqual([now(), home.state().done], [["passed", "Luna ha llegado, 09:05", 0], null]);
  assert.deepEqual(sent, [["/api/citas/home", 1, false], ["/api/citas/home", 2, true]]);
});

test("taking back an arrival does not go on saying that they are here while the application answers", async () => {
  const app = { id: "visits", label: "Citas", icon: "calendar", home: "/api/citas/home", href: "/citas/" }, visit = { id: "v1", title: "Luna", revision: 0, completion: { label: "Ha llegado", past: "Luna ha llegado" } }, reads = [];
  const home = createHome({ sources: { "app:visits": () => { const one = later(); reads.push(one); return one.read; } }, send: arrive, address: address() }), title = () => home.find("app:visits:v1").title, rows = (item) => applicationRows({ schema_version: "oiksys-work.v1", items: [item] }, app);
  const started = home.start();
  reads[0].answer(rows(visit));
  await started;
  const arrived = home.act("done", "app:visits:v1");
  await tick();
  reads[1].answer(rows({ id: "v1", title: "Luna ha llegado, 09:05", revision: 1, done: true }));
  await arrived;
  const back = home.undo();
  await tick();
  assert.deepEqual([title(), home.state().done, home.left()], ["Luna", null, null]);
  reads[2].fail(Object.assign(new Error("down"), { status: 503 }));
  await back;
  assert.deepEqual([title(), home.lacks().missing], ["Luna", ["app:visits"]], "nor when it does not answer");
});
