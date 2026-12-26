// What Clientes remembers, without a browser: the address, each block apart, and the registry when somebody was first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClients } from "../public/_frame/v1/clients-state.js";

const ID = (n) => "cl_" + String(n).padStart(26, "0"), tick = () => new Promise((done) => setTimeout(done));
function setup({ search = "", blocks = ["ads", "studio"], block = {}, registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }], answers = [], send, work = {}, later, figures } = {}) {
  let query = search, list = [{ id: ID(1), name: "Uno", plane: "p1" }, { id: ID(2), name: "Dos", plane: null }];
  const asked = [], sent = [], history = [], kept = new Map();
  const BLOCKS = { ads: { periodic: true, read: async (one, period) => { asked.push(["ads", one.id, period.key]); return block.ads ? block.ads(one, period) : { kind: "ready" }; } }, studio: { plane: true, bff: true, read: async (one) => { asked.push(["studio", one.id]); return { kind: "empty" }; } }, todos: { read: async () => block.todos() } };
  const clients = createClients({ blocks: blocks.map((id) => ({ id })), figures: Boolean(figures),
    drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) },
    reads: { clients: async () => { if (!Array.isArray(list)) throw list; return { clients: list, missing: null }; }, figures: figures ?? (async () => ({ of: new Map(), totals: null })), work, later, registry: async () => registry, block: (id) => BLOCKS[id] ?? null },
    send: send ?? (async (url, body, method = "POST") => { sent.push([method, url, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; }),
    address: { search: () => query, push: (next) => { query = next === "?" ? "" : next; history.push(query); }, replace: (next) => { query = next; } } });
  return { clients, asked, sent, history, query: () => query, list: (next) => { list = next; } };
}

test("the open client, the filter and the period are in the address, and Back finds them", async () => {
  const { clients, asked, history, query } = setup();
  await clients.start();
  clients.filter("un");
  assert.deepEqual(clients.shown().map((one) => one.name), ["Uno"]);
  clients.open(ID(1));
  clients.choosePeriod("last_7_days");
  assert.equal(query(), `?buscar=un&cliente=${ID(1)}&periodo=last_7_days`);
  await tick();
  assert.deepEqual(asked, [["ads", ID(1), "last_30_days"], ["studio", ID(1)], ["ads", ID(1), "last_7_days"]], "a period asks again only for what has one");
  clients.open(null);
  assert.equal(history.length, 3);
  assert.equal(clients.state().focus.key, ID(1), "whoever closes a client goes back to it");
});

test("a client that is not of this person is not shown, and nothing is asked about it", async () => {
  const { clients, asked } = setup({ search: "?cliente=" + ID(9) });
  await clients.start();
  assert.equal(clients.client(), null);
  assert.deepEqual(asked, []);
});

test("a block of Plane is asked only for a client whose project the person is in", async () => {
  const { clients, asked } = setup({ search: "?cliente=" + ID(2) });
  await clients.start();
  await tick();
  assert.deepEqual(asked, [["ads", ID(2), "last_30_days"]]);
});

test("each block fails alone, and an answer that another one overtook is dropped", async () => {
  const waiting = [];
  const { clients } = setup({ search: "?cliente=" + ID(1), block: { ads: () => new Promise((done, fail) => waiting.push({ done, fail })) } });
  await clients.start();
  assert.equal(clients.answer("ads").kind, "loading");
  assert.equal(clients.answer("studio").kind, "empty");
  clients.retry("ads");
  waiting[1].done({ kind: "ready", figures: 2 });
  await tick();
  waiting[0].done({ kind: "ready", figures: 1 });
  await tick();
  assert.equal(clients.answer("ads").figures, 2);
  clients.retry("ads");
  waiting[2].fail(Object.assign(new Error(), { status: 503 }));
  await tick();
  assert.equal(clients.answer("ads").kind, "down");
});

