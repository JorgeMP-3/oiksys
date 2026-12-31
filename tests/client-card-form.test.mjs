// Writing the logo, the colour, the line and the contacts of a client: what is half written, who was first, and what can be brought back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardOf, createCard } from "../public/_frame/v1/client-card.js";

const A = "cl_" + "1".padStart(26, "0"), B = "cl_" + "2".padStart(26, "0"), INES = { id: "11111111-1111-4111-8111-111111111111", version: 1, name: "Inés Lumbre", role: "La dueña", phone: "600 000 000", email: null };
const CARD = { version: 3, line: "Panadería", colour: null, logo: { src: `/api/bff/v1/clients/${A}/logo/22222222-2222-4222-8222-222222222222.png`, width: 9, height: 9, on: "any" }, changed: null };
function setup({ answers = [], read = async () => { throw new Error("not asked"); }, wait = 5, kept = new Map(), ready = { kind: "ready", card: CARD, contacts: [INES], writes: true }, needs } = {}) {
  const blocks = new Map([[A, ready], [B, { ...ready, contacts: [] }]]), sent = [], told = [];
  const card = createCard({ read, wait, ready: needs, uuid: () => "33333333-3333-4333-8333-333333333333", drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value === null ? kept.delete(key) : kept.set(key, value)) },
    send: async (url, body, method) => { sent.push([method, url.split("/").slice(5).join("/"), body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; },
    block: { get: (id) => blocks.get(id), put: (id, answer) => blocks.set(id, answer), gone: () => told.push("gone") }, tell: (...did) => told.push(did[0]) });
  return { card, sent, told, kept, blocks };
}

test("saving sends the logo that was there by its identifier, and an answer of another client is not a card", async () => {
  const { card, sent, blocks, told } = setup({ answers: [{ status: 200, body: { card: { ...CARD, version: 4, line: "Tres tiendas" } } }] });
  card.open(A, "card"); card.type({ line: " Tres tiendas " });
  await card.save();
  assert.deepEqual(sent, [["PUT", `${A}/card`, { version: 3, line: "Tres tiendas", colour: null, logo: { id: "22222222-2222-4222-8222-222222222222" } }]]);
  assert.deepEqual([card.form(), blocks.get(A).card.version, told], [null, 4, ["card"]]);
  assert.throws(() => cardOf({ schema_version: "oiksys.client-card.v1", client: { id: B }, card: CARD, contacts: [] }, A));
});

test("what is half written waits in its client, and never passes to another one", () => {
  const { card, kept } = setup();
  card.open(A, "contact"); card.type({ name: "Pau" }); card.close();
  card.open(B, "contact");
  assert.equal(card.form().fields.name, "");
  card.close(); card.open(A, "contact");
  assert.equal(card.form().fields.name, "Pau");
  card.type({ name: "" });
  assert.equal(kept.size, 0, "nothing written is nothing kept");
});

test("the tab keeps what somebody has changed, and nothing of what they had read: the rest is the one there is when it opens again", () => {
  const { card, kept, blocks } = setup(), key = `card:${A}:${INES.id}`, there = (change) => blocks.set(A, { ...blocks.get(A), contacts: [{ ...INES, ...change }] });
  card.open(A, "contact", INES.id); card.type({ role: "Quien paga" });
  assert.deepEqual([...kept].map(([name, text]) => [name, JSON.parse(text)]), [[key, { id: INES.id, version: 1, fields: { role: "Quien paga" } }]]);
  card.close();
  there({ version: 2, phone: "600 000 009", changed: { by: { display_name: "Luis" } } });
  card.open(A, "contact", INES.id);
  assert.deepEqual([card.form().fields, card.form().problem], [{ name: INES.name, role: "Quien paga", phone: "600 000 009", email: "" }, { kind: "changed", who: "Luis" }]);
  card.type({ role: INES.role });
  assert.equal(kept.size, 0, "as it was is nothing changed");
  card.close();
  // A tab that was open before this version kept both.
  const was = { name: INES.name, role: INES.role, phone: INES.phone, email: "" };
  kept.set(key, JSON.stringify({ id: INES.id, version: 1, fields: { ...was, role: "Quien paga" }, was }));
  there({ phone: "600 000 009" });
  card.open(A, "contact", INES.id);
  assert.deepEqual([card.form().fields.role, card.form().fields.phone], ["Quien paga", "600 000 009"]);
});

