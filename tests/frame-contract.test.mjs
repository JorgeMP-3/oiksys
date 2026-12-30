// The frame's BFF reads, against a real BFF and PGlite with a synthetic Plane.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { bff, publishTool, toolManifest, ANA, GUEST, OWNER } from '../test-support/tools.mjs';
import { handleProfile } from '../src/profile.mjs';
import { createBffServer } from '../src/server.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { WhatsAppBindings } from '../src/whatsapp-bindings.mjs';

const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url)));
const keys = (value, expected) => assert.deepEqual(Object.keys(value).sort(), [...expected].sort());
const types = (value, fields) => { for (const [key, type] of Object.entries(fields)) assert.equal(typeof value[key], type, key); };
const success = async (response, status = 200) => { assert.equal(response.status, status); return response.json(); };

function checkSession(value, isGuest, search = !isGuest) {
  keys(value, ['authenticated', 'user', 'workspace', 'csrf_token', 'client_access', 'plane_connected', 'plane_connectable', 'login_propio', 'capabilities', ...(search ? ['search'] : [])]);
  types(value, { authenticated: 'boolean', csrf_token: 'string', client_access: 'boolean', plane_connected: 'boolean', plane_connectable: 'boolean', login_propio: 'boolean' });
  if (search) assert.equal(value.search, true);
  keys(value.user, ['id', 'display_name', 'plane_role', 'is_guest', 'projects', 'role', 'is_owner', 'can_manage_roles']);
  types(value.user, { id: 'string', display_name: 'string', is_guest: 'boolean', role: 'string', is_owner: 'boolean', can_manage_roles: 'boolean' });
  assert.ok(value.user.plane_role === null || typeof value.user.plane_role === 'number');
  assert.equal(value.user.is_guest, isGuest); assert.ok(Array.isArray(value.user.projects));
  keys(value.workspace, ['slug']); types(value.workspace, { slug: 'string' });
  keys(value.capabilities, ['invitations', 'format_approvals', 'eventos_avisos', 'herramientas']);
  types(value.capabilities, { invitations: 'boolean', format_approvals: 'boolean', eventos_avisos: 'boolean', herramientas: 'boolean' });
}

function checkMatrix(body) {
  keys(body, ['version', 'note', 'sections', 'departments', 'roles', 'administrators', 'departmentLabels', 'areas', 'menuLabels']);
  assert.deepEqual(body.menuLabels, { Planificador: 'Plan', Estudio: 'Piezas', 'Paid Media': 'Resumen' });
  assert.deepEqual(body.administrators, ['admin', 'management', 'administration']);
  assert.deepEqual(body.departmentLabels, { agile: 'Agile', management: 'Gerencia' });
  assert.deepEqual(body.areas, [
    { id: 'studio', label: 'Estudio', entries: ['studio', 'webs'] },
    { id: 'paid', label: 'Paid Media', entries: ['paid', 'ads', 'boards', 'results', 'crm'] },
  ]);
  types(body, { version: 'number', note: 'string' });
  assert.ok(Array.isArray(body.sections)); assert.ok(Array.isArray(body.roles)); assert.ok(Array.isArray(body.departments));
  assert.ok(body.departments.every(value => typeof value === 'string'));
  assert.ok(body.sections.length && body.roles.length);
  for (const section of body.sections) {
    const module = ['ads', 'boards', 'crm', 'administration'].includes(section.id);
    keys(section, ['id', 'label', 'group', 'status', 'description', 'icon', ...(module ? ['href', 'health'] : []), ...(section.id === 'ads' ? ['preferences'] : [])]);
    types(section, { id: 'string', label: 'string', group: 'string', status: 'string', description: 'string', icon: 'string' });
    if (module) types(section, { href: 'string', health: 'string' });
    if (section.id === 'ads') { keys(section.preferences, ['label', 'href']); types(section.preferences, { label: 'string', href: 'string' }); }
  }
  for (const role of body.roles) {
    keys(role, ['id', 'label', ...(role.id === 'client' ? [] : ['menu']), 'access', ...(!['admin', 'management'].includes(role.id) ? ['partial'] : [])]);
    types(role, { id: 'string', label: 'string' }); assert.ok((role.menu ?? []).every(entry => typeof entry === 'string'));
    keys(role.access, ['home', 'plan', 'results', 'ads', 'boards', 'crm', 'team', 'accounts', 'studio', 'paid', 'agile', 'administration', 'webs']);
    for (const value of Object.values(role.access)) assert.equal(typeof value, 'string');
  }
}

