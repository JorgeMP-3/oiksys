// The answer that comes from a note, under that note: only what somebody has in front can be sent, and once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createNoteAnswers, sendAnswer, underNote } from "../public/_frame/v1/note-answers.js";

const NOTE = { id: "11111111-1111-4111-8111-111111111111", version: 2, title: "Encargos", text: "Se cierran el 4 de enero." };
const request = (own = {}, may = {}) => ({ id: "q", state: "drafted", question: "¿Hasta cuándo?", asked_by: { id: "l", display_name: "Luis" }, asked_at: "2026-12-30T08:00:00Z", drafted_by: { id: "b", display_name: "Bea" }, drafted_program: "Mi agente",
  draft: { id: "d", title: "Encargos", text: "Se cierran  el 4 de enero.", source: { changed: false, text: NOTE } }, may: { approve: { still_right: true, ...may } }, review: { known: "k" }, ...own });
const row = (at = "1", own = {}) => ({ place: "mine", row: { id: "q", source: "requests", kind: "decision", at, ...own } });

test("the yes carries what they have in front, and there is none when it is another version, it is not theirs to give, or there is no source", () => {
  assert.deepEqual(underNote(request(), NOTE).press, { url: "/api/bff/v1/requests/q/approve", body: { draft_id: "d", known: "k", choice: "still_right", text_id: NOTE.id } });
  assert.equal(underNote(request(), { ...NOTE, version: 3 }).press, null, "the column has not been read again yet");
  assert.equal(underNote(request({}, { still_right: false }), NOTE).press, null);
  assert.equal(underNote(request({ draft: { id: "d", title: "x", text: "y" } }), NOTE), null);
  assert.equal(underNote(request(), { ...NOTE, id: "other" }), null);
  assert.equal(underNote(request({ state: "answered" }), NOTE), null);
});

test("other words than the ones of the note are shown, and so is that the note changed after them", () => {
  assert.equal(underNote(request(), NOTE).words, null, "a space more is the same text");
  const said = underNote(request({ draft: { ...request().draft, text: "Hasta el 4.", source: { changed: true, text: NOTE } } }), NOTE);
  assert.deepEqual([said.words, said.changed], ["Hasta el 4.", true]);
});

test("each question is read once, again when it is another one, and only the ones that wait for an answer of theirs", async () => {
  const read = [], notes = createNoteAnswers({ tell() {}, read: async (url) => { read.push(url); return { schema_version: "oiksys.requests.v1", request: request() }; } }), settle = () => new Promise((done) => setTimeout(done));
  notes.seen([row(), row("1", { id: "mine", prepared: true }), row("1", { id: "told", kind: "notice" }), { ...row(), place: "arrived" }]);
  notes.seen([row()]);
  assert.deepEqual([notes.reading([row()]), notes.reading([])], [true, false], "nobody knows yet under which note it goes");
  await settle();
  assert.deepEqual([read.length, notes.reading([row()])], [1, false]);
  assert.equal(notes.of([row()], NOTE).length, 1);
  assert.deepEqual(notes.of([], NOTE), [], "once it does not wait, it is not there");
  notes.seen([row("2")]);
  await settle();
  assert.equal(read.length, 2);
});

test("an answer that somebody has changed meanwhile is not sent, and one that got lost says that nobody knows", async () => {
  const press = { url: "/x", body: {} }, by = (answer) => sendAnswer(async () => answer)({ press });
  assert.deepEqual(await by({ status: 200, body: {} }), { ok: true });
  assert.equal((await by({ status: 409, body: { error: { code: "draft_changed" } } })).problem.kind, "draft");
  assert.equal((await sendAnswer(async () => { throw new Error("lost"); })({ press })).problem.kind, "unknown");
});
