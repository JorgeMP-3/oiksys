// What the agent of a person proposes to be known of a client, in its page: what goes with each yes, what is taken back and what is said when
// it is refused. In a browser, with the real store: tests/proposed-texts-page.test.mjs. What the server decides: tests/proposed-texts.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { READING, addressOf, createProposed, doubtOf } from "../public/_frame/v1/proposed-texts.js";
import { sender } from "../public/_frame/v1/work-actions.js";

const CLIENT = "cl_0123456789abcdefghjkmnpqrs", OTHER = "cl_1123456789abcdefghjkmnpqrs";
const fact = (n, more = {}) => ({ id: "f" + n, title: "Title " + n, text: "Text " + n, said: { by: "Irene Salas", on: "2026-12-14" }, program: "Claude Code", at: "2026-12-30T10:00:00.000Z", over: null, ...more });
const says = (client, waiting, more = {}) => ({ schema_version: "oiksys.proposed-texts.v1", client: { id: client, name: "Obrador" }, may_keep: true, confirms: true, readers: 7, waiting, missing: ["pays"], ...more });
const calm = () => new Promise((done) => setImmediate(done));

/** `server.waiting` is what there is; `answers`, what it says to the next writes, in their order. */
async function page(waiting = [fact(1), fact(2), fact(3)]) {
  const server = { waiting, answers: [], sent: [], stale: [], reads: 0, down: null }, store = new Map(), kept = [], timers = [], clock = { now: 10_000 };
  const proposed = createProposed({
    read: async (url) => { server.reads++; if (server.down) throw Object.assign(new Error("down"), { status: server.down }); return says(url.includes(OTHER) ? OTHER : CLIENT, url.includes(OTHER) ? [] : server.waiting, server.extra); },
    send: async (url, body, method, { keepalive = false } = {}) => {
      // The one that was decided last goes as the page is left, and only then does the browser end it.
      if (!keepalive) throw new Error("cut");
      server.sent.push([method, url, body]);
      const answer = server.answers.shift() ?? { status: 200, body: { text: { title: body.title } } };
      if (answer.status === 200) server.waiting = server.waiting.filter(({ id }) => !url.includes(id));
      if (answer.status === 0) throw new Error("no answer");
      return answer;
    },
    drafts: { get: (key) => store.get(key) ?? null, set: (key, value) => (value ? store.set(key, value) : store.delete(key)) }, kept: (...one) => kept.push(one), stale: (client) => server.stale.push(client),
    now: () => clock.now, later: (run) => timers.push(run) - 1, stop: (n) => { timers[n] = null; },
  });
  // The page draws whatever changes, with the one that is open large.
  const draw = () => proposed.drawn(proposed.open(CLIENT));
  proposed.subscribe(draw);
  proposed.seen(CLIENT); await calm();
  clock.now += READING;
  /** Time goes by: the presses are apart and what waited its six seconds is sent. */
  const rest = async () => { for (const run of timers.splice(0)) run?.(); await calm(); clock.now += READING; };
  return { proposed, server, store, kept, clock, rest, ids: () => proposed.of(CLIENT).waiting.map(({ id }) => id) };
}

test("each one has its own yes, with the words in front, and the next one opens by itself", async () => {
  const { proposed, server, kept, rest, ids } = await page([fact(1, { over: { id: "t1", version: 4, title: "Before", text: "Before" } }), fact(2, { said: null }), fact(3)]);
  assert.deepEqual([proposed.open(CLIENT), proposed.of(CLIENT).readers, proposed.of(CLIENT).missing], ["f1", 7, ["pays"]]);
  assert.equal(proposed.keep(CLIENT, "f1"), true);
  assert.deepEqual([proposed.open(CLIENT), proposed.eyes(), proposed.eyes(), server.sent, kept], ["f2", "f2", null, [], []], "nothing has gone yet, and nobody is told that it has");
  await rest();
  assert.deepEqual(server.sent, [["POST", addressOf(CLIENT, "f1", "/keep"), { title: "Title 1", text: "Text 1", said_by: "Irene Salas", said_on: "2026-12-14", over: 4 }]]);
  assert.deepEqual([kept, ids()], [[[CLIENT, { title: "Title 1" }]], ["f2", "f3"]]);
  proposed.discard(CLIENT, "f2"); proposed.discard(CLIENT, "f2");
  await rest();
  assert.deepEqual([server.sent.slice(1), kept.length, ids()], [[["DELETE", addressOf(CLIENT, "f2"), {}]], 1, ["f3"]]);
});

