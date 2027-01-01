// What somebody corrects in Inicio and has not sent, in the page and without a browser (docs/contracts/oiksys-unsent-v1.md): it is there when they come
// back, in this window and in another one, what could not be kept is said, and the words of the agent never go over theirs. What the portal
// decides is in tests/unsent.test.mjs, and the page itself in tests/unsent-browser.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeRows, createChanges, PROPOSALS, rowsWithOwn } from "../public/_frame/v1/proposals-model.js";
import { createUnsent, UNSENT } from "../public/_frame/v1/unsent.js";

const tick = () => new Promise((done) => setImmediate(done)), KEY = "change:one", SIX = "Nos vemos a las seis.", SEVEN = "Nos vemos a las siete.";

/** The portal, with what it keeps. `down`: what it answers instead, or "lost", that it did it and nobody heard. `held`: an answer that waits. */
function portal() {
  const it = { kept: new Map(), over: new Set(), taken: new Map(), down: null, writes: [], reads: 0, held: null };
  it.send = async (url, body, method, options) => {
    assert.deepEqual([url, method, options], [UNSENT, "PUT", { keepalive: true }], "it ends also when the page goes");
    it.writes.push([body.thing, body.words]);
    if (it.held) await it.held;
    if (it.down === "away") throw new Error("no answer");
    if (typeof it.down === "number") return { status: it.down };
    if (it.taken.has(body.thing)) { it.taken.set(body.thing, body.words?.text ?? null); return { status: 200, body: { kept: true, over: true } }; }
    if (it.over.has(body.thing)) return { status: 404 };
    if (body.words) it.kept.set(body.thing, { thing: body.thing, words: body.words, mark: body.mark }); else it.kept.delete(body.thing);
    if (it.down === "lost") throw new Error("no answer");
    return { status: 200 };
  };
  it.read = async (url) => { assert.equal(url, UNSENT); it.reads++; const unsent = structuredClone([...it.kept.values()]); if (it.late) await it.late; if (it.down === "unread") throw Object.assign(new Error("down"), { status: 503 }); return { unsent }; };
  return it;
}
/** A window. `tab`: what its browser keeps of it, that a new page of the same tab finds. */
function open(server, tab = new Map()) {
  const waits = new Map(), over = [];
  let n = 0;
  const unsent = createUnsent({ read: server.read, send: server.send, drafts: { get: (key) => tab.get(key) ?? null, set: (key, value) => (value ? tab.set(key, value) : tab.delete(key)) },
    over: (key) => over.push(key), wait: (run, ms) => { waits.set(++n, [run, ms]); return n; }, stop: (id) => waits.delete(id) });
  /** Lets the time go by: everything that waited is done. */
  const later = async () => { const all = [...waits.values()]; waits.clear(); for (const [run] of all) run(); await tick(); await tick(); return all.map(([, ms]) => ms); };
  return { unsent, tab, later, waits, over };
}
const words = (text) => JSON.stringify({ text });

test("what is written is there after loading the page again and in another window, and is asked for once they stop", async () => {
  const server = portal(), here = open(server);
  await here.unsent.load();
  for (const text of ["N", "No", SEVEN]) here.unsent.set(KEY, words(text));
  assert.deepEqual([here.unsent.get(KEY), server.writes, here.tab.size], [words(SEVEN), [], 1], "it is there at once, and nothing is asked with each letter");
  assert.deepEqual([await here.later(), server.writes, here.tab.size], [[600], [[KEY, { text: SEVEN }]], 0], "what the portal keeps is not in this browser any more");
  const other = open(server);
  await other.unsent.load();
  assert.deepEqual([other.unsent.get(KEY), other.unsent.get("change:two")], [words(SEVEN), null]);
  // The same words are not another thing to keep.
  other.unsent.set(KEY, words(SEVEN));
  assert.equal(other.waits.size, 0);
  // What the other window writes is here the next time that it is read, and what it erases is not.
  other.unsent.set(KEY, words("Mejor a las ocho."));
  await other.later();
  await here.unsent.load();
  assert.equal(here.unsent.get(KEY), words("Mejor a las ocho."));
  other.unsent.set(KEY, null);
  await other.later();
  await here.unsent.load();
  assert.deepEqual([here.unsent.get(KEY), server.kept.size], [null, 0]);
});

