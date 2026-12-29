// What the page of the problems remembers, against the portal's own store (src/problems.mjs): what is written is never lost,
// nothing is told twice, and nobody answers without seeing what somebody else has said.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { problemStore } from "../src/problems.mjs";
import { createProblems } from "../public/_frame/v1/problems-state.js";
import { API, placeIn } from "../public/_frame/v1/problems-model.js";
import { png } from "../test-support/problems-cases.mjs";
import { testDb } from "../test-support/pg.mjs";

const NAMES = { olga: "Olga Ejemplo", luis: "Luis Ejemplo", noa: "Noa Ejemplo" };
const PICTURE = { png: png().toString("base64"), src: "data:x", width: 4, height: 2 };

async function company(t) {
  const db = await testDb(t), store = problemStore(db, Date.now), people = Object.fromEntries(Object.entries(NAMES).map(([who, display_name]) => [who, { id: randomUUID(), display_name, is_guest: false, can_manage_roles: who !== "noa" }]));
  for (const { id, display_name: name } of Object.values(people)) await db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1,$2,false)", [id, name]);
  /** `lose`: how many of the next writes arrive and whose answer does not; `down`: nothing arrives; `hold`: a promise the next answers wait for. */
  function open(who, { kept = new Map(), from } = {}) {
    const me = people[who], net = { lose: 0, down: false, sent: [], hold: null }, place = { open: null };
    const ask = async (method, address, body) => { const url = new URL(address, "http://example.invalid"); return store.perform(method, url.pathname.slice(API.length), url.searchParams, body && JSON.parse(JSON.stringify(body)), me, async () => me); };
    const read = async (address) => { if (net.down) throw new Error("no network"); const { status, body } = await ask("GET", address); if (status !== 200) throw Object.assign(new Error("no"), { status }); return body; };
    const send = async (address, body) => {
      if (net.down) throw new Error("no network");
      net.sent.push([address, body]);
      const { hold } = net, answer = await ask("POST", address, body), lost = net.lose && !address.endsWith("/seen");
      if (lost) net.lose--;
      await hold;
      if (lost) throw new Error("lost");
      return { status: answer.status, body: JSON.parse(JSON.stringify(answer.body)) };
    };
    const page = createProblems({ read, send, me: me.id, from, draw: async (file) => { if (!file.ok) throw Object.assign(new Error("no"), { kind: "type" }); return PICTURE; },
      drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => { value ? kept.set(key, value) : kept.delete(key); } }, show: (id) => { place.open = id; page.open(id); } });
    return { page, net, kept, place };
  }
  return { open, people };
}
async function tells(at, title = "No guarda", text = "") { at.page.tell(); at.page.write({ title, text }); await at.page.submit(); return at.page.state().list.items[0].id; }

