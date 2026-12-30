// The photo of each person in Mi perfil: what is sent, what is said and what stays when it does not go well.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createMyPhoto, squareOf } from "../public/_frame/v1/my-photo.js";

const ME = "00000000-0000-4000-8000-0000000000a1", photo = (n) => ({ src: `/api/bff/v1/people/${ME}/photo/${n}.png`, width: 256, height: 256 }), said = (n) => ({ photo: n ? photo(n) : null });
function setup({ answers = [], first = said(0), prepare = async () => "cG5n" } = {}) {
  const sent = [], changed = [], mine = createMyPhoto({ person: { id: ME, name: "Nora" }, tell() {}, prepare, changed: (one) => changed.push(one?.src ?? null),
    read: async () => { if (first instanceof Error) throw first; return first; }, send: async (url, body, method) => { sent.push([method, body]); const answer = answers.shift(); if (!answer) throw new Error("lost"); return answer; } });
  return { mine, sent, changed };
}

test("the part that is kept is a square from the middle, and of an upright photo a little above", () => {
  assert.deepEqual(squareOf(400, 200), { side: 200, left: 100, top: 0 });
  const { side, left, top } = squareOf(300, 500);
  assert.deepEqual([side, left, top < 100 && top > 0], [300, 0, true]);
});

test("putting it and taking it away change it here and in the frame, and it is not sent twice at once", async () => {
  const { mine, sent, changed } = setup({ answers: [{ status: 200, body: said(1) }, { status: 200, body: said(0) }] });
  await mine.load();
  await Promise.all([mine.put({}), mine.put({})]);
  assert.deepEqual(sent, [["PUT", { png: "cG5n" }]]);
  assert.equal(mine.state().photo.src, photo(1).src);
  await mine.take();
  assert.deepEqual([mine.state().photo, changed], [null, [photo(1).src, null]]);
});

test("what fails says why and leaves the photo that there was", async () => {
  const { mine } = setup({ first: said(1), answers: [{ status: 400, body: { error: { code: "picture_invalid" } } }, { status: 503, body: {} }] });
  await mine.load();
  for (const problem of ["type", "down", "unknown"]) { await mine.put({}); assert.deepEqual([mine.state().problem, mine.state().photo.src, mine.state().busy], [problem, photo(1).src, false]); }
  const bad = setup({ prepare: async () => { throw Object.assign(new Error("x"), { kind: "heavy" }); } });
  await bad.mine.put({});
  assert.deepEqual([bad.mine.state().problem, bad.sent], ["heavy", []]);
  assert.equal((await (async () => { const down = setup({ first: new Error("x") }); await down.mine.load(); return down.mine.state(); })()).kind, "down");
});

test("only an address of this person is a photo of theirs", async () => {
  const { mine } = setup({ first: { photo: { src: "https://example.test/x.png", width: 1, height: 1 } } });
  await mine.load();
  assert.equal(mine.state().photo, null);
});
