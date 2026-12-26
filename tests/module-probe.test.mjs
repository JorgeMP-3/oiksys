import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { testDb } from '../test-support/pg.mjs';
import { SessionStore } from '../src/session-store.mjs';
import { createIdentitySigner } from '../src/identity/jwt.mjs';
import { createIdentityHandler } from '../src/identity/routes.mjs';
import { startProbe, endProbe, probePerson, removeAllProbes, filteredCorrectly } from '../src/identity/probe.mjs';
import { PermissionsStore, createPermissionsService, parseServices, tokenHash } from '../src/permissions.mjs';
import { RoleStore } from '../src/roles.mjs';
import { PublishedTools } from '../src/tools.mjs';
import { bff, publishTool, toolManifest } from '../test-support/tools.mjs';

const X = 'cl_00000000000000000000000001', Y = 'cl_00000000000000000000000002';
const owner = '00000000-0000-4000-8000-000000000001';
const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url)));

test('the probe grants only one client, hides its principals and revokes sessions and snapshots', async t => {
  const db = await testDb(t), key = randomBytes(32);
  for (const id of [X, Y]) await db.run("INSERT INTO oiksys_clients VALUES ($1,'Sintético','active',1,0,0)", [id]);
  const probe = await startProbe({ db, key, module: 'anuncios', client: X });
  const roles = new RoleStore(db, matrix, [owner]), store = new PermissionsStore(db, matrix, roles);
  const [a, b] = probe.ids;
  await assert.rejects(db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [a]));
  await assert.rejects(db.run("INSERT INTO identities VALUES ($1,'persona',false)", [a]));
  await assert.rejects(db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [a, owner]));
  assert.equal((await store.check(a, 'anuncios', 'leer', X)).permitido, true);
  assert.equal((await store.check(a, 'tableros', 'leer', X)).permitido, true);
  for (const [id, app, action, client] of [[a, 'anuncios', 'leer', Y], [b, 'anuncios', 'leer', X],
    [a, 'anuncios', 'editar', X], [a, 'mcp', 'leer', null]]) assert.equal((await store.check(id, app, action, client)).permitido, false);
  assert.deepEqual((await store.clients(a, 'anuncios', 'leer')).clientes, [X]);
  assert.deepEqual((await store.clients(b, 'anuncios', 'leer')).clientes, []);
  assert.deepEqual((await store.read({ can_manage_roles: true })).body.exceptions, {});
  const attempted = await store.update({ id: owner, can_manage_roles: true }, { version: 2,
    changes: [{ kind: 'persona', user_id: a, app: 'anuncios', action: 'leer', clients: null }] }, async () => ({ can_manage_roles: true }));
  assert.equal(attempted.status, 400);

  const token = 'x'.repeat(32), mcp = 'y'.repeat(32);
  const services = parseServices(JSON.stringify({ anuncios: { token_sha256: tokenHash(token), apps: ['anuncios'] },
    mcp: { token_sha256: tokenHash(mcp), apps: ['*'] } }));
  const permissions = createPermissionsService({ store, services, isProxy: () => true });
  const sessions = new SessionStore({ db, key }), keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test' });
  const identity = createIdentityHandler({ sessions, signer, authenticate: () => { throw new Error('it must not use the login'); },
    isInternalRequest: () => true, revalidate: session => probePerson(db, session).then(Boolean) });
  const server = createServer(async (req, res) => { if (await identity(req, res) || await permissions(req, res)) return; res.writeHead(404).end(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const request = (path, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers });
  const headers = { cookie: `__Host-nexo=${probe.sessions[0].cookie}`, 'x-oiksys-module': 'anuncios',
    'x-forwarded-method': 'GET', 'x-forwarded-uri': probe.paths[0] };
  let res = await request('/internal/auth/v1/verify', headers);
  assert.equal(res.status, 204);
  const assertion = res.headers.get('x-oiksys-identity');
  assert.equal(signer.verify(assertion).sub, a);
  assert.equal((await request('/internal/identity/v1/me', { 'x-oiksys-identity': assertion })).status, 200);
  for (const change of [{ 'x-forwarded-method': 'POST' }, { 'x-oiksys-module': 'tableros', 'x-forwarded-uri': '/tableros/datos/anuncios.json' },
    { 'x-forwarded-uri': '/api/anuncios/v1/clients/' + Y + '/series' }])
    assert.equal((await request('/internal/auth/v1/verify', { ...headers, ...change })).status, 401);
  const query = `?persona=${a}&app=anuncios&accion=leer&cliente=${X}`;
  assert.equal((await request('/internal/permisos/v1/comprobar' + query, { authorization: `Bearer ${token}` })).status, 200);
  assert.equal((await request('/internal/permisos/v1/comprobar' + query, { authorization: `Bearer ${mcp}` })).status, 404);
  assert.equal((await request('/internal/permisos/v1/personas/' + a, { authorization: `Bearer ${mcp}` })).status, 404);
  await endProbe({ db, probe });
  assert.equal((await request('/internal/identity/v1/me', { 'x-oiksys-identity': assertion })).status, 401);
  assert.equal(await sessions.get(probe.sessions[0].cookie), null);
  assert.equal((await db.query('SELECT count(*)::int n FROM permisos_persona'))[0].n, 0);
  // The snapshot that /me gave is withdrawn with the probe; the audit is kept.
  for (const table of ['identity_snapshots', 'sessions', 'sonda_sesiones', 'sonda_principales'])
    assert.equal((await db.query(`SELECT count(*)::int n FROM ${table}`))[0].n, 0, table);
  assert.ok((await db.query("SELECT count(*)::int n FROM oiksys_identity_audit WHERE actor='sonda'"))[0].n > 0);
});

