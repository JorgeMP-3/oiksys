// Synthetic people, clients and projects exercise all four visibility rules with a fake Plane /me.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createBffServer } from '../src/server.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';

const PATH = '/api/bff/v1/my-clients';
const OWNER = '00000000-0000-4000-8000-000000000001', ANA = '00000000-0000-4000-8000-000000000002';
const BEA = '00000000-0000-4000-8000-000000000003', GUEST = '00000000-0000-4000-8000-000000000004';
const P = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));

// Clients: ads (linked to P1), crm (P2), plane (P3), none (P4), archived (P5), moved (P6 earlier, P7 now), bare (no link).
async function bff(t, more = {}) {
  const db = await testDb(t), tokens = new Map(), projects = new Map(), now = Date.parse('2026-11-12T10:00:00Z');
  const plane = { calls: 0 };
  const server = createBffServer({ key: randomBytes(32), secret: 's'.repeat(40), ownerIds: [OWNER], matrix, workspace: 'demo',
    dist: await tempDir(t, 'my-clients-bff-'), ...more },
  { db, now: () => now, fetchImpl: async (_url, options) => {
    plane.calls++;
    const id = tokens.get(options.headers.authorization.slice(7));
    return Response.json({ schema_version: 'nexo-me.v1', user: { id, display_name: 'Persona' },
      workspace: { slug: 'demo', role: id === GUEST ? 5 : 15 }, projects: (projects.get(id) ?? []).map(p => ({ id: p, name: 'X', identifier: 'X', role: 15 })) });
  } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  for (const id of [OWNER, ANA, BEA]) await server.roleStore.seen({ id, display_name: 'Persona', is_guest: false });
  for (const id of [ANA, BEA]) await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [id, OWNER]);
  const registry = new ClientRegistry(db, () => now), ok = async () => true, c = {};
  for (const [key, name, project] of [['ads', 'Ads', P(1)], ['crm', 'Crm', P(2)], ['plane', 'Plane', P(3)], ['none', 'None', P(4)],
    ['archived', 'Archived', P(5)], ['moved', 'Moved', P(6)], ['bare', 'Bare', undefined]])
    c[key] = (await registry.create(OWNER, { name, ...(project ? { plane_project_id: project } : {}) }, ok)).id;
  await registry.update(OWNER, c.moved, { version: 1, plane_project_id: P(7) }, ok);
  await registry.update(OWNER, c.archived, { version: 1, state: 'archived' }, ok);
  const store = server.permisosStore, owner = { id: OWNER, is_owner: true, role: 'admin', can_manage_roles: true };
  const authorized = tx => server.roleStore.effective({ id: OWNER, is_guest: false }, tx);
  async function grant(user, app, clients) {
    const { version } = (await store.read(owner)).body;
    assert.equal((await store.update(owner, { version, changes: [{ kind: 'persona', user_id: user, app, action: 'leer', clients }] }, authorized)).status, 200);
  }
  // Nothing from the role template: every person starts with no Ads and no CRM.
  for (const id of [ANA, BEA]) for (const app of ['anuncios', 'crm']) await grant(id, app, []);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function as(id, path = PATH, init = {}) {
    const token = randomUUID(); tokens.set(token, id);
    const session = await server.sessionStore.create({ access_token: token, refresh_token: 'r', expires_at: now + 3600000, scope: 'nexo', user: { id } });
    return fetch(base + path, { ...init, headers: { cookie: `__Host-nexo=${session.cookie}` } });
  }
  const list = async id => { const r = await as(id); assert.equal(r.status, 200, await r.clone().text()); return (await r.json()).clients; };
  return { db, server, base, as, list, grant, projects, plane, tokens, c, now };
}

test('the search finds the clients of the list and no other, with who to call there, also by the project of Plane alone', async t => {
  const f = await bff(t, { search: true }), { c } = f;
  for (const [n, client] of [c.plane, c.none].entries()) await f.db.run("INSERT INTO oiksys_client_contacts (id, client_id, version, name, role, phone, created_at, person, at) VALUES ($1, $2, 1, 'Inés Prado', NULL, NULL, 0, $3, 0)",
    [`a9e0c1a0-0000-4000-8000-00000000000${n}`, client, OWNER]);
  const found = async (words) => (await (await f.as(ANA, '/api/bff/v1/buscar?fuentes=clientes,contactos&q=' + encodeURIComponent(words))).json()).fuentes.map(one => [one.estado, one.resultados.map(({ url }) => url)]);
  const page = '/next/clientes/?cliente=';
  await f.grant(ANA, 'clientes', []); f.projects.set(ANA, [P(3)]);
  assert.deepEqual([await found('plane'), await found('ines')], [[['ok', [page + c.plane]], ['ok', [`${page}${c.plane}&contacto=a9e0c1a0-0000-4000-8000-000000000000`]]], [['ok', []], ['ok', [`${page}${c.plane}&contacto=a9e0c1a0-0000-4000-8000-000000000000`]]]]);
  f.projects.set(ANA, []);
  assert.deepEqual([await found('plane'), await found('ines')], [[['ok', []], ['ok', []]], [['ok', []], ['ok', []]]], 'out of the project, neither');
  await f.grant(ANA, 'clientes', [c.crm, c.ads]); await f.grant(ANA, 'anuncios', [c.ads]);
  assert.deepEqual([(await found('crm'))[0], (await found('ads'))[0]], [['ok', [page + c.crm]], ['ok', ['/anuncios/?cliente=' + c.ads]]], 'with Ads on it, it opens there');
});

test('my clients: each rule alone lists a client, nothing else does, and two people get different lists', async t => {
  const f = await bff(t), { c } = f;
  assert.deepEqual(await f.list(ANA), [], 'no rule, no client');
  await f.grant(ANA, 'anuncios', [c.ads]);
  assert.deepEqual(await f.list(ANA), [], 'an application by itself reaches no client: the list «Clientes» is its limit');
  await f.grant(ANA, 'clientes', [c.ads]);
  assert.deepEqual(await f.list(ANA), [{ id: c.ads, name: 'Ads', plane_project_id: null }], 'only Ads · read');
  await f.grant(ANA, 'anuncios', []); await f.grant(ANA, 'crm', [c.crm]); await f.grant(ANA, 'clientes', [c.crm]);
  assert.deepEqual(await f.list(ANA), [{ id: c.crm, name: 'Crm', plane_project_id: null }], 'only CRM · read');
  await f.grant(ANA, 'crm', []); await f.grant(ANA, 'clientes', []); f.projects.set(ANA, [P(3)]);
  assert.deepEqual(await f.list(ANA), [{ id: c.plane, name: 'Plane', plane_project_id: P(3) }], 'only membership of the linked project');
  // Ana: Ads on ads, CRM on crm, member of P3. Bea: CRM on none only.
  await f.grant(ANA, 'anuncios', [c.ads]); await f.grant(ANA, 'crm', [c.crm]); await f.grant(BEA, 'crm', [c.none]);
  await f.grant(ANA, 'clientes', [c.ads, c.crm]); await f.grant(BEA, 'clientes', [c.none]);
  assert.deepEqual((await f.list(ANA)).map(x => x.id).sort(), [c.ads, c.crm, c.plane].sort());
  assert.deepEqual(await f.list(BEA), [{ id: c.none, name: 'None', plane_project_id: null }]);
  // Taken out of the list, the client goes from the application that still names it. The project of Plane is another source.
  await f.grant(ANA, 'clientes', [c.ads]);
  assert.deepEqual((await f.list(ANA)).map(x => x.id).sort(), [c.ads, c.plane].sort());
  await f.grant(ANA, 'clientes', [c.ads, c.crm]);
  // Grants on another app do not list a client.
  await f.grant(BEA, 'crm', []); await f.grant(BEA, 'clientes', []);
  const { version } = (await f.server.permisosStore.read({ id: OWNER, is_owner: true, role: 'admin', can_manage_roles: true })).body;
  await f.server.permisosStore.update({ id: OWNER, is_owner: true, role: 'admin', can_manage_roles: true }, { version, changes: [
    { kind: 'persona', user_id: BEA, app: 'tableros', action: 'leer', clients: '*' }, { kind: 'persona', user_id: BEA, app: 'plane', action: 'leer', clients: '*' },
    { kind: 'persona', user_id: BEA, app: 'anuncios', action: 'editar', clients: '*' }] }, tx => f.server.roleStore.effective({ id: OWNER, is_guest: false }, tx));
  assert.deepEqual(await f.list(BEA), [], 'Tableros, Plane panel or Ads · edit list nothing');
  // «All» in the panel lists every active client, still with no project ID without membership.
  await f.grant(BEA, 'anuncios', '*'); await f.grant(BEA, 'clientes', '*');
  const all = await f.list(BEA);
  assert.deepEqual(all.map(x => x.name), ['Ads', 'Bare', 'Crm', 'Moved', 'None', 'Plane']);
  assert.ok(all.every(x => x.plane_project_id === null));
});

test('a client of the list alone is added without disclosing its project or granting any application access', async t => {
  const { c, grant, list, as, projects } = await bff(t);
  projects.set(ANA, [P(3)]);
  await grant(ANA, 'clientes', [c.ads, c.crm]);
  await grant(ANA, 'crm', [c.crm]);
  await grant(ANA, 'anuncios', [c.ads]);
  const before = await list(ANA);
  await grant(ANA, 'clientes', [c.moved, c.ads, c.crm, c.archived]);
  await grant(BEA, 'clientes', [c.bare]);
  const after = await list(ANA);
  assert.deepEqual(after.map(row => row.name), ['Ads', 'Crm', 'Moved', 'Plane']);
  assert.deepEqual(after.filter(row => row.id !== c.moved), before, 'the clients of the applications stay as they were');
  assert.deepEqual(after.find(row => row.id === c.moved), { id: c.moved, name: 'Moved', plane_project_id: null, directory_only: true });
  assert.deepEqual(await list(BEA), [{ id: c.bare, name: 'Bare', plane_project_id: null, directory_only: true }]);
  assert.deepEqual((await (await as(BEA, '/api/bff/v1/clientes')).json()).clients, [], 'the Ads capability stays separate');
  const { apps } = await (await as(BEA, '/api/bff/v1/my-permissions')).json();
  assert.deepEqual(apps.find(app => app.id === 'clientes').actions, {
    leer: { all: false, clients: [c.bare] }, editar: { all: false, clients: [] }, borrar: { all: false, clients: [] }
  });
  // `mcp`: what the team has from the start, which reaches no client and no application by itself.
  assert.ok(apps.filter(app => !['clientes', 'mcp'].includes(app.id)).every(app => !app.actions.leer.all && !app.actions.leer.clients.length));
  await grant(ANA, 'clientes', []);
  assert.deepEqual((await list(ANA)).map(row => row.name), ['Plane'], 'without the list, no application reaches a client; the project of Plane is another source');
});

test('my clients: plane_project_id only with membership of the current link, never through plane_history', async t => {
  const f = await bff(t), { c } = f;
  await f.grant(ANA, 'clientes', [c.ads, c.moved, c.crm]);
  await f.grant(ANA, 'anuncios', [c.ads, c.moved]); await f.grant(ANA, 'crm', [c.crm]);
  assert.deepEqual(await f.list(ANA), [
    { id: c.ads, name: 'Ads', plane_project_id: null }, { id: c.crm, name: 'Crm', plane_project_id: null },
    { id: c.moved, name: 'Moved', plane_project_id: null }], 'Ads or CRM never reveal the project');
  f.projects.set(ANA, [P(1), P(2)]);
  assert.deepEqual((await f.list(ANA)).map(x => [x.name, x.plane_project_id]), [['Ads', P(1)], ['Crm', P(2)], ['Moved', null]]);
  // Membership of a project that is only in plane_history: neither a listing nor an ID.
  f.projects.set(ANA, [P(6)]); for (const app of ['anuncios', 'crm', 'clientes']) await f.grant(ANA, app, []);
  assert.deepEqual(await f.list(ANA), []);
  f.projects.set(ANA, [P(6), P(7)]);
  assert.deepEqual(await f.list(ANA), [{ id: c.moved, name: 'Moved', plane_project_id: P(7) }]);
  // A project of no client lists nothing; a client without a link is never listed by membership.
  f.projects.set(ANA, [P(9)]);
  assert.deepEqual(await f.list(ANA), []);
});

test('my clients: an inactive client is never listed, by any rule', async t => {
  const f = await bff(t), { c } = f;
  await f.grant(ANA, 'clientes', '*');
  await f.grant(ANA, 'anuncios', '*'); await f.grant(ANA, 'crm', [c.archived]); f.projects.set(ANA, [P(5)]);
  assert.ok(!(await f.list(ANA)).some(x => x.id === c.archived));
  await f.grant(ANA, 'anuncios', [c.archived]); await f.grant(ANA, 'clientes', [c.archived]);
  assert.deepEqual(await f.list(ANA), []);
});

test('my clients: 401, 403 guest, probe session refused, 400 with a parameter, 405 another method', async t => {
  const f = await bff(t);
  assert.equal((await fetch(f.base + PATH)).status, 401);
  assert.equal((await f.as(GUEST)).status, 403);
  assert.equal((await f.as(ANA, `${PATH}?x=1`)).status, 400);
  assert.equal((await f.as(ANA, `${PATH}?`)).status, 200, 'an empty query string is no parameter');
  assert.equal((await f.as(ANA, PATH, { method: 'HEAD' })).status, 405);
  // A write passes the CSRF check first, then meets 405.
  const token = randomUUID(); f.tokens.set(token, ANA);
  const session = await f.server.sessionStore.create({ access_token: token, refresh_token: 'r', expires_at: f.now + 3600000, scope: 'nexo', user: { id: ANA } });
  const cookie = `__Host-nexo=${session.cookie}`;
  const { csrf_token } = await (await fetch(f.base + '/auth/session', { headers: { cookie } })).json();
  for (const method of ['POST', 'PUT', 'DELETE'])
    assert.equal((await fetch(f.base + PATH, { method, headers: { cookie, origin: 'https://oiksys.example', 'x-csrf-token': csrf_token } })).status, 405, method);
  // A tool-probe session never reaches this read: the probe gate answers before any route.
  const probe = await f.server.sessionStore.create({ provider: 'sonda', user: { id: ANA }, module: 'herramienta', paths: [PATH, '/api/herramientas/v1'], file: 'x', toolId: null });
  assert.equal((await fetch(f.base + PATH, { headers: { cookie: `__Host-nexo=${probe.cookie}` } })).status, 401);
});

test('my clients: 503 when any reading fails, never a partial list', async t => {
  const f = await bff(t), { c } = f, store = f.server.permisosStore, clients = store.clients.bind(store);
  await f.grant(ANA, 'clientes', [c.ads, c.crm]);
  await f.grant(ANA, 'anuncios', [c.ads]); await f.grant(ANA, 'crm', [c.crm]); f.projects.set(ANA, [P(3)]);
  assert.equal((await f.list(ANA)).length, 3);
  for (const failing of ['anuncios', 'crm', 'clientes']) {
    store.clients = async (id, app, action, tx) => { if (app === failing) throw new Error('unreadable'); return clients(id, app, action, tx); };
    const r = await f.as(ANA);
    assert.equal(r.status, 503, failing); assert.doesNotMatch(await r.text(), /cl_/);
  }
  store.clients = clients;
  assert.equal((await f.list(ANA)).length, 3);
  await f.db.run('ALTER TABLE oiksys_client_plane_links RENAME TO oiksys_client_plane_links_unreadable');
  const r = await f.as(ANA);
  assert.equal(r.status, 503, 'registry'); assert.doesNotMatch(await r.text(), /cl_/);
  await f.db.run('ALTER TABLE oiksys_client_plane_links_unreadable RENAME TO oiksys_client_plane_links');
  assert.equal((await f.list(ANA)).length, 3);
  // A scope that comes back malformed is a failure too.
  store.clients = async (id, app, action, tx) => app === 'crm' ? { todos: false, clientes: ['not-a-client'] } : clients(id, app, action, tx);
  assert.equal((await f.as(ANA)).status, 503);
});

test('one permission that cannot be read is a no, and the rest of what its person has goes on', async t => {
  const f = await bff(t, { search: true }), { c } = f, own = '/api/bff/v1/my-permissions', broken = '["not-a-client"]';
  const spoil = (table, column, who, app) => f.db.run(`INSERT INTO ${table} VALUES ($1,$2,'leer',$3,$4,0) ON CONFLICT (${column},app,action) DO UPDATE SET clients=excluded.clients`, [who, app, broken, OWNER]);
  const names = async () => (await f.list(ANA)).map(one => [one.name, one.directory_only === true]);
  const may = async app => { const r = await f.as(ANA, own); assert.equal(r.status, 200); return (await r.json()).apps.find(one => one.id === app).actions.leer.clients; };
  await f.grant(ANA, 'clientes', [c.ads, c.crm]); await f.grant(ANA, 'anuncios', [c.ads]); await f.grant(ANA, 'crm', [c.crm]);
  assert.deepEqual(await names(), [['Ads', false], ['Crm', false]]);
  // Of an application of which the list says nothing, of one of which it does, and of their role.
  await spoil('permisos_persona', 'user_id', ANA, 'plane'); await spoil('permisos_rol', 'role', 'paid', 'tableros');
  assert.deepEqual(await names(), [['Ads', false], ['Crm', false]]);
  await spoil('permisos_persona', 'user_id', ANA, 'crm');
  assert.deepEqual([await names(), await may('crm'), await may('anuncios')], [[['Ads', false], ['Crm', true]], [], [c.ads]]);
  const found = async (id, words) => (await (await f.as(id, '/api/bff/v1/buscar?q=' + words)).json()).fuentes.find(one => one.fuente === 'clientes');
  assert.deepEqual((await found(ANA, 'crm')).resultados.map(one => one.titulo), ['Crm']);
  // Administración says which ones, of whom.
  const store = f.server.permisosStore, owner = { id: OWNER, is_owner: true, role: 'admin', can_manage_roles: true };
  assert.deepEqual((await store.read(owner)).body.invalid.map(one => [one.user_id ?? one.role, one.app]).sort(), [[ANA, 'crm'], [ANA, 'plane'], ['paid', 'tableros']]);
  // Their list of clients is the limit of all: without it nobody knows whom they see, and an empty list would say that nobody.
  await spoil('permisos_persona', 'user_id', ANA, 'clientes');
  for (const path of [PATH, own]) { const r = await f.as(ANA, path); assert.equal(r.status, 503, path); assert.doesNotMatch(await r.text(), /cl_/); }
  assert.equal((await found(ANA, 'crm')).estado, 'error');
  assert.equal((await f.as(BEA)).status, 200, 'nobody else notices');
  await f.grant(ANA, 'clientes', [c.crm]);
  assert.deepEqual(await names(), [['Crm', true]]);
  // The one of the role, which is the one that counts for whoever has none of their own.
  await f.grant(ANA, 'clientes', null); await spoil('permisos_rol', 'role', 'paid', 'clientes');
  assert.equal((await f.as(ANA)).status, 503);
});

test('my clients: ordered by lowered name by code point, then by id', async t => {
  const f = await bff(t), registry = new ClientRegistry(f.db, () => f.now), ok = async () => true;
  const ids = [];
  for (const name of ['Zeta', 'álava', 'Alava', 'alava', 'ALAVA', 'Ñora', 'nora'])
    ids.push({ name, id: (await registry.create(OWNER, { name }, ok)).id });
  await f.grant(ANA, 'clientes', '*'); await f.grant(ANA, 'crm', ids.map(x => x.id));
  const got = (await f.list(ANA)).filter(x => ids.some(y => y.id === x.id));
  const key = x => x.name.toLocaleLowerCase('es');
  const alava = ids.filter(x => key(x) === 'alava').map(x => x.id).sort();
  assert.deepEqual(got.map(x => x.id), [...alava, ids.find(x => x.name === 'nora').id, ids.find(x => x.name === 'Zeta').id,
    ids.find(x => x.name === 'álava').id, ids.find(x => x.name === 'Ñora').id]);
});

test('my clients: private, no-store; schema_version; only id, name and plane_project_id', async t => {
  const f = await bff(t), { c } = f;
  await f.grant(ANA, 'clientes', [c.ads]); await f.grant(ANA, 'anuncios', [c.ads]); f.projects.set(ANA, [P(1)]);
  const r = await f.as(ANA);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const body = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ['clients', 'plane_membership_known', 'schema_version']);
  assert.equal(body.schema_version, 'oiksys.bff-my-clients.v1');
  assert.equal(body.plane_membership_known, true, 'a Plane session: its projects came from Plane in this request');
  assert.deepEqual(body.clients, [{ id: c.ads, name: 'Ads', plane_project_id: P(1) }]);
  for (const client of body.clients) assert.deepEqual(Object.keys(client).sort(), ['id', 'name', 'plane_project_id']);
  assert.doesNotMatch(JSON.stringify(body), new RegExp(`${ANA}|${OWNER}|${P(6)}`));
});

