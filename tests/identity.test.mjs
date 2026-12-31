import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as rawRequest } from 'node:http';
import { once } from 'node:events';
import { generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { chmod, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, safeNext } from '../src/session-store.mjs';
import { testDb } from '../test-support/pg.mjs';
import { createIdentityHandler, withdrawClients } from '../src/identity/routes.mjs';
import { IDENTITY_MODULES, PROBE_AUDIENCE, PROBE_TTL, createIdentitySigner, verifyIdentity } from '../src/identity/jwt.mjs';
import { createPeerCheck, loadIdentitySigner } from '../src/identity/config.mjs';
import { PermissionsStore } from '../src/permissions.mjs';
import { RoleStore } from '../src/roles.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { wholeList } from '../test-support/whole-list.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const CLIENT = '22222222-2222-4222-8222-222222222222';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

test('tool action identity includes both validated provenance claims', () => {
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key' });
  const now = Date.now(), base = { user: { id: USER, member_type: 'team', email: null, email_verified: false, language: 'es' },
    authorization_version: 'a'.repeat(64), audience: 'crm', startedAt: now, now };
  const token = signer.issue({ ...base, canal: 'herramienta', herramienta: CLIENT }).token;
  const claims = signer.verify(token, now);
  assert.equal(claims.canal, 'herramienta');
  assert.equal(claims.herramienta, CLIENT);
  assert.throws(() => signer.issue({ ...base, canal: 'herramienta' }));
  assert.throws(() => signer.issue({ ...base, herramienta: CLIENT }));
  assert.throws(() => signer.issue({ ...base, canal: 'herramienta', herramienta: CLIENT, user: { ...base.user, member_type: 'client' } }));
  assert.equal(signer.verify(signer.issue({ ...base, canal: 'herramienta', herramienta: CLIENT, intento: USER }).token, now).intento, USER);
  assert.throws(() => signer.issue({ ...base, intento: USER }));
  assert.throws(() => signer.issue({ ...base, canal: 'herramienta', herramienta: CLIENT, intento: USER, personalTokenExpires: now + 10000 }));
  assert.equal(signer.verify(signer.issue({ ...base, personalTokenExpires: now + 10000 }).token, now).canal, 'token_personal');
  assert.equal(signer.verify(signer.issue(base).token, now).canal, undefined);
});

test('confirmed attempt identity survives logout but stops when the attempt is final', async t => {
  const f = await fixture(t), now = f.now();
  await f.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [USER]);
  await f.db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Synthetic',false)", [USER]);
  await f.db.run(`INSERT INTO team_action_confirmations (id,person_id,session_id,tool_id,tool_name,tool_version,capability,capability_version,owner,target,payload,expires,created_at,used)
    VALUES ($1,$2,$3,$4,'demo','1.0.0','crm.test','1','crm','/api/crm/v1/test','synthetic',$5,$6,true)`, [CLIENT, USER, f.session.id, CLIENT, now + 60_000, now]);
  await f.db.run("INSERT INTO team_action_attempts (confirmation_id,person_id,tool_id,capability,idempotency_key,status,confirmed_at) VALUES ($1,$2,$1,'crm.test',$2,'incierto',$3)", [CLIENT, USER, now]);
  const handler = createIdentityHandler({ sessions: f.sessions, signer: f.signer, authenticate: async () => { throw new Error('no session'); },
    isInternalRequest: async () => true, panelClients: async () => ({ clientes: [] }), now: f.now });
  const attempt = { id: CLIENT, person_id: USER, tool_id: CLIENT, owner: 'crm' };
  const token = await handler.issueForAttempt(attempt, { id: USER, is_guest: false }, 'aplicar');
  await assert.rejects(f.db.run('INSERT INTO identity_snapshots (jti,session_id,team_action_attempt,expires,body) VALUES ($1,$2,$3,$4,$5)',
    ['mixed-source', f.session.id, CLIENT, now + 1000, '{}']));
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(404).end(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => close(server));
  const get = () => fetch(`http://127.0.0.1:${server.address().port}/internal/identity/v1/me`, { headers: { 'x-oiksys-identity': token } });
  await f.sessions.remove(f.session.id);
  assert.equal((await get()).status, 200);
  await f.db.run('UPDATE identities SET is_guest=true WHERE user_id=$1', [USER]);
  assert.equal((await get()).status, 401);
  await assert.rejects(handler.issueForAttempt(attempt, { id: USER, is_guest: true }, 'aplicar'));
  const guestToken = await handler.issueForAttempt(attempt, { id: USER, is_guest: true }, 'consultar');
  assert.equal(f.signer.verify(guestToken, f.now()).member_type, 'client');
  const guestMe = await fetch(`http://127.0.0.1:${server.address().port}/internal/identity/v1/me`, { headers: { 'x-oiksys-identity': guestToken } });
  assert.equal(guestMe.status, 200); assert.equal((await guestMe.json()).user.member_type, 'client');
  const syntheticOwner = (mode, assertion) => f.signer.verify(assertion, f.now()).member_type === 'client' && mode === 'aplicar' ? 403 : 200;
  assert.equal(syntheticOwner('consultar', guestToken), 200); assert.equal(syntheticOwner('aplicar', guestToken), 403);
  await f.db.run("UPDATE team_action_attempts SET status='recibido' WHERE confirmation_id=$1", [CLIENT]);
  assert.equal((await get()).status, 401);
});

test('a recovery query may use a current team identity even if the audience normally admits clients only', async t => {
  const f = await fixture(t), now = f.now();
  await f.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [USER]);
  await f.db.run(`INSERT INTO team_action_confirmations (id,person_id,session_id,tool_id,tool_name,tool_version,capability,capability_version,owner,target,payload,expires,created_at,used)
    VALUES ($1,$2,$3,$1,'demo','1.0.0','crm.test','1','crm','/api/crm/v1/test','synthetic',$4,$5,true)`, [CLIENT, USER, f.session.id, now + 60_000, now]);
  await f.db.run("INSERT INTO team_action_attempts (confirmation_id,person_id,tool_id,capability,idempotency_key,status,confirmed_at) VALUES ($1,$2,$1,'crm.test',$2,'incierto',$3)", [CLIENT, USER, now]);
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules: { crm: ['client'] } });
  const handler = createIdentityHandler({ sessions: f.sessions, signer, authenticate: async () => null, isInternalRequest: async () => true,
    panelClients: async () => ({ clientes: [] }), now: f.now });
  const attempt = { id: CLIENT, person_id: USER, tool_id: CLIENT, owner: 'crm' }, person = { id: USER, is_guest: false };
  await assert.rejects(handler.issueForAttempt(attempt, person, 'aplicar'));
  assert.equal(signer.verify(await handler.issueForAttempt(attempt, person, 'consultar'), f.now()).member_type, 'team');
});

