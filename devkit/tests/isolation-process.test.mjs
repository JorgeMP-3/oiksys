import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { clientFixture, dummyServerTests, removeClientCheck } from "./full-module.mjs";

test('the process of the module cannot give the isolation test as complete', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  writeFileSync(server, "if (process.argv[1]?.endsWith('/isolation.mjs') || process.argv[1]?.endsWith('/isolation-simulator.mjs') || process.argv[1]?.endsWith('/isolation-module.mjs')) process.exit(0);\n" + removeClientCheck(readFileSync(server, 'utf8')));
  dummyServerTests(tool);
  const result = await check(tool);
  assert.equal(result.ok, false, 'leaving before the requests cannot be a success');
  assert.match(result.results.find((r) => r.name === 'isolation').errors.join(' '), /aislamiento|simulador/i);
});