test("loaded again before it was asked for: it is in the tab, and it goes on from there", async () => {
  const server = portal(), here = open(server);
  await here.unsent.load();
  here.unsent.set(KEY, words(SEVEN));
  const again = open(server, here.tab);
  await again.unsent.load();
  assert.equal(again.unsent.get(KEY), words(SEVEN));
  await again.later();
  assert.deepEqual([server.kept.get(KEY).words, again.tab.size], [{ text: SEVEN }, 0]);
  // One whose answer was lost had arrived: it is not another one.
  server.down = "lost";
  again.unsent.set(KEY, words("A las ocho."));
  await again.later();
  server.down = null;
  const third = open(server, again.tab);
  await third.unsent.load();
  assert.deepEqual([third.unsent.get(KEY), third.waits.size, third.tab.size], [words("A las ocho."), 0, 0]);
  // With something newer from another window, the newer one stays.
  const other = open(server);
  await other.unsent.load();
  server.down = "away";
  third.unsent.set(KEY, words("De aquí no salió."));
  await third.later();
  server.down = null;
  other.unsent.set(KEY, words("Desde el teléfono."));
  await other.later();
  const last = open(server, third.tab);
  await last.unsent.load();
  assert.equal(last.unsent.get(KEY), words("Desde el teléfono."));
});

test("when it cannot be kept it is said, it is asked for again, and what the page has written since is what is kept", async () => {
  const server = portal(), here = open(server);
  let told = 0;
  here.unsent.subscribe(() => told++);
  await here.unsent.load();
  server.down = "away";
  here.unsent.set(KEY, words(SEVEN));
  assert.equal(here.unsent.failed(KEY), false, "nobody knows yet");
  await here.later();
  assert.deepEqual([here.unsent.failed(KEY), here.unsent.get(KEY), told > 1], [true, words(SEVEN), true]);
  assert.deepEqual([...here.waits.values()].map(([, ms]) => ms), [15_000], "by itself, a while later");
  // Reading it again does not take away what is only here, and asks for it once more.
  server.down = null;
  await here.unsent.load();
  await tick();
  assert.deepEqual([here.unsent.failed(KEY), here.unsent.get(KEY), server.kept.get(KEY).words], [false, words(SEVEN), { text: SEVEN }]);
  // What the portal does not take is not asked for by itself, and the button does.
  server.down = 400;
  here.unsent.set(KEY, words("x"));
  await here.later();
  assert.deepEqual([here.unsent.failed(KEY), here.waits.size], [true, 0]);
  server.down = null;
  await here.unsent.again(KEY);
  assert.deepEqual([here.unsent.failed(KEY), server.kept.get(KEY).words], [false, { text: "x" }]);
  // One at a time: what is written while one is on its way goes after it.
  let arrives;
  server.held = new Promise((go) => { arrives = go; });
  server.writes.length = 0;
  here.unsent.set(KEY, words("uno"));
  await here.later();
  here.unsent.set(KEY, words("uno y dos"));
  await here.later();
  assert.equal(server.writes.length, 1);
  // The page goes: the last ones are asked for without waiting for the one before.
  here.unsent.flush();
  await tick();
  assert.deepEqual(server.writes.at(-1), [KEY, { text: "uno y dos" }]);
  arrives();
  server.held = null;
  for (let n = 0; n < 6; n++) await tick();
  assert.deepEqual([server.kept.get(KEY).words, here.tab.size], [{ text: "uno y dos" }, 0]);
});

test("an answer from before what they have just written does not take its place, and whoever asks meanwhile gets the next one", async () => {
  const server = portal(), here = open(server);
  await Promise.all([here.unsent.load(), here.unsent.load()]);
  assert.equal(server.reads, 1, "two parts of the page that begin together ask once");
  let arrives;
  server.late = new Promise((go) => { arrives = go; });
  const old = here.unsent.load();
  await tick();
  here.unsent.set(KEY, words(SEVEN));
  await here.later();
  const next = here.unsent.load();
  arrives();
  await old;
  assert.equal(here.unsent.get(KEY), words(SEVEN));
  await next;
  assert.deepEqual([here.unsent.get(KEY), server.reads], [words(SEVEN), 3]);
  // Something else that is not a list is not that there is nothing.
  await assert.rejects(createUnsent({ ...server, read: async () => ({}), drafts: { get: () => null, set() {} } }).load(), { status: 502 });
  // Their session ends: nothing of theirs is there nor goes.
  here.unsent.set(KEY, words("otra"));
  here.unsent.drop();
  assert.deepEqual([here.unsent.get(KEY), here.waits.size], [null, 0]);
});