async function fixture(t, modules = IDENTITY_MODULES, panel = {}) {
  const cache = process.env.OIKSYS_TEST_CACHE ?? join(homedir(), '.cache'); await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(join(cache, 'oiksys-identity-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let clock = Date.now();
  const db = await testDb(t), key = randomBytes(32);
  const sessions = new SessionStore({ db, key, now: () => clock });
  const session = await sessions.create({ user: { id: USER }, access_token: 'synthetic' });
  const source = { calls: 0, user: { id: USER, plane_role: 20, projects: [{ id: CLIENT, role: 20 }] }, csrf: session.csrf };
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules });
  // Each instance has its handler and its cache; they share database, key and signer (bff-a and bff-b).
  async function instance() {
    const own = new SessionStore({ db, key, now: () => clock });
    const handler = createIdentityHandler({ sessions: own, signer, now: () => clock,
      // Agentes' second-factor gate: open unless a test says otherwise; `panel` may remove it.
      secondFactor: async (session, userId) => source.secondFactor ? source.secondFactor(session, userId) : true,
      membership: source.membership ? id => source.membership(id) : undefined,
      membershipMode: source.membershipMode ? () => source.membershipMode() : undefined,
      ...panel,
      capabilities: source.live ? async userId => { const v = source.live(userId); return typeof v === 'boolean' ? { manage_people: v, see_clients: false } : v; } : undefined,
      isInternalRequest: (req, purpose) => req.socket.remoteAddress === '127.0.0.1' && !source.external && source.forbidden !== purpose,
      authenticate: async req => {
        source.calls++;
        const active = await own.get(req.headers.cookie?.replace('__Host-nexo=', ''));
        if (!active || active.expires <= clock) throw Object.assign(new Error(), { status: 401 });
        if (source.failure) throw Object.assign(new Error(), { status: source.failure });
        return { ...active, ...source };
      } });
    const server = createServer(async (req, res) => {
      if (!await handler(req, res)) res.writeHead(404).end();
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    t.after(() => close(server));
    const request = (path, headers = {}, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}${path}`,
      { method, redirect: 'manual', headers: { host: 'bff.internal', ...headers } });
    request.raw = (path, headers) => new Promise((resolve, reject) => {
      const req = rawRequest({ host: '127.0.0.1', port: server.address().port, path, headers }, res => {
        res.resume(); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
      });
      req.on('error', reject); req.end();
    });
    return request;
  }
  t.after(() => rm(directory, { recursive: true, force: true }));
  const request = await instance();
  const authHeaders = { cookie: `__Host-nexo=${session.cookie}`, 'x-oiksys-module': 'anuncios',
    'x-forwarded-method': 'GET', 'x-forwarded-uri': '/api/anuncios/clients' };
  return { request, instance, authHeaders, signer, source, session, sessions, db, now: () => clock, advance: ms => { clock += ms; } };
}

test('Equipo asks about a deactivation and the link only with an authorization in force', async t => {
  const f = await fixture(t);
  let manage = true, seeClients = false;
  f.source.user.can_manage_roles = true;
  f.source.live = () => ({ manage_people: manage, see_clients: seeClients });
  const request = await f.instance();
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'equipo', 'x-forwarded-uri': '/api/equipo/v1/personas' };
  const token = (await request('/internal/auth/v1/verify', headers)).headers.get('x-oiksys-identity');
  await f.db.run("INSERT INTO oiksys_users (id,plane_user_id,status,created) VALUES ($1,$1,'disabled',0)", [CLIENT]);
  const path = '/internal/identity/v1/people/' + CLIENT, auth = { 'x-oiksys-identity': token };
  assert.equal((await request(path, auth)).status, 404, 'with no identity the person is taken as a guest');
  seeClients = true;
  const clientToken = (await request('/internal/auth/v1/verify', headers)).headers.get('x-oiksys-identity');
  assert.equal((await request(path, { 'x-oiksys-identity': clientToken })).status, 200, 'with see_clients they can see it');
  seeClients = false;
  await f.db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Sintética',false)", [CLIENT]);
  const response = await request(path, auth), person = await response.json();
  assert.equal(response.status, 200);
  assert.equal(person.schema_version, 'oiksys.identity.persona.v1');
  assert.equal(person.user_id, CLIENT); assert.equal(person.status, 'disabled');
  assert.equal(person.plane_user_id, CLIENT); assert.match(person.plane_link_generation, /^[0-9a-f-]{36}$/);
  await f.db.run('UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1', [CLIENT]);
  const unlinked = await (await request(path, auth)).json();
  assert.equal(unlinked.plane_user_id, null); assert.equal(unlinked.plane_link_generation, null);
  await f.db.run('UPDATE oiksys_users SET plane_user_id=$1 WHERE id=$1', [CLIENT]);
  assert.notEqual((await (await request(path, auth)).json()).plane_link_generation, person.plane_link_generation);
  assert.equal((await request(path + '?x=1', auth)).status, 400);
  assert.equal((await request(path, auth, 'POST')).status, 405);
  f.source.forbidden = 'equipo'; assert.equal((await request(path, auth)).status, 404); f.source.forbidden = null;
  manage = false; assert.equal((await request(path, auth)).status, 403); manage = true;
  const query = f.db.query;
  f.db.query = async () => { throw new Error('synthetic database outage'); };
  try { assert.equal((await request(path, auth)).status, 503); } finally { f.db.query = query; }
  await f.db.run('UPDATE identities SET is_guest=true WHERE user_id=$1', [CLIENT]);
  assert.equal((await request(path, auth)).status, 404);
  const other = (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.equal((await request(path, { 'x-oiksys-identity': other })).status, 404);
});

test('local membership replaces Plane classification and invalidates cached assertions on the next request', async t => {
  const f = await fixture(t);
  let guest = false;
  f.source.membership = async () => guest;
  f.source.user = { ...f.source.user, is_guest: false, local_membership: true };
  const request = await f.instance();
  const first = await request('/internal/auth/v1/verify', f.authHeaders);
  assert.equal(first.status, 204);
  const old = first.headers.get('x-oiksys-identity');
  guest = true;
  f.source.user.is_guest = true;
  assert.equal((await request('/internal/identity/v1/me', { 'x-oiksys-identity': old })).status, 401);
  assert.equal((await request('/internal/auth/v1/verify', f.authHeaders)).status, 403);
  guest = null;
  assert.equal((await request('/internal/auth/v1/verify', f.authHeaders)).status, 403);
});

test('a mode rollback invalidates a team assertion before consulting legacy guest membership', async t => {
  const f = await fixture(t);
  let mode = 'local';
  f.source.membershipMode = () => mode;
  f.source.membership = async () => mode === 'local' ? false : undefined;
  f.source.user = { ...f.source.user, is_guest: false, local_membership: true };
  const request = await f.instance();
  const token = (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.ok(token);
  mode = 'legacy';
  f.source.user = { ...f.source.user, plane_role: 5, is_guest: true, local_membership: false };
  assert.equal((await request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 401);
  assert.equal((await request('/internal/auth/v1/verify', f.authHeaders)).status, 403);
});

test('proxy obtains a signed identity and the module reads only the native visible clients', async t => {
  const f = await fixture(t);
  const response = await f.request('/internal/auth/v1/verify', f.authHeaders);
  assert.equal(response.status, 204);
  const token = response.headers.get('x-oiksys-identity');
  const [header, body, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url')), { alg: 'RS256', typ: 'oiksys.identity.v1+jwt', kid: 'test-key' });
  assert.equal(verify('RSA-SHA256', Buffer.from(`${header}.${body}`), keys.publicKey, Buffer.from(signature, 'base64url')), true);
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  assert.equal(claims.iss, 'https://oiksys.example'); assert.equal(claims.aud, 'anuncios'); assert.equal(claims.sub, USER);
  assert.equal(claims.email, null); assert.equal(claims.email_verified, false); assert.equal(claims.language, 'es');
  assert.equal(claims.member_type, 'team');
  assert.ok(claims.exp > claims.iat && claims.exp - claims.iat <= 15); assert.ok(claims.jti);
  assert.equal(claims.clients, undefined);
  const me = await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token });
  assert.equal(me.status, 200);
  const value = await me.json();
  assert.equal(value.schema_version, 'oiksys.identity.v1');
  assert.deepEqual(value.user, { id: USER, member_type: 'team', email: null, email_verified: false, language: 'es' });
  assert.deepEqual(value.clients, [{ id: CLIENT, level: 'read' }]);
  assert.deepEqual(value.capabilities, { manage_people: false, see_clients: false });
  assert.equal(value.authorization_version, claims.authorization_version);
  assert.equal(Date.parse(value.valid_until), claims.exp * 1000);
  assert.equal(me.headers.get('cache-control'), 'private, no-store');
});

test('Plane degradation withdraws legacy-client snapshots with both identity shapes', async t => {
  for (const flag of ['0', '1']) {
    const f = await fixture(t, IDENTITY_MODULES, { clientsPanel: flag,
      panelClients: async () => ({ clientes: ['cl_00000000000000000000000001'] }) });
    const verified = await f.request('/internal/auth/v1/verify', f.authHeaders);
    assert.equal(verified.status, 204);
    const token = verified.headers.get('x-oiksys-identity');
    const read = () => f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token });
    const body = await (await read()).json();
    assert.deepEqual(body.clients, [{ id: CLIENT, level: 'read' }]);
    assert.equal('clientes' in body, flag === '1');
    await withdrawClients(f.db, f.session.id, f.now());
    assert.equal((await read()).status, 401, `withdraws snapshot with flag ${flag}`);
  }
});

test('panel clients flag isolates shadow failures and emits only for the mapped audience', async t => {
  const clientId = 'cl_00000000000000000000000001';
  for (const flag of ['0', 'sombra', '1']) {
    let calls = 0, broken = false;
    const f = await fixture(t, IDENTITY_MODULES, { clientsPanel: flag, panelClients: async () => {
      calls++; if (broken) throw new Error('synthetic failure');
      return { clientes: [clientId], counts: { panel: 1, plane: 1, missing_from_plane: 1, missing_from_panel: 1, unresolved: 1 } };
    } });
    const verify = () => f.request('/internal/auth/v1/verify', f.authHeaders);
    const response = await verify(); assert.equal(response.status, 204);
    const token = response.headers.get('x-oiksys-identity');
    const body = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).json();
    assert.deepEqual(body.clients, [{ id: CLIENT, level: 'read' }]);
    assert.deepEqual(body.clientes, flag === '1' ? [{ id: clientId, nivel: 'read' }] : undefined);
    assert.equal(calls, flag === '0' ? 0 : 1);
    broken = true; f.advance(16000);
    assert.equal((await verify()).status, flag === '1' ? 503 : 204);
  }
  const f = await fixture(t, IDENTITY_MODULES, { clientsPanel: '1', panelClients: () => { throw new Error('must not query'); } });
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'equipo', 'x-forwarded-uri': '/api/equipo/' };
  const response = await f.request('/internal/auth/v1/verify', headers);
  const body = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': response.headers.get('x-oiksys-identity') })).json();
  assert.deepEqual(body.clientes, []);
});

test('a delayed shadow failure cannot delay or change verify', async t => {
  let release, started;
  const gate = new Promise(resolve => { release = resolve; });
  const comparisonStarted = new Promise(resolve => { started = resolve; });
  const off = await fixture(t, IDENTITY_MODULES, { clientsPanel: '0' });
  const shadow = await fixture(t, IDENTITY_MODULES, { clientsPanel: 'sombra', panelClients: async () => {
    started(); await gate; throw new Error('synthetic delayed failure');
  } });
  const baseline = await off.request('/internal/auth/v1/verify', off.authHeaders);
  const response = await shadow.request('/internal/auth/v1/verify', shadow.authHeaders);
  assert.equal(response.status, baseline.status);
  assert.equal(await response.text(), await baseline.text());
  assert.equal(response.status, 204);
  await comparisonStarted;
  shadow.advance(16000);
  release();
});

test('panel clients work for a local-only session and exclude guests', async t => {
  const clientId = 'cl_00000000000000000000000001';
  const f = await fixture(t, { ...IDENTITY_MODULES, anuncios: ['team', 'client'] }, { clientsPanel: '1', panelClients: async () => ({ clientes: [clientId] }) });
  f.source.user = { id: USER, plane_role: null, projects: [], is_guest: false };
  const response = await f.request('/internal/auth/v1/verify', f.authHeaders);
  const body = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': response.headers.get('x-oiksys-identity') })).json();
  assert.deepEqual(body.clients, []); assert.deepEqual(body.clientes, [{ id: clientId, nivel: 'read' }]);
  f.source.user = { id: USER, plane_role: 5, projects: [] }; f.advance(16000);
  const guest = await f.request('/internal/auth/v1/verify', f.authHeaders);
  assert.equal(guest.status, 204);
  const value = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': guest.headers.get('x-oiksys-identity') })).json();
  assert.deepEqual(value.clientes, []);
});

test('a local-only session receives its actual panel grant without Plane tokens', async t => {
  let permissions;
  const f = await fixture(t, IDENTITY_MODULES, { clientsPanel: '1', panelClients: (...args) => permissions.identityClients(...args) });
  const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
  const roles = new RoleStore(f.db, matrix, [CLIENT]);
  await roles.seen({ id: USER, display_name: 'Synthetic', is_guest: false });
  permissions = new PermissionsStore(f.db, matrix, roles);
  const registry = new ClientRegistry(f.db, () => 1);
  const active = await registry.create(USER, { name: 'Synthetic active', plane_project_id: CLIENT }, async () => true);
  const inactive = await registry.create(USER, { name: 'Synthetic archived' }, async () => true);
  await registry.update(USER, inactive.id, { version: inactive.version, state: 'archived' }, async () => true);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '\"*\"', $1, 0)", [USER]);
  await wholeList(f.db, { people: [USER] });
  f.source.user = { id: USER, plane_role: null, projects: [], is_guest: false };
  const response = await f.request('/internal/auth/v1/verify', f.authHeaders);
  assert.equal(response.status, 204);
  const body = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': response.headers.get('x-oiksys-identity') })).json();
  assert.deepEqual(body.clients, []);
  assert.deepEqual(body.clientes, [{ id: active.id, nivel: 'read' }]);
});

test('forged headers, untrusted peers, wrong modules and unsafe methods cannot grant access', async t => {
  const f = await fixture(t);
  const forged = { ...f.authHeaders, cookie: '', 'x-oiksys-identity': 'invented', 'x-user': USER };
  assert.equal((await f.request('/internal/auth/v1/verify', forged)).status, 401);
  f.source.external = true;
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).status, 404);
  f.source.external = false;
  assert.equal((await f.request('/internal/auth/v1/verify', { ...f.authHeaders, 'x-oiksys-module': 'other' })).status, 403);
  assert.equal((await f.request('/internal/auth/v1/verify', { ...f.authHeaders, 'x-forwarded-uri': '/internal/identity/v1/me' })).status, 403);
  const post = { ...f.authHeaders, 'x-forwarded-method': 'POST' };
  assert.equal((await f.request('/internal/auth/v1/verify', post)).status, 403);
  assert.equal((await f.request('/internal/auth/v1/verify', { ...post, origin: 'https://oiksys.example', 'x-csrf-token': f.session.csrf })).status, 204);
  assert.equal((await f.request('/internal/auth/v1/verify?a=1', f.authHeaders)).status, 204);
  const assertion = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.equal((await f.request('/internal/identity/v1/me?user_id=' + USER, { 'x-oiksys-identity': assertion })).status, 400);
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders, 'POST')).status, 405);
});

test('with no session, a page of the module leads to the sign-in and comes back to it; its API stays with 401', async t => {
  const f = await fixture(t);
  const anonymous = { ...f.authHeaders, cookie: '' };
  for (const [uri, method, location] of [['/anuncios/', 'GET', '/?next=%2Fanuncios%2F'], ['/anuncios/clientes/x1', 'HEAD', '/?next=%2Fanuncios%2Fclientes%2Fx1'],
      ['/anuncios', 'GET', '/?next=%2Fanuncios']]) {
    const response = await f.request('/internal/auth/v1/verify', { ...anonymous, 'x-forwarded-uri': uri, 'x-forwarded-method': method });
    assert.equal(response.status, 302, uri); assert.equal(response.headers.get('location'), location, uri);
    assert.equal(response.headers.get('cache-control'), 'private, no-store'); assert.equal(response.headers.get('x-oiksys-identity'), null);
  }
  // What is not a page of its own with its clean path, or is not a read, keeps the 401 of the BFF.
  for (const [uri, method] of [['/api/anuncios/clients', 'GET'], ['/anuncios/', 'POST'], ['/anuncios/informe.csv', 'GET'], ['/anuncios/A', 'GET']]) {
    const response = await f.request('/internal/auth/v1/verify', { ...anonymous, 'x-forwarded-uri': uri, 'x-forwarded-method': method });
    assert.equal(response.status, 401, uri); assert.equal((await response.json()).error.code, 'authentication_required');
  }
});

test('what somebody brings from the page of another program leaves the address with any answer that is not the page', async t => {
  const f = await fixture(t), other = await fixture(t), page = { accept: 'text/html', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'cross-site' }, clean = '/anuncios/_key/return';
  const ask = async (uri, more, of = f) => { const { status, headers } = await of.request('/internal/auth/v1/verify', { ...of.authHeaders, ...page, 'x-forwarded-uri': uri, ...more }); return [status, headers.get('location')]; };
  // Without a session, with one that is over and with a person who lost the permission. Then the clean address has the answer of always, and the sign-in comes back to the page.
  for (const more of [{ cookie: '' }, { cookie: '__Host-nexo=' + 'x'.repeat(43) }]) {
    assert.deepEqual(await ask(clean + '?state=STATE&code=4%2FCODE', more), [302, clean]);
    assert.deepEqual(await ask(clean, more), [302, '/?next=%2Fanuncios%2F_key%2F']);
    assert.deepEqual(await ask('/anuncios/_key/', more), [302, '/?next=%2Fanuncios%2F_key%2F']);
  }
  assert.equal(safeNext('/anuncios/_key/'), '/anuncios/_key/');
  assert.deepEqual(['/_key/', '/anuncios/_key', '/anuncios/_key/return', '//x/_key/', '/anuncios/_other/'].map(safeNext), [null, null, null, null, null]);
  assert.equal((await ask(clean + '?code=x'))[0], 204, 'the page itself needs it');
  other.source.user.plane_role = 5;
  assert.deepEqual([await ask(clean + '?code=x', {}, other), await ask(clean, {}, other)], [[302, clean], [302, '/_shell/sin-acceso/anuncios/']]);
  // What is not a page keeps its code.
  assert.deepEqual([(await ask('/api/anuncios/_key/me?code=x', { cookie: '' }))[0], (await ask(clean + '?code=x', { cookie: '', 'x-forwarded-method': 'POST' }))[0]], [401, 401]);
});

test('module allowlist binds audience to its route and rejects reuse across modules', async t => {
  const f = await fixture(t);
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'tableros', 'x-forwarded-uri': '/api/tableros/v1/boards' };
  const response = await f.request('/internal/auth/v1/verify', headers);
  assert.equal(response.status, 204);
  const token = response.headers.get('x-oiksys-identity');
  assert.equal(f.signer.verify(token, f.now()).aud, 'tableros');
  assert.throws(() => verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', audiences: ['anuncios'], now: f.now() }), /invalid_identity/);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 200);
  f.source.forbidden = 'tableros';
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 404);
  assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': '/anuncios/' })).status, 403);
  const restricted = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules: { anuncios: ['team'] } });
  assert.throws(() => restricted.verify(token, f.now()), /invalid_identity/);
  const extended = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules: { otro: ['team', 'client'] } });
  const issued = extended.issue({ audience: 'otro', user: { id: USER, member_type: 'client', email: null, email_verified: false, language: 'es' },
    authorization_version: 'a'.repeat(64), startedAt: f.now(), now: f.now() });
  assert.equal(extended.verify(issued.token, f.now()).aud, 'otro');
});

test('CRM gets its own audience and cannot use that of Anuncios', async t => {
  const f = await fixture(t);
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'crm', 'x-forwarded-uri': '/api/crm/v1/clients' };
  const response = await f.request('/internal/auth/v1/verify', headers);
  assert.equal(response.status, 204);
  const token = response.headers.get('x-oiksys-identity');
  assert.equal(f.signer.verify(token, f.now()).aud, 'crm');
  assert.throws(() => verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', audiences: ['anuncios'], now: f.now() }), /invalid_identity/);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 200);
  assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': '/api/anuncios/v1/clients' })).status, 403);
});

test('Incidencias: its API in /api/issues/* gets aud=issues, and with no session it gives 401, not the sign-in', async t => {
  const f = await fixture(t);
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'issues', 'x-forwarded-uri': '/api/issues/me' };
  const response = await f.request('/internal/auth/v1/verify', headers);
  assert.equal(response.status, 204, 'issues is in the default list: without it, 403 module_forbidden');
  assert.equal(f.signer.verify(response.headers.get('x-oiksys-identity'), f.now()).aud, 'issues');
  assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': '/api/equipo/v1/' })).status, 403);
  const anonymous = await f.request('/internal/auth/v1/verify', { ...headers, cookie: '', 'x-forwarded-method': 'GET' });
  assert.equal(anonymous.status, 401); assert.equal((await anonymous.json()).error.code, 'authentication_required');
});

test('Agentes: audience agente on /agentes and /api/agentes only; without a session its API gives 401', async t => {
  const f = await fixture(t, { ...IDENTITY_MODULES, agente: ['team'] });
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'agente', 'x-forwarded-uri': '/api/agentes/v2/agents' };
  for (const uri of ['/api/agentes/v2/agents', '/api/agentes', '/agentes/', '/agentes/x?y=1']) {
    const response = await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': uri });
    assert.equal(response.status, 204, uri);
    assert.equal(f.signer.verify(response.headers.get('x-oiksys-identity'), f.now()).aud, 'agente');
  }
  // Anonymous, through the proxy, it must be 401, never 403: whoever puts a new version in use tells the module by
  // that.
  const anonymous = await f.request('/internal/auth/v1/verify', { ...headers, cookie: '' });
  assert.equal(anonymous.status, 401); assert.equal((await anonymous.json()).error.code, 'authentication_required');
  // Only the module's own prefix: not the audience name, not a longer word, not another module's API.
  for (const uri of ['/api/agente/v2/agents', '/agente/', '/api/agentesx', '/agentes-x/', '/api/anuncios/clients', '/'])
    assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': uri })).status, 403, uri);
  // Another module cannot borrow the agentes routes.
  assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-oiksys-module': 'tableros' })).status, 403);
  // Without agente in the signer's modules the map grants nothing.
  const without = await fixture(t);
  assert.equal((await without.request('/internal/auth/v1/verify', headers)).status, 403);
  // The second-factor gate: a refusal is 403, also on the cached assertion; without the gate, Agentes is closed.
  f.source.secondFactor = async (session, userId) => { assert.equal(userId, USER); return false; };
  assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 403);
  f.source.secondFactor = async () => { throw new Error('permissions down'); };
  assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 503);
  const ungated = await fixture(t, { ...IDENTITY_MODULES, agente: ['team'] }, { secondFactor: undefined });
  assert.equal((await ungated.request('/internal/auth/v1/verify', { ...ungated.authHeaders, 'x-oiksys-module': 'agente',
    'x-forwarded-uri': '/api/agentes/v2/agents' })).status, 503);
  assert.equal((await ungated.request('/internal/auth/v1/verify', ungated.authHeaders)).status, 204, 'other modules do not need it');
});

test('snapshots expire, logout revokes them, and unavailable Plane does not grant or clear the session', async t => {
  const f = await fixture(t);
  const token = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  f.source.failure = 503;
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity'), token);
  assert.ok(await f.sessions.get(f.session.cookie));
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 200);
  f.advance(15_000);
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).status, 503);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 401);
  f.source.failure = null;
  const next = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  await f.sessions.queueRevoke(f.session);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': next })).status, 401);
});

test('native workspace guests cannot enter team modules regardless of project or presentation role', async t => {
  const f = await fixture(t);
  f.source.user.plane_role = 5; f.source.user.role = 'admin';
  for (const module of ['anuncios', 'tableros', 'crm']) {
    const response = await f.request('/internal/auth/v1/verify', { ...f.authHeaders,
      'x-oiksys-module': module, 'x-forwarded-uri': `/${module}/` });
    assert.equal(response.status, 403); assert.equal(response.headers.get('x-oiksys-identity'), null);
  }
  assert.ok(await f.sessions.get(f.session.cookie));
  f.source.user.plane_role = 99;
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).status, 503);
});

test('with no permission only the navigations go to sin-acceso, of a known module', async t => {
  const f = await fixture(t, { ...IDENTITY_MODULES, otro: ['team'] });
  f.source.user.plane_role = 5;
  for (const module of Object.keys(IDENTITY_MODULES)) {
    for (const [method, headers] of [['GET', { accept: 'text/html' }], ['HEAD', { accept: 'application/xhtml+xml, text/html; charset=utf-8' }]]) {
      const response = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, ...headers,
        'x-oiksys-module': module, 'x-forwarded-method': method, 'x-forwarded-uri': `/${module}/?next=https://evil.test` });
      assert.equal(response.status, 302); assert.equal(response.headers.get('location'), `/_shell/sin-acceso/${module}/`);
      assert.equal(response.headers.get('cache-control'), 'private, no-store'); assert.equal(response.headers.get('x-oiksys-identity'), null);
    }
  }
  const navigate = await f.request.raw('/internal/auth/v1/verify', { ...f.authHeaders, 'x-oiksys-module': 'tableros',
    'x-forwarded-uri': '/tableros/', 'sec-fetch-mode': 'navigate', accept: 'application/json' });
  assert.equal(navigate.status, 302); assert.equal(navigate.headers.location, '/_shell/sin-acceso/tableros/');
  for (const [uri, method, headers] of [
    ['/api/tableros/v1/boards', 'GET', { accept: 'text/html', 'sec-fetch-mode': 'navigate' }],
    ['/tableros/', 'GET', { accept: 'application/json' }],
    ['/tableros/', 'GET', { accept: 'application/not-text/html' }],
    ['/tableros/', 'POST', { accept: 'text/html', origin: 'https://oiksys.example', 'x-csrf-token': f.session.csrf }],
  ]) {
    const response = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, ...headers,
      'x-oiksys-module': 'tableros', 'x-forwarded-method': method, 'x-forwarded-uri': uri });
    assert.equal(response.status, 403, uri); assert.equal(response.headers.get('location'), null);
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(await response.text(), '{"error":{"code":"forbidden"}}');
  }
  for (const module of ['otro', 'unknown', 'https://evil.test']) {
    const response = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, 'x-oiksys-module': module,
      'x-forwarded-uri': `/${module}/`, accept: 'text/html' });
    assert.equal(response.status, 403); assert.equal(response.headers.get('location'), null);
  }
  const mismatch = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, 'x-oiksys-module': 'tableros',
    'x-forwarded-uri': '/anuncios/', accept: 'text/html' });
  assert.equal(mismatch.status, 403); assert.equal(mismatch.headers.get('location'), null);
  const anonymous = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, cookie: '', 'x-oiksys-module': 'tableros',
    'x-forwarded-uri': '/tableros/', accept: 'text/html' });
  assert.equal(anonymous.status, 302); assert.equal(anonymous.headers.get('location'), '/?next=%2Ftableros%2F');
  f.source.user.plane_role = 20;
  const allowed = await f.request('/internal/auth/v1/verify', { ...f.authHeaders, 'x-oiksys-module': 'tableros',
    'x-forwarded-uri': '/tableros/', accept: 'text/html' });
  assert.equal(allowed.status, 204); assert.equal(f.signer.verify(allowed.headers.get('x-oiksys-identity'), f.now()).aud, 'tableros');
});

