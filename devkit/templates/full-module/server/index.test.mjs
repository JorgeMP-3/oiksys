// The server of the module, against the simulator and against a Postgres in memory. `devkit comprobar` asks for tests of
// isolation and of retention: their names say it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testDatabase } from '../oiksys/server/index.mjs';
import { startSimulator } from '../oiksys/testing.mjs';
import { start } from './index.ts';

const manifest = JSON.parse(await readFile(new URL('../oiksys-modulo.json', import.meta.url)));
const client = `cl_${'0'.repeat(24)}01`;
const hidden = `cl_${'0'.repeat(24)}02`;
const headers = (name) => ({ cookie: `oiksys_sim_persona=${name}`, 'content-type': 'application/json' });
const query = manifest.datos_propios.alcance === 'cliente' ? `?cliente=${client}` : '';

test('isolation and simulator access', async () => {
  const sim = await startSimulator();
  const url = `${sim.url}/api/m/${manifest.nombre}/notes`;
  try {
    const post = await fetch(url + query, { method: 'POST', headers: headers('ana'), body: JSON.stringify({ text: 'Test note' }) });
    assert.equal(post.status, 201);
    const list = await (await fetch(url + query, { headers: headers('bruno') })).json();
    assert.equal(list.notes.length, manifest.datos_propios.alcance === 'persona' ? 0 : 1);
    const guest = await fetch(url + query, { headers: headers('invitado') });
    assert.equal(guest.status, 403);
    if (manifest.datos_propios.alcance === 'cliente') assert.equal((await fetch(url + `?cliente=${hidden}`, { headers: headers('bruno') })).status, 404);
    assert.equal((await fetch(url + query, { headers: { ...headers('ana'), cookie: 'oiksys_sim_persona=ana; oiksys_sim_fallo=servidor' } })).status, 503);
  } finally { await sim.close(); }
});

test('isolation of a change: only whoever reaches a row changes it or takes it away, and nobody undoes what another has just changed', async () => {
  const sim = await startSimulator();
  const url = `${sim.url}/api/m/${manifest.nombre}/notes`, scope = manifest.datos_propios.alcance;
  const send = (who, method, id, body) => fetch(`${url}/${id}${query}`, { method, headers: headers(who), ...(body ? { body: JSON.stringify(body) } : {}) });
  try {
    const { id } = await (await fetch(url + query, { method: 'POST', headers: headers('ana'), body: JSON.stringify({ text: 'First' }) })).json();
    assert.equal((await send('carla', 'PUT', id, { text: 'By another', before: 'First' })).status, scope === 'herramienta' ? 200 : 404);
    const now = scope === 'herramienta' ? 'By another' : 'First';
    assert.equal((await send('invitado', 'PUT', id, { text: 'By a guest', before: now })).status, 403);
    assert.equal((await send('ana', 'PUT', id, { text: '', before: now })).status, 400);
    assert.equal((await send('ana', 'PUT', id, { text: 'Blind' })).status, 400);
    assert.deepEqual(await (await send('ana', 'PUT', id, { text: 'Second', before: now })).json(), { id, text: 'Second' });
    assert.equal((await send('ana', 'PUT', id, { text: 'Third', before: now })).status, 409);
    assert.deepEqual((await (await fetch(url + query, { headers: headers('ana') })).json()).notes, [{ id, text: 'Second' }]);
    assert.equal((await send('ana', 'DELETE', id, {})).status, 400);
    assert.equal((await send('ana', 'DELETE', id, { before: now })).status, 409, 'what another has just written is not taken away either');
    assert.equal((await send('bruno', 'DELETE', id, { before: 'Second' })).status, scope === 'persona' ? 404 : 200);
  } finally { await sim.close(); }
});

