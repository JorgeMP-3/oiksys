// What Clientes remembers, without a browser: the address, each block apart, and the registry when somebody was first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClients } from "../public/_frame/v1/clients-state.js";

const ID = (n) => "cl_" + String(n).padStart(26, "0"), tick = () => new Promise((done) => setTimeout(done));
function setup({ search = "", blocks = ["ads", "studio"], block = {}, registry = [{ id: ID(1), name: "Uno", state: "active", version: 3 }], answers = [] } = {}) {
  let query = search, list = [{ id: ID(1), name: "Uno", plane: "p1" }, { id: ID(2), name: "Dos", plane: null }];
  const asked = [], sent = [], history = [];
  const BLOCKS = { ads: { periodic: true, read: async (one, period) => { asked.push(["ads", one.id, period.key]); return block.ads ? block.ads(one, period) : { kind: "ready" }; } }, studio: { plane: true, bff: true, read: async (one) => { asked.push(["studio", one.id]); return { kind: "empty" }; } } };
  const clients = createClients({ blocks: blocks.map((id) => ({ id })), beside: {},
    reads: { clients: async () => ({ clients: list, missing: null }), figures: async () => new Map(), todos: async () => [], registry: async () => registry, block: (id) => BLOCKS[id] ?? null },
    send: async (url, body, method = "POST") => { sent.push([method, url, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; },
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