test('invalid native scope fails closed, and revocations change the scope version', async t => {
  const f = await fixture(t);
  f.source.user.projects.push({ id: CLIENT });
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).status, 503);
  f.source.user.projects = [{ id: CLIENT }];
  const first = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  const firstVersion = f.signer.verify(first, f.now()).authorization_version;
  f.source.user.projects = [];
  f.advance(15_000);
  const second = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.notEqual(firstVersion, f.signer.verify(second, f.now()).authorization_version);
  assert.deepEqual((await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': second })).json()).clients, []);
});

test('manage_people follows can_manage_roles and its revocation changes the version', async t => {
  const f = await fixture(t);
  const me = async token => (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).json();
  f.source.user.can_manage_roles = true;
  const admin = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.deepEqual((await me(admin)).capabilities, { manage_people: true, see_clients: false });
  f.source.user.can_manage_roles = 'true'; f.advance(15_000);
  const loose = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.deepEqual((await me(loose)).capabilities, { manage_people: false, see_clients: false }, 'only a real true grants it');
  assert.notEqual(f.signer.verify(admin, f.now() - 15_000).authorization_version, f.signer.verify(loose, f.now()).authorization_version);
});

test('revoking manage_people counts on the next request, with the same assertion', async t => {
  const f = await fixture(t);
  let live = true; f.source.live = () => live;
  const request = await f.instance();
  const me = async token => (await request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).json();
  f.source.user.can_manage_roles = true;
  const token = (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.deepEqual((await me(token)).capabilities, { manage_people: true, see_clients: false });
  live = false; f.advance(1_000);
  assert.deepEqual((await me(token)).capabilities, { manage_people: false, see_clients: false }, 'the same assertion, now without the capability');
  f.source.user.can_manage_roles = false;
  const next = (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.notEqual(next, token, 'the assertion with the old capability is not used again');
  assert.deepEqual((await me(next)).capabilities, { manage_people: false, see_clients: false });
  live = true; f.source.user.can_manage_roles = true; f.advance(1_000);
  assert.deepEqual((await me(next)).capabilities, { manage_people: false, see_clients: false }, 'what is in force never raises a snapshot without the capability');
  const again = (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.deepEqual((await me(again)).capabilities, { manage_people: true, see_clients: false });
});

test('changing personas.incluir_clientes counts on the next request, both ways', async t => {
  const f = await fixture(t);
  let live = { manage_people: true, see_clients: false }; f.source.live = () => live;
  const request = await f.instance();
  const verify = async () => (await request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  const me = async token => (await (await request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).json()).capabilities;
  f.source.user.can_manage_roles = true;
  const first = await verify();
  assert.deepEqual(await me(first), { manage_people: true, see_clients: false });
  live = { manage_people: true, see_clients: true }; f.advance(1_000);
  const second = await verify();
  assert.notEqual(second, first, 'switching the setting on does not wait for the assertion to expire');
  assert.deepEqual(await me(second), { manage_people: true, see_clients: true });
  live = { manage_people: true, see_clients: false }; f.advance(1_000);
  assert.deepEqual(await me(second), { manage_people: true, see_clients: false }, 'switching it off already counts with the same assertion');
  const third = await verify();
  assert.notEqual(third, second);
  assert.deepEqual(await me(third), { manage_people: true, see_clients: false });
  live = { manage_people: false, see_clients: true }; f.advance(1_000);
  assert.deepEqual(await me(third), { manage_people: false, see_clients: false }, 'without administering there are no clients');
});

test('identity cache coalesces a burst, never extends exp, and refreshes permissions after its bound', async t => {
  const f = await fixture(t);
  const responses = await Promise.all(Array.from({ length: 20 }, () => f.request('/internal/auth/v1/verify', f.authHeaders)));
  assert.ok(responses.every(response => response.status === 204));
  const token = responses[0].headers.get('x-oiksys-identity');
  assert.ok(responses.every(response => response.headers.get('x-oiksys-identity') === token));
  assert.equal(f.source.calls, 1);
  f.advance(10_000);
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity'), token);
  assert.equal(f.source.calls, 1);
  f.source.user.projects = []; f.advance(5_000);
  const next = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.notEqual(next, token); assert.equal(f.source.calls, 2);
  assert.deepEqual((await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': next })).json()).clients, []);
  await f.sessions.remove(f.session.id);
  assert.equal((await f.request('/internal/auth/v1/verify', f.authHeaders)).status, 401);
});

test('JWT verification rejects tampering, another key, algorithm, audience and expired assertions', () => {
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key' });
  const now = Date.now();
  const { token } = signer.issue({ audience: 'anuncios', user: { id: USER, member_type: 'team', email: null, email_verified: false, language: 'es' },
    authorization_version: 'a'.repeat(64), startedAt: now });
  assert.equal(signer.verify(token, now).sub, USER);
  assert.throws(() => verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', now }), /invalid_identity/);
  const parts = token.split('.');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url'));
  for (const change of [{ aud: 'other' }, { iss: 'https://wrong.invalid' }, { nbf: claims.iat - 1 },
    { exp: claims.iat + 16 }, { email: 42 }, { member_type: 'owner' }, { member_type: null }, { authorization_version: 'bad' }]) {
    const input = parts[0] + '.' + Buffer.from(JSON.stringify({ ...claims, ...change })).toString('base64url');
    const changed = input + '.' + sign('RSA-SHA256', Buffer.from(input), keys.privateKey).toString('base64url');
    assert.throws(() => signer.verify(changed, now), /invalid_identity/);
  }
  const wrongHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'oiksys.identity.v1+jwt', kid: 'test-key' })).toString('base64url');
  assert.throws(() => signer.verify([wrongHeader, ...parts.slice(1)].join('.'), now), /invalid_identity/);
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  assert.throws(() => verifyIdentity(token, { publicKey: other.publicKey, kid: 'test-key', audiences: ['anuncios'], now }), /invalid_identity/);
  assert.throws(() => signer.verify(token, now + 15_000), /invalid_identity/);
  assert.throws(() => signer.verify(token, now - 2_000), /invalid_identity/);
});

test('key loader accepts a private regular file and rejects shared permissions and symlinks', async t => {
  const cache = process.env.OIKSYS_TEST_CACHE ?? join(homedir(), '.cache'); await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, 'p1-key-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'key.pem');
  await writeFile(path, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  assert.equal((await loadIdentitySigner({ privateKeyFile: path, kid: 'test' })).jwk.kid, 'test');
  await chmod(path, 0o644);
  await assert.rejects(loadIdentitySigner({ privateKeyFile: path, kid: 'test' }));
  await chmod(path, 0o600); await symlink(path, join(dir, 'link'));
  await assert.rejects(loadIdentitySigner({ privateKeyFile: join(dir, 'link'), kid: 'test' }));
});

test('the second instance rejects the assertion and the session after the logout', async t => {
  const f = await fixture(t), other = await f.instance();
  const token = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  const me = await other('/internal/identity/v1/me', { 'x-oiksys-identity': token });
  assert.equal(me.status, 200); assert.equal((await me.json()).user.id, USER);
  await f.sessions.queueRevoke(f.session);
  assert.equal((await other('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 401);
  assert.equal((await other('/internal/auth/v1/verify', f.authHeaders)).status, 401);
});

test('an assertion about to expire is not used again; another one is issued with life enough', async t => {
  const f = await fixture(t);
  const first = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  const { exp } = f.signer.verify(first, f.now());
  f.advance(exp * 1000 - f.now() - 2_000); // it has 2 s left: it would reach a slow module expired
  const second = (await f.request('/internal/auth/v1/verify', f.authHeaders)).headers.get('x-oiksys-identity');
  assert.notEqual(second, first); assert.equal(f.source.calls, 2);
  assert.ok(f.signer.verify(second, f.now()).exp * 1000 - f.now() > 10_000);
  assert.equal(f.signer.verify(first, f.now()).exp, exp, 'the old one is not extended');
});

test('with the b slots stopped, /me of Tableros works even if anuncios-b does not resolve; a stranger stays denied', async t => {
  let clock = Date.now();
  const db = await testDb(t), now = () => clock;
  const sessions = new SessionStore({ db, key: randomBytes(32), now });
  const session = await sessions.create({ user: { id: USER }, access_token: 'synthetic' });
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules: { anuncios: ['team'], tableros: ['team'] } });
  const table = { proxy: ['10.0.0.2'], 'anuncios-a': ['10.0.0.3'], 'tableros-a': ['10.0.0.5'] };
  const check = createPeerCheck(new Map([['proxy', ['proxy']], ['anuncios', ['anuncios-a', 'anuncios-b']], ['tableros', ['tableros-a', 'tableros-b']]]), {
    resolve: async name => { if (!table[name]) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return table[name].map(address => ({ address })); }, now });
  const handle = createIdentityHandler({ sessions, signer, authenticate: async () => session, isInternalRequest: check, now });
  const { token, claims } = signer.issue({ user: { id: USER, member_type: 'team', email: null, email_verified: false, language: 'es' },
    authorization_version: 'a'.repeat(64), audience: 'tableros', startedAt: now(), now: now() });
  await db.run('INSERT INTO identity_snapshots VALUES($1,$2,$3,$4)', [claims.jti, session.id, claims.exp * 1000,
    JSON.stringify({ schema_version: 'oiksys.identity.v1', user: { id: USER }, clients: [], authorization_version: claims.authorization_version, valid_until: new Date(claims.exp * 1000).toISOString() })]);
  const me = async peer => {
    const res = { writeHead(status) { this.status = status; return this; }, end(body) { this.body = body; } };
    await handle({ url: '/internal/identity/v1/me', method: 'GET', socket: { remoteAddress: '10.0.0.2' }, headers: { 'x-oiksys-peer': peer, 'x-oiksys-identity': token } }, res);
    return res.status;
  };
  assert.equal(await me('10.0.0.5'), 200, 'tableros-a alive: the stopped slot of Anuncios does not affect it');
  assert.equal(await me('10.0.0.9'), 503, 'a peer that matches nobody while a name does not resolve: it fails closed');
  table['anuncios-b'] = ['10.0.0.4']; table['tableros-b'] = ['10.0.0.6'];
  clock += 1_100; // the negative cache expires (1 s)
  assert.equal(await me('10.0.0.9'), 404, 'everything resolves and it does not match: denied');
  assert.equal(await me('10.0.0.3'), 404, 'anuncios-a with an assertion of Tableros: the aud is not theirs (peer not authorized)');
});

test('probe: only from the container itself, signed by the process and serving no module', async t => {
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key' });
  // If the probe touched the session, the database or the peer check, this would break it.
  const handler = createIdentityHandler({ sessions: { db: null }, signer, authenticate: async () => assert.fail('no session'),
    isInternalRequest: async () => assert.fail('no peer check') });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(404).end(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => close(server));
  const ask = ({ localAddress = '127.0.0.1', method = 'GET', path = '/internal/identity/v1/sonda' } = {}) => new Promise((resolve, reject) => {
    const req = rawRequest({ hostname: '127.0.0.1', port: server.address().port, localAddress, method, path }, res => {
      res.resume(); res.on('end', () => resolve({ status: res.statusCode, token: res.headers['x-oiksys-identity'] }));
    });
    req.on('error', reject); req.end();
  });

  const { status, token } = await ask();
  assert.equal(status, 204);
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  assert.equal(claims.aud, PROBE_AUDIENCE); assert.equal(claims.member_type, undefined);
  assert.equal(claims.exp - claims.iat, PROBE_TTL); assert.ok(PROBE_TTL < 15);
  const [header, body, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url')), { alg: 'RS256', typ: 'oiksys.identity.v1+jwt', kid: 'test-key' });
  assert.equal(verify('RSA-SHA256', Buffer.from(`${header}.${body}`), keys.publicKey, Buffer.from(signature, 'base64url')), true);

  // No module accepts it: neither the core verifier with the audiences of the modules, nor /me.
  assert.throws(() => signer.verify(token, claims.iat * 1000), /invalid_identity/);
  assert.throws(() => verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', audiences: Object.keys(IDENTITY_MODULES), now: claims.iat * 1000 }), /invalid_identity/);
  assert.throws(() => createIdentitySigner({ privateKey: keys.privateKey, kid: 'test-key', modules: { [PROBE_AUDIENCE]: ['team'] } }));
  const f = await fixture(t);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 401);

  // From another address (the proxy, a module) it does not exist; nor with another method or with a query.
  await t.test('another local address gets nothing', { skip: process.platform !== 'linux' && 'needs 127.0.0.2, an address that only Linux has without setup' }, async () => {
    assert.equal((await ask({ localAddress: '127.0.0.2' })).status, 404);
    assert.equal((await ask({ localAddress: '127.0.0.2' })).token, undefined);
  });
  assert.equal((await ask({ method: 'POST' })).status, 405);
  assert.equal((await ask({ path: '/internal/identity/v1/sonda?aud=anuncios' })).status, 400);
});

test('the identity of a tool with an API of its own is bound to a published UUID and its own panel client scope', async t => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const tool = { id, nombre: 'notas', tipo: 'modulo-completo', datos_propios: { alcance: 'cliente', clientes_de: 'crm' } };
  let enabled = true, grant = true, failure = false, scope = null;
  const b2 = { resolve: async name => { if (failure) throw new Error('registry down'); return enabled && name === 'notas' ? tool : null; },
    allowed: async () => { if (failure) throw new Error('panel down'); return grant; },
    granted: async () => { if (failure) throw new Error('panel down'); return grant; } };
  const f = await fixture(t, { ...IDENTITY_MODULES, ['herramienta:' + id]: ['team'], ['herramienta:' + other]: ['team'] }, {
    b2, clientsPanel: '0', panelClients: async (user, app) => { scope = app; return { clientes: ['cl_b', 'cl_a', 'cl_a'] }; }
  });
  const headers = { ...f.authHeaders, 'x-oiksys-module': 'herramienta', 'x-forwarded-uri': '/api/m/notas/notes' };
  let res = await f.request('/internal/auth/v1/verify', headers);
  assert.equal(res.status, 204); const token = res.headers.get('x-oiksys-identity');
  const claims = verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', audiences: ['herramienta:' + id], now: f.now() });
  assert.equal(claims.aud, 'herramienta:' + id);
  assert.throws(() => verifyIdentity(token, { publicKey: keys.publicKey, kid: 'test-key', audiences: ['herramienta:' + other], now: f.now() }));
  res = await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token });
  const snapshot = await res.json(); assert.equal(res.status, 200); assert.equal(scope, 'crm');
  assert.deepEqual(snapshot.clients, []); assert.deepEqual(snapshot.clientes, [{ id: 'cl_a', nivel: 'read' }, { id: 'cl_b', nivel: 'read' }]);
  // The list of clients itself, which is not an application: the same, and only for a tool.
  tool.datos_propios = { alcance: 'cliente', clientes_de: 'clientes' };
  const listed = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': (await f.request('/internal/auth/v1/verify', headers)).headers.get('x-oiksys-identity') })).json();
  assert.equal(scope, 'clientes'); assert.deepEqual(listed.clientes, snapshot.clientes);
  tool.datos_propios = { alcance: 'cliente', clientes_de: 'crm' };
  f.source.forbidden = 'herramienta:' + id;
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 404);
  f.source.forbidden = null;
  for (const scope of ['persona', 'herramienta']) {
    tool.datos_propios = { alcance: scope };
    const ownToken = (await f.request('/internal/auth/v1/verify', headers)).headers.get('x-oiksys-identity');
    const own = await (await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': ownToken })).json();
    assert.deepEqual(own.clients, []); assert.deepEqual(own.clientes, []);
  }
  tool.datos_propios = { alcance: 'cliente', clientes_de: 'crm' };
  assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-method': 'POST' })).status, 403);
  grant = false; assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 404); grant = true;
  f.source.user.is_guest = true; assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 403); f.source.user.is_guest = false;
  failure = true; assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 503);
  assert.equal((await f.request('/internal/identity/v1/me', { 'x-oiksys-identity': token })).status, 503); failure = false;
  for (const path of ['/api/m/notas/../otro/a', '/api/m/notas/%2e%2e/otro', '/api/m/notas//a'])
    assert.equal((await f.request('/internal/auth/v1/verify', { ...headers, 'x-forwarded-uri': path })).status, 404);
  enabled = false; assert.equal((await f.request('/internal/auth/v1/verify', headers)).status, 404);
});
