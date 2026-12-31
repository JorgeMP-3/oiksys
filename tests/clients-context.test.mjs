// «Lo que sabemos» of a client, without a browser: nothing that somebody writes is lost, and nobody writes over what they
// have not seen. The store is a small one that follows docs/contracts/oiksys-context-v1.md; the real one has tests/context.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { contextOf, createContext, momentOf } from "../public/_frame/v1/clients-context.js";

const LUIS = { id: "luis", display_name: "Luis Pardo" }, OTHER = { id: "marta", display_name: "Marta Gil" }, BAKERY = "cl_bakery", AT = "2026-12-28T20:40:00.000Z";
const PAYS = { title: "Cómo paga", text: "A 30 días." }, tick = () => new Promise((done) => setTimeout(done));
const refused = (status) => Object.assign(new Error("refused"), { status });

/** The texts of the bakery, and the way there: `next` is what happens to the next write. */
function company() {
  const texts = new Map(), way = { next: [], read: null, writes: [] };
  const view = ({ id, version, title, text, by, confirmed = null }) => ({ id, version, title, text, written_by: by, written_at: AT, confirmed, last_confirmed: null, may: { edit: true, confirm: true, delete: true } });
  function answer(person, url, body, method) {
    const [, id, confirming] = /context\/([^/]+)(\/confirm)?$/.exec(url), last = texts.get(id), no = (status, code, more) => ({ status, body: { error: { code }, ...more } });
    if (method === "PUT") {
      if (last && last.title === body.title && last.text === body.text) return { status: 200, body: { text: view(last) } };
      if (last && last.version !== body.version) return no(409, "version_conflict", { version: last.version });
      if (!last && body.version) return no(404, "not_found");
      texts.set(id, { id, version: body.version + 1, title: body.title, text: body.text, by: person });
      return { status: 200, body: { text: view(texts.get(id)) } };
    }
    if (!last) return no(404, "not_found");
    if (last.version !== body.version) return no(409, "version_conflict", { version: last.version });
    if (confirming) { last.confirmed = { by: person, at: AT }; return { status: 200, body: { text: view(last) } }; }
    texts.delete(id);
    return { status: 200, body: { deleted: { by: person, at: AT } } };
  }
  return { texts, way, answer, put: (person, id, what, version = 0) => answer(person, `context/${id}`, { version, ...what }, "PUT"),
    body: () => ({ schema_version: "oiksys.context.v1", client: { id: BAKERY, name: "Panadería" }, may_write: true, may_confirm: true, texts: [...texts.values()].map(view), deleted: [] }) };
}
/** The page of Luis. `tab`: what its tab keeps, to open it again. */
function page(store, tab = new Map()) {
  const { way } = store, blocks = new Map(), told = [], gone = [];
  let n = 0, context;
  const read = async () => { const failed = way.read?.(); if (failed) throw failed; return store.body(); };
  const show = (id, answer) => { blocks.set(id, answer); context.seen(id); };
  context = createContext({ me: "luis", uuid: () => `new-${++n}-${tab.size}`, read, drafts: { get: (key) => tab.get(key) ?? null, set: (key, value) => (value ? tab.set(key, value) : tab.delete(key)) },
    send: async (url, body, method) => { way.writes.push(method); const turn = way.next.shift(); if (turn === "lost before") throw new Error("lost"); if (typeof turn === "object") return turn; const answer = store.answer(LUIS, url, body, method); if (turn === "lost after") throw new Error("lost"); return answer; },
    block: { get: (id) => blocks.get(id) ?? null, put: show, again: async () => {}, gone: () => gone.push(1) }, tell: (action, title) => told.push([action, title]) });
  const fresh = () => show(BAKERY, contextOf(store.body(), BAKERY));
  fresh();
  return { context, tab, told, gone, fresh, texts: () => blocks.get(BAKERY).texts, write: (what = PAYS, text = null) => { context.write(BAKERY, text); context.type(what); } };
}

test("a text is written, found again, confirmed, changed and deleted", async () => {
  const store = company(), one = page(store);
  one.write();
  await one.context.save();
  assert.equal(one.context.form(), null);
  assert.deepEqual([one.texts().map(({ text, confirmed }) => [text, confirmed]), one.told, one.tab.size], [[["A 30 días.", null]], [["written", "Cómo paga"]], 0]);
  assert.equal(one.context.eyes(), "ok-k-" + one.texts()[0].id);
  await one.context.confirm(BAKERY, one.texts()[0]);
  assert.equal(one.texts()[0].confirmed.by.id, "luis");
  one.write({ text: "A 45 días." }, one.texts()[0]);
  await one.context.save();
  assert.deepEqual([one.texts()[0].text, one.texts()[0].version, one.texts()[0].confirmed], ["A 45 días.", 2, null]);
  await one.context.remove(BAKERY, one.texts()[0]);
  assert.deepEqual([one.texts(), one.told.at(-1)], [[], ["deleted", "Cómo paga"]]);
});