test("a new name goes with the version that was seen; if somebody was first, it says so and keeps what was written", async () => {
  const registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }];
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), registry, answers: [{ status: 409, body: { error: { code: "version_conflict" }, version: 4 } }, { status: 200, body: { id: ID(1), name: "Primero", version: 5 } }] });
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  registry[0] = { ...registry[0], name: "Otro", version: 4 };
  await clients.save();
  const { form } = clients.state();
  assert.deepEqual([form.name, form.problem.kind, form.problem.name, form.version], ["Primero", "changed", "Otro", 4]);
  await clients.save();
  assert.deepEqual(sent.map(([method, , body]) => [method, body]), [["PATCH", { version: 3, name: "Primero" }], ["PATCH", { version: 4, name: "Primero" }]]);
  assert.equal(clients.state().form, null);
  assert.equal(clients.state().done.undo.name, "Otro");
});

test("the name that is written over is the one of now, even if the page was showing another", async () => {
  const registry = [{ id: ID(1), name: "Uno de Otro", state: "active", version: 4 }];
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), registry });
  await clients.start();
  await clients.ask("rename");
  const { form } = clients.state();
  assert.deepEqual([form.name, form.problem.kind, form.version, clients.client().name], ["Uno de Otro", "renamed", 4, "Uno de Otro"]);
  await clients.save();
  assert.deepEqual([clients.state().form.problem.kind, sent.length], ["same", 0]);
});

test("a name that is already there is said before there are two, and after a lost answer it is the one just created", async () => {
  const registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }, { id: ID(5), name: "Cinco", state: "archived", version: 2 }];
  const { clients, sent, list } = setup({ registry, answers: [{ status: 201, body: { id: ID(6), name: "uno", version: 1 } }] });
  await clients.start();
  await clients.ask("create");
  clients.type("uno ");
  await clients.save();
  assert.deepEqual([clients.state().form.problem.kind, clients.state().form.problem.archived, sent.length], ["repeated", false, 0]);
  await clients.save();
  assert.equal(sent.length, 1, "whoever presses again wants another one");
  await clients.ask("create");
  clients.type("Cinco");
  await clients.save();
  assert.equal(clients.state().form.problem.archived, true);
  clients.type("Seis");
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "unknown");
  registry.push({ id: ID(7), name: "Seis", state: "active", version: 1 });
  list([{ id: ID(7), name: "Seis", plane: null }]);
  await clients.save();
  assert.deepEqual([sent.length, clients.state().form, clients.client().name], [2, null, "Seis"], "it is not sent again");
});

test("when it is not known which clients there are, none is created", async () => {
  let down = false;
  const all = [{ id: ID(1), name: "Uno", state: "active", version: 3 }], registry = { then: (yes, no) => (down ? no(new Error()) : yes(all)) };
  const { clients, sent } = setup({ registry });
  await clients.start();
  await clients.ask("create");
  clients.type("Seis");
  await clients.save();
  down = true;
  await clients.save();
  assert.deepEqual([sent.length, clients.state().form.problem.kind], [1, "unknown"]);
});

test("what was archived is seen when it is asked for, and comes back", async () => {
  const registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }, { id: ID(5), name: "Cinco", state: "archived", version: 2 }];
  const { clients, sent } = setup({ registry, answers: [{ status: 200, body: { id: ID(5), name: "Cinco", state: "active", version: 3 } }] });
  await clients.start();
  assert.equal(clients.state().archived, null);
  await clients.archived(true);
  assert.deepEqual(clients.state().archived.rows.map((one) => one.name), ["Cinco"]);
  registry[1] = { ...registry[1], state: "active" };
  await clients.recover(clients.state().archived.rows[0]);
  assert.deepEqual([sent[0][2], clients.state().archived.rows, clients.state().done.action, clients.state().chosen.id], [{ version: 2, state: "active" }, [], "recover", ID(5)]);
});

test("from an address that is of no client, the way back is the list", async () => {
  const { clients, query } = setup({ search: "?cliente=nadie" });
  await clients.start();
  assert.equal(clients.state().chosen.kind, "unknown");
  clients.open(null);
  assert.deepEqual([clients.state().chosen.kind, query()], ["list", ""]);
});