// ── The card ──
const AGENT = "11111111-1111-4111-8111-111111111111";
const letter = (more = {}) => ({ id: "one", operation: "mail.write@1", purpose: "", program: "Claude Code", verified: true, at: "2026-12-31T09:00:00.000Z", state: "prepared", leaves: null, undo: false, seen: "first", subject: "La visita",
  parts: [{ client: null, things: 1, items: [{ title: "Julia", who: [], due: null, labels: [] }], text: SIX, without: [], letter: { from: "luis@example.test", name: "Luis", to: "julia@example.test", contact: null, ready: true, why: null, repeats: null,
    wrote: { name: "Julia", check: "passed", received_at: "2026-12-30T09:00:00.000Z", known: null } } }], ...more });
/** Inicio with that letter, over a window. `answer`: what the portal says of the yes. */
async function card(server, tab, { answer = { status: 200, body: {} }, now = letter() } = {}) {
  const window_ = open(server, tab), sent = [], page = { body: now, answer };
  let rows = changeRows({ proposals: [now] }, "Europe/Madrid");
  const load = async () => { await window_.unsent.load(); rows = rowsWithOwn(changeRows({ proposals: [page.body] }, "Europe/Madrid"), window_.unsent); };
  const home = { find: (key) => rows.find((row) => row.key === key) ?? null, rename: (key, words) => { rows = rows.map((row) => (row.key === key ? { ...row, ...words } : row)); }, load, finished: () => { rows = []; }, fresh() {}, state: () => ({ sources: { changes: { rows } } }) };
  const changes = createChanges({ home, unsent: window_.unsent, send: async (url, body) => { assert.equal(url, PROPOSALS); sent.push(body); return typeof page.answer === "function" ? page.answer(body) : page.answer; }, wait: () => 1 });
  await load();
  return { ...window_, changes, sent, page, load, row: () => rows[0], list: () => rows[0].list, says: () => [changes.subject(rows[0].list), changes.draft(rows[0].list)], whose: () => changes.whose(rows[0].list) };
}

test("a letter that somebody corrected comes back with their words, says that they are theirs, and gives back the ones of the agent", async () => {
  const server = portal(), first = await card(server);
  let drawn = 0;
  first.changes.subscribe(() => drawn++);
  assert.deepEqual([first.says(), first.whose()], [["La visita", SIX], { mine: false, failed: false, back: false }]);
  first.changes.edit(first.list(), SEVEN);
  assert.equal(drawn, 1, "from the first letter it is said that they are theirs");
  first.changes.retitle(first.list(), "La visita del lunes");
  assert.deepEqual([drawn, first.whose().mine, first.row().context], [1, true, "La visita del lunes · «Nos vemos a las siete.»"], "its row says the words that would leave");
  await first.later();
  for (const [where, tab] of [["loaded again", first.tab], ["in another window", new Map()]]) {
    const again = await card(server, tab);
    assert.deepEqual([again.says(), again.whose(), again.changes.moved(again.list())], [["La visita del lunes", SEVEN], { mine: true, failed: false, back: false }, false], where);
    assert.equal(again.row().context, "La visita del lunes · «Nos vemos a las siete.»", where);
  }
  // The ones of the agent again, with theirs at hand until they write others.
  const back = await card(server);
  back.changes.restore(back.list());
  assert.deepEqual([back.says(), back.whose()], [["La visita", SIX], { mine: false, failed: false, back: true }]);
  assert.equal(back.row().context, "La visita · «Nos vemos a las seis.»");
  back.changes.mineAgain(back.list());
  assert.deepEqual([back.says(), back.whose()], [["La visita del lunes", SEVEN], { mine: true, failed: false, back: false }]);
  // Nothing written is not a letter without words in its row.
  back.changes.edit(back.list(), "");
  assert.equal(back.row().context, "La visita del lunes");
  // Written as the agent had it, nothing of theirs is there.
  back.changes.edit(back.list(), SIX);
  back.changes.retitle(back.list(), "La visita");
  assert.equal(back.whose().mine, false);
  await back.later();
  assert.equal(server.kept.size, 0);
});

