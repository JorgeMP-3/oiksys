// A request target that cannot be read as a URL answers 400 and never reaches the process as an unhandled error.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { request } from "node:http";
import test from "node:test";
import { installLastResort, reportUnexpected } from "../src/server.mjs";
import { bff, ANA } from "../test-support/herramientas.mjs";

test("raw malformed targets answer 400, signed in or not, and the server keeps answering", async (t) => {
  const f = await bff(t);
  const unhandled = []; const on = (error) => unhandled.push(error);
  process.on("unhandledRejection", on); t.after(() => process.off("unhandledRejection", on));
  // Raw HTTP: fetch would refuse or rewrite these before sending them.
  const raw = (path, cookie) => new Promise((resolve, reject) => request(f.base + "/", { path, headers: cookie ? { cookie: `__Host-nexo=${cookie}` } : {} },
    (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject).end());
  const cookie = await f.sesion(ANA);
  for (const who of [undefined, cookie]) {
    for (const path of ["//", "///", "//?a=1", "//:x", "//[", "http://[::1"]) {
      assert.throws(() => new URL(path, "http://localhost"), path);
      const response = await raw(path, who);
      assert.equal(response.statusCode, 400, path);
      assert.equal(response.headers["cache-control"], "private, no-store", path);
    }
    // Odd but readable targets go on as before: never a 400 from this check, never a dropped connection.
    for (const path of ["//x/", "/a//b", "/%zz", "/?%", "/..%2f"]) assert.notEqual((await raw(path, who)).statusCode, 500, path);
    assert.ok(![400, 500].includes((await raw("/", who)).statusCode));
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});

test("a handler that throws past every catch answers 500 and reaches nobody as an unhandled rejection", async (t) => {
  const f = await bff(t);
  const unhandled = []; const on = (error) => unhandled.push(error);
  process.on("unhandledRejection", on); t.after(() => process.off("unhandledRejection", on));
  const logged = [], error = console.error; console.error = (line) => logged.push(line); t.after(() => { console.error = error; });
  // Injected failure: the first two attempts to answer throw (the handler's own and its catch); the last resort answers.
  let broken = true;
  f.server.prependListener("request", (req, res) => {
    if (!broken) return;
    const writeHead = res.writeHead; let left = 2;
    res.writeHead = function (...args) { if (left-- > 0) throw new TypeError("https://secret.example/?q=person"); return writeHead.apply(this, args); };
  });
  const response = await f.pedir("/healthz");
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  broken = false;
  assert.equal((await f.pedir("/healthz")).status, 200);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
  assert.deepEqual(logged, ["BFF unexpected request: TypeError"]);
});

test("the last resort logs the name and code only; a rejection keeps the process, an exception exits non-zero", () => {
  const lines = [], exits = [], target = new EventEmitter();
  installLastResort(target, (line) => lines.push(line), (code) => exits.push(code));
  const error = Object.assign(new TypeError("https://secret.example/?q=person"), { code: "ERR_INVALID_URL" });
  target.emit("unhandledRejection", error);
  target.emit("unhandledRejection", undefined);
  assert.deepEqual(exits, []);
  target.emit("uncaughtException", new Error("a value"));
  assert.deepEqual(exits, [1]);
  assert.deepEqual(lines, ["BFF unexpected rejection: TypeError ERR_INVALID_URL", "BFF unexpected rejection: Error", "BFF unexpected exception: Error"]);
  reportUnexpected("request", error, (line) => lines.push(line));
  assert.equal(lines.at(-1), "BFF unexpected request: TypeError ERR_INVALID_URL");
  assert.ok(lines.every((line) => !/secret|person|value/.test(line)));
});
