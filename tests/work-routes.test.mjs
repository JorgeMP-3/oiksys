// What the example spends to answer: a page asks for many things at once, and one process answers them all.
import assert from "node:assert/strict";
import test from "node:test";
import { together } from "../deploy/work-routes.mjs";

const tick = () => new Promise((done) => setTimeout(done));

test("the reads that arrive together ask once who it is, and the next ones ask again", async () => {
  const waits = [], asked = [];
  const whose = together((key) => { asked.push(key); return new Promise((done, fail) => waits.push([done, fail])); });
  const first = [whose("a"), whose("a")], other = whose("b");
  await tick();
  assert.deepEqual(asked, ["a", "b"], "one for each person");
  // It arrives with that one on its way, which may have read what has just been changed: it is not given to them.
  const late = [whose("a"), whose("a"), whose("a")];
  await tick();
  assert.deepEqual(asked, ["a", "b"]);
  waits[0][1](new Error("down"));
  waits[1][0]("of b");
  assert.deepEqual((await Promise.allSettled(first)).map((one) => one.reason?.message), ["down", "down"]);
  assert.equal(await other, "of b");
  await tick();
  assert.deepEqual(asked, ["a", "b", "a"], "one for the three, though the one before failed");
  waits[2][0]("new");
  assert.deepEqual(await Promise.all(late), ["new", "new", "new"]);
  whose("a");
  await tick();
  assert.equal(asked.length, 4, "nothing is kept once it has been answered");
});