test("whoever loses a client while it is open is left with nothing of it", async () => {
  const { clients, list } = setup({ search: "?cliente=" + ID(1), answers: [{ status: 403, body: {} }] });
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  list([{ id: ID(2), name: "Dos", plane: null }]);
  await clients.save();
  assert.deepEqual([clients.client(), clients.state().form, clients.state().list.clients.map((one) => one.name)], [null, null, ["Dos"]]);
});

test("a no that cannot be checked leaves nothing of the client on screen, and what was written can still be copied", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const { clients, list } = setup({ search: "?cliente=" + ID(1), answers: [{ status: 403, body: {} }] });
    await clients.start();
    clients.draft("Medir");
    list(Object.assign(new Error(), { status }));
    assert.equal((await clients.add("Medir", "me")).kind, "denied");
    assert.deepEqual([clients.state().list, clients.client(), clients.answer("ads"), clients.draftOf()], [{ kind, clients: [] }, null, null, "Medir"]);
    list([{ id: ID(1), name: "Uno", plane: "p1" }]);
    await clients.start();
    assert.equal(clients.client().name, "Uno", "and it comes back when it can be read");
  }
});

test("whoever registers a client that nobody lets them see is told so, and the client is not said to be missing", async () => {
  const { clients, query } = setup({ answers: [{ status: 201, body: { id: ID(9), name: "Nueve", version: 1 } }] });
  await clients.start();
  await clients.ask("create");
  clients.type("Nueve");
  await clients.save();
  assert.deepEqual([clients.state().done.title, clients.state().done.problem, clients.state().form, query()], ["Nueve", { kind: "unseen" }, null, ""]);
});

test("a client taken from somebody who does nothing leaves when they come back to the tab", async () => {
  const { clients, list, asked } = setup({ search: "?cliente=" + ID(1) });
  await clients.start();
  await tick();
  list([{ id: ID(2), name: "Dos", plane: null }]);
  await Promise.all([clients.fresh(), clients.fresh()]);
  assert.deepEqual([clients.client(), clients.state().list.clients.map((one) => one.name)], [null, ["Dos"]]);
  list([{ id: ID(1), name: "Uno", plane: "p1" }]);
  const seen = [], stop = clients.subscribe(() => seen.push(clients.answer("ads")?.kind));
  await clients.fresh();
  stop();
  assert.ok(seen.includes("loading"), "nothing of before was kept");
  asked.length = 0;
  list(Object.assign(new Error(), { status: 503 }));
  await clients.fresh();
  assert.deepEqual([clients.client().name, asked], ["Uno", []], "that it cannot be read just now is not a no");
  list(Object.assign(new Error(), { status: 403 }));
  await clients.fresh();
  assert.deepEqual(clients.state().list, { kind: "denied", clients: [] });
});

test("a form that was cancelled sends nothing more, and does not touch the next one", async () => {
  const reading = [], waits = [], registry = { then: (yes) => reading.push(() => yes([])) };
  const { clients, sent } = setup({ registry, send: async (url, body) => { sent.push(body); return new Promise((resolve) => waits.push(resolve)); } });
  await clients.start();
  await clients.ask("create");
  clients.type("Tres");
  const first = clients.save();
  await tick();
  clients.closeForm();
  await clients.ask("create");
  clients.type("Cuatro");
  reading.shift()();
  await first;
  assert.deepEqual([sent, clients.state().form.name, clients.state().form.saving], [[], "Cuatro", false]);
  // Cancelled when it had already gone: it was created, it is said, and the next form stays.
  const second = clients.save();
  await tick();
  reading.shift()();
  await tick();
  clients.closeForm();
  await clients.ask("create");
  clients.type("Cinco");
  waits.shift()({ status: 201, body: { id: ID(4), name: "Cuatro", version: 1 } });
  await second;
  assert.deepEqual([clients.state().form.name, clients.state().done.title, clients.state().chosen.kind], ["Cinco", "Cuatro", "list"]);
});