test('the BFF does not accept the synthetic session outside forward_auth, and its expiry withdraws the access', async t => {
  const { createBffServer } = await import('../src/server.mjs');
  const db = await testDb(t), key = randomBytes(32);
  let time = Date.now();
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Sintético','active',1,0,0)", [X]);
  const probe = await startProbe({ db, key, module: 'tableros', client: X, file: 'imagen.png', now: () => time });
  const bff = createBffServer({ key, secret: 's'.repeat(40), ownerIds: [owner], matrix, workspace: 'test',
    dist: new URL('../public/', import.meta.url).pathname }, { db, now: () => time, fetchImpl: async () => new Response('', { status: 503 }) });
  bff.listen(0, '127.0.0.1'); await once(bff, 'listening');
  t.after(() => { bff.closeAllConnections(); bff.close(); });
  const cookie = `__Host-nexo=${probe.sessions[0].cookie}`;
  for (const path of ['/auth/session', '/api/admin/permisos', '/auth/logout', '/shell/', '/profile-model.js']) {
    const response = await fetch(`http://127.0.0.1:${bff.address().port}${path}`, { headers: { cookie }, redirect: 'manual' });
    assert.equal(response.status, 401, path);
  }
  time += 131_000;
  assert.equal(await probePerson(db, probe.sessions[0], time), null);
  const later = await startProbe({ db, key, module: 'anuncios', client: X, now: () => time });
  assert.equal((await db.query('SELECT count(*)::int n FROM sonda_principales'))[0].n, 2);
  assert.equal(await bff.sessionStore.get(probe.sessions[0].cookie), null);
  await removeAllProbes({ db, key, now: () => time });
  assert.equal((await db.query('SELECT count(*)::int n FROM sonda_principales'))[0].n, 0);
  assert.equal(await bff.sessionStore.get(later.sessions[0].cookie), null);
});


test('the filter requires a client and accepts neither shadow results nor extra permissions', () => {
  const ads = { clients: [{ oiksys_id: X }] }, empty = { clients: [] };
  assert.equal(filteredCorrectly('anuncios', X, ads, empty), true);
  assert.equal(filteredCorrectly('anuncios', X, { clients: [{ oiksys_id: X }, { oiksys_id: Y }] }, empty), false);
  assert.equal(filteredCorrectly('anuncios', X, ads, ads), false);
  const board = { permisos: 'panel', anuncios: [{ cliente: X }] }, none = { permisos: 'panel', anuncios: [] };
  assert.equal(filteredCorrectly('tableros', X, board, none), true);
  assert.equal(filteredCorrectly('tableros', X, { ...board, permisos: 'sombra' }, none), false);
  assert.equal(filteredCorrectly('tableros', X, board, board), false);
});