function checkProfile(body) {
  keys(body, ['profile', 'csrf_token']); types(body, { csrf_token: 'string' });
  const p = body.profile;
  keys(p, ['version', 'status', 'proposed_role', 'proposed_department', 'theme', 'background', 'apps', 'interests', 'block_order', 'dismissed']);
  types(p, { version: 'number', status: 'string', proposed_role: 'string', proposed_department: 'string', theme: 'string', background: 'string' });
  for (const field of ['apps', 'interests', 'dismissed']) assert.ok(Array.isArray(p[field]));
  assert.equal(p.block_order, null);
}

function checkTools(body, menu) {
  keys(body, ['schema_version', menu ? 'herramientas' : 'tools']);
  assert.equal(body.schema_version, menu ? 'oiksys-herramientas.menu.v1' : 'oiksys.bff-my-tools.v1');
  const items = menu ? body.herramientas : body.tools;
  assert.equal(items.length, 1);
  const fields = menu ? ['nombre', 'titulo', 'descripcion', 'ruta'] : ['name', 'title', 'description', 'path'];
  keys(items[0], fields); for (const field of fields) assert.equal(typeof items[0][field], 'string');
}

function checkPermissions(body) {
  keys(body, ['schema_version', 'apps']); assert.equal(body.schema_version, 'oiksys.bff-my-permissions.v1');
  assert.deepEqual(body.apps.map(app => app.id), ['plane', 'anuncios', 'crm', 'tableros', 'mcp', 'reception', 'clientes', 'context']);
  for (const app of body.apps) {
    // `context` comes with its own actions and their names, as an installed application does.
    const own = app.id === 'context';
    keys(app, ['id', 'per_client', 'actions', ...own ? ['label', 'action_labels'] : []]); types(app, { id: 'string', per_client: 'boolean' });
    keys(app.actions, ['leer', 'editar', own ? 'confirmar' : 'borrar']);
    for (const grant of Object.values(app.actions)) {
      keys(grant, ['all', 'clients']); types(grant, { all: 'boolean' });
      assert.ok(Array.isArray(grant.clients)); assert.ok(grant.clients.every(id => typeof id === 'string'));
    }
  }
}

function checkSearch(body) {
  keys(body, ['schema_version', 'fuentes', 'permisos']); assert.equal(body.schema_version, 'oiksys-busqueda.v1'); types(body, { permisos: 'string' });
  assert.deepEqual(body.fuentes.map(x => x.fuente), ['clientes', 'herramientas']);
  for (const source of body.fuentes) {
    keys(source, ['fuente', 'estado', 'resultados']); types(source, { fuente: 'string', estado: 'string' });
    assert.ok(Array.isArray(source.resultados));
  }
  assert.equal(body.fuentes[1].resultados.length, 1);
  const result = body.fuentes[1].resultados[0];
  keys(result, ['tipo', 'id', 'titulo', 'url']); types(result, { tipo: 'string', id: 'string', titulo: 'string', url: 'string' });
}

