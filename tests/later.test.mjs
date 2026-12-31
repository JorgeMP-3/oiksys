// «Más tarde» (public/_frame/v1/later.js): which moments are offered, what comes back by itself and whose it is. Without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLater, momentsOf, stampOf } from "../public/_frame/v1/later.js";

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute), names = (all) => all.map(({ id, until }) => `${id} ${until.getDate()} ${until.getHours()}`);
function shelf() { const all = new Map(); return { getItem: (key) => all.get(key) ?? null, setItem: (key, value) => all.set(key, value), removeItem: (key) => all.delete(key), all }; }
const piece = { key: "app:pieces:1", due: "2026-12-31", answering: { revision: 2 }, shows: { since: "2026-12-30T09:00:00Z" } };

test("this afternoon while there is one, tomorrow and Monday", () => {
  assert.deepEqual(names(momentsOf({}, at(30, 10, 20))), ["afternoon 30 16", "tomorrow 31 9", "monday 4 9"]);
  assert.deepEqual(names(momentsOf({}, at(30, 15, 40))), ["tomorrow 31 9", "monday 4 9"], "in twenty minutes it would be back");
  assert.deepEqual(names(momentsOf({}, at(27, 10))), ["afternoon 27 16", "tomorrow 28 9"], "on a Sunday tomorrow is Monday, and it is said once");
  assert.deepEqual(names(momentsOf({}, at(28, 10))), ["afternoon 28 16", "tomorrow 29 9", "monday 4 9"], "on a Monday it is the next one");
});

test("a moment after its day is not offered, and something late can still wait until tomorrow", () => {
  assert.deepEqual(names(momentsOf(piece, at(30, 10))), ["afternoon 30 16", "tomorrow 31 9"]);
  assert.deepEqual(names(momentsOf({ due: "2026-12-29" }, at(30, 10))), ["afternoon 30 16", "tomorrow 31 9"]);
});

test("it waits apart until its hour, also in another window, and nobody else sees it", () => {
  let now = at(30, 10);
  const storage = shelf(), mine = createLater({ storage, person: "marta", now: () => now }), window2 = createLater({ storage, person: "marta", now: () => now });
  mine.put(piece, at(30, 16));
  assert.deepEqual([mine.is(piece), mine.until(piece.key).getHours(), mine.next()], [true, 16, 6 * 3600_000]);
  assert.equal(createLater({ storage, person: "luis", now: () => now }).is(piece), false);
  assert.equal(window2.is(piece), false, "the other window hears of it with the browser's own notice");
  assert.deepEqual([window2.changed("ok:later:luis"), window2.changed([...storage.all.keys()][0]), window2.is(piece)], [false, true, true]);
  now = at(30, 16, 1);
  assert.deepEqual([mine.is(piece), mine.until(piece.key), mine.next()], [false, null, null]);
});

test("brought back, or changed since, it is in the list again", () => {
  const later = createLater({ storage: shelf(), person: "marta", now: () => at(30, 10) });
  later.put(piece, at(31, 9));
  for (const [what, changed] of Object.entries({ version: { answering: { revision: 3 } }, day: { due: "2026-12-30" }, asked: { shows: { since: "2026-12-30T11:00:00Z" } } }))
    assert.equal(later.is({ ...piece, ...changed }), false, `another ${what}`);
  assert.equal(later.is({ ...piece, shows: { ...piece.shows, name: "Otro nombre" } }), true, "a name is not another version");
  later.back(piece.key);
  assert.equal(later.is(piece), false);
  assert.notEqual(stampOf(piece), stampOf({ ...piece, due: null }));
});

test("what the browser does not keep, or keeps broken, does not stop the page", () => {
  const none = { getItem() { throw Error("private"); }, setItem() { throw Error("full"); }, removeItem() { throw Error("private"); } }, later = createLater({ storage: none, person: "marta", now: () => at(30, 10) });
  later.put(piece, at(31, 9));
  assert.equal(later.is(piece), true, "it lasts as long as the page");
  for (const broken of ["{", "[1]", "null", '{"app:pieces:1":{"until":7}}']) assert.equal(createLater({ storage: { ...shelf(), getItem: () => broken }, person: "marta" }).is(piece), false, broken);
});
