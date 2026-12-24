import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../comprobar/comprobar.mjs";
import { clientFixture, dummyServerTests } from "./modulo-completo.mjs";

test('el aislamiento detecta una escritura denegada que se guardó antes del 404', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const original = readFileSync(server, 'utf8');
  const broken = original.replace("    const clientOwner = scope === 'cliente'", "    if (req.method === 'POST' && clientId?.endsWith('02')) await db.query(\"INSERT INTO notes (id, owner, text) VALUES ('denied', 'other', 'leaked')\");\n    const clientOwner = scope === 'cliente'");
  assert.notEqual(broken, original);
  dummyServerTests(tool);
  const green = await comprobar(tool);
  assert.equal(green.ok, true, JSON.stringify(green.resultados.filter((r) => r.errores.length)));
  writeFileSync(server, broken);
  const result = await comprobar(tool);
  assert.match(result.resultados.find((r) => r.nombre === 'aislamiento-clientes').errores.join(' '), /denegado modificó el estado/);
});