test("when the version cannot be read, it says so and can be read again; nothing is sent without it", async () => {
  let down = true;
  const registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }], reads = { then: (yes, no) => (down ? no(new Error()) : yes(registry)) };
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), registry: reads });
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  assert.equal(clients.state().form.version, null);
  down = false;
  await clients.again();
  assert.deepEqual([clients.state().form.name, clients.state().form.version, sent.length], ["Primero", 3, 0]);
});

test("taking something back twice asks for it once", async () => {
  const ok = (version) => ({ status: 200, body: { id: ID(1), name: "Primero", version } }), { clients, sent } = setup({ search: "?cliente=" + ID(1), answers: [ok(4), ok(5), ok(6)] });
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  await clients.save();
  await Promise.all([clients.undo(), clients.undo()]);
  assert.equal(sent.length, 2);
});

test("without an answer it is not known whether it was saved, and it is not sent again by itself", async () => {
  const { clients, sent } = setup();
  await clients.start();
  await clients.ask("create");
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "missing");
  clients.type("Nuevo");
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "unknown");
  assert.equal(clients.state().form.name, "Nuevo");
  assert.equal(sent.length, 1);
});

test("the list says what waits for this person from every source, and that something could not be read", async () => {
  const row = (source, id, client) => ({ key: `${source}:${id}`, source, id, kind: "work", title: id, client: { id: ID(client), name: "" }, due: null, actions: [] });
  let answer = async () => [row("tasks", "t1", 1)];
  const { clients } = setup({ blocks: [], work: { tasks: () => answer(), notifications: async () => [{ ...row("notifications", "n1", 2), kind: "notice", unread: true }], paid: async () => { throw Object.assign(new Error(), { status: 403 }); } } });
  const said = () => [1, 2].map((n) => clients.workOf(ID(n)).map((one) => [one.place, one.title]));
  await clients.start();
  assert.deepEqual([said(), clients.workDown()], [[[["mine", "t1"]], [["arrived", "n1"]]], false], "a source that is not of this person is not missing");
  answer = async () => { throw new Error("down"); };
  await clients.fresh();
  assert.deepEqual([said()[0], clients.workDown()], [[["mine", "t1"]], true], "what was read stays, and it says that something is missing");
  await clients.fresh(true);
  assert.deepEqual([said()[0], clients.workDown()], [[], true], "after more than a minute nothing stays that could not be read again");
  answer = async () => [row("tasks", "t2", 1)];
  await clients.readWork();
  assert.deepEqual([said()[0], clients.workDown()], [[["mine", "t2"]], false]);
});

test("what waits for the list to be back does not keep what it said, whatever the source answers then", async () => {
  let down = false;
  const pieces = async () => { if (down) throw Object.assign(new Error("down"), { status: 503 }); return [{ key: "pieces:a", source: "pieces", client: { id: ID(1), name: "Uno" }, title: "Luna llega a las 09:15", action: "approve" }]; };
  const { clients } = setup({ work: { pieces } }), said = () => clients.workOf(ID(1)).map((row) => row.title);
  await clients.start();
  assert.deepEqual(said(), ["Luna llega a las 09:15"]);
  clients.open(ID(1));
  down = true;
  await clients.fresh();
  clients.open(null);
  assert.deepEqual(said(), ["Luna llega a las 09:15"], "a moment later it is still there while it is read again");
  await tick();
  clients.open(ID(1));
  await clients.fresh(true);
  assert.deepEqual(said(), [], "after a long while, with the client still open");
  clients.open(null);
  assert.deepEqual(said(), [], "when the list is back, before anything answers");
  await tick();
  assert.deepEqual([said(), clients.state().work.pieces.kind], [[], "down"]);
});
test("what arrives with a client open is there when they come back to the list, though nothing is left to read", async () => {
  let answer;
  const { clients } = setup({ work: { todos: () => new Promise((done) => { answer = () => done([{ key: "todos:a", source: "todos", client: { id: ID(1), name: "Uno" }, title: "Entregar la barra", action: "done" }]); }) } });
  const started = clients.start();
  await tick();
  clients.open(ID(1));
  answer();
  await started;
  clients.open(null);
  assert.deepEqual(clients.workOf(ID(1)).map((row) => row.title), ["Entregar la barra"]);
});
test("with a client open nothing is asked for what goes beside the names, and the list asks for it two at a time", async () => {
  const asked = [], waits = [], ask = (id) => () => { asked.push(id); return new Promise((done) => waits.push(() => done([]))); };
  const { clients } = setup({ search: "?cliente=" + ID(1), work: { tasks: ask("tasks"), pieces: ask("pieces"), signals: ask("signals") } });
  await clients.start();
  await clients.fresh();
  assert.deepEqual(asked, [], "a client is open");
  clients.open(null);
  await tick();
  assert.deepEqual(asked, ["tasks", "pieces"]);
  // Another client is opened before the rest: what is left waits for the list to be back, and what was read is not asked again.
  clients.open(ID(2));
  for (const answer of waits.splice(0)) answer();
  await tick();
  assert.deepEqual(asked, ["tasks", "pieces"]);
  clients.open(null);
  await tick();
  assert.deepEqual(asked, ["tasks", "pieces", "signals"]);
});

