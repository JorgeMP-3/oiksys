import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { clientFixture, dummyServerTests } from "./full-module.mjs";

export const unfilteredReads = (scope) => test(`isolation finds reads without the filter of scope ${scope}`, async (t) => {
  const tool = clientFixture(t, scope);
  const manifestFile = path.join(tool, 'oiksys-modulo.json');
  const manifest = JSON.parse(readFileSync(manifestFile));
  manifest.datos_propios.alcance = scope;
  if (scope === 'cliente') {
    manifest.datos_propios.clientes_de = 'clientes';
    manifest.capacidades = [{ id: 'bff.my-clients', version: '1' }];
  }
  writeFileSync(manifestFile, JSON.stringify(manifest));
  dummyServerTests(tool);
  const green = await check(tool);
  assert.equal(green.ok, true, JSON.stringify(green.results.filter((r) => r.errors.length)));
  const server = path.join(tool, 'server/index.ts');
  const original = readFileSync(server, 'utf8');
  const broken = original.replace("SELECT id, text FROM notes WHERE owner = $1 ORDER BY created_at, id', [owner]", "SELECT id, text FROM notes ORDER BY created_at, id', []");
  assert.notEqual(broken, original);
  writeFileSync(server, broken);
  const red = await check(tool);
  assert.match(red.results.find((r) => r.name === 'isolation').errors.join(' '), /no devuelve exactamente/);
  if (scope !== 'cliente') return;
  const open = original.replace("WHERE owner = ANY(string_to_array($1, ','))", "WHERE $1 <> ''");
  assert.notEqual(open, original);
  writeFileSync(server, open);
  assert.match((await check(tool)).results.find((r) => r.name === 'isolation').errors.join(' '), /notes\/all no devuelve exactamente/);
});
