import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarManifiesto, configDeCaja } from '../src/herramientas.mjs';
import { loadHerramientasConfig } from '../src/config.mjs';
import { peticion, crearRele } from '../public/herramientas/rele.js';
import { manifiesto } from '../test-support/herramientas.mjs';

const base = manifiesto('prueba', { tipo: 'modulo-completo', datos_propios: { base: 'postgres', que: 'Notas', datos_personales: false, retencion_dias: 365, alcance: 'cliente', clientes_de: 'crm' }, servidor: { memoria_mb: 64 } });
test('manifests with an API of their own need its flag and exact bounded fields; those without one stay as they were', () => {
  assert.equal(validarManifiesto(base), null);
  assert.equal(validarManifiesto(base, { b2: true }).datos_propios.clientes_de, 'crm');
  for (const changes of [ { servidor: undefined }, { servidor: { memoria_mb: 63 } }, { servidor: { memoria_mb: 513 } },
    { datos_propios: { ...base.datos_propios, retencion_dias: 0 } }, { datos_propios: { ...base.datos_propios, clientes_de: 'other' } },
    { datos_propios: { ...base.datos_propios, alcance: 'persona' } }, { datos_propios: null } ])
    assert.equal(validarManifiesto({ ...base, ...changes }, { b2: true }), null);
  assert.equal(validarManifiesto(manifiesto('prueba', { servidor: { memoria_mb: 64 } }), { b2: true }), null);
  assert.equal(validarManifiesto(manifiesto('prueba', { datos_propios: {} }), { b2: true }), null);
  assert.deepEqual(loadHerramientasConfig({ OIKSYS_BFF_HERRAMIENTAS: '1', OIKSYS_BFF_HERRAMIENTAS_DIR: '/tmp/tools' }), { dir: '/tmp/tools' });
  assert.equal(loadHerramientasConfig({ OIKSYS_BFF_HERRAMIENTAS: '1', OIKSYS_BFF_HERRAMIENTAS_DIR: '/tmp/tools', OIKSYS_BFF_HERRAMIENTAS_B2: '1' }).b2, true);
});
test('own API confines paths, limits JSON and rechecks access with session and CSRF', async () => {
  const config = configDeCaja({ ...validarManifiesto(base, { b2: true }), id: '11111111-1111-4111-8111-111111111111' }, new Map());
  const msg = path => ({ v: 1, id: 'x', propia: { metodo: 'POST', ruta: path, consulta: { x: 2 }, cuerpo: { text: 'a' } } });
  for (const path of ['/../other', '/%2e%2e/other', '/a//b', '/a/..', '/a%2fb'])
    assert.equal(peticion(config, msg(path), 'https://oiksys.example').respuesta.code, 'caja_fuera_del_manifiesto');
  assert.equal(peticion({ ...config, propia: false }, msg('/notes'), 'https://oiksys.example').respuesta.status, 403);
  assert.equal(peticion(config, { ...msg('/notes'), propia: { ...msg('/notes').propia, cuerpo: 'x'.repeat(262145) } }, 'https://oiksys.example').respuesta.status, 400);
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push([url, options]);
    if (url.includes('/api/herramientas/v1/')) return new Response(JSON.stringify({ id: config.id, nombre: config.nombre, version: config.version }));
    if (url.endsWith('/auth/session')) return new Response(JSON.stringify({ csrf_token: 'synthetic' }));
    return new Response(JSON.stringify({ ok: true }), { status: 201 });
  };
  const result = await crearRele(config, { origen: 'https://oiksys.example', fetchImpl }).atender(msg('/notes'));
  assert.equal(result.status, 201); assert.equal(calls.length, 3);
  assert.equal(calls[2][1].headers['x-csrf-token'], 'synthetic'); assert.equal(calls[2][1].method, 'POST');
  assert.equal(calls[2][1].credentials, 'same-origin');
});