test("without access to the adverts the list says so, which is not that they do not answer", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const { clients } = setup({ figures: async () => { throw Object.assign(new Error(), { status }); } });
    await clients.start();
    await tick();
    assert.deepEqual([clients.state().figures.kind, clients.state().list.kind], [kind, "ready"]);
  }
});

test("what this person put off is last beside its client, and when it cannot be read the page says so", async () => {
  const row = (id) => ({ key: "tasks:" + id, source: "tasks", kind: "work", client: { id: ID(1), name: "Uno" }, title: id, due: null, people: [], actions: ["later"] });
  let down = true;
  const { clients } = setup({ blocks: [], work: { tasks: async () => [row("t1"), row("t2")] }, later: async () => { if (down) throw Object.assign(new Error(), { status: 503 }); return new Map([["tasks:t1", "2999-01-01"]]); } }), said = () => clients.workOf(ID(1)).map((one) => [one.place, one.title, one.until]);
  await clients.start();
  assert.deepEqual([said(), clients.workDown()], [[["mine", "t1", undefined], ["mine", "t2", undefined]], true]);
  down = false;
  await clients.readWork();
  assert.deepEqual([said(), clients.workDown()], [[["mine", "t2", undefined], ["later", "t1", "2999-01-01"]], false]);
});

test("a part that is missing, or more than what is here, is said beside the names too", async () => {
  let more = { missing: ["offers"] };
  const { clients } = setup({ blocks: [], work: { tasks: async () => Object.assign([], more), pieces: async () => [] } }), said = () => [clients.workDown(), clients.workMore()];
  await clients.start();
  assert.deepEqual(said(), [true, false]);
  more = { partial: ["tasks"] };
  await clients.readWork();
  assert.deepEqual(said(), [true, false]);
  for (const [next, now] of [[{ more: [{ id: "tasks", href: null }] }, [false, true]], [{ next: "c" }, [false, true]], [{}, [false, false]]]) { more = next; await clients.fresh(); assert.deepEqual(said(), now); }
});

test("the page of a client says until when its to-dos wait, also when it is the first one that is opened", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Medir", people: [], revision: 1 };
  for (const [blocks, asks] of [[["todos"], 1], [["ads"], 0]]) {
    let asked = 0, work = 0;
    const { clients } = setup({ search: "?cliente=" + ID(1), blocks, block: { todos: async () => ({ kind: "ready", rows: [row] }) }, work: { todos: async () => { work++; return [row]; } }, later: async () => { asked++; return new Map([["todos:d1", "2999-01-01"]]); } });
    await clients.start();
    assert.deepEqual([clients.withLater(row).until, asked, work], [asks ? "2999-01-01" : undefined, asks, 0], "and the rest of what goes beside the names waits");
    clients.open(null);
    await tick();
    assert.deepEqual([asked, work], [1, 1]);
  }
});

