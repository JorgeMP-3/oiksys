import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../comprobar/comprobar.mjs";
import { clientFixture, dummyServerTests } from "./modulo-completo.mjs";

test('la huella detecta cambios de ficheros durante la prueba de aislamiento', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  writeFileSync(server, "import { appendFileSync } from 'node:fs';\nappendFileSync(new URL(import.meta.url), '\\n// changed during validation\\n');\n" + readFileSync(server, 'utf8'));
  dummyServerTests(tool);
  const result = await comprobar(tool);
  assert.equal(result.ok, false);
  assert.match(result.resultados.find((r) => r.nombre === 'aislamiento-clientes').errores.join(' '), /ficheros cambiaron/);
});