test('isolation of the rows of all the clients together: each person gets those of the clients they see, all of them and in order', async (t) => {
  const db = await testDatabase(), keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), toolId = randomUUID(), person = randomUUID(), jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'test' };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  let clients = [client, hidden], down = false;
  const pass = () => {
    const t = Math.floor(Date.now() / 1000), head = `${encode({ alg: 'RS256', typ: 'oiksys.identity.v1+jwt', kid: 'test' })}.${encode({ iss: 'test', aud: `herramienta:${toolId}`, sub: person, member_type: 'team', iat: t, nbf: t, exp: t + 15, authorization_version: 'v' })}`;
    return `${head}.${sign('RSA-SHA256', Buffer.from(head), keys.privateKey).toString('base64url')}`;
  };
  const portal = createServer((_req, res) => res.writeHead(down ? 503 : 200, { 'content-type': 'application/json' }).end(JSON.stringify({ schema_version: 'oiksys.identity.v1', user: { id: person }, authorization_version: 'v',
    valid_until: new Date(Math.floor(Date.now() / 1000) * 1000 + 14000).toISOString(), clients: [], clientes: clients.map((id) => ({ id, nivel: 'read' })) })));
  await new Promise((ready) => portal.listen(0, '127.0.0.1', ready));
  t.after(async () => { portal.close(); await db.close(); });
  const scoped = { ...manifest, datos_propios: { ...manifest.datos_propios, alcance: 'cliente' } }, other = `cl_${'0'.repeat(24)}03`;
  const app = await start({ db, manifest: scoped, identity: { jwk, issuer: 'test', toolId }, meUrl: `http://127.0.0.1:${portal.address().port}/internal/identity/v1/me` });
  const read = async (after) => { const response = await fetch(`http://127.0.0.1:${app.port}/api/m/${manifest.nombre}/notes/all${after ? `?after=${after}` : ''}`, { headers: { 'x-oiksys-identity': pass() } }); return { status: response.status, ...await response.json() }; };
  const all = async () => { const pages = []; for (let after = null; ; after = pages.at(-1).next) { pages.push(await read(after)); if (!pages.at(-1).next) return pages; } };
  try {
    // 2,400 rows of three clients, many of them written in the same instant.
    await db.query(`INSERT INTO notes (id, owner, text, created_at) SELECT gen_random_uuid()::text, (ARRAY['${client}', '${hidden}', '${other}'])[1 + n % 3], n::text, now() - ((n / 10) * interval '1 second') FROM generate_series(1, 2400) AS n`);
    const pages = await all(), notes = pages.flatMap((page) => page.notes);
    assert.deepEqual([pages.length, notes.length, new Set(notes.map((note) => note.id)).size], [2, 1600, 1600], 'nothing twice and nothing left out');
    assert.deepEqual([...new Set(notes.map((note) => note.client))].sort(), [client, hidden]);
    assert.deepEqual(notes.map((note) => Math.floor(note.text / 10)), notes.map((note) => Math.floor(note.text / 10)).sort((a, b) => b - a), 'in the order in which they were written');
    // Large rows: fewer in each answer, and none is lost.
    await db.query('DELETE FROM notes');
    await db.query(`INSERT INTO notes (id, owner, text) SELECT gen_random_uuid()::text, '${client}', repeat('"', 4000) FROM generate_series(1, 700)`);
    const large = await all();
    assert.equal(large.flatMap((page) => page.notes).length, 700); assert.ok(large.length > 1);
    // A row that a migration left with spaces around is changed, and taken away, with what the page has read.
    const send = async (id, method, body) => (await fetch(`http://127.0.0.1:${app.port}/api/m/${manifest.nombre}/notes/${id}?cliente=${client}`, { method, headers: { 'x-oiksys-identity': pass(), 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
    const spaced = [randomUUID(), randomUUID()], before = ' {"a":1}\n';
    for (const id of spaced) await db.query('INSERT INTO notes (id, owner, text) VALUES ($1, $2, $3)', [id, client, before]);
    assert.deepEqual([await send(spaced[0], 'PUT', { text: '{"a":2}', before: before.trim() }), await send(spaced[0], 'PUT', { text: '{"a":2}', before }), await send(spaced[1], 'DELETE', { before })], [409, 200, 200]);
    // A client that the person stops seeing is out in the next read, also in the middle; and if it is not known, nothing.
    clients = [hidden];
    assert.deepEqual(await read(large[0].next), { status: 200, clients: [hidden], notes: [], next: null });
    clients = []; assert.deepEqual(await read(), { status: 200, clients: [], notes: [], next: null });
    down = true; assert.deepEqual(await read(), { status: 503, error: { code: 'identity_unavailable' } });
    assert.equal((await read("0' OR 1=1")).status, 400);
  } finally { await app.close(); }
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oiksys-client-scope-'));
  try {
    await cp(root, dir, { recursive: true, filter: (source) => !['node_modules', 'dist', '.git'].includes(path.basename(source)) });
    await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const app of ['clientes', 'anuncios', 'crm']) {
      const scoped = { ...manifest, datos_propios: { ...manifest.datos_propios, alcance: 'cliente', clientes_de: app } };
      await writeFile(path.join(dir, 'oiksys-modulo.json'), JSON.stringify(scoped));
      const sim = await startSimulator({ folder: dir });
      try {
        const url = `${sim.url}/api/m/${manifest.nombre}/notes?cliente=${client}`;
        const write = (who) => fetch(url, { method: 'POST', headers: headers(who), body: JSON.stringify({ text: 'Synthetic note' }) });
        assert.equal((await write('ana')).status, 201);
        assert.equal((await fetch(url, { headers: headers('ana') })).status, 200);
        assert.equal((await fetch(url, { headers: headers('bruno') })).status, app === 'crm' ? 404 : 200);
        assert.equal((await write('bruno')).status, app === 'crm' ? 404 : 201);
        const all = async (who) => { const seen = await (await fetch(`${sim.url}/api/m/${manifest.nombre}/notes/all`, { headers: headers(who) })).json(); return [seen.clients.includes(client), seen.notes.length]; };
        assert.deepEqual([await all('ana'), await all('bruno'), await all('carla')], app === 'crm' ? [[true, 1], [false, 0], [false, 0]] : [[true, 2], [true, 2], [false, 0]]);
      } finally { await sim.close(); }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('client parameters cannot expose or write rows for unreachable clients in any scope', async () => {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oiksys-client-denied-'));
  try {
    await cp(root, dir, { recursive: true, filter: (source) => !['node_modules', 'dist', '.git'].includes(path.basename(source)) });
    await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const scope of ['persona', 'herramienta', 'cliente']) {
      const own = { ...manifest.datos_propios, alcance: scope };
      delete own.clientes_de;
      if (scope === 'cliente') own.clientes_de = 'clientes';
      await writeFile(path.join(dir, 'oiksys-modulo.json'), JSON.stringify({ ...manifest, datos_propios: own }));
      const sim = await startSimulator({ folder: dir });
      try {
        const url = `${sim.url}/api/m/${manifest.nombre}/notes?cliente=${hidden}`;
        for (const who of ['bruno', 'carla']) {
          assert.equal((await fetch(url, { headers: headers(who) })).status, 404);
          assert.equal((await fetch(url, { method: 'POST', headers: headers(who), body: JSON.stringify({ text: 'Synthetic note' }) })).status, 404);
        }
      } finally { await sim.close(); }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
