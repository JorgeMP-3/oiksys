import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../comprobar/comprobar.mjs";
import { clientFixture, dummyServerTests } from "./modulo-completo.mjs";

export const lecturasSinFiltro = (scope) => test(`el aislamiento detecta lecturas sin filtro de ${scope}`, async (t) => {
  const tool = clientFixture(t);
  const manifestFile = path.join(tool, 'oiksys-modulo.json');
  const manifest = JSON.parse(readFileSync(manifestFile));
  manifest.datos_propios.alcance = scope;
  if (scope === 'cliente') manifest.datos_propios.clientes_de = 'anuncios';
  writeFileSync(manifestFile, JSON.stringify(manifest));
  dummyServerTests(tool);
  const green = await comprobar(tool);
  assert.equal(green.ok, true, JSON.stringify(green.resultados.filter((r) => r.errores.length)));
  const server = path.join(tool, 'servidor/index.ts');
  const original = readFileSync(server, 'utf8');
  const broken = original.replace("SELECT id, text FROM notes WHERE owner = $1 ORDER BY created_at, id', [owner]", "SELECT id, text FROM notes ORDER BY created_at, id', []");
  assert.notEqual(broken, original);
  writeFileSync(server, broken);
  const red = await comprobar(tool);
  assert.match(red.resultados.find((r) => r.nombre === 'aislamiento-clientes').errores.join(' '), /no devuelve exactamente/);
});
