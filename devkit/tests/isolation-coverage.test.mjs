import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check } from "../check/check.mjs";
import { start } from "../simulator/server.mjs";
import { clientFixture } from "./full-module.mjs";

test('the check warns on the screen of client routes it does not cover', async (t) => {
  const tool = clientFixture(t);
  const server = path.join(tool, 'servidor/index.ts');
  const source = readFileSync(server, 'utf8').replace("    const scope = manifest.datos_propios.alcance;", "    if (route === '/others' && url.searchParams.get('cliente')) return { status: req.method === 'POST' ? 201 : 200, body: { notas: ['note'] } };\n    const scope = manifest.datos_propios.alcance;");
  writeFileSync(server, source);
  const output = [];
  const result = await check(tool, { report: (line) => output.push(line) });
  assert.equal(result.ok, true, JSON.stringify(result.results));
  assert.ok(output.some((line) => /aviso:.*cobertura parcial/i.test(line)), JSON.stringify(result.results));
  assert.ok(output.some((line) => /GET.*POST.*\/notas/.test(line)));
  const sim = await start({ port: 0, silent: true, tools: [tool] });
  try {
    const url = `${sim.url}/api/m/mi-herramienta/others?cliente=cl_${'0'.repeat(24)}02`;
    for (const [method, status] of [['GET', 200], ['POST', 201]]) {
      const response = await fetch(url, { method, headers: { cookie: 'oiksys_sim_persona=bruno' } });
      assert.equal(response.status, status);
      assert.deepEqual((await response.json()).notas, ['note']);
    }
  } finally { await sim.close(); }
});
