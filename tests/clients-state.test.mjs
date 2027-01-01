// What Clientes remembers, without a browser: the address, each block apart, and the registry when somebody was first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClients } from "../public/_frame/v1/clients-state.js";
import { applicationRows } from "../public/_frame/v1/home-model.js";

const ID = (n) => "cl_" + String(n).padStart(26, "0"), tick = () => new Promise((done) => setTimeout(done));
function setup({ search = "", blocks = ["ads", "context"], block = {}, registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }], answers = [], send, work = {}, figures, manages, done, contacts, archived, drafts } = {}) {
  let query = search, list = [{ id: ID(1), name: "Uno", plane: "p1" }, { id: ID(2), name: "Dos", plane: null }];
  const asked = [], sent = [], history = [];
  const BLOCKS = { ads: { periodic: true, read: async (one, period) => { asked.push(["ads", one.id, period.key]); return block.ads ? block.ads(one, period) : { kind: "ready" }; } }, context: { read: async (one) => { asked.push(["context", one.id]); return { kind: "empty" }; } } };
  const clients = createClients({ blocks: blocks.map((id) => ({ id })), figures: Boolean(figures), manages, done, drafts,
    reads: { contacts, archived, clients: async () => { if (typeof list === "function") return { clients: await list(), missing: null }; if (!Array.isArray(list)) throw list; return { clients: list, missing: null }; }, figures: figures ?? (async () => ({ of: new Map(), totals: null })), work, registry: async () => { const now = typeof registry === "function" ? registry() : registry; if (now instanceof Error) throw now; return now; }, block: (id) => BLOCKS[id] ?? block[id] ?? null },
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
  assert.deepEqual(asked, [["ads", ID(1), "last_30_days"], ["context", ID(1)], ["ads", ID(1), "last_7_days"]], "a period asks again only for what has one");
  clients.open(null);
  assert.equal(history.length, 3);
  assert.equal(clients.state().focus.key, ID(1), "whoever closes a client goes back to it");
});

test("client readers stay off the directory and a late list never replaces a refusal on returning to that client", async () => {
  const calls = [], colleagues = { current: true, read: async ({ id }) => { const read = Promise.withResolvers(); calls.push({ id, ...read }); return read.promise; } };
  const { clients } = setup({ blocks: ["colleagues"], block: { colleagues } });
  await clients.start();
  assert.equal(calls.length, 0);
  clients.open(ID(1));
  calls[0].resolve({ kind: "ready", people: [], unnamed: 0 });
  await tick();
  assert.equal(clients.answer("colleagues").kind, "ready");
  const early = clients.retry("colleagues");
  assert.equal(clients.answer("colleagues").kind, "loading");
  clients.open(ID(2));
  clients.open(ID(1));
  calls[3].reject({ status: 403 });
  calls[2].resolve({ kind: "ready", people: [{ name: "Ana" }], unnamed: 0 });
  await tick();
  calls[1].resolve({ kind: "ready", people: [{ name: "Luis" }], unnamed: 0 });
  await early;
  assert.equal(clients.answer("colleagues").refused, true);
  assert.equal(clients.answer("colleagues").people, undefined);
});

test("the position of a match stays out of the client's own link and the next client", async () => {
  const { clients, query } = setup({ search: `?cliente=${ID(1)}&texto=one&version=3&desde=7&hasta=12` });
  await clients.start();
  assert.equal(clients.link(ID(1)), "?cliente=" + ID(1));
  assert.equal(clients.href(ID(2)), "?cliente=" + ID(2));
  clients.open(null);
  assert.equal(query(), "");
});

test("a client that is not of this person is not shown, and nothing is asked about it", async () => {
  const { clients, asked } = setup({ search: "?cliente=" + ID(9) });
  await clients.start();
  assert.equal(clients.client(), null);
  assert.deepEqual(asked, []);
});

test("a client without a Plane project still has adverts and context", async () => {
  const { clients, asked } = setup({ search: "?cliente=" + ID(2) });
  await clients.start();
  await tick();
  assert.deepEqual(asked, [["ads", ID(2), "last_30_days"], ["context", ID(2)]]);
});

test("a client that is only in the registry has the blocks of the applications, and not the others", async () => {
  const seen = [], { clients, asked, list } = setup({ search: "?cliente=" + ID(1), blocks: ["ads", "app:visits"], block: { "app:visits": { read: async (one) => { seen.push(one.id); return { kind: "omit" }; } } } });
  list([{ id: ID(1), name: "Uno", plane: null, directoryOnly: true }]);
  await clients.start();
  await tick();
  assert.deepEqual([asked, seen], [[], [ID(1)]]);
});

test("each block fails alone, and an answer that another one overtook is dropped", async () => {
  const waiting = [];
  const { clients } = setup({ search: "?cliente=" + ID(1), block: { ads: () => new Promise((done, fail) => waiting.push({ done, fail })) } });
  const opening = await clients.start();
  assert.equal(clients.answer("ads").kind, "loading");
  assert.equal(clients.answer("context").kind, "empty");
  clients.retry("ads");
  waiting[1].done({ kind: "ready", figures: 2 });
  await tick();
  waiting[0].done({ kind: "ready", figures: 1 });
  await opening.blocks;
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
  const { clients, sent, list } = setup({ registry, answers: [{ status: 200, body: { id: ID(5), name: "Cinco", state: "active", version: 3 } }] });
  await clients.start();
  assert.equal(clients.state().archived, null);
  await clients.archived(true);
  assert.deepEqual(clients.state().archived.rows.map((one) => one.name), ["Cinco"]);
  registry[1] = { ...registry[1], state: "active" };
  list([{ id: ID(1), name: "Uno", plane: "p1" }, { id: ID(5), name: "Cinco", plane: null }]);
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

test("a no that cannot be checked leaves nothing of the client on screen, and what was written stays when the list only failed", async () => {
  for (const [status, kind, kept] of [[403, "denied", null], [503, "down", ["Primero", "denied"]]]) {
    const { clients, list } = setup({ search: "?cliente=" + ID(1), answers: [{ status: 403, body: {} }] });
    await clients.start();
    await clients.ask("rename");
    clients.type("Primero");
    list(failed(status));
    await clients.save();
    const { form } = clients.state();
    assert.deepEqual([clients.state().list, clients.client(), clients.answer("ads"), form && [form.name, form.problem.kind]], [{ kind, clients: [] }, null, null, kept]);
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

const failed = (status = 503) => Object.assign(new Error("failed"), { status }), nine = { id: ID(9), name: "Nueve", state: "active", version: 1 };
const add = async ({ clients }) => { await clients.ask("create"); clients.type("Nueve"); await clients.save(); await tick(); };
const said = ({ clients }) => { const { done } = clients.state(); return done && [done.action, done.title, done.problem?.kind ?? null]; };

test("why a list is empty is asked to the registry, and only by whoever registers the clients", async () => {
  const state = async (manages, registry, seen = []) => { const { clients, list } = setup({ manages, registry }); list(seen); await clients.start(); const { registered, list: { kind } } = clients.state(); return [kind, registered]; };
  const rows = [1, 2, 3].map((n) => ({ id: ID(n), name: "Uno", state: n === 3 ? "archived" : "active", version: 1 }));
  assert.deepEqual(await state(true, rows), ["ready", 2], "what was archived does not count");
  assert.deepEqual(await state(true, rows.slice(2)), ["ready", 0]);
  // Not known is not zero, and a no of the registry is not a no of the page.
  for (const status of [503, 403]) assert.deepEqual(await state(true, failed(status)), ["ready", "down"]);
  for (const [manages, seen] of [[false, []], [true, [{ id: ID(1), name: "Uno", plane: null }]]]) assert.deepEqual(await state(manages, failed(), seen), ["ready", null]);
});

test("what has just been created is said, and what could not be read after it is not said to be none", async () => {
  // The first one, which its own creator does not see: the registry fails, and then their list.
  let registry = [], sent = 0;
  const first = setup({ manages: true, registry: () => registry, send: async () => { sent += 1; registry = failed(); return { status: 201, body: nine }; } }), { clients, list } = first;
  list([]);
  await clients.start();
  assert.equal(clients.state().registered, 0);
  await add(first);
  assert.deepEqual([clients.state().registered, said(first)], ["down", ["create", "Nueve", "unseen"]]);
  registry = [nine];
  list(failed());
  await clients.start();
  assert.deepEqual([clients.state().list, clients.state().registered, said(first)], [{ kind: "down", clients: [] }, null, ["create", "Nueve", "unseen"]]);
  // Another read, by itself, says it. Nothing is sent again.
  list([]);
  await clients.start();
  assert.deepEqual([clients.state().registered, said(first), sent], [1, ["create", "Nueve", "unseen"], 1]);
  // Somebody gives them the permission meanwhile: it is on screen, and it is not said that it is not.
  list([{ id: ID(9), name: "Nueve", plane: null }]);
  await clients.fresh();
  assert.deepEqual([clients.shown().length, clients.state().registered, said(first)], [1, null, ["create", "Nueve", null]]);
  // And it goes with its name when it is taken from them.
  list([]);
  await clients.fresh();
  assert.deepEqual([clients.shown().length, said(first)], [0, null]);
});

test("until the registry has answered after a new client, that there is none is not said, whatever it answers to a question of before", async () => {
  const waits = [], registry = { then: (yes) => waits.push(yes) }, own = setup({ manages: true, registry, send: async () => ({ status: 201, body: nine }) }), { clients, list } = own;
  list([]);
  const first = clients.start();
  await tick();
  assert.deepEqual([clients.state().list.kind, clients.state().registered], ["ready", null]);
  // The question about whether there is one of that name is another read.
  const saving = add(own);
  await tick();
  waits.pop()([]);
  await saving;
  waits.shift()([]);
  await first;
  assert.deepEqual([clients.state().registered, said(own)], [null, ["create", "Nueve", "unseen"]]);
  waits.shift()([nine]);
  await tick();
  assert.equal(clients.state().registered, 1);
});

test("a list that could not be read after a change says that it is the one of before, and nobody is told that they may not see it", async () => {
  const more = setup({ manages: true, registry: [], send: async () => { more.list(failed()); return { status: 201, body: nine }; } }), { clients, list, query } = more;
  await clients.start();
  await add(more);
  assert.deepEqual([clients.state().list.kind, clients.state().list.old, clients.shown().length, said(more), query()], ["ready", true, 2, ["create", "Nueve", null], ""]);
  list([{ id: ID(1), name: "Uno", plane: null }, { id: ID(9), name: "Nueve", plane: null }]);
  await clients.fresh();
  assert.deepEqual([clients.state().list.old, clients.shown().length, said(more)], [undefined, 2, ["create", "Nueve", null]]);
});

test("a list that another read overtook says that it is the one of before when that other one fails, whatever the first brings", async () => {
  const more = setup({ manages: true, registry: [], send: async () => ({ status: 201, body: nine }) }), { clients, list } = more, reads = [], notice = () => [clients.state().list.old ?? false, clients.shown().length];
  await clients.start();
  list(() => new Promise((done, fail) => reads.push({ done, fail })));
  const added = add(more);
  await tick();
  const back = clients.fresh();
  await tick();
  reads[1].fail(failed());
  await back;
  assert.deepEqual(notice(), [true, 2]);
  reads[0].done([{ id: ID(9), name: "Nueve", plane: null }]);
  await added;
  assert.deepEqual([...notice(), said(more)], [true, 2, ["create", "Nueve", null]]);
  list([{ id: ID(1), name: "Uno", plane: null }, { id: ID(9), name: "Nueve", plane: null }]);
  await clients.fresh();
  assert.deepEqual(notice(), [false, 2]);
  // With nothing changed since the last list, one that fails says nothing: what is on screen is what there was.
  list(failed());
  await clients.fresh();
  assert.deepEqual(notice(), [false, 2]);
});

test("a new client is opened though they came back while it was being saved, and that read overtook the one of the list", async () => {
  let held = null;
  const more = setup({ search: "?cliente=" + ID(1), manages: true, registry: [], send: async () => ({ status: 201, body: nine }), work: { tasks: () => new Promise((done) => { if (held) held.push(() => done([])); else done([]); }) } }), { clients, list, query } = more, reads = [];
  await clients.start();
  // They come back twice: the second look waits for what the first one is still reading.
  held = [];
  const back = clients.fresh();
  await tick();
  clients.fresh();
  list(() => new Promise((done) => reads.push(() => done([{ id: ID(1), name: "Uno", plane: "p1" }, { id: ID(9), name: "Nueve", plane: null }]))));
  const added = add(more);
  await tick();
  for (const answer of held.splice(0)) answer();
  await tick();
  assert.equal(reads.length, 2, "the one after saving, and the one of coming back");
  reads[0]();
  await tick();
  reads[1]();
  await added;
  assert.deepEqual([query(), said(more)], ["?cliente=" + ID(9), ["create", "Nueve", null]]);
  for (const answer of held.splice(0)) answer();
  await back;
});

test("the open client has the name that was saved, also when the list cannot be read after it, and the old one once it is taken back", async () => {
  const { clients, list } = setup({ manages: true, search: "?cliente=" + ID(1), registry: [{ id: ID(1), name: "Uno", state: "active", version: 3 }], send: async (_url, { name, version }) => ({ status: 200, body: { id: ID(1), name, state: "active", version: version + 1 } }) });
  const told = () => [clients.client().name, clients.state().list.old, clients.state().done?.title ?? null];
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  list(failed());
  await clients.save();
  assert.deepEqual(told(), ["Primero", true, "Primero"]);
  await clients.undo();
  assert.deepEqual(told(), ["Uno", true, null]);
});

test("what is being written stays when the answer about another client comes late, and the list after it cannot be read", async () => {
  let answer;
  const { clients, list } = setup({ manages: true, registry: [{ id: ID(1), name: "Uno", state: "active", version: 3 }], send: () => new Promise((done) => { answer = done; }) });
  await clients.start();
  await clients.ask("create");
  clients.type("Nueve");
  const saving = clients.save();
  await tick();
  clients.closeForm();
  clients.open(ID(1));
  await clients.ask("rename");
  clients.type("Primero");
  list(failed());
  answer({ status: 201, body: nine });
  await saving;
  assert.deepEqual([clients.state().form.name, clients.state().form.version, clients.client().name, clients.state().done.title], ["Primero", 3, "Uno", "Nueve"]);
});

test("whoever may no longer register clients is told so when they save, and nothing is sent", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    let taken = false;
    const { clients, sent } = setup({ manages: true, registry: () => (taken ? failed(status) : []) });
    await clients.start();
    await clients.ask("create");
    clients.type("Nueve");
    taken = true;
    await clients.save();
    assert.deepEqual([clients.state().form.name, clients.state().form.problem, clients.state().form.saving, sent.length, clients.shown().length], ["Nueve", { kind }, false, 0, 2]);
  }
});

test("that there is nobody is not kept when it cannot be read again, and what was being written is", async () => {
  const { clients, list } = setup({ manages: true, registry: [] });
  list([]);
  await clients.start();
  await clients.ask("create");
  clients.type("Nue");
  list(failed());
  await clients.fresh();
  assert.deepEqual([clients.state().list.kind, clients.state().form.name], ["down", "Nue"]);
});

test("what somebody is writing is not taken by a list that fails when they come back, however long they were away", async () => {
  for (const kind of ["create", "rename"]) for (const sure of [false, true]) {
    const { clients, list, sent } = setup({ manages: true, search: "?cliente=" + ID(1), answers: [{ status: 200, body: { id: ID(1), name: "Primero", version: 4 } }] }), form = () => clients.state().form;
    await clients.start();
    await clients.ask(kind);
    clients.type("Primero");
    const before = form();
    list(failed());
    await clients.fresh(sure);
    assert.deepEqual([form(), clients.state().list.kind], [before, sure ? "down" : "ready"], `${kind} ${sure}`);
    // It goes on being about the same client, and it is saved without the list.
    await clients.save();
    assert.deepEqual([form(), sent.length, clients.state().done.title, clients.state().done.undo?.name], [null, 1, "Primero", kind === "rename" ? "Uno" : undefined]);
  }
});

test("a form with nothing written in it goes with the list, and one of a client that is no longer theirs whatever it has", async () => {
  for (const [kind, text, answer, stays] of [["rename", null, failed(), false], ["archive", null, failed(), false], ["rename", "Primero", failed(), true], ["rename", "Primero", failed(403), false], ["create", "Nue", failed(403), true], ["rename", "Primero", [], false]]) {
    const { clients, list } = setup({ manages: true, search: "?cliente=" + ID(1) });
    await clients.start();
    await clients.ask(kind);
    if (text) clients.type(text);
    list(answer);
    await clients.fresh(true);
    assert.equal(Boolean(clients.state().form), stays, `${kind} ${text} ${answer.status ?? "answered"}`);
  }
  // The list comes back later, without that client.
  const { clients, list } = setup({ manages: true, search: "?cliente=" + ID(1) });
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  list(failed());
  await clients.fresh(true);
  list([{ id: ID(2), name: "Dos", plane: null }]);
  await clients.fresh();
  assert.equal(clients.state().form, null);
});

test("a name that a notice of the form has from the registry goes with the permission to read it, and what was written stays", async () => {
  const taken = [{ id: ID(7), name: "Panadería", state: "active", version: 1 }];
  for (const [answer, sure, said] of [[failed(403), false, "denied"], [failed(403), true, "denied"], [failed(), true, undefined], [failed(), false, "repeated"], [taken, true, "repeated"]]) {
    let rows = taken;
    const { clients, list } = setup({ manages: true, registry: () => rows }), form = () => clients.state().form;
    await clients.start();
    await clients.ask("create");
    clients.type("panadería");
    await clients.save();
    assert.equal(form().problem.name, "Panadería");
    rows = answer;
    // Whatever becomes of the list.
    list(failed());
    await clients.fresh(sure);
    assert.deepEqual([form().name, form().problem?.kind], ["panadería", said], `${answer.status ?? "answered"} ${sure}`);
    assert.equal(JSON.stringify(clients.state()).includes("Panadería"), said === "repeated");
  }
  // The same in the form of a client, which then offers to read again how it is now.
  let rows = [{ id: ID(1), name: "Uno", state: "active", version: 3 }];
  const { clients } = setup({ manages: true, search: "?cliente=" + ID(1), registry: () => rows, answers: [{ status: 409, body: {} }] }), form = () => clients.state().form;
  await clients.start();
  await clients.ask("rename");
  clients.type("Primero");
  rows = [{ ...rows[0], name: "Otro", version: 4 }];
  await clients.save();
  assert.deepEqual([form().problem.kind, form().problem.name], ["changed", "Otro"]);
  rows = failed();
  await clients.fresh(true);
  assert.deepEqual([form().name, form().problem], ["Primero", { kind: "unread" }]);
  // That nobody knows whether it was saved is still so, whatever they may do now.
  await clients.again();
  await clients.save();
  rows = failed(403);
  await clients.fresh();
  assert.equal(form().problem.kind, "unknown");
});

test("a client created with another one open is said not to be visible, and it is not the other one", async () => {
  const { clients } = setup({ manages: true, search: "?cliente=" + ID(1), answers: [{ status: 201, body: nine }] });
  await clients.start();
  await clients.ask("create");
  clients.type("Nueve");
  await clients.save();
  assert.deepEqual([clients.state().done.of, clients.state().done.problem?.kind], [nine.id, "unseen"]);
});

test("what was done is not offered to be taken back by whoever may no longer change it", () => {
  const done = { of: ID(1), action: "rename", title: "Primero", undo: { id: ID(1), version: 4, name: "Uno" } };
  assert.deepEqual([true, false].map((manages) => setup({ manages, done }).clients.state().done.undo), [done.undo, null]);
});

test("a client that is no longer theirs leaves with its old name and its new one, whatever the registry answers, also when it does not", async () => {
  for (const registry of [failed(), { then: () => {} }]) {
    let rows = [{ id: ID(1), name: "Uno", state: "active", version: 3 }];
    const own = setup({ manages: true, search: "?cliente=" + ID(1), registry: () => rows, answers: [{ status: 200, body: { id: ID(1), name: "Primero", version: 4 } }] }), { clients, list } = own;
    await clients.start();
    await clients.ask("rename");
    clients.type("Primero");
    await clients.save();
    assert.deepEqual(said(own), ["rename", "Primero", null]);
    list([]);
    rows = registry;
    clients.fresh();
    await tick();
    await tick();
    assert.deepEqual([clients.shown(), clients.client(), clients.state().done, clients.state().registered], [[], null, null, registry instanceof Error ? "down" : null]);
  }
});

test("a client brought back is not said to be missing when the list cannot be read after it, nor when they may not see it", async () => {
  const away = { id: ID(2), name: "Dos", version: 3 };
  for (const [after, kind, problem] of [[failed(), "down", null], [[], "ready", "unseen"]]) {
    const own = setup({ manages: true, registry: [], send: async () => { own.list(after); return { status: 200, body: { ...away, version: 4 } }; } });
    own.list([]);
    await own.clients.start();
    await own.clients.recover(away);
    assert.deepEqual([own.clients.state().list.kind, said(own), own.query()], [kind, ["recover", "Dos", problem], ""]);
  }
});

test("what ends once its client is not theirs is said without a name, and only when an application says it", async () => {
  const { clients, list } = setup({ search: "?cliente=" + ID(1) });
  await clients.start();
  clients.tell("removed", "Mara Valle", ID(1));
  assert.equal(clients.state().done.title, "Mara Valle");
  list([{ id: ID(2), name: "Dos", plane: null }]);
  await clients.fresh();
  assert.equal(clients.state().done, null);
  clients.tell("removed", "Mara Valle", ID(1));
  assert.equal(clients.state().done, null, "nor that it was taken away: nobody knows");
  clients.tell("answered", "Cartel de Reyes", ID(1), "Ya no se puede");
  assert.deepEqual(clients.state().done, { of: ID(1), action: "answered", title: "", past: "Ya no se puede" });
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

/**
 * The registry, that saves each change over the last version. `lost`: how the next answers come back once it has saved, or
 * not come (`null`), or `"before"`, which is lost on its way there and saves nothing. `other(change)`: what somebody else does.
 */
function keeping(lost = [], search = "?cliente=" + ID(1)) {
  const registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }];
  let down = false;
  const made = setup({ search, registry: async () => { if (down) throw Object.assign(new Error("down"), { status: 503 }); return registry.map((one) => ({ ...one })); },
    send: async (url, body, method = "POST") => {
      const one = method === "PATCH" ? registry.find(({ id }) => url.endsWith(id)) : { id: ID(9), state: "active", version: 0 }, { version, ...change } = body;
      if (lost[0] === "before") { lost.shift(); throw new Error("lost"); }
      if (method === "PATCH" && version !== one.version) return { status: 409, body: { error: { code: "version_conflict" }, version: one.version } };
      if (method === "POST") registry.push(one);
      Object.assign(one, change, { version: one.version + 1 });
      const how = lost.shift();
      if (how === null) throw new Error("lost");
      return how ?? { status: method === "POST" ? 201 : 200, body: { ...one } };
    } });
  made.list(async () => registry.filter((one) => one.state === "active").map(({ id, name }) => ({ id, name })));
  return { ...made, registry, one: registry[0], fall: (yes) => { down = yes; }, other: (change) => Object.assign(registry[0], change, { version: registry[0].version + 1 }) };
}
const LOST = [{ status: 502, body: null }, { status: 504, body: {} }, { status: 500, body: { error: "request_failed" } }, null];
const rename = async (clients, name) => { await clients.ask("rename"); clients.type(name); await clients.save(); };

test("what was saved though its answer was lost is not said to be unsaved, nor changed by somebody else", async () => {
  for (const lost of LOST) {
    const { clients, one } = keeping([lost]);
    await clients.start();
    await rename(clients, "Primero");
    assert.deepEqual([clients.state().form.problem.kind, one.name], ["unknown", "Primero"], "nobody knows yet");
    await clients.save();
    assert.deepEqual([clients.state().form, clients.state().done?.action, clients.state().done?.title, one.version], [null, "rename", "Primero", 4], "it was theirs");
    await clients.undo();
    assert.deepEqual([one.name, clients.client().name, clients.state().done], ["Uno", "Uno", null], "and it can be taken back");
  }
});

test("after a name whose answer was lost, another one goes over it, also the one it had", async () => {
  for (const name of ["Segundo", "Uno"]) {
    const { clients, one } = keeping([null]);
    await clients.start();
    await rename(clients, "Primero");
    clients.type(name);
    await clients.save();
    assert.deepEqual([clients.state().form, clients.state().done?.title, one.name], [null, name, name]);
  }
  // Lost on its way there: the same, and it is saved once.
  const { clients, one } = keeping(["before"]);
  await clients.start();
  await rename(clients, "Primero");
  clients.type("Segundo");
  await clients.save();
  assert.deepEqual([clients.state().done?.title, one.name, one.version], ["Segundo", "Segundo", 4]);
});

test("a form opened again finds what this person had changed, and blames nobody", async () => {
  const { clients, one } = keeping([null]);
  await clients.start();
  await rename(clients, "Primero");
  clients.closeForm();
  await clients.ask("rename");
  assert.deepEqual([clients.state().form.problem, clients.state().form.name, clients.client().name], [null, "Primero", "Primero"]);
  const archived = keeping([null]);
  await archived.clients.start();
  await archived.clients.ask("archive");
  await archived.clients.save();
  assert.equal(archived.clients.state().form.problem.kind, "unknown");
  archived.clients.closeForm();
  await archived.clients.ask("archive");
  assert.deepEqual([archived.clients.state().form, archived.clients.state().done?.action, archived.one.state, archived.clients.client()], [null, "archive", "archived", null], "it was archived, and by them");
  assert.equal(one.version, 4);
});

test("what was archived, taken back or recovered with its answer lost ends the same on the next try", async () => {
  for (const lost of LOST) {
    const { clients, one } = keeping([lost, lost]);
    await clients.start();
    await clients.ask("archive");
    await clients.save();
    await clients.save();
    assert.deepEqual([clients.state().done?.action, one.state], ["archive", "archived"]);
    await clients.undo();
    assert.deepEqual([clients.state().done?.problem.kind, one.state], ["unknown", "active"], "taken back, and nobody knows yet");
    await clients.undo();
    assert.deepEqual([clients.state().done, clients.client()?.id, one.version], [null, ID(1), 5]);
    const other = keeping([lost], "");
    other.other({ state: "archived" });
    await other.clients.start();
    await other.clients.archived(true);
    const [row] = other.clients.state().archived.rows;
    await other.clients.recover(row);
    assert.deepEqual([other.clients.state().done?.action, other.clients.state().done?.problem.kind], ["unsure", "unknown"], "it does not say that it is still archived");
    await other.clients.recover(row);
    assert.deepEqual([other.clients.state().done?.action, other.one.version], ["recover", 5]);
  }
});

test("a client that was created with its answer lost is not said to be of somebody else", async () => {
  for (const lost of LOST) {
    const { clients, registry } = keeping([lost], "");
    await clients.start();
    await clients.ask("create");
    clients.type("Nueve");
    await clients.save();
    assert.equal(clients.state().form.problem.kind, "unknown");
    await clients.save();
    assert.deepEqual([clients.state().done?.action, registry.length], ["create", 2]);
  }
});

test("what somebody else changed is still said, also after an answer that was lost", async () => {
  for (const [change, kind] of [[{ name: "Otro" }, "changed"], [{ state: "archived" }, "archived"]]) for (const lost of [null, "before"]) {
    const { clients, one, other } = keeping([lost]);
    await clients.start();
    await rename(clients, "Primero");
    other(change);
    clients.type("Segundo");
    await clients.save();
    assert.deepEqual([clients.state().form?.problem?.kind, one.name], [kind, change.name ?? (lost === null ? "Primero" : "Uno")], "nothing of theirs is written over");
  }
  // Once a yes has come, what was lost before it explains nothing any more.
  const { clients, other } = keeping([null]);
  await clients.start();
  await rename(clients, "Primero");
  clients.type("Segundo");
  await clients.save();
  await clients.ask("rename");
  other({ name: "Primero" });
  clients.type("Tercero");
  await clients.save();
  assert.deepEqual([clients.state().form.problem.kind, clients.state().form.problem.name], ["changed", "Primero"]);
});

test("without reading what there is now, nobody is blamed for it", async () => {
  const { clients, fall, one } = keeping([null]);
  await clients.start();
  await rename(clients, "Primero");
  fall(true);
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "unknown", "the same name: it may be saved");
  clients.type("Segundo");
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "unread", "another name: that one was refused, and what there is could not be read");
  fall(false);
  await clients.again();
  assert.deepEqual([clients.state().form.problem, clients.state().form.name], [null, "Segundo"]);
  await clients.save();
  assert.equal(one.name, "Segundo");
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
test("with a client open, what waits for this person is read, two at a time, and the figures wait for the list", async () => {
  const asked = [], waits = [], ask = (id) => () => { asked.push(id); return new Promise((done) => waits.push(() => done([]))); };
  const { clients } = setup({ search: "?cliente=" + ID(1), work: { tasks: ask("tasks"), pieces: ask("pieces"), signals: ask("signals") }, figures: async () => { asked.push("figures"); return { of: new Map(), totals: null }; } });
  const started = clients.start();
  await tick();
  assert.deepEqual([asked, clients.workReading()], [["tasks", "pieces"], true]);
  // Another client is opened before the rest: they are still two at a time, and what was read is not asked again.
  clients.open(ID(2));
  await tick();
  assert.deepEqual(asked, ["tasks", "pieces"]);
  for (const answer of waits.splice(0)) answer();
  await tick();
  assert.deepEqual([asked, clients.workReading()], [["tasks", "pieces", "signals"], true], "one that has not answered is not nothing");
  for (const answer of waits.splice(0)) answer();
  await started;
  assert.equal(clients.workReading(), false);
  clients.open(null);
  await tick();
  assert.deepEqual(asked, ["tasks", "pieces", "signals", "figures"]);
});

test("the page of a client knows which parts of what waits could not be read, and asks again only for those", async () => {
  let down = true;
  const asked = [], source = (id, answer) => async () => { asked.push(id); return answer(); }, fail = () => { throw Object.assign(new Error(), { status: 503 }); };
  const { clients } = setup({ search: "?cliente=" + ID(1), work: { tasks: source("tasks", () => (down ? fail() : [{ key: "tasks:a", source: "tasks", kind: "work", client: { id: ID(1), name: "Uno" }, title: "Entregar la barra", due: "2026-01-02" }])), signals: source("signals", () => Object.assign([], down ? { missing: ["offers"] } : {})), pieces: source("pieces", () => []), agents: async () => { throw Object.assign(new Error(), { status: 403 }); } } });
  await clients.start();
  assert.deepEqual([clients.workLacks(), clients.workOf(ID(1)), clients.hasWork()], [["tasks", "offers"], [], true]);
  down = false;
  asked.length = 0;
  const again = clients.readWork();
  assert.deepEqual([clients.workReading(), clients.workLacks()], [true, []], "it says at once that it is reading");
  await again;
  assert.deepEqual([asked, clients.workLacks(), clients.workOf(ID(1)).map(({ title, label, late }) => [title, label, late])], [["tasks", "signals"], [], [["Entregar la barra", "Tarea", true]]]);
});

test("the page of a client does not say that nothing waits when an application says that something is missing", async () => {
  let incomplete = true;
  const { clients } = setup({ search: "?cliente=" + ID(1), blocks: [], work: { "app:tasks": async () => applicationRows({ schema_version: "oiksys-work.v1", items: [], incomplete }, { id: "tasks", label: "Tareas", href: "/tareas/" }) } });
  await clients.start();
  assert.deepEqual([clients.workReading(), clients.workLacks(), clients.workDown(), clients.workOf(ID(1))], [false, ["app:tasks"], true, []]);
  incomplete = false;
  await clients.readWork();
  assert.deepEqual([clients.workReading(), clients.workLacks(), clients.workDown()], [false, [], false]);
  // Of some clients, and asking again would bring the same: only their page says it.
  incomplete = [ID(1)];
  await clients.fresh();
  assert.deepEqual([clients.workLacks(), clients.workDown(), clients.workUnseen(ID(1)), clients.workUnseen(ID(2))], [[], false, ["app:tasks"], []]);
});

test("an account that is not connected with Plane is no failure in the page of a client, and what Plane does not give still is", async () => {
  let says = [{ id: "aviso.conectar", title: "Conecta tu cuenta de Plane" }], incomplete = [ID(1)];
  const { clients } = setup({ search: "?cliente=" + ID(1), blocks: [], work: { "app:plane-tasks": async () => applicationRows({ schema_version: "oiksys-work.v1", items: says, incomplete }, { id: "plane-tasks", label: "Tareas", href: "/tareas/" }) } });
  const said = () => [clients.workLacks(), clients.workUnseen(ID(1)), clients.workUnconnected(ID(1))?.title, clients.workUnconnected(ID(2))];
  await clients.start();
  assert.deepEqual(said(), [[], [], "Conecta tu cuenta de Plane", null]);
  assert.equal(clients.workUnconnected(ID(1)).href, "/tareas/?item=aviso.conectar");
  says = [{ id: "aviso.nombrar", title: "Aún no están conectadas" }];
  await clients.fresh();
  assert.deepEqual(said(), [[], [], "Aún no están conectadas", null]);
  // Connected, and Plane closes that project to them.
  for (says of [[{ id: "aviso.fuera", title: "Plane no te deja" }], []]) { await clients.fresh(); assert.deepEqual(said(), [[], ["app:plane-tasks"], undefined, null]); }
  // Read by halves: it can be asked for again, and that is what is said.
  [says, incomplete] = [[{ id: "aviso.conectar", title: "Conecta tu cuenta de Plane" }], true];
  await clients.fresh();
  assert.deepEqual(said(), [["app:plane-tasks"], [], undefined, null]);
});

test("somebody without any source has nothing that waits, and it is not said that they are up to date", async () => {
  for (const work of [{}, { tasks: async () => { throw Object.assign(new Error(), { status: 403 }); } }]) {
    const { clients } = setup({ search: "?cliente=" + ID(1), work });
    await clients.start();
    assert.deepEqual([clients.hasWork(), clients.workReading(), clients.workLacks()], [false, false, []]);
  }
});

test("with nothing but the questions of the others, there is a part for what waits only when one is of that client", async () => {
  const one = { key: "requests:a", source: "requests", kind: "decision", waits: true, client: { id: ID(1), name: "Uno" }, title: "¿Cómo paga?" };
  const { clients } = setup({ search: "?cliente=" + ID(1), work: { requests: async () => [one] } });
  await clients.start();
  assert.deepEqual([clients.hasWork(), clients.workOf(ID(1)).map(({ title, label }) => [title, label])], [true, [["¿Cómo paga?", "Pregunta"]]]);
  clients.open(ID(2));
  assert.equal(clients.hasWork(), false);
});

test("without access to the adverts the list says so, which is not that they do not answer", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const { clients } = setup({ figures: async () => { throw Object.assign(new Error(), { status }); } });
    await clients.start();
    await tick();
    assert.deepEqual([clients.state().figures.kind, clients.state().list.kind], [kind, "ready"]);
  }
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

test("The preview does not bring back contacts from a previous list or a refused read", async () => {
  const who = { of: new Map([[ID(1), [{ name: "Rosa" }]]]), writes: new Set([ID(1)]) };
  let release, source = async () => who, calls = 0;
  const { clients } = setup({ contacts: () => { calls++; return source(); } });
  await clients.start();
  assert.equal(calls, 1);
  assert.deepEqual(clients.state().contacts.of.get(ID(1)), [{ name: "Rosa" }]);
  source = () => new Promise(resolve => { release = resolve; });
  const slow = clients.readDirectory();
  source = async () => { throw failed(403); };
  await clients.fresh(true);
  release(who);
  await slow;
  assert.equal(clients.state().contacts.kind, "down");
  assert.equal(clients.state().contacts.of.size, 0);
});

test("The archive press is about the name and version on screen, even if somebody renames it first", async () => {
  const one = { id: ID(1), name: "Uno", state: "active", version: 3 };
  for (const changed of [true, false]) {
    const version = changed ? { ...one, version: 4, name: "Otra tienda" } : one;
    const { clients, sent } = setup({ manages: true, registry: [version], answers: [{ status: 200, body: { ...one, version: 4, state: "archived" } }] });
    await clients.start();
    await Promise.all([clients.archive(one, Promise.resolve(version)), clients.archive(one, Promise.resolve(version))]);
    if (changed) {
      assert.equal(sent.length, 0);
      assert.equal(clients.state().form.problem.kind, "renamed");
    } else assert.deepEqual(sent, [["PATCH", "/api/admin/client-registry/" + ID(1), { version: 3, state: "archived" }]]);
  }
});

test("A new client keeps its two fields until the registry accepts both", async () => {
  const store = new Map(), drafts = { get: key => store.get(key), set: (key, value) => value ? store.set(key, value) : store.delete(key) };
  const again = () => setup({ manages: true, drafts, archived: async () => [], answers: [
    { status: 403, body: { error: { code: "client_line" } } }, { status: 201, body: { id: ID(2), name: "Dos" } },
  ] });
  const first = again();
  await first.clients.start();
  await first.clients.ask("create");
  first.clients.type("Dos", "Una tienda");
  const { clients, sent } = again();
  await clients.start();
  await clients.ask("create");
  await clients.save();
  assert.equal(clients.state().form.problem.kind, "deniedLine");
  assert.deepEqual(sent[0][2], { name: "Dos", line: "Una tienda" });
  assert.equal(store.size, 1);
  clients.type("Dos", "");
  await clients.save();
  assert.deepEqual(sent[1][2], { name: "Dos" });
  assert.equal(store.size, 0);
  assert.equal(clients.client().id, ID(2));
});