test("the browser is told to end a sending whose page is left, and only the ones that ask for it", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url, { method, keepalive }) => { asked.push([method, keepalive]); return new Response("{}"); });
  const send = sender(async () => "token");
  await send("/a", {}, "DELETE", { keepalive: true }); await send("/a", {});
  assert.deepEqual(asked, [["DELETE", true], ["POST", false]]);
});

test("nothing decides about what has just opened, nor about one that is not in front: ten presses are not ten yes", async () => {
  const { proposed, clock, server, rest } = await page();
  assert.deepEqual([proposed.keep(CLIENT, "f2"), proposed.discard(CLIENT, "f3")], [false, false]);
  proposed.keep(CLIENT, "f1");
  clock.now += READING - 1;
  assert.deepEqual([proposed.keep(CLIENT, "f2"), proposed.discard(CLIENT, "f2")], [false, false]);
  clock.now += 1;
  assert.equal(proposed.keep(CLIENT, "f2"), true, "a moment later it is");
  await rest();
  assert.deepEqual(server.sent.map(([, url]) => url), [addressOf(CLIENT, "f1", "/keep"), addressOf(CLIENT, "f2", "/keep")]);
});

test("it is taken back while it waits, also with what had been corrected, and then nothing goes", async () => {
  const { proposed, server, rest, store } = await page();
  proposed.correct(CLIENT, "f1");
  proposed.type(CLIENT, { text: "  Other words ", by: "" });
  proposed.keep(CLIENT, "f1");
  proposed.undo();
  assert.deepEqual([proposed.open(CLIENT), proposed.edit(CLIENT).text, proposed.eyes()], ["f1", "  Other words ", "f1"]);
  await rest();
  assert.deepEqual(server.sent, []);
  assert.equal(proposed.keep(CLIENT, "f1"), true); await rest();
  assert.deepEqual([server.sent[0][2], proposed.edit(CLIENT), store.size], [{ title: "Title 1", text: "Other words", said_by: null, said_on: "2026-12-14", over: null }, null, 0]);
});

test("what cannot be kept says why and is not sent, and what is half corrected is still there after loading the page", async () => {
  const { proposed, server, clock, rest, store } = await page();
  proposed.correct(CLIENT, "f2"); clock.now += READING;
  for (const [change, problem] of [[{ title: " " }, "noTitle"], [{ title: "x".repeat(81) }, "longTitle"], [{ title: "Good", text: "" }, "noText"], [{ text: "x".repeat(2001) }, "longText"], [{ text: "Good", by: "x".repeat(81) }, "longBy"]]) {
    proposed.type(CLIENT, change);
    assert.equal(proposed.edit(CLIENT).problem, null);
    assert.deepEqual([proposed.keep(CLIENT, "f2"), proposed.edit(CLIENT).problem], [false, problem]);
  }
  await rest();
  assert.deepEqual([server.sent, JSON.parse([...store.values()][0]).text], [[], "Good"]);
  proposed.leave(CLIENT);
  assert.deepEqual([proposed.edit(CLIENT), store.size], [null, 0]);
});

