import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { clientFixture, dummyServerTests } from "./full-module.mjs";

test('isolation finds a denied write that was stored before the 404', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const original = readFileSync(server, 'utf8');
  const broken = original.replace("    const clientOwner = scope === 'cliente'", "    if (req.method === 'POST' && clientId?.endsWith('02')) await db.query(\"INSERT INTO notes (id, owner, text) VALUES ('denied', 'other', 'leaked')\");\n    const clientOwner = scope === 'cliente'");
  assert.notEqual(broken, original);
  dummyServerTests(tool);
  const green = await check(tool);
  assert.equal(green.ok, true, JSON.stringify(green.results.filter((r) => r.errors.length)));
  writeFileSync(server, broken);
  const result = await check(tool);
  assert.match(result.results.find((r) => r.name === 'isolation').errors.join(' '), /denegado modificó el estado/);
});