test("a text of before with characters that nobody sees is corrected without them, and so is what is pasted", async () => {
  const store = company(), one = page(store);
  store.put(OTHER, "old", { title: "Cómo\u202e paga", text: "A 30 días.\u{e0061}" }); one.fresh();
  one.context.write(BAKERY, one.texts()[0]);
  assert.deepEqual([one.context.form().title, one.context.form().text, one.context.halves(BAKERY).size], ["Cómo paga", "A 30 días.", 0]);
  one.context.close();
  assert.equal(one.tab.size, 0, "looking at it changes nothing");
  one.write({ text: "Llamar al \u202a+34 600 000 000\u202c" }, one.texts()[0]);
  await one.context.save();
  assert.deepEqual([one.texts()[0].title, one.texts()[0].text, one.texts()[0].version], ["Cómo paga", "Llamar al +34 600 000 000", 2]);
});

test("what is half written is there after closing the form and after loading the page again, and goes when it is dropped", async () => {
  const store = company(), one = page(store);
  one.write();
  one.context.close();
  assert.equal([...one.context.halves(BAKERY).values()][0].text, "A 30 días.");
  one.context.write(BAKERY);
  assert.equal(one.context.form().text, "A 30 días.", "writing goes on with it, and does not begin another one");
  const two = page(store, one.tab);
  two.context.back(BAKERY);
  assert.equal(two.context.form().text, "A 30 días.", "the form was in front, and it is in front again");
  two.context.close();
  const three = page(store, one.tab);
  three.context.back(BAKERY);
  assert.equal(three.context.form(), null);
  const [id] = three.context.halves(BAKERY).keys();
  three.context.drop(BAKERY, id);
  assert.deepEqual([three.context.halves(BAKERY).size, one.tab.size], [0, 0]);
  three.context.write(BAKERY);
  three.context.close();
  assert.equal(three.tab.size, 0, "a form in which nobody has written leaves nothing");
});

test("a save whose answer was lost: kept or not, nothing is lost and nothing is there twice", async () => {
  for (const [how, found] of [["lost after", 1], ["lost before", 0]]) {
    const store = company(), one = page(store);
    // Nobody can say what became of it.
    store.way.next = [how];
    store.way.read = () => refused(0);
    one.write();
    await one.context.save();
    assert.deepEqual([one.context.form().problem.kind, one.context.form().text, store.texts.size], ["unknown", "A 30 días.", found], how);
    // The tab was closed by the phone meanwhile, and it is said again.
    const two = page(store, one.tab);
    store.way.read = null;
    two.context.back(BAKERY);
    if (two.context.form()) await two.context.save();
    assert.deepEqual([two.context.form(), store.texts.size, two.told, two.tab.size], [null, 1, [["written", "Cómo paga"]], 0], how);
  }
  // When it can be read at once, nobody has to press anything.
  const store = company(), one = page(store);
  store.way.next = ["lost after"];
  one.write();
  await one.context.save();
  assert.deepEqual([one.context.form(), one.texts().length, one.told], [null, 1, [["written", "Cómo paga"]]]);
});

test("after a lost answer, what is written next goes over their own, and nobody else is named", async () => {
  const store = company(), one = page(store);
  store.way.next = ["lost after"];
  store.way.read = () => refused(503);
  one.write();
  await one.context.save();
  one.context.type({ text: "A 60 días." });
  store.way.read = null;
  await one.context.save();
  assert.deepEqual([one.context.form(), one.texts().map(({ text, version }) => [text, version])], [null, [["A 60 días.", 2]]]);
});

test("two people change the same text: the second one sees what the other wrote and keeps their own", async () => {
  const store = company();
  store.put(LUIS, "pays", PAYS);
  const one = page(store);
  one.write({ text: "A 45 días." }, one.texts()[0]);
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 60 días." }, 1);
  await one.context.save();
  const { problem, theirs, text } = one.context.form();
  assert.deepEqual([problem.kind, theirs.text, theirs.written_by.display_name, text, store.texts.get("pays").text], ["changed", "A 60 días.", "Marta Gil", "A 45 días.", "A 60 días."]);
  // It is still said after loading the page again: nobody writes over what they have not in front.
  const two = page(store, one.tab);
  two.context.back(BAKERY);
  assert.equal(two.context.form().theirs.text, "A 60 días.");
  await two.context.save();
  assert.deepEqual([two.context.form(), store.texts.get("pays").text, store.texts.get("pays").version], [null, "A 45 días.", 3]);
});