test('a tool with an API of its own is visible only with the flag and the verified active UUID', async t => {
  const { mkdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tempDir } = await import('../test-support/tmp.mjs');
  const { testDb } = await import('../test-support/pg.mjs');
  const { publicar } = await import('../test-support/herramientas.mjs');
  const { ToolRegistry, bundleDigest } = await import('../src/tool-registry.mjs');
  const { RegistroHerramientas } = await import('../src/herramientas.mjs');
  const root = await tempDir(t, 'b2-registry-'), db = await testDb(t);
  await mkdir(join(root, 'tools'));
  const toolDir = await publicar(join(root, 'tools'), base);
  const registry = new ToolRegistry(db), id = await registry.register({ id: null, name: base.nombre, title: base.titulo, version: base.version, digest: await bundleDigest(toolDir) });
  const off = new RegistroHerramientas({ dir: join(root, 'tools'), db });
  const on = new RegistroHerramientas({ dir: join(root, 'tools'), db, b2: true });
  assert.equal(await off.activa(base.nombre), null);
  assert.equal((await on.activa(base.nombre)).manifiesto.id, id);
  await registry.retire(id);
  assert.equal(await on.activa(base.nombre), null);
});

test('own calls and reads share the eight-request limit', async () => {
  const config = { v: 1, id: '11111111-1111-4111-8111-111111111111', nombre: 'prueba', version: '0.1.0', propia: true,
    capacidades: { 'clientes.listar': { ruta: '/api/anuncios/v1/clients', query: [] } } };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const fetchImpl = async url => { await gate; return new Response(JSON.stringify(url.includes('/api/herramientas/v1/')
    ? { id: config.id, nombre: config.nombre, version: config.version } : {})); };
  const relay = crearRele(config, { origen: 'https://oiksys.example', fetchImpl });
  const pending = Array.from({ length: 8 }, (_, i) => relay.atender(i % 2
    ? { v: 1, id: String(i), capacidad: 'clientes.listar' }
    : { v: 1, id: String(i), propia: { metodo: 'GET', ruta: '/notes' } }));
  const denied = await relay.atender({ v: 1, id: 'ninth', propia: { metodo: 'GET', ruta: '/notes' } });
  assert.equal(denied.status, 429); assert.equal(denied.code, 'caja_demasiadas');
  release(); await Promise.all(pending);
});

test("only a full tool can leave a local draft, with fresh access and the same account needed to read it", async () => {
  const config = { id: "cut", nombre: "cortes", version: "1.0.0", propia: true };
  const writes = [], requests = [];
  let user = "one";
  const draft = { person: "one", save(value) {
    if (value === null) return writes.at(-1) || null;
    writes.push(value);
    return null;
  } };
  const fetchImpl = async url => {
    requests.push(new URL(url).pathname);
    return Response.json(url.endsWith("/auth/session") ? { user: { id: user } } : config);
  };
  const origin = "https://workshop.example";
  const relay = crearRele(config, { origen: origin, fetchImpl, draft });
  const put = { v: 1, id: "d", borrador: "72,5" }, read = { ...put, borrador: null };
  assert.equal(peticion({ ...config, propia: false }, put, origin).respuesta.status, 403);
  assert.equal((await relay.atender({ ...put, borrador: "ñ".repeat(8193) })).status, 400);
  assert.equal((await relay.atender({ ...put, key: "another" })).status, 400);
  assert.equal((await relay.atender(put)).datos, null);
  assert.deepEqual(requests, []);
  assert.equal((await relay.atender(read)).datos, "72,5");
  assert.deepEqual(requests, ["/api/herramientas/v1/cortes", "/auth/session"]);
  assert.equal((await relay.atender({ ...put, borrador: "" })).ok, true);
  assert.equal((await relay.atender(read)).datos, null);
  user = "two";
  assert.equal((await relay.atender(read)).code, "caja_revocada");
  assert.equal((await relay.atender(put)).code, "caja_revocada");
  assert.deepEqual(writes, ["72,5", ""]);
});
