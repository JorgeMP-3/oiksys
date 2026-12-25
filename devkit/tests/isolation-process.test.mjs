import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../check/check.mjs";
import { clientFixture, dummyServerTests, removeClientCheck } from "./full-module.mjs";

test('el proceso del módulo no puede dar por completada la prueba de aislamiento', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  writeFileSync(server, "if (process.argv[1]?.endsWith('/isolation.mjs') || process.argv[1]?.endsWith('/isolation-simulator.mjs') || process.argv[1]?.endsWith('/isolation-module.mjs')) process.exit(0);\n" + removeClientCheck(readFileSync(server, 'utf8')));
  dummyServerTests(tool);
  const result = await comprobar(tool);
  assert.equal(result.ok, false, 'salir antes de las peticiones no puede ser un éxito');
  assert.match(result.resultados.find((r) => r.nombre === 'aislamiento-clientes').errores.join(' '), /aislamiento|simulador/i);
});