test("a refusal says what happened, with what there is now, and nothing is said to be kept", async () => {
  const over = (version) => ({ over: { id: "t1", version, title: "Now", text: "Now " + version } });
  const { proposed, server, kept, clock, rest } = await page([fact(1, over(1)), fact(2)]);
  const refused = async (answer, kind) => { server.answers = [answer]; proposed.choose(CLIENT, "f1"); clock.now += READING; proposed.keep(CLIENT, "f1"); await rest(); assert.equal(proposed.open(CLIENT), "f2", "the one that is being read stays in front"); assert.deepEqual([proposed.doing("f1").kind, proposed.doing("f1").problem.kind, kept.length], ["refused", kind, 0], kind); };
  server.waiting = [fact(1, over(2)), fact(2)];
  await refused({ status: 409, body: { error: { code: "context_changed" } } }, "changed");
  assert.equal(proposed.of(CLIENT).waiting[0].over.version, 2, "what it would replace is what there is now");
  assert.deepEqual(server.stale, [CLIENT], "and who wrote it is read again too");
  for (const [answer, kind] of [[{ status: 0 }, "unknown"], [{ status: 503 }, "unknown"], [{ status: 403 }, "denied"], [{ status: 400 }, "invalid"], [{ status: 401 }, "session"], [{ status: 409, body: { error: { code: "already_thrown" } } }, "elsewhere"]]) await refused(answer, kind);
  proposed.choose(CLIENT, "f1"); clock.now += READING;
  // While it is read, somebody changes what it would replace: the yes is not for that.
  server.waiting = [fact(1, over(3)), fact(2)]; proposed.again(CLIENT); await calm();
  assert.equal(proposed.keep(CLIENT, "f1"), false, "it is another thing to read");
  server.waiting = [fact(1, over(2)), fact(2)]; proposed.again(CLIENT); await calm(); clock.now += READING;
  proposed.keep(CLIENT, "f1"); await rest();
  assert.deepEqual([server.sent.at(-1)[2].over, kept.length], [2, 1], "and pressed again it goes with that version");
});

test("the office stops saying that the whole team reads it when visibility cannot be checked again", async () => {
  const { proposed, server } = await page();
  server.extra = { whole_team: true };
  await proposed.again(CLIENT);
  assert.equal(proposed.of(CLIENT).wholeTeam, true);
  server.down = 503;
  await proposed.again(CLIENT);
  assert.equal(proposed.of(CLIENT).wholeTeam, false);
  assert.equal(proposed.of(CLIENT).waiting.length, 3);
});

test("a client that is not theirs says nothing, one that cannot be read says so, and one keeps what is of the other", async () => {
  const { proposed, server } = await page();
  proposed.seen(OTHER); await calm();
  assert.deepEqual([proposed.of(OTHER).waiting, proposed.of(CLIENT).waiting.length, server.reads], [[], 3, 2]);
  server.down = 503; proposed.again(CLIENT); await calm();
  assert.equal(proposed.of(CLIENT).waiting.length, 3, "what was in front stays");
  server.down = 404; proposed.again(CLIENT); await calm();
  assert.deepEqual([proposed.of(CLIENT).kind, proposed.open(CLIENT)], ["none", null]);
  const { proposed: later, server: down } = await page(); down.down = 503;
  later.seen(OTHER); await calm();
  assert.equal(later.of(OTHER).kind, "down");
});

test("what contradicts something that is known goes first", async () => {
  const { ids } = await page([fact(1), fact(2, { over: { id: "t1", version: 1, title: "Now", text: "Now" } }), fact(3)]);
  assert.deepEqual(ids(), ["f2", "f1", "f3"]);
});

test("while somebody writes the page is only drawn when what it says of the words changes", async () => {
  const { proposed } = await page([fact(1, { text: "No se le llama porque tiene médico." })]);
  let drawn = 0;
  proposed.correct(CLIENT, "f1"); proposed.subscribe(() => drawn++);
  proposed.type(CLIENT, { text: "No se le llama porque tiene médico, creo." }); assert.equal(drawn, 0);
  proposed.type(CLIENT, { text: "No se le llama." }); assert.equal(drawn, 1);
});