test("a field that is wrong is said beside it before anything is sent", async () => {
  const { card, sent } = setup();
  for (const [kind, fields, field] of [["contact", { name: " " }, "name"], ["contact", { name: "Pau", phone: "llámame" }, "phone"], ["contact", { name: "Pau", phone: "", email: "pau" }, "email"], ["card", { line: "a".repeat(500) }, "line"]]) {
    card.open(A, kind); card.type(fields); await card.save();
    assert.equal(card.form().problem.field, field);
    card.close();
  }
  assert.deepEqual(sent, []);
});

test("when somebody was first it says who, what was written stays, and saving again goes over what they have been told of", async () => {
  const there = { ...CARD, version: 4, line: "Otra", changed: { by: { display_name: "Luis" } } };
  const { card, sent } = setup({ answers: [{ status: 409, body: { error: { code: "conflict" } } }, { status: 200, body: { card: { ...there, version: 5 } } }], read: async () => ({ schema_version: "oiksys.client-card.v1", client: { id: A }, card: there, contacts: [INES], may_write: true }) });
  card.open(A, "card"); card.type({ line: "La mía" });
  await card.save();
  assert.deepEqual([card.form().problem, card.form().fields.line], [{ kind: "changed", who: "Luis" }, "La mía"]);
  await card.save();
  assert.deepEqual(sent.map(([, , { version }]) => version), [3, 4]);
});

test("an answer that got lost keeps the form open with what was written", async () => {
  const { card } = setup();
  card.open(A, "card"); card.type({ line: "Nueva" });
  await card.save();
  assert.deepEqual([card.form().problem.kind, card.form().fields.line, card.form().saving], ["unknown", "Nueva", false]);
});

test("a contact that is removed leaves at once, can be brought back, and goes once", async () => {
  const { card, sent, told, blocks } = setup({ answers: [{ status: 200, body: {} }] }), later = () => new Promise((done) => setTimeout(done, 25));
  card.remove(A, INES);
  assert.deepEqual([card.contacts(A), card.leaving(A).id, card.leaving(B)], [[], INES.id, null]);
  card.undo(); await later();
  assert.deepEqual([card.contacts(A).length, sent], [1, []]);
  card.remove(A, INES); card.remove(A, INES); await later();
  assert.deepEqual([sent, told, blocks.get(A).contacts], [[["DELETE", `${A}/contacts/${INES.id}`, { version: 1 }]], ["removed"], []]);
});

test("whoever leaves the page does not wait for the moment to end, and whoever signs out waits for its answer", async () => {
  const { card, sent, told } = setup({ wait: 60_000, answers: [{ status: 200, body: {} }] });
  card.remove(A, INES);
  const ended = card.flush();
  assert.equal(sent.length, 1);
  await ended;
  assert.deepEqual([card.leaving(A), told], [null, ["removed"]]);
  await card.flush();
  assert.equal(sent.length, 1);
});

test("with the session ended somewhere else, no contact is taken away any more", async () => {
  const { card, sent } = setup({ answers: [{ status: 200, body: {} }] });
  card.remove(A, INES); card.drop(); await card.flush();
  await new Promise((done) => setTimeout(done, 25));
  assert.deepEqual([sent, card.contacts(A).length], [[], 1]);
});

test("a contact is not taken away until what its write needs has been read", async () => {
  let read;
  const { card, sent } = setup({ wait: 60_000, answers: [{ status: 200, body: {} }], needs: () => new Promise((resolve) => { read = resolve; }) }), soon = () => new Promise((done) => setTimeout(done));
  card.remove(A, INES);
  assert.deepEqual([card.can(), card.contacts(A).length], [false, 1]);
  await soon(); read(); await soon();
  card.remove(A, INES);
  assert.deepEqual([card.can(), card.contacts(A).length], [true, 0]);
  await card.flush();
  assert.equal(sent.length, 1);
});