test("what somebody else changed is said as soon as it is read, and an untouched form goes on from it", async () => {
  const store = company();
  store.put(LUIS, "pays", PAYS);
  const one = page(store);
  one.context.write(BAKERY, one.texts()[0]);
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 60 días." }, 1);
  one.fresh();
  assert.deepEqual([one.context.form().text, one.context.form().problem], ["A 60 días.", null]);
  one.context.type({ text: "A 45 días." });
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 90 días." }, 2);
  one.fresh();
  assert.deepEqual([one.context.form().text, one.context.form().problem.kind, one.context.form().theirs.text], ["A 45 días.", "changed", "A 90 días."]);
});

test("a change that cannot be read is not written over, a deleted text can be kept as another one, and a no keeps the words", async () => {
  const store = company();
  store.put(LUIS, "pays", PAYS);
  let one = page(store);
  one.write({ text: "A 45 días." }, one.texts()[0]);
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 60 días." }, 1);
  store.way.read = () => refused(503);
  await one.context.save();
  assert.deepEqual([one.context.form().problem.kind, one.context.form().version, store.texts.get("pays").text], ["unread", 1, "A 60 días."]);
  store.way.read = null;
  store.texts.delete("pays");
  await one.context.save();
  assert.equal(one.context.form().problem.kind, "gone");
  await one.context.anew();
  assert.deepEqual([one.context.form(), one.texts().map(({ text }) => text)], [null, ["A 45 días."]]);
  for (const [answer, read, kind] of [[{ status: 403, body: { error: { code: "forbidden" } } }, null, "denied"], [{ status: 404, body: { error: { code: "not_found" } } }, () => refused(404), "hidden"], [{ status: 400, body: { error: { code: "invalid_request" } } }, null, "invalid"], [{ status: 503, body: { error: { code: "unavailable" } } }, null, "down"], [{ status: 503, body: { error: "request_failed" } }, null, "unknown"]]) {
    one = page(company());
    one.write();
    one.context.type({ text: "Lo mío" });
    const { way } = store;
    Object.assign(way, { next: [answer], read });
    one = page(store, one.tab);
    one.context.back(BAKERY);
    await one.context.save();
    assert.deepEqual([one.context.form().problem.kind, one.context.form().text], [kind, "Lo mío"]);
    assert.equal(one.gone.length > 0, kind === "hidden");
  }
});

test("a text that is empty or too long is not sent, and says how much is over", async () => {
  const store = company(), one = page(store);
  for (const [what, kind, over] of [[{ title: " " }, "noTitle"], [{ title: "x".repeat(83) }, "longTitle", 3], [{ title: "Cómo paga", text: " \n" }, "noText"], [{ text: "x".repeat(2001) }, "longText", 1]]) {
    one.write(what);
    await one.context.save();
    const { problem } = one.context.form();
    assert.equal(problem.kind, kind);
    if (over) assert.equal(problem.over, over);
  }
  assert.deepEqual(store.way.writes, []);
});

test("confirming and deleting over an older version, or without an answer, say what there is now", async () => {
  const store = company();
  store.put(LUIS, "pays", PAYS);
  const one = page(store), before = one.texts()[0];
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 60 días." }, 1);
  await one.context.confirm(BAKERY, before);
  assert.deepEqual([one.context.problem("pays"), one.texts()[0].text, one.told], [{ action: "confirmed", kind: "changed" }, "A 60 días.", []]);
  store.way.next = ["lost after"];
  await one.context.confirm(BAKERY, one.texts()[0]);
  assert.deepEqual([one.context.problem("pays"), one.told], [null, [["confirmed", "Cómo paga"]]]);
  store.way.next = ["lost before"];
  await one.context.remove(BAKERY, one.texts()[0]);
  assert.deepEqual([one.context.problem("pays").kind, one.texts().length], ["unknown", 1]);
  store.way.next = ["lost after"];
  await one.context.remove(BAKERY, one.texts()[0]);
  assert.deepEqual([one.texts(), one.told.at(-1)], [[], ["deleted", "Cómo paga"]]);
});

