import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../comprobar/comprobar.mjs";
import { clientFixture, dummyServerTests, removeClientCheck } from "./modulo-completo.mjs";

test('el servidor modificado por typecheck debe volver a pasar aislamiento', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const safe = readFileSync(server, 'utf8');
  const unsafe = removeClientCheck(safe);
  assert.notEqual(unsafe, safe);
  writeFileSync(path.join(tool, 'generar.mjs'), `import { writeFileSync } from 'node:fs'; writeFileSync('servidor/index.ts', ${JSON.stringify(unsafe)});`);
  const pkgFile = path.join(tool, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgFile));
  pkg.scripts.typecheck = 'node generar.mjs && tsc -p .';
  writeFileSync(pkgFile, JSON.stringify(pkg));
  dummyServerTests(tool);
  const result = await comprobar(tool);
  assert.equal(readFileSync(server, 'utf8'), unsafe);
  assert.equal(result.ok, false, 'el servidor final sin control de cliente no debe pasar');
  assert.match(result.resultados.find((r) => r.nombre === 'aislamiento-clientes').errores.join(' '), /una persona puede leer o escribir/);
});
