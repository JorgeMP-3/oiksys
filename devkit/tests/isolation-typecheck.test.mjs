import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { clientFixture, dummyServerTests, removeClientCheck } from "./full-module.mjs";

test('a server that typecheck changes has to pass isolation again', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const safe = readFileSync(server, 'utf8');
  const unsafe = removeClientCheck(safe);
  assert.notEqual(unsafe, safe);
  writeFileSync(path.join(tool, 'generate.mjs'), `import { writeFileSync } from 'node:fs'; writeFileSync('servidor/index.ts', ${JSON.stringify(unsafe)});`);
  const pkgFile = path.join(tool, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgFile));
  pkg.scripts.typecheck = 'node generate.mjs && tsc -p .';
  writeFileSync(pkgFile, JSON.stringify(pkg));
  dummyServerTests(tool);
  const result = await check(tool);
  assert.equal(readFileSync(server, 'utf8'), unsafe);
  assert.equal(result.ok, false, 'the final server without the client check cannot pass');
  assert.match(result.results.find((r) => r.name === 'isolation').errors.join(' '), /una persona puede leer o escribir/);
});
