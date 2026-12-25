import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { clientFixture, dummyServerTests } from "./full-module.mjs";

test('the fingerprint finds files that change during the isolation test', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  writeFileSync(server, "import { appendFileSync } from 'node:fs';\nappendFileSync(new URL(import.meta.url), '\\n// changed during validation\\n');\n" + readFileSync(server, 'utf8'));
  dummyServerTests(tool);
  const result = await check(tool);
  assert.equal(result.ok, false);
  assert.match(result.results.find((r) => r.name === 'isolation').errors.join(' '), /ficheros cambiaron/);
});