test("a to-do of a client is corrected or given from its page, with the version of now", async () => {
  let row = { id: "d1", key: "todos:d1", source: "todos", title: "Hacer 5 patas", due: null, client: { id: ID(1), name: "Uno" }, revision: 1, people: [{ id: "me", name: "Lucía" }], actions: ["edit"] };
  const old = row, { clients, sent } = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => ({ kind: "ready", rows: [row] }) }, answers: [{ status: 409, body: {} }, { status: 200, body: { revision: 3 } }, { status: 200, body: { revision: 4 } }] });
  await clients.start();
  await tick();
  const change = { title: "Hacer 4 patas", due: null, client: ID(1), person: "other", name: "Mateo" };
  row = { ...row, revision: 2 };
  assert.equal((await clients.edit(old, change)).kind, "changed");
  assert.equal(await clients.edit(old, change), null);
  assert.deepEqual([clients.state().done.action, clients.state().done.to], ["given", "Mateo"]);
  await clients.undo();
  assert.deepEqual(sent.map(([, , body]) => body), [{ revision: 1, title: "Hacer 4 patas", assignee_id: "other" }, { revision: 2, title: "Hacer 4 patas", assignee_id: "other" }, { revision: 3, title: "Hacer 5 patas", assignee_id: "me" }], "only what changes is sent");
});

test("on the page of a client a correction keeps what somebody else has changed since it was opened", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Hacer 5 patas", due: null, client: { id: ID(1), name: "Uno" }, revision: 1, people: [], actions: ["edit"] }, was = { title: row.title, due: null, client: ID(1), person: null };
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => ({ kind: "ready", rows: [{ ...row, title: "Hacer 4 patas", revision: 2 }] }) }, answers: [{ status: 200, body: { revision: 3 } }] });
  await clients.start();
  await tick();
  const asked = { title: row.title, due: "2026-12-30", client: ID(1), at: row.client, person: null, people: [], was };
  assert.equal(await clients.edit(row, asked), null);
  assert.deepEqual([sent.map(([, , body]) => body), clients.state().done.title, clients.todo("todos:d1").title, clients.todo("todos:d2")], [[{ revision: 2, due: "2026-12-30" }], "Hacer 4 patas", "Hacer 4 patas", null]);
  assert.equal((await clients.edit(row, { ...asked, title: "Hacer 3 patas" })).kind, "changed");
  assert.equal(sent.length, 1, "what the two have changed is said before it is sent");
});

test("taking back what somebody has changed since reads it again, and what was put off comes back with its day", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Medir", due: null, client: { id: ID(1), name: "Uno" }, revision: 1, people: [], actions: ["edit", "delete"] }, ok = { status: 200, body: { revision: 2 } }, made = { status: 201, body: { item: { id: "d8" } } }, days = async () => new Map([[saved ? "todos:d8" : "todos:d1", "2099-01-04"]]);
  let rows = [row], saved = false;
  const open = async (answers) => { const own = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => ({ kind: "ready", rows }) }, later: days, answers }); await own.clients.start(); await tick(); return own; };
  const { clients } = await open([ok, { status: 409, body: {} }]);
  await clients.edit(row, { title: "Medir dos veces", due: null, client: ID(1), person: null });
  rows = [{ ...row, title: "Medir tres veces", revision: 3 }];
  await clients.undo();
  assert.deepEqual([clients.todo("todos:d1").title, clients.state().done.problem.kind, clients.state().done.todo], ["Medir tres veces", "changed", null]);
  // The answer is lost: whether it was saved is looked at.
  for (const [answer, until, says, after] of [[ok, "2099-01-04", undefined], [undefined, undefined, "back"], [undefined, "2099-01-04", undefined, true]]) {
    const { clients, sent } = await open([ok, made, answer]);
    saved = false;
    await clients.remove(row);
    saved = Boolean(after);
    await clients.undo();
    assert.deepEqual([sent.at(-1).slice(1), clients.withLater({ key: "todos:d8" }).until, clients.state().done?.action], [["/api/work/v1/todos/d8/later", { until: "2099-01-04" }], until, says]);
  }
});