test('tool probe grants only the verified tool, isolates sessions and removes abandoned grants', async t => {
  const key = randomBytes(32), { server, toolsRoot, request } = await bff(t, { key });
  const db = server.db, registry = new PublishedTools({ dir: toolsRoot, db });
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Synthetic','active',1,0,0)", [X]);
  await publishTool(toolsRoot, toolManifest('probe-tool'));
  await publishTool(toolsRoot, toolManifest('other-tool'));
  const active = await registry.active('probe-tool');
  const probe = await startProbe({ db, key, module: 'herramienta', client: X, file: 'probe-tool', registry });
  const [a, b] = probe.ids, [sa, sb] = probe.sessions;
  const roles = new RoleStore(db, matrix, [owner]), permissions = new PermissionsStore(db, matrix, roles);
  assert.equal(await permissions.mayUseTool(a, active.manifest.id), true);
  assert.equal(await permissions.mayUseTool(b, active.manifest.id), false);
  assert.equal((await db.query('SELECT count(*)::int n FROM permisos_persona WHERE user_id=ANY($1)', [[a,b]]))[0].n, 0);
  assert.equal((await permissions.read({ can_manage_roles: true }, registry)).body.herramientas_personas[a], undefined);
  assert.equal((await request('/m/probe-tool/')).status, 302);
  assert.equal((await request('/api/herramientas/v1')).status, 401);
  assert.equal((await request('/m/probe-tool/', sa.cookie)).status, 200);
  assert.equal((await request('/m/probe-tool/', sb.cookie)).status, 404);
  assert.equal((await request('/m/probe-tool/assets/app-AbCd1234.js')).status, 200);
  const menuA = await (await request('/api/herramientas/v1', sa.cookie)).json();
  const menuB = await (await request('/api/herramientas/v1', sb.cookie)).json();
  assert.equal(filteredCorrectly('herramienta', 'probe-tool', menuA, menuB), true);
  for (const path of ['/auth/session', '/api/admin/permisos', '/m/other-tool/', '/m/probe-tool/index.html', '/api/herramientas/v1?x=1'])
    assert.equal((await request(path, sa.cookie)).status, 401, path);
  assert.equal((await request('/m/probe-tool/', sa.cookie, { method: 'POST' })).status, 401);
  await db.run("INSERT INTO legacy_tool_person_grants VALUES ($1,'probe-tool',true,'test',0)", [b]);
  assert.equal(await permissions.mayUseTool(b, active.manifest.id), false);
  await db.run("DELETE FROM legacy_tool_person_grants WHERE user_id=$1", [b]);
  await removeAllProbes({ db, key });
  for (const table of ['permisos_herramientas_persona', 'sonda_sesiones', 'sonda_principales'])
    assert.equal((await db.query(`SELECT count(*)::int n FROM ${table}`))[0].n, 0, table);
  assert.equal(await server.sessionStore.get(sa.cookie), null);
  assert.equal((await db.query("SELECT count(*)::int n FROM permisos_audit WHERE actor_id='sonda' AND action='usar'"))[0].n, 2);
  await assert.rejects(startProbe({ db, key, module: 'herramienta', client: X, file: 'unknown', registry }));
  await db.run("UPDATE tool_registry SET state='retired' WHERE id=$1", [active.manifest.id]);
  await assert.rejects(startProbe({ db, key, module: 'herramienta', client: X, file: 'probe-tool', registry }));
});


test('invalidated tool probes never revoke OAuth tokens and retirar cleans old synthetic queue entries', async t => {
  const key = randomBytes(32), { server, toolsRoot, request } = await bff(t, { key });
  const db = server.db, registry = new PublishedTools({ dir: toolsRoot, db });
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Synthetic','active',1,0,0)", [X]);
  await publishTool(toolsRoot, toolManifest('probe-tool'));
  const tool = await registry.active('probe-tool');
  const probe = await startProbe({ db, key, module: 'herramienta', client: X, file: 'probe-tool', registry });
  await registry.registry.retire(tool.manifest.id);
  assert.equal((await request('/api/herramientas/v1', probe.sessions[0].cookie)).status, 401);
  assert.equal((await db.query('SELECT count(*)::int n FROM revocations'))[0].n, 0);
  const syntheticId = 'revoke:old-synthetic', realId = 'revoke:real';
  const store = server.sessionStore;
  await db.run('INSERT INTO revocations (id,tokens) VALUES ($1,$2)', [syntheticId, store.encrypt(probe.sessions[0].tokens, syntheticId)]);
  await server.flushRevocations();
  assert.equal((await db.query('SELECT count(*)::int n FROM revocations'))[0].n, 0);
  await db.run('INSERT INTO revocations (id,tokens) VALUES ($1,$2)', [syntheticId, store.encrypt(probe.sessions[0].tokens, syntheticId)]);
  await db.run('INSERT INTO revocations (id,tokens) VALUES ($1,$2)', [realId, store.encrypt({ refresh_token: 'synthetic-test-token' }, realId)]);
  await removeAllProbes({ db, key });
  assert.deepEqual((await db.query('SELECT id FROM revocations')).map(row => row.id), [realId]);
  for (const table of ['permisos_herramientas_persona', 'sessions', 'sonda_sesiones', 'sonda_principales'])
    assert.equal((await db.query(`SELECT count(*)::int n FROM ${table}`))[0].n, 0, table);
  assert.equal(await server.sessionStore.get(probe.sessions[1].cookie), null);
});