test("the yes sends what is in front, and with the words of the agent only once nothing of theirs is over them", async () => {
  const server = portal(), first = await card(server);
  first.changes.edit(first.list(), SEVEN);
  await first.later();
  const it = await card(server);
  // Pressed before the portal knows that they have gone back.
  it.changes.restore(it.list());
  let kept = null;
  it.page.answer = () => { kept = server.kept.size; it.page.body = letter({ state: "approved", yes_at: "2026-12-31T10:00:00.000Z", begins_at: "2026-12-31T10:00:06.000Z", seen: undefined, parts: letter().parts.map((part) => ({ ...part, state: "waiting", made: 0, outcome: null, reason: null })) }); return { status: 200, body: {} }; };
  await it.changes.decide(it.row(), "approve");
  assert.deepEqual([kept, it.sent], [0, [{ id: "one", decision: "approve", seen: "first", text: SIX, subject: "La visita" }]]);
  // Theirs, that waited to be kept, go with the yes and are not kept after it.
  const other = await card(portal());
  other.changes.edit(other.list(), SEVEN);
  await other.changes.decide(other.row(), "approve");
  assert.deepEqual([other.sent[0].text, other.waits.size, other.tab.size, other.unsent.get(KEY)], [SEVEN, 0, 0, null]);
});

test("corrected in another window while this one shows the words of the agent: the yes is refused, and theirs are what is there", async () => {
  const server = portal(), here = await card(server, undefined, { answer: { status: 409, body: { error: { code: "changed" } } } }), phone = await card(server);
  phone.changes.edit(phone.list(), SEVEN);
  await phone.later();
  assert.deepEqual(here.says(), ["La visita", SIX]);
  await here.changes.decide(here.row(), "approve");
  assert.deepEqual([here.says()[1], here.whose().mine, here.changes.problem(here.row().key)], [SEVEN, true, "changed"]);
});

test("a yes that is taken back leaves their words over the ones of the agent, as they were before it", async () => {
  const server = portal(), it = await card(server);
  it.changes.edit(it.list(), SEVEN);
  await it.later();
  // The portal erases them with the yes, and puts them back when it is taken back.
  it.page.answer = ({ decision }) => { if (decision === "undo") server.kept.set(KEY, { thing: KEY, words: { text: SEVEN, subject: "La visita", at: letter().at }, mark: AGENT }); else server.kept.clear(); return { status: 200, body: {} }; };
  await it.changes.decide(it.row(), "approve");
  assert.deepEqual([it.says()[1], it.whose().mine], [SIX, false]);
  await it.changes.decide(it.row(), "undo");
  assert.deepEqual([it.says()[1], it.whose().mine, it.changes.moved(it.list())], [SEVEN, true, false]);
  // Then its agent changes it, perhaps to somebody else: it is said over his words, and it goes on being said while he writes.
  const later = await card(server, undefined, { now: letter({ seen: "another", at: "2026-12-31T09:30:00.000Z" }) });
  assert.deepEqual([later.says()[1], later.changes.moved(later.list())], [SEVEN, true]);
  later.changes.edit(later.list(), "A las siete y media.");
  assert.equal(later.changes.moved(later.list()), true);
});

test("what changed while they were away is said over their words, and what could not be kept is said before the yes", async () => {
  const server = portal(), first = await card(server);
  first.changes.edit(first.list(), SEVEN);
  await first.later();
  const back = await card(server, undefined, { now: letter({ seen: "another" }) });
  assert.deepEqual([back.says()[1], back.changes.moved(back.list())], [SEVEN, true]);
  server.down = 503;
  back.changes.edit(back.list(), "A las ocho.");
  await back.later();
  assert.deepEqual(back.whose(), { mine: true, failed: true, back: false });
  server.down = null;
  await back.changes.keep(back.list());
  assert.deepEqual(back.whose(), { mine: true, failed: false, back: false });
  // Without knowing whether there is something of theirs, the letter is not shown: it is as if it could not be read.
  server.down = "unread";
  await assert.rejects(back.load(), { status: 503 });
});

test("what they write over a change that is over goes on until the last word, and whoever shows it reads it again each time", async () => {
  const server = portal(), { unsent, later, over, tab } = open(server);
  server.taken.set(KEY, null);
  let go;
  server.held = new Promise((done) => { go = done; });
  unsent.set(KEY, words("Nos"));
  await later();
  // It is on its way, and they go on.
  unsent.set(KEY, words(SEVEN));
  go(); server.held = null;
  await tick(); await tick(); await later();
  assert.deepEqual([server.taken.get(KEY), over, tab.size, unsent.failed(KEY)], [SEVEN, [KEY, KEY], 0, false]);
  // It is read again, and the list of what waits has nothing of it.
  await unsent.load();
  assert.equal(unsent.get(KEY), null);
  // One that is over for any other reason is read again too, and nothing is asked for it once more.
  server.taken.clear(); server.over.add(KEY);
  unsent.set(KEY, words(SIX));
  await later();
  assert.deepEqual([over.length, (await later()).length], [3, 0]);
});
