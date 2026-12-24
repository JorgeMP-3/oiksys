import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { comprobar } from "../comprobar/comprobar.mjs";
import { clientFixture } from "./modulo-completo.mjs";

test('comprobar avisa en pantalla de rutas de cliente no cubiertas', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const source = readFileSync(server, 'utf8').replace("    const scope = manifest.datos_propios.alcance;", "    if (route === '/otras' && url.searchParams.get('cliente')) return { status: req.method === 'POST' ? 201 : 200, body: { notas: ['dato'] } };\n    const scope = manifest.datos_propios.alcance;");
  writeFileSync(server, source);
  const output = [];
  const result = await comprobar(tool, { informar: (line) => output.push(line) });
  assert.equal(result.ok, true, JSON.stringify(result.resultados));
  assert.ok(output.some((line) => /aviso:.*cobertura parcial/i.test(line)), JSON.stringify(result.resultados));
  assert.ok(output.some((line) => /GET.*POST.*\/notas/.test(line)));
  const { arrancar } = await import('../simulador/servidor.mjs');
  const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [tool] });
  try {
    const url = `${sim.url}/api/m/mi-herramienta/otras?cliente=cl_${'0'.repeat(24)}02`;
    for (const [method, status] of [['GET', 200], ['POST', 201]]) {
      const response = await fetch(url, { method, headers: { cookie: 'oiksys_sim_persona=bruno' } });
      assert.equal(response.status, status);
      assert.deepEqual((await response.json()).notas, ['dato']);
    }
  } finally { await sim.cerrar(); }
});
