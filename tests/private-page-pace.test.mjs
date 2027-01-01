import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { test } from "node:test";
import { setImmediate as settled } from "node:timers/promises";
import { privateFiles } from "../src/private-files.mjs";
import { createDraftService } from "../src/private-pages.mjs";
import { tokenHash } from "../src/permissions.mjs";
import { fail } from "../src/context.mjs";

test("two windows, edits and several drafts share their page and author budgets", () => {
  let time = 0;
  const files = privateFiles(() => time);
  const person = randomUUID(), id = randomUUID(), revision = randomUUID();
  function open(author = person, page = id, displayed = revision) {
    const frame = files.open({ user: { id: author }, expires: 60_000 }, { id: page, displayed });
    const path = "/m/~draft-" + page + "/" + displayed + "/" + frame + "/";
    return (file = "picture.png", headers = {}) => files.refuse(path + file, headers);
  }
  const first = open(), second = open();
  const iframe = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
  for (let i = 0; i < 16; i++) {
    assert.equal(first(), 404);
    assert.equal(second("font.woff2"), 404);
  }
  assert.equal(first("index.html", iframe), 0);
  assert.equal(first("~paper.html", iframe), 0);
  assert.equal(first("index.html"), 429);
  assert.equal(second(), 429);
  assert.equal(open(person, id, randomUUID())(), 429, "a different revision still belongs to the same page");
  for (let n = 0; n < 2; n++) {
    const another = open(person, randomUUID());
    for (let i = 0; i < 32; i++) assert.equal(another(), 404);
  }
  assert.equal(open(person, randomUUID())(), 429, "the author used all 96");
  assert.equal(open(randomUUID(), randomUUID())(), 404, "another author is unaffected");
  time += 500;
  assert.equal(first(), 429, "the offending frame stays closed");
  const reopened = open();
  assert.equal(reopened(), 404);
  assert.equal(reopened(), 429);
  time += 60_000;
  assert.equal(reopened("index.html", iframe), 404, "an expired opening no longer identifies a frame");
});

test("the pages service waits for the next half second after work, including errors", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.mock.method(performance, "now", () => Date.now());
  const secret = randomUUID();
  const services = new Map([["mcp", { scopes: ["apps:read"], hash: Buffer.from(tokenHash(secret), "hex") }]]);
  const connection = { person_id: randomUUID(), agents_generation: randomUUID(), connection_id: randomUUID(), program: "editor" };
  const store = { ask({ input }) {
    t.mock.timers.tick(input.work);
    if (input.error) fail(input.error, "invalid_draft");
    return { done: true };
  } };
  const service = createDraftService({ store, services, isProxy: () => true });
  async function check(action, work, due, error) {
    const start = Date.now(), replies = [];
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ ...connection, action, input: { work, error } }))]), {
      method: "POST", url: "/internal/app-reads/v1/pages",
      headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
    });
    const answered = service(req, { writeHead(status) {
      replies.push([status, Date.now() - start]);
      return { end() {} };
    } });
    await settled();
    if (due > work) {
      t.mock.timers.tick(due - work - 1);
      await settled();
      assert.deepEqual(replies, []);
      t.mock.timers.tick(1);
    }
    await answered;
    assert.deepEqual(replies, [[error ?? 200, due]]);
  }
  await check("read", 1, 500);
  await check("list", 499, 500);
  await check("read", 500, 500);
  await check("list", 510, 1000);
  await check("read", 501, 1000, 400);
  await check("list", 2, 500, 404);
  await check("read", 1001, 1500, 503);
  await check("write", 17, 17);
});
