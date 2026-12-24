import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { testDatabase } from '../oiksys/servidor/index.mjs';
import { conSimulador } from '../oiksys/pruebas.mjs';
import { start } from './index.ts';

const manifest = JSON.parse(await readFile(new URL('../oiksys-modulo.json', import.meta.url)));
const client = `cl_${'0'.repeat(24)}01`;
const hidden = `cl_${'0'.repeat(24)}02`;
const headers = (name) => ({ cookie: `oiksys_sim_persona=${name}`, 'content-type': 'application/json' });
const query = manifest.datos_propios.alcance === 'cliente' ? `?cliente=${client}` : '';

test('isolation and simulator access', async () => {
  const sim = await conSimulador();
  const url = `${sim.url}/api/m/${manifest.nombre}/notas`;
  try {
    const post = await fetch(url + query, { method: 'POST', headers: headers('ana'), body: JSON.stringify({ texto: 'Nota de prueba' }) });
    assert.equal(post.status, 201);
    const list = await (await fetch(url + query, { headers: headers('bruno') })).json();
    assert.equal(list.notas.length, manifest.datos_propios.alcance === 'persona' ? 0 : 1);
    const guest = await fetch(url + query, { headers: headers('invitado') });
    assert.equal(guest.status, 403);
    if (manifest.datos_propios.alcance === 'cliente') assert.equal((await fetch(url + `?cliente=${hidden}`, { headers: headers('bruno') })).status, 404);
    assert.equal((await fetch(url + query, { headers: { ...headers('ana'), cookie: 'oiksys_sim_persona=ana; oiksys_sim_fallo=servidor' } })).status, 503);
  } finally { await sim.cerrar(); }
});

test('retention deletes old rows but keeps recent rows', async () => {
  const db = await testDatabase();
  const app = await start({ db, manifest, identity: {}, meUrl: '' });
  try {
    await db.query("INSERT INTO notes (id, owner, text, created_at) VALUES ('old', 'a', 'old', now() - interval '4000 days'), ('new', 'a', 'new', now())");
    await app.retention.run();
    assert.deepEqual((await db.query('SELECT id FROM notes')).rows.map((r) => r.id), ['new']);
  } finally { await app.close(); await db.close(); }
});


test('client isolation follows the selected application on reads and writes', async () => {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const kit = process.env.OIKSYS_DEVKIT ?? path.resolve(root, '../..');
  const { arrancar } = await import(pathToFileURL(path.join(kit, 'simulador/servidor.mjs')).href);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oiksys-client-scope-'));
  try {
    await cp(root, dir, { recursive: true, filter: (source) => !['node_modules', 'dist', '.git'].includes(path.basename(source)) });
    await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const app of ['anuncios', 'crm']) {
      const scoped = { ...manifest, datos_propios: { ...manifest.datos_propios, alcance: 'cliente', clientes_de: app } };
      await writeFile(path.join(dir, 'oiksys-modulo.json'), JSON.stringify(scoped));
      const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [dir] });
      try {
        const url = `${sim.url}/api/m/${manifest.nombre}/notas?cliente=${client}`;
        const write = (who) => fetch(url, { method: 'POST', headers: headers(who), body: JSON.stringify({ texto: 'Nota sintética' }) });
        assert.equal((await write('ana')).status, 201);
        assert.equal((await fetch(url, { headers: headers('ana') })).status, 200);
        assert.equal((await fetch(url, { headers: headers('bruno') })).status, app === 'crm' ? 404 : 200);
        assert.equal((await write('bruno')).status, app === 'crm' ? 404 : 201);
      } finally { await sim.cerrar(); }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});


test('client parameters cannot expose or write rows for unreachable clients in any scope', async () => {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const kit = process.env.OIKSYS_DEVKIT ?? path.resolve(root, '../..');
  const { arrancar } = await import(pathToFileURL(path.join(kit, 'simulador/servidor.mjs')).href);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oiksys-client-denied-'));
  try {
    await cp(root, dir, { recursive: true, filter: (source) => !['node_modules', 'dist', '.git'].includes(path.basename(source)) });
    await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const scope of ['persona', 'herramienta', 'cliente']) {
      const datos = { ...manifest.datos_propios, alcance: scope };
      delete datos.clientes_de;
      if (scope === 'cliente') datos.clientes_de = 'anuncios';
      await writeFile(path.join(dir, 'oiksys-modulo.json'), JSON.stringify({ ...manifest, datos_propios: datos }));
      const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [dir] });
      try {
        const url = `${sim.url}/api/m/${manifest.nombre}/notas?cliente=${hidden}`;
        for (const who of ['bruno', 'carla']) {
          assert.equal((await fetch(url, { headers: headers(who) })).status, 404);
          assert.equal((await fetch(url, { method: 'POST', headers: headers(who), body: JSON.stringify({ texto: 'Nota sintética' }) })).status, 404);
        }
      } finally { await sim.cerrar(); }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
