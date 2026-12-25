// The whole check (install, types, tests against the simulator, build) on a copy of an example.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { prepare } from "../bin/prepare.mjs";
import { check } from "../check/check.mjs";

export function fullCheck(name, origin, { prepared = false } = {}) {
  const dir = fileURLToPath(origin);
  test(`${name} passes the whole check`, { skip: !existsSync(dir) && "needs the OikSys repository" }, async (t) => {
    const copy = mkdtempSync(path.join(tmpdir(), "devkit-example-"));
    t.after(() => rmSync(copy, { recursive: true, force: true }));
    const outside = prepared ? /^(node_modules|dist)([\\/]|$)/ : /^(node_modules|dist|oiksys)([\\/]|$)/;
    cpSync(dir, copy, { recursive: true, filter: (f) => !outside.test(path.relative(dir, f)) });
    if (!prepared) prepare(copy);
    const { ok, results } = await check(copy);
    assert.ok(ok, JSON.stringify(results.filter((r) => r.errors.length)));
    // The browser does not let the box of the portal load the script of the bar: the build does not ask for it.
    const page = readFileSync(path.join(copy, "dist", "index.html"), "utf8");
    assert.match(page, /\/_shell\/v1\/pre\.js/);
    assert.doesNotMatch(page, /\/_shell\/v1\/shell\.js/);
  });
}