test("somebody tells it, who administers answers and solves it, and they see it", async (t) => {
  const { open, people } = await company(t), noa = open("noa", { from: { page: "Clientes", device: "Safari 26 en iPhone, 390 × 844" } }), olga = open("olga");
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

test("what has just been done is in the list at that moment, before it is read again", async (t) => {
  const { open, people } = await company(t), noa = open("noa"), seen = [];
  await noa.page.load();
  noa.page.subscribe(() => { const { done, list } = noa.page.state(); if (done && !seen.some(([action]) => action === done.action)) seen.push([done.action, list.items.map(({ title }) => title), noa.page.count(), list.counts.solved]); });
  const id = await tells(noa, "El segundo");
  await noa.page.open(id);
  await noa.page.say("solved");
  await noa.page.say("open");
  await noa.page.remove();
  assert.deepEqual(seen, [["tell", ["El segundo"], 1, 0], ["solve", ["El segundo"], 0, 1], ["reopen", ["El segundo"], 1, 0], ["delete", [], 0, 0]]);
});

test("what is taken off is not sent", async (t) => {
  const { open, people } = await company(t), noa = open("noa", { from: { page: "Clientes", device: "Safari" } });
  noa.page.tell();
  noa.page.write({ title: "Algo", about: false });
  await noa.page.submit();
  assert.deepEqual([noa.net.sent[0][1].page, noa.net.sent[0][1].device, noa.net.sent[0][1].picture], [null, null, null]);
});

test("a lost answer is not another problem, and what is written after it is not lost", async (t) => {
  const { open, people } = await company(t), noa = open("noa");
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

test("a lost answer in a conversation is not said twice either", async (t) => {
  const { open, people } = await company(t), noa = open("noa"), id = await tells(noa);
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

test("without network nothing leaves, nothing is lost and nothing is sent by itself", async (t) => {
  const { open, people } = await company(t), kept = new Map(), noa = open("noa", { kept });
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

test("two who administer: the second one reads the first before sending", async (t) => {
  const { open, people } = await company(t), noa = open("noa"), id = await tells(noa), olga = open("olga"), luis = open("luis");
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

test("one that is deleted, or that somebody may not read, says so and keeps what was written", async (t) => {
  const { open, people } = await company(t), noa = open("noa"), id = await tells(noa), olga = open("olga"), nuria = open("noa");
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

test("a list that does not come is not an empty one, and the one that was there stays", async (t) => {
  const { open, people } = await company(t), noa = open("noa");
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

test("an image that cannot be opened is said, and the words stay", async (t) => {
  const { open, people } = await company(t), noa = open("noa");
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

/** The answers of `at` wait until `free` is called. */
const holding = (at) => { let free; at.net.hold = new Promise((done) => { free = done; }); return () => { at.net.hold = null; free(); }; };

test("an answer that comes late settles only what was sent, and never the next draft", async (t) => {
  const { open } = await company(t), noa = open("noa");
  await noa.page.load();
  noa.page.tell();
  noa.page.write({ title: "La primera" });
  let free = holding(noa);
  const first = noa.page.submit();
  noa.page.write({ title: "Otra cosa" });
  assert.equal(noa.page.state().form.title, "La primera", "what is on its way cannot be changed");
  noa.page.closeForm();
  noa.page.tell();
  assert.deepEqual([noa.page.state().form.title, noa.page.state().form.sending], ["La primera", true], "opened again, it is still on its way");
  noa.page.closeForm();
  noa.page.tell({ kind: "tool" });
  noa.page.write({ title: "Una herramienta" });
  free();
  await first;
  const { form, done } = noa.page.state();
  assert.deepEqual([form.title, done.title, noa.page.count(), noa.place.open], ["Una herramienta", "La primera", 1, null], "it is said, and nothing is taken from what they are writing");
  assert.deepEqual([...noa.kept.keys()], ["tell:tool"]);
  // The same in a conversation, after going to another one.
  noa.page.closeForm();
  const [one] = noa.page.state().list.items, two = await tells(noa, "La segunda");
  await noa.page.open(one.id);
  noa.page.answer({ text: "Algo más" });
  free = holding(noa);
  const said = noa.page.say();
  await noa.page.open(two);
  noa.page.answer({ text: "Sin enviar" });
  free();
  assert.equal(await said, true);
  assert.deepEqual([noa.page.state().item.id, noa.page.state().reply.text, noa.kept.has("problem:" + two), noa.kept.has("problem:" + one.id)], [two, "Sin enviar", true, false]);
});

test("a no that comes when they are in something else is said, and what was written waits in its place", async (t) => {
  const { open } = await company(t), noa = open("noa"), one = await tells(noa, "La primera"), two = await tells(noa, "La segunda");
  await noa.page.open(one);
  noa.page.answer({ text: "Algo más" });
  let free = holding(noa);
  noa.net.lose = 1;
  const said = noa.page.say();
  await noa.page.open(two);
  free();
  assert.equal(await said, false);
  assert.deepEqual([noa.page.state().done.title, noa.page.state().done.problem.kind, noa.page.state().reply.text], ["La primera", "unknown", ""]);
  await noa.page.open(one);
  assert.equal(noa.page.state().reply.text, "Algo más");
  assert.equal(await noa.page.say(), true);
  assert.equal(noa.page.state().item.messages.length, 2, "and it is not said twice");
  noa.page.tell();
  noa.page.write({ title: "La tercera" });
  free = holding(noa);
  noa.net.lose = 1;
  const told = noa.page.submit();
  noa.page.closeForm();
  free();
  await told;
  assert.deepEqual([noa.page.state().form, noa.page.state().done.problem.kind], [null, "unknown"]);
  noa.page.tell();
  assert.deepEqual([noa.page.state().form.title, noa.page.state().form.sending], ["La tercera", false]);
});

test("loaded again with the form open it is there as it was, also what they had taken off", async (t) => {
  const { open } = await company(t), kept = new Map(), noa = open("noa", { kept });
  noa.page.tell({ title: "buscado" });
  assert.equal(kept.size, 0, "words of a search are not a draft");
  noa.page.write({ title: "Se queda en blanco", about: false });
  const later = open("noa", { kept });
  later.page.resume();
  assert.deepEqual([later.page.state().form.title, later.page.state().form.about], ["Se queda en blanco", false]);
  later.page.closeForm();
  const closed = open("noa", { kept });
  closed.page.resume();
  assert.equal(closed.page.state().form, null);
  closed.page.tell({ title: "otra búsqueda" });
  assert.equal(closed.page.state().form.title, "Se queda en blanco", "what was left half written goes first");
});

test("what was new stays marked when the page reads again, and after a long while away nothing stays that cannot be read", async (t) => {
  const { open } = await company(t), noa = open("noa"), id = await tells(noa), olga = open("olga");
  await olga.page.open(id);
  olga.page.answer({ text: "Ya está." });
  await olga.page.say();
  await noa.page.open(id);
  await noa.page.again();
  assert.deepEqual([noa.page.state().item.fresh, noa.page.state().item.unread], [1, 0]);
  noa.net.down = true;
  await noa.page.again();
  assert.deepEqual([noa.page.state().list.items.length, noa.page.state().item.is], [1, "ready"]);
  await noa.page.again(true);
  assert.deepEqual([noa.page.state().list.kind, noa.page.state().item.is], ["down", "down"]);
});
