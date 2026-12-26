// What the page of the problems remembers, against the answers of the contract (deploy/problems-demo.mjs): what is written is
// never lost, nothing is told twice, and nobody answers without seeing what somebody else has said.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { problemsDesk } from "../deploy/problems-demo.mjs";
import { createProblems } from "../public/_frame/v1/problems-state.js";
import { API, placeIn } from "../public/_frame/v1/problems-model.js";
import { png } from "../test-support/problems-cases.mjs";

const people = { olga: { id: randomUUID(), name: "Olga Ejemplo", active: true, admin: true }, luis: { id: randomUUID(), name: "Luis Ejemplo", active: true, admin: true }, noa: { id: randomUUID(), name: "Noa Ejemplo", active: true, admin: false } };
const PICTURE = { png: png().toString("base64"), src: "data:x", width: 4, height: 2 };

function company() {
  const desk = problemsDesk({ person: (id) => Object.values(people).find((one) => one.id === id) ?? null });
  /** `lose`: how many of the next writes arrive and whose answer does not; `down`: nothing arrives; `hold`: what the answers wait for. */
  function open(who, { kept = new Map(), from } = {}) {
    const me = people[who], net = { lose: 0, down: false, sent: [], hold: null }, place = { open: null };
    const ask = (method, address, body) => { const url = new URL(address, "http://example.invalid"); return desk.ask({ method, path: url.pathname.slice(API.length), query: url.searchParams, body: body && JSON.parse(JSON.stringify(body)) }, me); };
    const failed = (error) => ({ status: error.status, body: { error: { code: error.code, ...(error.more?.by ? { by: error.more.by } : {}) }, ...(error.more?.item ? { item: error.more.item } : {}) } });
    const read = async (address) => { if (net.down) throw new Error("no network"); try { return ask("GET", address)[1]; } catch (error) { throw Object.assign(new Error("no"), { status: error.status }); } };
    const send = async (address, body) => {
      if (net.down) throw new Error("no network");
      net.sent.push([address, body]);
      await net.hold;
      if (net.refuse) return { status: 502, body: null };
      let answer;
      try { const [status, own] = ask("POST", address, body); answer = { status, body: own }; } catch (error) { if (!error.status) throw error; answer = failed(error); }
      if (net.lose && !address.endsWith("/seen")) { net.lose--; throw new Error("lost"); }
      return answer;
    };
    const page = createProblems({ read, send, me: me.id, from, draw: async (file) => { if (!file.ok) throw Object.assign(new Error("no"), { kind: "type" }); return PICTURE; },
      drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => { value ? kept.set(key, value) : kept.delete(key); } }, show: (id) => { place.open = id; page.open(id); } });
    return { page, net, kept, place };
  }
  return { open, desk };
}
async function tells(at, title = "No guarda", text = "") { at.page.tell(); at.page.write({ title, text }); await at.page.submit(); return at.page.state().list.items[0].id; }

test("somebody tells it, who administers answers and solves it, and they see it", async () => {
  const { open } = company(), noa = open("noa", { from: { page: "Clientes", device: "Safari 26 en iPhone, 390 × 844" } }), olga = open("olga");
  await noa.page.load();
  assert.deepEqual([noa.page.state().list.kind, noa.page.count(), noa.page.mayTell()], ["ready", 0, true]);
  const id = await tells(noa, "No me deja guardar", "Pulso y nada");
  assert.deepEqual([noa.page.state().form, noa.page.state().done.action, noa.page.count(), noa.kept.size], [null, "tell", 1, 0]);
  await olga.page.load();
  assert.deepEqual([placeIn(olga.page.state().list.items[0], people.olga.id), placeIn(noa.page.state().list.items[0], people.noa.id)], ["asks", "open"]);
  await olga.page.open(id);
  assert.deepEqual([olga.page.state().item.page, olga.page.state().item.is, olga.net.sent.length], ["Clientes", "ready", 0], "reading it tells nobody anything");
  olga.page.answer({ text: "Ya está." });
  assert.equal(await olga.page.say("solved"), true);
  assert.deepEqual([olga.page.state().item.state, olga.page.state().reply.text, olga.page.state().done.action], ["solved", "", "solve"]);
  await noa.page.load({ quiet: true });
  assert.equal(placeIn(noa.page.state().list.items[0], people.noa.id), "answered");
  await noa.page.open(id);
  assert.deepEqual([noa.page.state().item.messages[1].text, noa.page.state().item.fresh, noa.page.state().list.items[0].unread], ["Ya está.", 1, 0], "it has been read, and it is still marked while it is open");
  await noa.page.say("open");
  assert.deepEqual([noa.page.state().item.state, noa.page.state().done.action], ["open", "reopen"]);
});