test("what is said of a confirmation that was not done goes with the text it was said of", async () => {
  const store = company();
  store.put(LUIS, "pays", PAYS);
  const one = page(store), before = one.texts()[0], says = () => one.context.problem("pays")?.kind ?? null;
  // The answer is lost and nothing can be read. When it can, it is confirmed, and nobody doubts it.
  store.way.next = ["lost after"];
  store.way.read = () => Object.assign(new Error("down"), { status: 503 });
  await one.context.confirm(BAKERY, before);
  assert.deepEqual([says(), one.texts()[0].confirmed], ["unknown", null]);
  store.way.read = null;
  one.fresh();
  assert.deepEqual([says(), Boolean(one.texts()[0].confirmed)], [null, true]);
  // Somebody else was first. It is not said beside what this person writes after that.
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 60 días." }, 1);
  await one.context.confirm(BAKERY, before);
  one.fresh();
  assert.equal(says(), "changed", "reading the same again does not take it away");
  one.write({ text: "A 45 días." }, one.texts()[0]);
  await one.context.save();
  assert.deepEqual([says(), one.texts()[0].text], [null, "A 45 días."]);
  // The confirmation does not arrive, and somebody else has confirmed the same words: the text says who.
  store.answer(OTHER, "context/pays/confirm", { version: 3 }, "POST");
  store.way.next = ["lost before"];
  await one.context.confirm(BAKERY, one.texts()[0]);
  assert.deepEqual([says(), one.texts()[0].confirmed.by.id, one.told.at(-1)[0]], [null, OTHER.id, "written"]);
  // It does not arrive either, and somebody else has changed them.
  store.put(OTHER, "pays", { title: "Cómo paga", text: "A 90 días." }, 3);
  store.way.next = ["lost before"];
  await one.context.confirm(BAKERY, one.texts()[0]);
  assert.deepEqual([says(), one.texts()[0].text], ["changed", "A 90 días."]);
});

test("whoever may confirm saves and confirms with one press, what is new and what is changed, and it is said once", async () => {
  const store = company(), one = page(store), now = () => one.texts().map(({ text, version, confirmed }) => [text, version, confirmed?.by.id ?? null]);
  one.context.note(BAKERY, PAYS);
  await one.context.noteSave(BAKERY, true);
  assert.deepEqual([now(), one.told, store.way.writes, one.tab.size, one.context.noted(BAKERY)], [[["A 30 días.", 1, "luis"]], [["both", "Cómo paga"]], ["PUT", "POST"], 0, null]);
  assert.equal(one.context.eyes(), "ok-k-" + one.texts()[0].id);
  one.write({ text: "A 45 días." }, one.texts()[0]);
  await one.context.save(true);
  assert.deepEqual([now(), one.told.at(-1)[0], one.context.form()], [[["A 45 días.", 2, "luis"]], "both", null]);
  // The other button leaves it for later.
  one.write({ text: "A 60 días." }, one.texts()[0]);
  await one.context.save();
  assert.deepEqual([now(), one.told.at(-1)[0]], [[["A 60 días.", 3, null]], "written"]);
  // The answer to the save is lost: it is found, and confirmed all the same.
  store.way.next = ["lost after"];
  one.write({ text: "A 90 días." }, one.texts()[0]);
  await one.context.save(true);
  assert.deepEqual([now(), one.told.at(-1)[0]], [[["A 90 días.", 4, "luis"]], "both"]);
  // Nothing changed of what is confirmed already: there is nothing left to confirm.
  const { length } = store.way.writes;
  one.context.write(BAKERY, one.texts()[0]);
  await one.context.save(true);
  assert.deepEqual([store.way.writes.slice(length), one.told.at(-1)[0]], [["PUT"], "written"]);
});

