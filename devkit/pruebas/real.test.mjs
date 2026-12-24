import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, mkdir, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { arrancarReal, personalToken } from '../simulador/real.mjs';
import { comprobarSecretos } from '../comprobar/comprobar.mjs';
import { ORIGIN } from '../installation.mjs';

test('el modo real deniega hosts, orígenes y capacidades ajenas antes de llamar al servidor', async t => {
  let forwarded = 0, called;
  const manifest = { capacidades: [{ id: 'anuncios.test', version: '2' }] };
  const cap = { id: 'anuncios.test', version: '2', metodo: 'GET', ruta: '/api/anuncios/v2/clients/{client_id}', parametros: [{ nombre: 'q', en: 'query' }] };
  const broker = await arrancarReal({ puerto: 0, interfacePort: () => 3333, manifiesto: manifest, token: 'oks_pat_' + 'x'.repeat(43), shell: false,
    catalogo: { capacidades: [{ ...cap, version: '1', ruta: '/api/anuncios/v1/clients/{client_id}' }, cap] }, fetchImpl: async (url, options) => { forwarded++; called = { url: String(url), options }; return Response.json({ ok: true }); } });
  t.after(broker.cerrar);
  const call = (path, host, origin) => new Promise((resolve, reject) => {
    const req = request(broker.url + path, { headers: { host, ...(origin ? { origin } : {}) } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end();
  });
  assert.equal(await call('/api/anuncios/v2/clients/abc', 'evil.test:3333'), 403);
  assert.equal(await call('/api/anuncios/v2/clients/abc', 'localhost:3333', 'http://evil.test'), 403);
  assert.equal(await call('/api/anuncios/v2/other', 'localhost:3333'), 403);
  assert.equal(await call('/api/anuncios/v1/clients/abc', 'localhost:3333'), 403);
  assert.equal(forwarded, 0);
  assert.equal(await call('/api/anuncios/v2/clients/abc?q=yes', 'localhost:3333', 'http://localhost:3333'), 200);
  assert.equal(called.url, ORIGIN + '/api/kit/v1/capacidades/anuncios.test/2?q=yes&client_id=abc');
  assert.equal(called.options.redirect, 'manual');
  assert.equal(forwarded, 1);
});

test('el token solo sale del entorno o de un fichero privado; comprobar lo detecta incluso en binarios', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'oiksys-real-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = path.join(home, '.config', 'oiksys'); await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'token'), secret = 'oks_pat_' + 'x'.repeat(43);
  await writeFile(file, secret, { mode: 0o600 });
  assert.equal(await personalToken({}, home), secret);
  await chmod(file, 0o644);
  await assert.rejects(personalToken({}, home), /0600/);
  assert.equal(await personalToken({ OIKSYS_TOKEN: secret }, home), secret);
  const tool = path.join(home, 'tool'); await mkdir(tool);
  await writeFile(path.join(tool, 'asset.bin'), Buffer.concat([Buffer.from([0, 1]), Buffer.from(secret)]));
  assert.ok(comprobarSecretos(tool).errores.some(error => error.includes('token personal')));
});