test("what has just been done is in the list at that moment, before it is read again", async () => {
  const { open } = company(), noa = open("noa"), seen = [];
  await noa.page.load();
  noa.page.subscribe(() => { const { done, list } = noa.page.state(); if (done && !seen.some(([action]) => action === done.action)) seen.push([done.action, list.items.map(({ title }) => title), noa.page.count(), list.counts.solved]); });
  const id = await tells(noa, "El segundo");
  await noa.page.open(id);
  await noa.page.say("solved");
  await noa.page.say("open");
  await noa.page.remove();
  assert.deepEqual(seen, [["tell", ["El segundo"], 1, 0], ["solve", ["El segundo"], 0, 1], ["reopen", ["El segundo"], 1, 0], ["delete", [], 0, 0]]);
});

test("what is taken off is not sent", async () => {
  const { open } = company(), noa = open("noa", { from: { page: "Clientes", device: "Safari" } });
  noa.page.tell();
  noa.page.write({ title: "Algo", about: false });
  await noa.page.submit();
  assert.deepEqual([noa.net.sent[0][1].page, noa.net.sent[0][1].device, noa.net.sent[0][1].picture], [null, null, null]);
});

test("a lost answer is not another problem, and what is written after it is not lost", async () => {
  const { open } = company(), noa = open("noa");
  noa.page.tell();
  noa.page.write({ title: "No guarda" });
  noa.net.lose = 1;
  await noa.page.submit();
  assert.deepEqual([noa.page.state().form.problem, noa.page.state().form.title, noa.kept.size], ["unknown", "No guarda", 1]);
  await noa.page.submit();
  assert.deepEqual([noa.page.state().form, noa.page.count(), noa.net.sent[0][1].request_id === noa.net.sent[1][1].request_id], [null, 1, true]);
  // The same, but something is written before trying again.
  noa.page.tell();
  noa.page.write({ title: "Otro" });
  noa.net.lose = 1;
  await noa.page.submit();
  noa.page.write({ text: "Y me pasa cada vez" });
  await noa.page.submit();
  const { form, reply, item } = noa.page.state();
  assert.deepEqual([form, item.title, reply.text, reply.problem, noa.page.count(), noa.place.open], [null, "Otro", "Y me pasa cada vez", "arrived", 2, item.id], "it opens the one that had arrived, with the rest waiting under it");
  assert.equal(await noa.page.say(), true);
  assert.deepEqual(noa.page.state().item.messages.map(({ text }) => text), ["", "Y me pasa cada vez"]);
});

test("the answer of one that was closed does not touch what is being written, in the form and in a conversation", async () => {
  const { open } = company(), noa = open("noa"), { page, net, kept } = noa;
  await page.load();
  const held = () => { let go; net.hold = new Promise((done) => { go = done; }); return () => { net.hold = null; go(); }; };
  page.tell();
  page.write({ title: "El primero" });
  let go = held(), sent = page.submit();
  page.closeForm();
  page.tell();
  page.write({ title: "El segundo", text: "Con más" });
  go();
  await sent;
  assert.deepEqual([page.state().form.title, page.state().form.sending, page.state().done.title, noa.place.open], ["El segundo", false, "El primero", null]);
  await page.submit();
  assert.deepEqual([page.state().form, page.state().list.items.map(({ title }) => title).sort(), kept.size], [null, ["El primero", "El segundo"], 0]);
  // A no brings no form back, and what was written is there for the next time.
  page.tell();
  page.write({ title: "El tercero" });
  go = held(); net.refuse = true; sent = page.submit();
  page.closeForm();
  go();
  await sent;
  net.refuse = false;
  assert.equal(page.state().form, null);
  page.tell();
  assert.deepEqual([page.state().form.title, page.state().form.problem], ["El tercero", null]);
  page.closeForm();
  // In a conversation: they send, leave it, come back to it and write something else.
  const { id } = page.state().list.items.find(({ title }) => title === "El primero");
  await page.open(id);
  page.answer({ text: "Sigue igual" });
  go = held(); sent = page.say();
  await page.open(null);
  await page.open(id);
  page.answer({ text: "Y otra cosa" });
  go();
  await sent;
  assert.equal(page.state().reply.text, "Y otra cosa");
  assert.equal(await page.say(), true);
  assert.deepEqual([page.state().item.messages.slice(1).map(({ text }) => text), page.state().reply.text], [["Sigue igual", "Y otra cosa"], ""]);
});