test('client sharing separates the last known Plane project from the directory grant', async t => {
  const f = await bff(t, { clientsPanel: '1' }), client = f.c.moved, path = '/api/bff/v1/clients/' + client + '/sharing';
  const person = async () => {
    const response = await f.as(OWNER, path);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(!JSON.stringify(body).includes(P(7)));
    return body.people.find(row => row.id === ANA);
  };
  await f.grant(OWNER, 'clientes', [client]);
  await f.grant(ANA, 'clientes', []);
  await f.grant(ANA, 'crm', [P(6)]);
  f.projects.set(ANA, [P(6)]);
  await f.list(ANA);
  assert.equal((await person()).in_plane_project, false, 'a previous project does not show the card');
  f.projects.set(ANA, [P(7)]);
  assert.ok((await f.list(ANA)).some(row => row.id === client));
  const before = await person();
  assert.equal(before.sees, false);
  assert.equal(before.in_plane_project, true);
  assert.deepEqual(before.opens.map(app => app.id), ['crm'], 'the permission bridge includes historical projects');
  await f.grant(ANA, 'clientes', [client]);
  assert.equal((await person()).sees, true);
  await f.grant(ANA, 'clientes', []);
  const after = await person();
  assert.equal(after.sees, false);
  assert.equal(after.in_plane_project, true);
  assert.ok((await f.list(ANA)).some(row => row.id === client));
  f.projects.set(ANA, []);
  await f.list(ANA);
  assert.equal((await person()).in_plane_project, false);
});