test('frame reads: success, no session and guest', async t => {
  const f = await bff(t, { search: true, permission: async () => true });
  await writeFile(join(f.dist, 'roles.json'), JSON.stringify(matrix));
  await publishTool(f.toolsRoot, toolManifest('resumen'));
  await handleProfile({ method: 'PUT', userId: ANA, db: f.server.db, body: { status: 'complete', proposed_role: 'studio', proposed_department: 'studio' } });
  await f.server.db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1,$1,'active',0)", [OWNER]);
  const user = await f.signIn(ANA), guest = await f.signIn(GUEST);
  const search = '/api/bff/v1/buscar?q=resumen&fuentes=clientes,herramientas';
  const session = await success(await f.request('/auth/session', user)); checkSession(session, false);
  checkSession(await success(await f.request('/auth/session', guest)), true);
  checkMatrix(await success(await f.request('/roles.json', user)));
  checkMatrix(await success(await f.request('/roles.json', guest)));
  checkProfile(await success(await f.request('/api/profile', user)));
  const guestProfile = await success(await f.request('/api/profile', guest)); keys(guestProfile, ['profile', 'csrf_token']); assert.equal(guestProfile.profile, null); types(guestProfile, { csrf_token: 'string' });
  checkTools(await success(await f.request('/api/herramientas/v1', user)), true);
  assert.deepEqual(await success(await f.request('/api/herramientas/v1', guest)), { schema_version: 'oiksys-herramientas.menu.v1', herramientas: [] });
  checkTools(await success(await f.request('/api/bff/v1/my-tools', user)), false);
  checkPermissions(await success(await f.request('/api/bff/v1/my-permissions', user)));
  const admins = await success(await f.request('/api/bff/v1/administrators', user));
  keys(admins, ['schema_version', 'administrators']); assert.equal(admins.schema_version, 'oiksys.bff-administrators.v1');
  assert.ok(admins.administrators.length); for (const admin of admins.administrators) { keys(admin, ['name']); types(admin, { name: 'string' }); }
  checkSearch(await success(await f.request(search, user)));
  for (const path of ['/auth/session', '/api/profile', '/api/herramientas/v1', '/api/bff/v1/my-tools', '/api/bff/v1/my-permissions', '/api/bff/v1/administrators', search, '/api/whatsapp-binding']) {
    assert.deepEqual(await success(await f.request(path), 401), { error: 'authentication_required' }, path);
  }
  const noRoles = await f.request('/roles.json'); assert.equal(noRoles.status, 401); assert.equal(await noRoles.text(), '');
  for (const path of ['/api/bff/v1/my-tools', '/api/bff/v1/my-permissions', '/api/bff/v1/administrators', search]) {
    assert.deepEqual(await success(await f.request(path, guest), 403), { error: 'forbidden' }, path);
  }
});

test('WhatsApp binding: OIDC person, populated binding, guest and no session', async t => {
  const f = await bff(t);
  const db = f.server.db, issuer = 'https://id.example.invalid/', bindingKey = Buffer.alloc(32, 19);
  const map = new IdentityMap({ db });
  await map.linkPlaneUser(issuer, 'person', ANA, OWNER);
  await map.linkPlaneUser(issuer, 'guest', GUEST, OWNER);
  const store = new WhatsAppBindings(db, bindingKey);
  const enrolled = await store.enroll(ANA, OWNER, '+34123456789', async () => true);
  assert.ok(enrolled);
  assert.equal(await store.confirm(ANA, OWNER, enrolled.binding_id, enrolled.version, async () => true), true);
  const server = createBffServer({ key: randomBytes(32), secret: 'synthetic-' + 's'.repeat(40), ownerIds: [OWNER], matrix,
    workspace: 'demo', dist: f.dist, websDir: join(f.dist, 'webs'), oidc: { signIn: false, client: { issuer } }, whatsappBinding: { key: bindingKey } }, { db });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const session = async (id, subject) => (await server.sessionStore.create({ provider: 'oidc', issuer, subject,
    user: { id }, mfa: true, expires_at: Date.now() + 3600000 })).cookie;
  const read = cookie => fetch(origin + '/api/whatsapp-binding', { headers: cookie ? { cookie: `__Host-nexo=${cookie}` } : {} });
  const body = await success(await read(await session(ANA, 'person')));
  keys(body, ['binding_id', 'state', 'version', 'last_four']);
  types(body, { binding_id: 'string', state: 'string', version: 'number', last_four: 'string' });
  assert.equal(body.state, 'verified'); assert.equal(body.last_four, '6789');
  assert.deepEqual(await success(await read(), 401), { error: 'authentication_required' });
  assert.deepEqual(await success(await read(await session(GUEST, 'guest')), 403), { error: 'forbidden' });
  const teamCookie = await session(ANA, 'person');
  const get = path => fetch(origin + path, { headers: { cookie: `__Host-nexo=${teamCookie}` } });
  const oidcSession = await success(await get('/auth/session')); checkSession(oidcSession, false, false);
  assert.equal(oidcSession.user.plane_role, null); assert.equal(oidcSession.login_propio, true);
  assert.equal((await get('/api/bff/v1/my-tools')).status, 404);
  assert.deepEqual(await success(await get('/api/bff/v1/buscar?q=test'), 404), { error: { code: 'not_found' } });
  const noBinding = await store.revoke(ANA, OWNER, async () => true); assert.equal(noBinding, true);
  assert.deepEqual(await success(await read(await session(ANA, 'person'))), { state: 'none' });
});