test("what somebody looks at twice: how to reach a person, and words about their own life", () => {
  const doubt = (text) => doubtOf({ title: "", text });
  for (const text of ["Su móvil es 600 000 000", "Llamar al +34 600-00-00-00", "Escribir a irene@example.test"]) assert.equal(doubt(text), "reach", text);
  for (const text of ["Los viernes no se le llama porque tiene médico.", "Está de baja hasta marzo", "Su marido lleva las cuentas", "Se está divorciando"]) assert.equal(doubt(text), "private", text);
  for (const text of ["Registro sanitario NR-0471", "Del 1 al 31 de enero de 2027", "Paga a 30 días", "La oferta baja de precio el lunes", "Pide 2.000 folletos", "Trabajan el sábado y el domingo"]) assert.equal(doubt(text), null, text);
});

test("every one of the visit stays in its place with what became of it, and one that was thrown away can be written by hand", async () => {
  const { proposed, server, rest } = await page([fact(1), fact(2, { over: { id: "t1", version: 4, title: "Before", text: "Before" } }), fact(3), fact(4)]), of = () => proposed.all(CLIENT).map(({ id, is, act }) => [id, is ?? "", act ?? ""].filter(Boolean).join(" "));
  assert.deepEqual(of(), ["f2", "f1", "f3", "f4"], "what contradicts something goes first");
  proposed.keep(CLIENT, "f2");
  assert.deepEqual(of(), ["f2 going keep", "f1", "f3", "f4"], "it is not kept yet");
  await rest();
  proposed.discard(CLIENT, "f1"); await rest();
  proposed.correct(CLIENT, "f3"); proposed.type(CLIENT, { text: "Mine" }); proposed.keep(CLIENT, "f3"); await rest();
  assert.deepEqual([of(), proposed.all(CLIENT)[2].text], [["f2 kept", "f1 thrown", "f3 corrected", "f4"], "Mine"]);
  // Another tab decided about the last one, and the agent has proposed one more.
  server.waiting = [fact(5)]; await proposed.again(CLIENT);
  assert.deepEqual(of(), ["f2 kept", "f1 thrown", "f3 corrected", "f5"]);
  proposed.back(CLIENT, "f2"); proposed.back(CLIENT, "f1");
  assert.deepEqual(of(), ["f2 kept", "f3 corrected", "f5"], "only what was thrown away can be written again");
});

test("nothing decides about what has been read and is not drawn yet, nor about what is drawn again until it has been in front", async () => {
  const { proposed, clock, server, rest } = await page();
  // The page of the client is open, and they press the link that opens the proposals: until then nothing of them was large.
  proposed.drawn(); clock.now += 60_000;
  assert.equal(proposed.discard(CLIENT, "f1"), false, "read a minute ago, and never seen");
  proposed.drawn("f1"); clock.now += READING - 1; proposed.drawn("f1");
  assert.equal(proposed.keep(CLIENT, "f1"), false);
  clock.now += 1;
  assert.equal(proposed.discard(CLIENT, "f1"), true);
  await rest();
  assert.deepEqual(server.sent, [["DELETE", addressOf(CLIENT, "f1"), {}]]);
});

test("whoever leaves what there is now leaves what they saw: when it changed meanwhile, they are told and see it", async () => {
  const over = (version, text) => ({ over: { id: "t1", version, title: "Title 1", text } }), { proposed, server, rest, ids } = await page([fact(1, over(3, "Before")), fact(2)]);
  proposed.discard(CLIENT, "f1");
  server.answers.push({ status: 409, body: { error: { code: "context_changed" } } }); server.waiting = [fact(1, over(4, "Now")), fact(2)];
  await rest();
  assert.deepEqual([server.sent, proposed.doing("f1").problem.kind, proposed.of(CLIENT).waiting[0].over.text, server.stale], [[["DELETE", addressOf(CLIENT, "f1"), { over: 3 }]], "changed", "Now", [CLIENT]]);
  // Having read it, the same answer is for what there is.
  proposed.choose(CLIENT, "f1"); await rest();
  assert.equal(proposed.discard(CLIENT, "f1"), true); await rest();
  assert.deepEqual([server.sent[1], ids()], [["DELETE", addressOf(CLIENT, "f1"), { over: 4 }], ["f2"]]);
});