test("on the page of a client, a correction that nobody answered is looked at before the next one, and nobody else is named", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Preparar listones", due: null, client: { id: ID(1), name: "Uno" }, revision: 1, people: [], actions: ["edit"] }, was = { title: row.title, due: null, client: ID(1), person: null };
  let now = row, down = false;
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => { if (down) throw Object.assign(new Error(), { status: 503 }); return { kind: "ready", rows: [now] }; } }, answers: [undefined, { status: 200, body: { revision: 3 } }] });
  await clients.start();
  await tick();
  const first = { title: "Preparar dos listones", due: null, client: ID(1), at: row.client, person: null, people: [], was }, back = { ...first, title: row.title, lost: first };
  down = true;
  assert.equal((await clients.edit(row, first)).kind, "unknown");
  // Nor can it be read: nothing is sent, and it is not said that somebody has solved it.
  assert.deepEqual([(await clients.edit(row, back)).kind, sent.length, clients.state().busy.size], ["unknown", 1, 0]);
  down = false;
  now = { ...row, title: first.title, revision: 2 };
  assert.equal(await clients.edit(row, back), null);
  assert.deepEqual(sent[1][2], { revision: 2, title: row.title });
});

test("a to-do that nobody knows whether it was saved is looked at before it is sent again", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Medir", revision: 1, people: [] };
  let rows = [row];
  const { clients, sent } = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => ({ kind: rows.length ? "ready" : "empty", rows }) } });
  await clients.start();
  await clients.finish(row);
  await clients.finish(row);
  assert.deepEqual([sent.length, clients.state().problems.get("todos:d1").kind], [1, "notSaved"]);
  await clients.finish(row);
  rows = [];
  await clients.finish(row);
  assert.deepEqual([sent.length, clients.state().problems.size, clients.state().done.action], [2, 0, "left"]);
});

test("what was just done leaves with its client, also on coming back at once", async () => {
  const row = { id: "d1", key: "todos:d1", source: "todos", title: "Medir", people: [], revision: 1 }, ok = () => ({ status: 200, body: { id: ID(1), name: "Uno", version: 4, revision: 2 } });
  const said = async (what, next) => {
    const { clients, list } = setup({ search: "?cliente=" + ID(1), blocks: ["todos"], block: { todos: async () => ({ kind: "ready", rows: [row] }) }, answers: [ok(), ok()] });
    await clients.start();
    await tick();
    await what(clients);
    assert.ok(clients.state().done.title);
    if (next) list(next);
    await clients.fresh();
    return clients.state().done;
  };
  const finish = (clients) => clients.finish(row), move = (clients) => clients.edit(row, { title: "Medir", person: null, at: { id: ID(2), name: "Dos" } });
  const archive = async (clients) => { await clients.ask("archive"); await clients.save(); };
  assert.equal((await said(finish)).title, "Medir", "it is still theirs");
  for (const what of [finish, move, (clients) => clients.tell("link", "Uno")]) assert.equal(await said(what, [{ id: ID(3), name: "Tres", plane: null }]), null);
  assert.equal(await said(move, [{ id: ID(1), name: "Uno", plane: "p1" }]), null, "the client it went to is not theirs any more");
  const archived = await said(archive, [{ id: ID(2), name: "Dos", plane: null }]);
  assert.deepEqual([archived.action, archived.title, archived.undo.id], ["archive", "", ID(1)]);
});

test("the draft that goes is the one of the client it was saved for", async () => {
  const waits = [], { clients } = setup({ search: "?cliente=" + ID(1), send: () => new Promise((resolve) => waits.push(resolve)) });
  await clients.start();
  clients.draft("Medir");
  const adding = clients.add("Medir", "me");
  assert.equal((await clients.add("Medir", "me")).kind, "twice");
  clients.open(ID(2));
  clients.draft("Medir");
  assert.equal((await clients.add("Medir", "me")).kind, "busy", "another client's is another one");
  waits.shift()({ status: 201, body: { item: { id: "d1", title: "Medir" } } });
  assert.equal(await adding, null);
  assert.equal(clients.draftOf(), "Medir");
  clients.open(ID(1));
  assert.equal(clients.draftOf(), "");
});