test("a lost answer in a conversation is not said twice either", async () => {
  const { open } = company(), noa = open("noa"), id = await tells(noa);
  await noa.page.open(id);
  noa.page.answer({ text: "Otra cosa" });
  noa.net.lose = 1;
  assert.equal(await noa.page.say(), false);
  assert.deepEqual([noa.page.state().reply.problem, noa.page.state().reply.text], ["unknown", "Otra cosa"]);
  assert.equal(await noa.page.say(), true);
  assert.equal(noa.page.state().item.messages.length, 2);
  noa.page.answer({ text: "La tercera" });
  noa.net.lose = 1;
  await noa.page.say();
  noa.page.answer({ text: "La tercera, y la cuarta" });
  await noa.page.say();
  assert.deepEqual([noa.page.state().reply.problem, noa.page.state().reply.text, noa.page.state().item.messages.length], ["arrived", "La tercera, y la cuarta", 3]);
  await noa.page.say();
  assert.equal(noa.page.state().item.messages.length, 4, "and what is sent now is another one");
});

test("without network nothing leaves, nothing is lost and nothing is sent by itself", async () => {
  const { open } = company(), kept = new Map(), noa = open("noa", { kept });
  noa.page.tell();
  noa.page.write({ title: "No carga", text: "Nada" });
  await noa.page.picture("form", { ok: true });
  noa.net.down = true;
  await noa.page.submit();
  assert.deepEqual([noa.page.state().form.problem, noa.net.sent.length], ["unknown", 0]);
  // The tab is loaded again.
  const later = open("noa", { kept });
  await later.page.load();
  assert.deepEqual([later.net.sent.length, later.page.count()], [0, 0]);
  later.page.tell();
  assert.deepEqual([later.page.state().form.title, later.page.state().form.text, later.page.state().form.picture.width], ["No carga", "Nada", 4]);
  await later.page.submit();
  assert.deepEqual([later.page.count(), kept.size], [1, 0]);
});

test("two who administer: the second one reads the first before sending", async () => {
  const { open } = company(), noa = open("noa"), id = await tells(noa), olga = open("olga"), luis = open("luis");
  for (const { page } of [olga, luis]) { await page.load(); await page.open(id); }
  luis.page.answer({ text: "Lo miro yo" });
  olga.page.answer({ text: "Ya está" });
  await olga.page.say("solved");
  assert.equal(await luis.page.say(), false);
  let { reply, item } = luis.page.state();
  assert.deepEqual([reply.problem, reply.who, reply.text, item.messages.at(-1).text, item.state], ["changed", "Olga Ejemplo", "Lo miro yo", "Ya está", "solved"]);
  assert.equal(await luis.page.say(), true, "and now it goes");
  // Before pressing: it is found when the page reads again by itself.
  olga.page.answer({ text: "Una duda" });
  await luis.page.open(id);
  luis.page.answer({ text: "Otra más" });
  await luis.page.say();
  await olga.page.open(id);
  ({ reply, item } = olga.page.state());
  assert.deepEqual([reply.problem, reply.who, reply.text, item.messages.at(-1).text], ["changed", "Luis Ejemplo", "Una duda", "Otra más"]);
});

test("one that is deleted, or that somebody may not read, says so and keeps what was written", async () => {
  const { open } = company(), noa = open("noa"), id = await tells(noa), olga = open("olga"), nuria = open("noa");
  await noa.page.open(id);
  await olga.page.load();
  await olga.page.open(id);
  noa.page.answer({ text: "Sigo" });
  assert.equal(await olga.page.remove(), true);
  assert.deepEqual([olga.place.open, olga.page.state().done.action, olga.page.count()], [null, "delete", 0]);
  assert.equal(await noa.page.say(), false);
  assert.deepEqual([noa.page.state().item.is, noa.page.state().reply.text, noa.page.count()], ["gone", "Sigo", 0]);
  await nuria.page.open(randomUUID());
  assert.equal(nuria.page.state().item.is, "gone");
});

test("a list that does not come is not an empty one, and the one that was there stays", async () => {
  const { open } = company(), noa = open("noa");
  noa.net.down = true;
  await noa.page.load();
  assert.equal(noa.page.state().list.kind, "down");
  noa.net.down = false;
  const id = await tells(noa);
  await noa.page.open(id);
  noa.net.down = true;
  await noa.page.load({ quiet: true });
  await noa.page.open(id);
  assert.deepEqual([noa.page.state().list.items.length, noa.page.state().item.is], [1, "ready"]);
});

test("an image that cannot be opened is said, and the words stay", async () => {
  const { open } = company(), noa = open("noa");
  noa.page.tell();
  noa.page.write({ title: "Mira" });
  await noa.page.picture("form", { ok: false });
  assert.deepEqual([noa.page.state().form.problem, noa.page.state().form.drawing, noa.page.state().form.title], ["type", false, "Mira"]);
  await noa.page.picture("form", { ok: true });
  assert.deepEqual([noa.page.state().form.problem, noa.page.state().form.picture.png], [null, PICTURE.png]);
  await noa.page.submit();
  await noa.page.open(noa.page.state().list.items[0].id);
  assert.equal(noa.page.state().item.messages[0].picture.width, 4);
});