test("the second half fails: the text is kept without confirming, says so, and nobody confirms over what they have not seen", async () => {
  for (const [how, second, kind, told = "written"] of [["the server", { status: 503, body: { error: { code: "request_failed" } } }, "down"], ["the permission", { status: 403, body: { error: { code: "forbidden" } } }, "denied"], ["the network", "lost before", "unknown"], ["only its answer", "lost after", null, "both"]]) {
    const store = company(), one = page(store);
    store.way.next = ["as always", second];
    one.context.note(BAKERY, PAYS);
    await one.context.noteSave(BAKERY, true);
    const [text] = one.texts();
    assert.deepEqual([text.text, text.confirmed?.by.id ?? null, one.context.problem(text.id)?.kind ?? null, one.told.map(([what]) => what), one.context.busy(text.id), one.tab.size], ["A 30 días.", kind ? null : "luis", kind, [told], null, 0], how);
    // It is confirmed with its own button, as always.
    if (kind) { await one.context.confirm(BAKERY, text); assert.deepEqual([one.texts()[0].confirmed.by.id, one.context.problem(text.id)], ["luis", null], how); }
  }
  // Marta changes it, or deletes it, between the two halves: hers is not confirmed by him.
  for (const [how, meanwhile, left, said, told] of [["changed", (store, id) => store.put(OTHER, id, { ...PAYS, text: "A 90 días." }, 1), [["A 90 días.", null]], "changed", ["written"]], ["deleted", (store, id) => store.texts.delete(id), [], "gone", []]]) {
    const store = company(), one = page(store), { answer } = store;
    store.answer = (person, url, body, method) => { if (person === LUIS && method === "POST") { store.answer = answer; meanwhile(store, /context\/([^/]+)/.exec(url)[1]); } return answer(person, url, body, method); };
    one.context.note(BAKERY, PAYS);
    const { id } = one.context.noted(BAKERY);
    await one.context.noteSave(BAKERY, true);
    assert.deepEqual([one.texts().map(({ text, confirmed }) => [text, confirmed]), one.context.problem(id)?.kind ?? null, one.told.map(([what]) => what)], [left, said, told], how);
  }
});

test("what somebody else wrote meanwhile is saved over with care: «Guardar lo mío», and words that came by themselves, wait to be confirmed", async () => {
  const store = company(), one = page(store), now = () => one.texts().map(({ text, confirmed }) => [text, confirmed]);
  store.put(LUIS, "pays", PAYS); one.fresh();
  one.write({ text: "A 45 días." }, one.texts()[0]);
  assert.equal(one.context.form().careful, false);
  store.put(OTHER, "pays", { ...PAYS, text: "A 60 días." }, 1);
  await one.context.save(true);
  assert.deepEqual([one.context.form().problem.kind, one.context.form().careful, store.texts.get("pays").text], ["changed", true, "A 60 días."]);
  // Also if the same press is asked for again.
  await one.context.save(true);
  assert.deepEqual([now(), one.told], [[["A 45 días.", null]], [["written", "Cómo paga"]]]);
  // The form is open with nothing changed, and its words become those of Marta: he may not have read them.
  one.context.write(BAKERY, one.texts()[0]);
  store.put(OTHER, "pays", { ...PAYS, text: "A 90 días." }, 3); one.fresh();
  assert.deepEqual([one.context.form().text, one.context.form().careful], ["A 90 días.", true]);
  await one.context.save(true);
  assert.deepEqual([now(), store.way.writes.includes("POST")], [[["A 90 días.", null]], false]);
  // Opened again, they are what he reads from the beginning.
  one.context.write(BAKERY, one.texts()[0]);
  assert.equal(one.context.form().careful, false);
});

test("a reading asked for before a save does not take away what was saved, and leaving the form while it is saved loses nothing", async () => {
  const store = company(), one = page(store);
  let free;
  const { answer } = store;
  store.answer = (...asked) => { const done = answer(...asked); return new Promise((go) => { free = () => go(done); }); };
  one.write();
  const saving = one.context.save();
  await tick();
  one.context.close();
  assert.equal([...one.context.halves(BAKERY).values()][0].saving, true);
  free();
  await saving;
  assert.deepEqual([one.context.halves(BAKERY).size, one.texts().length, one.told, one.tab.size], [0, 1, [["written", "Cómo paga"]], 0]);
});

test("an answer of another shape is a failure, and not that nothing is written", () => {
  for (const body of [null, {}, { schema_version: "oiksys.context.v1", client: { id: "cl_other" }, texts: [] }, { schema_version: "oiksys.context.v2", client: { id: BAKERY }, texts: [] }]) assert.throws(() => contextOf(body, BAKERY), { status: 502 });
});

test("a moment is said as a person says it, with the day of the company", () => {
  const now = Date.parse("2026-12-28T22:30:00Z"), said = (iso) => momentOf(iso, now, "Europe/Madrid");
  assert.deepEqual(["2026-12-28T20:40:00Z", "2026-12-27T08:05:00Z", "2026-12-22T09:12:00Z", "2025-03-01T10:00:00Z", null].map(said), ["hoy a las 21:40", "ayer a las 09:05", "el 22 de diciembre a las 10:12", "el 1 de marzo de 2025 a las 11:00", ""]);
  assert.equal(momentOf("2026-12-28T20:40:00Z", now, "Pacific/Auckland"), "hoy a las 09:40");
});
